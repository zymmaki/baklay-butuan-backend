import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { AssetUrlService } from '../../common/storage/asset-url.service';
import { isPrismaError } from '../../common/utils/prisma-errors';
import { UserRole } from '../../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import {
  toUserResponse,
  UserResponse,
  UserResponseRow,
  userResponseSelect,
} from '../users/users.mapper';
import { parseAdminEmails } from './admin-emails';
import {
  BCRYPT_COST,
  EMAIL_TAKEN_MESSAGE,
  INVALID_LOGIN_MESSAGE,
} from './auth.constants';
import { AuthResponse } from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtPayload } from './jwt.strategy';

@Injectable()
export class AuthService {
  private readonly adminEmails: string[];
  /** Hash of a random secret at the real cost; compared on unknown-email logins. */
  private readonly dummyHash = bcrypt.hash(randomUUID(), BCRYPT_COST);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly assets: AssetUrlService,
    config: ConfigService,
  ) {
    this.adminEmails = parseAdminEmails(
      config.getOrThrow<string>('ADMIN_EMAILS'),
    );
  }

  /** dto.email is already trimmed and lowercased by RegisterDto. */
  async register(dto: RegisterDto): Promise<AuthResponse> {
    // Admin accounts come only from the seed; same message as a taken email.
    if (this.adminEmails.includes(dto.email)) {
      throw new ConflictException(EMAIL_TAKEN_MESSAGE);
    }
    const password_hash = await bcrypt.hash(dto.password, BCRYPT_COST);
    try {
      const user = await this.prisma.user.create({
        data: {
          full_name: dto.full_name,
          email: dto.email,
          password_hash,
          role: dto.role ?? UserRole.client,
        },
        select: userResponseSelect,
      });
      return this.toAuthResponse(user);
    } catch (e) {
      if (isPrismaError(e, 'P2002')) {
        throw new ConflictException(EMAIL_TAKEN_MESSAGE);
      }
      throw e;
    }
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    // The only query that opts back in to password_hash (global omit in PrismaService).
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      omit: { password_hash: false },
    });
    // Always run one bcrypt compare, even for an unknown email, so the
    // response time doesn't reveal which emails have accounts.
    const matches = await bcrypt.compare(
      dto.password,
      user?.password_hash ?? (await this.dummyHash),
    );
    if (!user || !matches) {
      throw new UnauthorizedException(INVALID_LOGIN_MESSAGE);
    }
    return this.toAuthResponse(user);
  }

  async me(actor: AuthUser): Promise<UserResponse> {
    const user = await this.prisma.user.findUnique({
      where: { user_id: actor.user_id },
      select: userResponseSelect,
    });
    if (!user) throw new UnauthorizedException(); // deleted since the token was checked
    return toUserResponse(user, actor.is_admin, this.assets);
  }

  private async toAuthResponse(user: UserResponseRow): Promise<AuthResponse> {
    const payload: JwtPayload = { sub: user.user_id, email: user.email };
    return {
      access_token: await this.jwt.signAsync(payload),
      user: toUserResponse(
        user,
        this.adminEmails.includes(user.email.toLowerCase()),
        this.assets,
      ),
    };
  }
}
