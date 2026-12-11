import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthUser } from '../decorators/current-user.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { Role } from '../enums/role.enum';

/** Global guard: enforces @Roles(...) ("any of"). No @Roles() means any logged-in account. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES_KEY,
      [ctx.getHandler(), ctx.getClass()],
    );
    if (!required?.length) return true;
    const user = ctx
      .switchToHttp()
      .getRequest<{ user?: AuthUser | null }>().user;
    if (!user) return false; // → 403
    return required.some((r) =>
      r === Role.Admin ? user.is_admin : user.role === (r as string),
    );
  }
}
