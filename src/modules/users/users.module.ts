import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

// users.mapper.ts (toUserResponse, toPublicAuthor) is imported directly by
// other modules; this module adds /users/me (step 12).
@Module({
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
