import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/decorators/current-user.decorator';
import { imageUploadOptions } from '../../common/storage/image-upload.options';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UserResponse } from './users.mapper';
import { UsersService } from './users.service';

// Any logged-in account; no id in the URL (SKILL.md section 5).
// GET /users/me/reviews (step 8) and /users/me/establishments (step 7) live
// in the reviews and establishments controllers.
@ApiTags('users')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@Controller('users/me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOkResponse({ type: UserResponse })
  me(@CurrentUser() user: AuthUser): Promise<UserResponse> {
    return this.users.me(user);
  }

  @Patch()
  @ApiOkResponse({ type: UserResponse })
  updateProfile(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<UserResponse> {
    return this.users.updateProfile(user, dto);
  }

  @Patch('password')
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ description: 'Current password is incorrect' })
  changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<void> {
    return this.users.changePassword(user, dto);
  }

  @Post('profile-photo')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', imageUploadOptions))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOkResponse({ type: UserResponse })
  @ApiBadRequestResponse({
    description: 'Missing file, or not a JPEG, PNG or WebP image up to 5 MB',
  })
  updateProfilePhoto(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<UserResponse> {
    return this.users.updateProfilePhoto(user, file);
  }

  @Delete()
  @HttpCode(204)
  @ApiNoContentResponse({
    description:
      'Account deleted with its reviews, saved places, bookings, inquiries, messages and stored images',
  })
  @ApiConflictResponse({
    description: 'Establishment account still owns listings',
  })
  remove(@CurrentUser() user: AuthUser): Promise<void> {
    return this.users.remove(user);
  }
}
