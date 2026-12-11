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
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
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
import { Roles } from '../../common/decorators/roles.decorator';
import type { Paginated } from '../../common/dto/paginated';
import { Role } from '../../common/enums/role.enum';
import { CreateSavedPlaceDto } from './dto/create-saved-place.dto';
import { SavedPlaceQueryDto } from './dto/saved-place-query.dto';
import { UpdateSavedPlaceDto } from './dto/update-saved-place.dto';
import { SavedPlace } from './saved-places.mapper';
import { SavedPlacesService } from './saved-places.service';

@ApiTags('saved-places')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiForbiddenResponse({ description: 'Not a client account, or not the saver' })
@Roles(Role.Client)
@Controller('saved-places')
export class SavedPlacesController {
  constructor(private readonly savedPlaces: SavedPlacesService) {}

  @Get()
  @ApiPaginatedResponse(SavedPlace)
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: SavedPlaceQueryDto,
  ): Promise<Paginated<SavedPlace>> {
    return this.savedPlaces.list(user, query);
  }

  @Post()
  @ApiCreatedResponse({ type: SavedPlace })
  @ApiNotFoundResponse({ description: 'Establishment not found' })
  @ApiConflictResponse({ description: 'Place already saved' })
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateSavedPlaceDto,
  ): Promise<SavedPlace> {
    return this.savedPlaces.create(user, dto);
  }

  @Patch(':saved_place_id')
  @ApiOkResponse({ type: SavedPlace })
  @ApiNotFoundResponse({ description: 'Saved place not found' })
  update(
    @Param('saved_place_id', ParseIntPipe) saved_place_id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateSavedPlaceDto,
  ): Promise<SavedPlace> {
    return this.savedPlaces.update(saved_place_id, user, dto);
  }

  @Delete(':saved_place_id')
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'Saved place not found' })
  remove(
    @Param('saved_place_id', ParseIntPipe) saved_place_id: number,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    return this.savedPlaces.remove(saved_place_id, user);
  }
}
