import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { parseAdminEmails } from './admin-emails';

/** Signed into every token. No role or admin flag: both are re-derived per request. */
export interface JwtPayload {
  sub: number;
  email: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  private readonly adminEmails: string[];

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
      algorithms: ['HS256'],
    });
    this.adminEmails = parseAdminEmails(
      config.getOrThrow<string>('ADMIN_EMAILS'),
    );
  }

  /**
   * Re-reads the user on every request: a deleted account's token stops
   * working, the role is always current, and admin follows ADMIN_EMAILS.
   */
  async validate(payload: JwtPayload): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { user_id: payload.sub },
      select: { user_id: true, email: true, role: true },
    });
    if (!user) throw new UnauthorizedException();
    return {
      ...user,
      is_admin: this.adminEmails.includes(user.email.toLowerCase()),
    };
  }
}
