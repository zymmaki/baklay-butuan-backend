import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { paginate, type Paginated } from '../../common/dto/paginated';
import { AssetUrlService } from '../../common/storage/asset-url.service';
import {
  addDays,
  fromDateOnly,
  isRealDate,
  manilaToday,
  toDateOnly,
  toTimeOnly,
} from '../../common/utils/date.util';
import { isPrismaError } from '../../common/utils/prisma-errors';
import type { Prisma } from '../../generated/prisma/client';
import {
  type BookingActor,
  checkBookingTransition,
} from './booking-transitions';
import { type Booking, bookingInclude, toBooking } from './bookings.mapper';
import type { BookingQueryDto } from './dto/booking-query.dto';
import type { CreateBookingDto } from './dto/create-booking.dto';
import type { UpdateBookingStatusDto } from './dto/update-booking-status.dto';
import { PrismaService } from '../prisma/prisma.service';

/** How far ahead a booking may be made, and how long a stay may last (SKILL.md section 7.4). */
export const MAX_DAYS_AHEAD = 180;
export const MAX_STAY_DAYS = 30;

const CHANGED_CONCURRENTLY =
  'This booking was changed by someone else; reload it and try again';

/** Bookings: client requests, establishment responds (SKILL.md sections 7.4 and 7.5). */
@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assets: AssetUrlService,
  ) {}

  async create(actor: AuthUser, dto: CreateBookingDto): Promise<Booking> {
    this.checkDates(dto);

    const exists = await this.prisma.establishment.findUnique({
      where: { establishment_id: dto.establishment_id },
      select: { establishment_id: true },
    });
    if (!exists) throw new NotFoundException('Establishment not found');

    const booking_date = toDateOnly(dto.booking_date);
    const active = await this.prisma.booking.findFirst({
      where: {
        user_id: actor.user_id,
        establishment_id: dto.establishment_id,
        booking_date,
        status: { in: ['pending', 'confirmed'] },
      },
      select: { booking_id: true },
    });
    if (active)
      throw new ConflictException(
        'You already have an active booking at this place on that date',
      );

    try {
      const row = await this.prisma.booking.create({
        data: {
          user_id: actor.user_id, // identity from the token only
          establishment_id: dto.establishment_id,
          booking_date,
          booking_time: dto.booking_time ? toTimeOnly(dto.booking_time) : null,
          end_date: dto.end_date ? toDateOnly(dto.end_date) : null,
          party_size: dto.party_size,
          special_request: dto.special_request || null,
        },
        include: bookingInclude,
      });
      return toBooking(row, this.assets);
    } catch (e) {
      if (isPrismaError(e, 'P2003'))
        throw new NotFoundException('Establishment not found'); // deleted in between
      throw e;
    }
  }

  /** Clients see their own bookings; establishment accounts see bookings for their listings. */
  async list(
    actor: AuthUser,
    query: BookingQueryDto,
  ): Promise<Paginated<Booking>> {
    const where: Prisma.BookingWhereInput = {};
    if (actor.role === 'establishment') {
      if (query.establishment_id)
        await this.assertOwnsListing(actor, query.establishment_id);
      where.establishment = { owner_user_id: actor.user_id };
    } else {
      where.user_id = actor.user_id;
    }
    if (query.establishment_id) where.establishment_id = query.establishment_id;
    if (query.status) where.status = query.status;

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.booking.findMany({
        where,
        include: bookingInclude,
        orderBy: [{ booking_date: 'desc' }, { booking_id: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.booking.count({ where }),
    ]);
    return paginate(
      rows.map((row) => toBooking(row, this.assets)),
      total,
      query,
    );
  }

  async findOne(booking_id: number, actor: AuthUser): Promise<Booking> {
    await this.findAsParticipant(booking_id, actor);
    return this.load(booking_id);
  }

  async updateStatus(
    booking_id: number,
    actor: AuthUser,
    dto: UpdateBookingStatusDto,
  ): Promise<Booking> {
    const { booking, side } = await this.findAsParticipant(booking_id, actor);
    const from = booking.status;
    const to = dto.status;

    const check = checkBookingTransition(
      from,
      to,
      side,
      fromDateOnly(booking.booking_date),
      manilaToday(),
    );
    if (!check.ok) {
      if (check.reason === 'actor') throw new ForbiddenException(check.message);
      throw new ConflictException(check.message);
    }

    if (to === 'completed') {
      // Completion also marks the client's saved place visited, atomically.
      await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.booking.updateMany({
          where: { booking_id, status: from },
          data: { status: to },
        });
        if (count === 0) throw new ConflictException(CHANGED_CONCURRENTLY);

        const key = {
          user_id: booking.user_id,
          establishment_id: booking.establishment_id,
        };
        await tx.savedPlace.upsert({
          where: { user_id_establishment_id: key },
          create: { ...key, visited_at: new Date() },
          update: {},
        });
        // Keep an earlier visit date if the client already had one.
        await tx.savedPlace.updateMany({
          where: { ...key, visited_at: null },
          data: { visited_at: new Date() },
        });
      });
    } else {
      // Only applies if nobody changed the status since it was read.
      const { count } = await this.prisma.booking.updateMany({
        where: { booking_id, status: from },
        data: { status: to },
      });
      if (count === 0) throw new ConflictException(CHANGED_CONCURRENTLY);
    }

    return this.load(booking_id);
  }

  // ---- helpers -------------------------------------------------------------

  /** 400 unless the dates satisfy SKILL.md section 7.4 (Asia/Manila calendar). */
  private checkDates(dto: CreateBookingDto): void {
    if (!isRealDate(dto.booking_date))
      throw new BadRequestException(
        'booking_date must be a real calendar date',
      );
    const today = manilaToday();
    if (dto.booking_date < today)
      throw new BadRequestException('booking_date cannot be in the past');
    if (dto.booking_date > addDays(today, MAX_DAYS_AHEAD))
      throw new BadRequestException(
        `booking_date must be within ${MAX_DAYS_AHEAD} days from today`,
      );

    if (dto.end_date === undefined) return;
    if (!isRealDate(dto.end_date))
      throw new BadRequestException('end_date must be a real calendar date');
    if (dto.end_date < dto.booking_date)
      throw new BadRequestException('end_date cannot be before booking_date');
    if (dto.end_date > addDays(dto.booking_date, MAX_STAY_DAYS))
      throw new BadRequestException(
        `end_date must be within ${MAX_STAY_DAYS} days of booking_date`,
      );
  }

  /** 404 when the listing doesn't exist, 403 when it belongs to another account. */
  private async assertOwnsListing(actor: AuthUser, establishment_id: number) {
    const listing = await this.prisma.establishment.findUnique({
      where: { establishment_id },
      select: { owner_user_id: true },
    });
    if (!listing) throw new NotFoundException('Establishment not found');
    if (listing.owner_user_id !== actor.user_id)
      throw new ForbiddenException(
        'You can only view bookings for your own listings',
      );
  }

  /**
   * 404 when the booking doesn't exist, 403 unless the actor is its client or
   * the listing's owner. Returns which side the actor is on.
   */
  private async findAsParticipant(booking_id: number, actor: AuthUser) {
    const booking = await this.prisma.booking.findUnique({
      where: { booking_id },
      select: {
        user_id: true,
        establishment_id: true,
        booking_date: true,
        status: true,
        establishment: { select: { owner_user_id: true } },
      },
    });
    if (!booking) throw new NotFoundException('Booking not found');

    let side: BookingActor;
    if (booking.user_id === actor.user_id) side = 'client';
    else if (booking.establishment.owner_user_id === actor.user_id)
      side = 'owner';
    else throw new ForbiddenException('You are not part of this booking');
    return { booking, side };
  }

  private async load(booking_id: number): Promise<Booking> {
    const row = await this.prisma.booking.findUnique({
      where: { booking_id },
      include: bookingInclude,
    });
    if (!row) throw new NotFoundException('Booking not found');
    return toBooking(row, this.assets);
  }
}
