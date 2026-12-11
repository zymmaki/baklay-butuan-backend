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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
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
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { imageUploadOptions } from '../../common/storage/image-upload.options';
import { CreateEstablishmentDto } from './dto/create-establishment.dto';
import { EstablishmentQueryDto } from './dto/establishment-query.dto';
import { UpdateEstablishmentDto } from './dto/update-establishment.dto';
import {
  EstablishmentDetail,
  EstablishmentListItem,
} from './establishments.mapper';
import { EstablishmentsService } from './establishments.service';

@ApiTags('establishments')
@Controller('establishments')
export class EstablishmentsController {
  constructor(private readonly establishments: EstablishmentsService) {}

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Get()
  @ApiBearerAuth()
  @ApiPaginatedResponse(EstablishmentListItem)
  findAll(
    @Query() q: EstablishmentQueryDto,
    @CurrentUser() user: AuthUser | null,
  ): Promise<Paginated<EstablishmentListItem>> {
    return this.establishments.findAll(q, user);
  }

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Get(':establishment_id')
  @ApiBearerAuth()
  @ApiOkResponse({ type: EstablishmentDetail })
  @ApiNotFoundResponse({ description: 'Establishment not found' })
  findOne(
    @Param('establishment_id', ParseIntPipe) establishment_id: number,
    @CurrentUser() user: AuthUser | null,
  ): Promise<EstablishmentDetail> {
    return this.establishments.findOne(establishment_id, user);
  }

  @Roles(Role.Establishment)
  @Post()
  @ApiBearerAuth()
  @ApiCreatedResponse({ type: EstablishmentDetail })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Establishment accounts only' })
  @ApiNotFoundResponse({ description: 'Category not found' })
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateEstablishmentDto,
  ): Promise<EstablishmentDetail> {
    return this.establishments.create(user, dto);
  }

  @Roles(Role.Establishment)
  @Patch(':establishment_id')
  @ApiBearerAuth()
  @ApiOkResponse({ type: EstablishmentDetail })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Not the listing owner' })
  @ApiNotFoundResponse({ description: 'Establishment or category not found' })
  update(
    @Param('establishment_id', ParseIntPipe) establishment_id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateEstablishmentDto,
  ): Promise<EstablishmentDetail> {
    return this.establishments.update(establishment_id, user, dto);
  }

  @Roles(Role.Establishment)
  @Post(':establishment_id/cover-photo')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', imageUploadOptions))
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOkResponse({ type: EstablishmentDetail })
  @ApiBadRequestResponse({
    description: 'Missing file, or not a JPEG, PNG or WebP up to 5 MB',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Not the listing owner' })
  @ApiNotFoundResponse({ description: 'Establishment not found' })
  uploadCoverPhoto(
    @Param('establishment_id', ParseIntPipe) establishment_id: number,
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<EstablishmentDetail> {
    return this.establishments.updateCoverPhoto(establishment_id, user, file);
  }

  @Roles(Role.Establishment, Role.Admin)
  @Delete(':establishment_id')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiNoContentResponse({
    description:
      'Deleted with its reviews, photos, saves, bookings and inquiries',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Not the listing owner or an admin' })
  @ApiNotFoundResponse({ description: 'Establishment not found' })
  remove(
    @Param('establishment_id', ParseIntPipe) establishment_id: number,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    return this.establishments.remove(establishment_id, user);
  }
}

/** GET /users/me/establishments lives here, next to the listing queries. */
@ApiTags('users')
@Controller('users/me/establishments')
export class MyEstablishmentsController {
  constructor(private readonly establishments: EstablishmentsService) {}

  @Roles(Role.Establishment)
  @Get()
  @ApiBearerAuth()
  @ApiPaginatedResponse(EstablishmentListItem)
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Establishment accounts only' })
  findMine(
    @CurrentUser() user: AuthUser,
    @Query() q: PaginationQueryDto,
  ): Promise<Paginated<EstablishmentListItem>> {
    return this.establishments.findMine(user, q);
  }
}
