import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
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
import { Booking } from './bookings.mapper';
import { BookingsService } from './bookings.service';
import { BookingQueryDto } from './dto/booking-query.dto';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingStatusDto } from './dto/update-booking-status.dto';

@ApiTags('bookings')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post()
  @Roles(Role.Client)
  @ApiCreatedResponse({
    type: Booking,
    description: 'Created with status pending',
  })
  @ApiBadRequestResponse({ description: 'Validation or date rule' })
  @ApiForbiddenResponse({ description: 'Not a client account' })
  @ApiNotFoundResponse({ description: 'Establishment not found' })
  @ApiConflictResponse({
    description: 'Active booking at this place on that date already exists',
  })
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateBookingDto,
  ): Promise<Booking> {
    return this.bookings.create(user, dto);
  }

  @Get()
  @Roles(Role.Client, Role.Establishment)
  @ApiPaginatedResponse(Booking)
  @ApiForbiddenResponse({
    description: 'establishment_id is not one of your listings',
  })
  @ApiNotFoundResponse({ description: 'Establishment not found' })
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: BookingQueryDto,
  ): Promise<Paginated<Booking>> {
    return this.bookings.list(user, query);
  }

  @Get(':booking_id')
  @ApiOkResponse({ type: Booking })
  @ApiForbiddenResponse({ description: 'Not a participant of this booking' })
  @ApiNotFoundResponse({ description: 'Booking not found' })
  findOne(
    @Param('booking_id', ParseIntPipe) booking_id: number,
    @CurrentUser() user: AuthUser,
  ): Promise<Booking> {
    return this.bookings.findOne(booking_id, user);
  }

  @Patch(':booking_id/status')
  @ApiOkResponse({ type: Booking })
  @ApiForbiddenResponse({
    description: 'Not a participant, or not the allowed actor for this change',
  })
  @ApiNotFoundResponse({ description: 'Booking not found' })
  @ApiConflictResponse({
    description: 'Invalid transition, date rule, or changed concurrently',
  })
  updateStatus(
    @Param('booking_id', ParseIntPipe) booking_id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateBookingStatusDto,
  ): Promise<Booking> {
    return this.bookings.updateStatus(booking_id, user, dto);
  }
}
