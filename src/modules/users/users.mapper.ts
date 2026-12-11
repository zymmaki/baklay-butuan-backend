import { ApiProperty } from '@nestjs/swagger';
import type { AssetUrlService } from '../../common/storage/asset-url.service';
import type { Prisma } from '../../generated/prisma/client';
import { UserRole } from '../../generated/prisma/enums';

// ---- Response shapes (SKILL.md section 6.5) --------------------------------
// Never spread or return a Prisma User row: these mappers pick fields
// explicitly, so password_hash can never leak.

/** The token's own user only. */
export class UserResponse {
  @ApiProperty({ example: 7 })
  user_id!: number;

  @ApiProperty({ example: 'Sample Client' })
  full_name!: string;

  @ApiProperty({ example: 'client@example.com' })
  email!: string;

  @ApiProperty({ enum: Object.values(UserRole), example: UserRole.client })
  role!: UserRole;

  @ApiProperty({ type: String, nullable: true, example: null })
  profile_photo!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ example: false })
  is_admin!: boolean;
}

/** The only user fields any other account can see. */
export class PublicAuthor {
  @ApiProperty({ example: 7 })
  user_id!: number;

  @ApiProperty({ example: 'Sample Client' })
  full_name!: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  profile_photo!: string | null;
}

// ---- Prisma selects + mappers ----------------------------------------------

export const userResponseSelect = {
  user_id: true,
  full_name: true,
  email: true,
  role: true,
  profile_photo: true,
  created_at: true,
} satisfies Prisma.UserSelect;

export type UserResponseRow = Prisma.UserGetPayload<{
  select: typeof userResponseSelect;
}>;

/** e.g. `include: { user: { select: publicAuthorSelect } }` */
export const publicAuthorSelect = {
  user_id: true,
  full_name: true,
  profile_photo: true,
} satisfies Prisma.UserSelect;

export type PublicAuthorRow = Prisma.UserGetPayload<{
  select: typeof publicAuthorSelect;
}>;

/** `is_admin` comes from AuthUser.is_admin (or the ADMIN_EMAILS check in AuthService). */
export function toUserResponse(
  row: UserResponseRow,
  is_admin: boolean,
  assets: AssetUrlService,
): UserResponse {
  return {
    user_id: row.user_id,
    full_name: row.full_name,
    email: row.email,
    role: row.role,
    profile_photo: assets.toPublic(row.profile_photo),
    created_at: row.created_at,
    is_admin,
  };
}

export function toPublicAuthor(
  row: PublicAuthorRow,
  assets: AssetUrlService,
): PublicAuthor {
  return {
    user_id: row.user_id,
    full_name: row.full_name,
    profile_photo: assets.toPublic(row.profile_photo),
  };
}
