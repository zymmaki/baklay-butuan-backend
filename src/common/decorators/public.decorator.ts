import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Opts a route (or controller) out of the global JwtAuthGuard. Routes are private by default. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
