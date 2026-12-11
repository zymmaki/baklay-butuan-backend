import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { AssetUrlService } from '../../common/storage/asset-url.service';
import { StorageService } from '../../common/storage/storage.service';
import { isPrismaError } from '../../common/utils/prisma-errors';
import { BCRYPT_COST } from '../auth/auth.constants';
import { PrismaService } from '../prisma/prisma.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import {
  toUserResponse,
  UserResponse,
  userResponseSelect,
} from './users.mapper';

export const WRONG_PASSWORD_MESSAGE = 'Current password is incorrect';
export const OWNS_LISTINGS_MESSAGE =
  'Delete your listings before deleting your account';
export const FILE_REQUIRED_MESSAGE = 'file is required';

/**
 * /users/me (SKILL.md section 6.3). The subject is always the token's user.
 * If the account was deleted after the guard ran, answer 401 like /auth/me.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly assets: AssetUrlService,
  ) {}

  async me(actor: AuthUser): Promise<UserResponse> {
    const user = await this.prisma.user.findUnique({
      where: { user_id: actor.user_id },
      select: userResponseSelect,
    });
    if (!user) throw new UnauthorizedException();
    return toUserResponse(user, actor.is_admin, this.assets);
  }

  async updateProfile(
    actor: AuthUser,
    dto: UpdateProfileDto,
  ): Promise<UserResponse> {
    try {
      const user = await this.prisma.user.update({
        where: { user_id: actor.user_id },
        data: { full_name: dto.full_name },
        select: userResponseSelect,
      });
      return toUserResponse(user, actor.is_admin, this.assets);
    } catch (e) {
      if (isPrismaError(e, 'P2025')) throw new UnauthorizedException();
      throw e;
    }
  }

  /** 400 (not 401) on a wrong current password, so the client stays logged in. */
  async changePassword(actor: AuthUser, dto: ChangePasswordDto): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { user_id: actor.user_id },
      select: { password_hash: true },
    });
    if (!user) throw new UnauthorizedException();
    if (!(await bcrypt.compare(dto.current_password, user.password_hash))) {
      throw new BadRequestException(WRONG_PASSWORD_MESSAGE);
    }
    const password_hash = await bcrypt.hash(dto.new_password, BCRYPT_COST);
    await this.prisma.user.update({
      where: { user_id: actor.user_id },
      data: { password_hash },
      select: { user_id: true },
    });
  }

  /** Stores the new image, saves its URL, then removes the old file (best effort). */
  async updateProfilePhoto(
    actor: AuthUser,
    file: Express.Multer.File | undefined,
  ): Promise<UserResponse> {
    if (!file) throw new BadRequestException(FILE_REQUIRED_MESSAGE);
    const current = await this.prisma.user.findUnique({
      where: { user_id: actor.user_id },
      select: { profile_photo: true },
    });
    if (!current) throw new UnauthorizedException();

    const stored = await this.storage.save(file, 'profiles'); // 400 on a bad image
    let user;
    try {
      user = await this.prisma.user.update({
        where: { user_id: actor.user_id },
        data: { profile_photo: stored },
        select: userResponseSelect,
      });
    } catch (e) {
      await this.storage.remove(stored);
      if (isPrismaError(e, 'P2025')) throw new UnauthorizedException();
      throw e;
    }
    if (current.profile_photo && current.profile_photo !== stored) {
      await this.storage.remove(current.profile_photo);
    }
    return toUserResponse(user, actor.is_admin, this.assets);
  }

  /**
   * Deletes the account. The FKs cascade its reviews (and their photos),
   * saved places, bookings, inquiries and messages. An establishment account
   * that still owns listings gets 409 (owner FK is RESTRICT). Stored images
   * are collected first and removed after the row is gone (SKILL.md section 9).
   */
  async remove(actor: AuthUser): Promise<void> {
    let images: (string | null)[];
    try {
      images = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
          where: { user_id: actor.user_id },
          select: {
            profile_photo: true,
            _count: { select: { establishments: true } },
          },
        });
        if (!user) throw new UnauthorizedException();
        if (user._count.establishments > 0) {
          throw new ConflictException(OWNS_LISTINGS_MESSAGE);
        }
        const photos = await tx.reviewPhoto.findMany({
          where: { review: { user_id: actor.user_id } },
          select: { photo_url: true },
        });
        await tx.user.delete({
          where: { user_id: actor.user_id },
          select: { user_id: true },
        });
        return [user.profile_photo, ...photos.map((p) => p.photo_url)];
      });
    } catch (e) {
      // A listing created between the count and the delete trips the RESTRICT FK.
      if (isPrismaError(e, 'P2003')) {
        throw new ConflictException(OWNS_LISTINGS_MESSAGE);
      }
      if (isPrismaError(e, 'P2025')) throw new UnauthorizedException();
      throw e;
    }
    // remove() never throws and ignores null, so a missing file can't fail the request.
    await Promise.all(images.map((value) => this.storage.remove(value)));
  }
}
