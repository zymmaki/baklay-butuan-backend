import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { Paginated } from '../../common/dto/paginated';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { Role } from '../../common/enums/role.enum';
import {
  imageUploadOptions,
  MAX_REVIEW_PHOTOS,
} from '../../common/storage/image-upload.options';
import { CreateReviewDto } from './dto/create-review.dto';
import { ReviewQueryDto } from './dto/review-query.dto';
import { UpdateReviewDto } from './dto/update-review.dto';
import { Review, ReviewPhoto } from './reviews.mapper';
import { ReviewsService } from './reviews.service';

/** Nested routes under an establishment: live here, in the child module (SKILL.md section 3.3). */
@ApiTags('reviews')
@Controller('establishments')
export class EstablishmentReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Public()
  @Get(':establishment_id/reviews')
  @ApiPaginatedResponse(Review)
  @ApiNotFoundResponse({ description: 'Establishment not found' })
  findAll(
    @Param('establishment_id', ParseIntPipe) establishment_id: number,
    @Query() q: ReviewQueryDto,
  ): Promise<Paginated<Review>> {
    return this.reviews.findForEstablishment(establishment_id, q);
  }

  @Roles(Role.Client)
  @Post(':establishment_id/reviews')
  @ApiBearerAuth()
  @ApiCreatedResponse({ type: Review })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({
    description: 'Not a client account, or the place is not marked visited',
  })
  @ApiNotFoundResponse({ description: 'Establishment not found' })
  @ApiConflictResponse({
    description:
      'Already reviewed this place, or the same text was used before',
  })
  @ApiTooManyRequestsResponse({
    description: 'More than 5 reviews in 24 hours',
  })
  create(
    @Param('establishment_id', ParseIntPipe) establishment_id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateReviewDto,
  ): Promise<Review> {
    return this.reviews.create(establishment_id, user, dto);
  }
}

@ApiTags('reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Public()
  @Get(':review_id')
  @ApiOkResponse({ type: Review })
  @ApiNotFoundResponse({ description: 'Review not found' })
  findOne(
    @Param('review_id', ParseIntPipe) review_id: number,
  ): Promise<Review> {
    return this.reviews.findOne(review_id);
  }

  @Roles(Role.Client)
  @Patch(':review_id')
  @ApiBearerAuth()
  @ApiOkResponse({ type: Review })
  @ApiBadRequestResponse({ description: 'Validation failed or empty body' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Not the review author' })
  @ApiNotFoundResponse({ description: 'Review not found' })
  @ApiConflictResponse({
    description: 'The same text was used on another review',
  })
  update(
    @Param('review_id', ParseIntPipe) review_id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateReviewDto,
  ): Promise<Review> {
    return this.reviews.update(review_id, user, dto);
  }

  @Roles(Role.Client, Role.Admin)
  @Delete(':review_id')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiNoContentResponse({ description: 'Deleted with its photos' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Not the review author or an admin' })
  @ApiNotFoundResponse({ description: 'Review not found' })
  remove(
    @Param('review_id', ParseIntPipe) review_id: number,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    return this.reviews.remove(review_id, user);
  }

  @Roles(Role.Client)
  @Post(':review_id/photos')
  @UseInterceptors(
    FilesInterceptor('files', MAX_REVIEW_PHOTOS, imageUploadOptions),
  )
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['files'],
      properties: {
        files: {
          type: 'array',
          maxItems: MAX_REVIEW_PHOTOS,
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @ApiCreatedResponse({ type: ReviewPhoto, isArray: true })
  @ApiBadRequestResponse({
    description:
      'No files, not a JPEG, PNG or WebP up to 5 MB, or more than 5 photos on the review',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Not the review author' })
  @ApiNotFoundResponse({ description: 'Review not found' })
  addPhotos(
    @Param('review_id', ParseIntPipe) review_id: number,
    @CurrentUser() user: AuthUser,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
  ): Promise<ReviewPhoto[]> {
    return this.reviews.addPhotos(review_id, user, files);
  }

  @Roles(Role.Client)
  @Delete(':review_id/photos/:photo_id')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiNoContentResponse({ description: 'Photo and its stored file removed' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Not the review author' })
  @ApiNotFoundResponse({
    description: 'Review not found, or the photo is not on this review',
  })
  removePhoto(
    @Param('review_id', ParseIntPipe) review_id: number,
    @Param('photo_id', ParseIntPipe) photo_id: number,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    return this.reviews.removePhoto(review_id, photo_id, user);
  }
}

/** GET /users/me/reviews lives here, next to the review queries. */
@ApiTags('users')
@Controller('users/me/reviews')
export class MyReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Roles(Role.Client)
  @Get()
  @ApiBearerAuth()
  @ApiPaginatedResponse(Review)
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Client accounts only' })
  findMine(
    @CurrentUser() user: AuthUser,
    @Query() q: PaginationQueryDto,
  ): Promise<Paginated<Review>> {
    return this.reviews.findMine(user, q);
  }
}
