import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { UserRole } from '../../generated/prisma/enums';

/** What JwtStrategy.validate puts on req.user (SKILL.md section 5). */
export interface AuthUser {
  user_id: number;
  email: string;
  role: UserRole;
  is_admin: boolean;
}

/**
 * The token's user. The only source of identity: never read a user id from a
 * body or URL. On private routes it is always set; on Optional routes
 * (@Public() + OptionalJwtAuthGuard) type the parameter as `AuthUser | null`.
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser | null =>
    ctx.switchToHttp().getRequest<{ user?: AuthUser | null }>().user ?? null,
);
