import { Module } from '@nestjs/common';

// Step 12 adds UsersController and UsersService (/users/me). Step 4 only
// provides users.mapper.ts, which other modules import directly.
@Module({})
export class UsersModule {}
