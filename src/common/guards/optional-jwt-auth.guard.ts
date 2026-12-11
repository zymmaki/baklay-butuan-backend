import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * For public routes that personalize when a valid token is sent. Use as
 * `@Public() @UseGuards(OptionalJwtAuthGuard)`. A missing, invalid or expired
 * token never fails the request: req.user is then null.
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser = any>(_err: unknown, user: unknown): TUser {
    return (user || null) as TUser;
  }
}
