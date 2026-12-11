import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { AssetUrlService } from '../../common/storage/asset-url.service';
import { addDays, manilaToday, toDateOnly } from '../../common/utils/date.util';
import type { PrismaService } from '../prisma/prisma.service';
import { BookingsService } from './bookings.service';
import type { CreateBookingDto } from './dto/create-booking.dto';

// The unit Jest config cannot load the generated Prisma client (see
// saved-places.service.spec.ts), so stand in for PrismaService and isPrismaError.
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../../common/utils/prisma-errors', () => ({
  isPrismaError: (e: unknown, code: string) =>
    (e as { code?: string } | null)?.code === code,
}));

const client: AuthUser = {
  user_id: 7,
  email: 'b.client@example.com',
  role: 'client',
  is_admin: false,
};
const owner: AuthUser = {
  user_id: 5,
  email: 'b.owner@example.com',
  role: 'establishment',
  is_admin: false,
};
const stranger: AuthUser = {
  user_id: 99,
  email: 'b.other@example.com',
  role: 'client',
  is_admin: false,
};

const today = manilaToday();

const bookingRow = (over: Record<string, unknown> = {}) => ({
  booking_id: 15,
  user_id: 7,
  establishment_id: 12,
  booking_date: toDateOnly(today),
  booking_time: new Date('1970-01-01T18:30:00.000Z'),
  end_date: null,
  party_size: 4,
  special_request: null,
  status: 'pending',
  created_at: new Date('2026-11-30T13:00:00.000Z'),
  establishment: {
    establishment_id: 12,
    establishment_name: 'B test Cafe',
    address: 'Sample address',
    cover_photo: null,
    category: { category_id: 3, category_name: 'Cafes' },
  },
  user: { user_id: 7, full_name: 'B Client', profile_photo: null },
  ...over,
});

/** What findAsParticipant selects. */
const participantRow = (status: string, date = today) => ({
  user_id: 7,
  establishment_id: 12,
  booking_date: toDateOnly(date),
  status,
  establishment: { owner_user_id: 5 },
});

function setup() {
  const prisma = {
    establishment: { findUnique: jest.fn() },
    booking: {
      findUnique: jest.fn(),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    savedPlace: {
      upsert: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    $transaction: jest.fn(),
  };
  // Interactive transactions get the same fake as `tx`; arrays run as-is.
  prisma.$transaction.mockImplementation((arg: unknown) =>
    typeof arg === 'function'
      ? (arg as (tx: typeof prisma) => Promise<unknown>)(prisma)
      : Promise.all(arg as Promise<unknown>[]),
  );
  const assets = new AssetUrlService(
    new ConfigService({ PUBLIC_BASE_URL: 'http://localhost:3001' }),
  );
  const service = new BookingsService(
    prisma as unknown as PrismaService,
    assets,
  );
  return { prisma, service };
}

const dto = (over: Partial<CreateBookingDto> = {}): CreateBookingDto => ({
  establishment_id: 12,
  booking_date: addDays(today, 7),
  party_size: 4,
  ...over,
});

describe('BookingsService', () => {
  describe('create: date rules (400)', () => {
    it.each([
      ['booking_date yesterday (V26)', { booking_date: addDays(today, -1) }],
      ['booking_date past 180 days', { booking_date: addDays(today, 181) }],
      ['an impossible date', { booking_date: '2026-02-30' }],
      [
        'end_date before booking_date (V29)',
        { booking_date: addDays(today, 7), end_date: addDays(today, 6) },
      ],
      [
        'end_date over 30 days after booking_date',
        { booking_date: addDays(today, 7), end_date: addDays(today, 38) },
      ],
    ])('%s', async (_label, over) => {
      const { prisma, service } = setup();
      await expect(service.create(client, dto(over))).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.booking.create).not.toHaveBeenCalled();
    });

    it('accepts today, today + 180, and a 30-day stay', async () => {
      const { prisma, service } = setup();
      prisma.establishment.findUnique.mockResolvedValue({
        establishment_id: 12,
      });
      prisma.booking.create.mockResolvedValue(bookingRow());
      await service.create(client, dto({ booking_date: today }));
      await service.create(client, dto({ booking_date: addDays(today, 180) }));
      await service.create(
        client,
        dto({ booking_date: today, end_date: addDays(today, 30) }),
      );
      expect(prisma.booking.create).toHaveBeenCalledTimes(3);
    });
  });

  describe('create', () => {
    it('404 when the establishment does not exist', async () => {
      const { prisma, service } = setup();
      prisma.establishment.findUnique.mockResolvedValue(null);
      await expect(service.create(client, dto())).rejects.toThrow(
        NotFoundException,
      );
    });

    it('409 with an active booking at the same place and date', async () => {
      const { prisma, service } = setup();
      prisma.establishment.findUnique.mockResolvedValue({
        establishment_id: 12,
      });
      prisma.booking.findFirst.mockResolvedValue({ booking_id: 1 });
      await expect(service.create(client, dto())).rejects.toThrow(
        ConflictException,
      );
      const where = (
        prisma.booking.findFirst.mock.calls[0] as [
          { where: { status: { in: string[] } } },
        ]
      )[0].where;
      expect(where.status.in).toEqual(['pending', 'confirmed']);
    });

    it('books for the token user and returns the Booking shape', async () => {
      const { prisma, service } = setup();
      prisma.establishment.findUnique.mockResolvedValue({
        establishment_id: 12,
      });
      prisma.booking.create.mockResolvedValue(bookingRow());
      const result = await service.create(
        client,
        dto({ booking_time: '18:30' }),
      );
      const data = (
        prisma.booking.create.mock.calls[0] as [
          { data: { user_id: number; booking_time: Date } },
        ]
      )[0].data;
      expect(data.user_id).toBe(7);
      expect(data.booking_time).toEqual(new Date('1970-01-01T18:30:00.000Z'));
      expect(result).toMatchObject({
        booking_date: today,
        booking_time: '18:30',
        end_date: null,
        status: 'pending',
        client: { user_id: 7, full_name: 'B Client', profile_photo: null },
      });
      expect(result).not.toHaveProperty('user');
    });
  });

  describe('list', () => {
    it('clients see only their own bookings', async () => {
      const { prisma, service } = setup();
      await service.list(client, { page: 1, limit: 10 });
      const where = (
        prisma.booking.findMany.mock.calls[0] as [{ where: object }]
      )[0].where;
      expect(where).toEqual({ user_id: 7 });
    });

    it("establishment accounts see their listings' bookings", async () => {
      const { prisma, service } = setup();
      await service.list(owner, { page: 1, limit: 10, status: 'pending' });
      const where = (
        prisma.booking.findMany.mock.calls[0] as [{ where: object }]
      )[0].where;
      expect(where).toEqual({
        establishment: { owner_user_id: 5 },
        status: 'pending',
      });
    });

    it("403 when an establishment filters by someone else's listing", async () => {
      const { prisma, service } = setup();
      prisma.establishment.findUnique.mockResolvedValue({ owner_user_id: 42 });
      await expect(
        service.list(owner, { page: 1, limit: 10, establishment_id: 12 }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('findOne', () => {
    it('404 when missing, 403 for a non-participant', async () => {
      const { prisma, service } = setup();
      prisma.booking.findUnique.mockResolvedValueOnce(null);
      await expect(service.findOne(15, client)).rejects.toThrow(
        NotFoundException,
      );
      prisma.booking.findUnique.mockResolvedValueOnce(
        participantRow('pending'),
      );
      await expect(service.findOne(15, stranger)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('both participants can read it', async () => {
      const { prisma, service } = setup();
      prisma.booking.findUnique.mockImplementation(
        (args: { include?: unknown }) =>
          Promise.resolve(
            args.include ? bookingRow() : participantRow('pending'),
          ),
      );
      await expect(service.findOne(15, client)).resolves.toMatchObject({
        booking_id: 15,
      });
      await expect(service.findOne(15, owner)).resolves.toMatchObject({
        booking_id: 15,
      });
    });
  });

  describe('updateStatus', () => {
    function withBooking(status: string, date = today) {
      const ctx = setup();
      ctx.prisma.booking.findUnique.mockImplementation(
        (args: { include?: unknown }) =>
          Promise.resolve(
            args.include
              ? bookingRow({ status })
              : participantRow(status, date),
          ),
      );
      return ctx;
    }

    it('403 for a non-participant', async () => {
      const { service } = withBooking('pending');
      await expect(
        service.updateStatus(15, stranger, { status: 'cancelled' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('403 when the client tries to confirm (V31)', async () => {
      const { prisma, service } = withBooking('pending');
      await expect(
        service.updateStatus(15, client, { status: 'confirmed' }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.booking.updateMany).not.toHaveBeenCalled();
    });

    it('409 when confirming a cancelled booking (V30)', async () => {
      const { service } = withBooking('cancelled');
      await expect(
        service.updateStatus(15, owner, { status: 'confirmed' }),
      ).rejects.toThrow(
        new ConflictException('Cannot change a cancelled booking to confirmed'),
      );
    });

    it('409 when completing before the booking date', async () => {
      const { service } = withBooking('confirmed', addDays(today, 1));
      await expect(
        service.updateStatus(15, owner, { status: 'completed' }),
      ).rejects.toThrow(ConflictException);
    });

    it('owner confirms with a guarded updateMany', async () => {
      const { prisma, service } = withBooking('pending');
      await service.updateStatus(15, owner, { status: 'confirmed' });
      expect(prisma.booking.updateMany).toHaveBeenCalledWith({
        where: { booking_id: 15, status: 'pending' },
        data: { status: 'confirmed' },
      });
      expect(prisma.savedPlace.upsert).not.toHaveBeenCalled();
    });

    it('409 when someone changed the booking first (count 0)', async () => {
      const { prisma, service } = withBooking('pending');
      prisma.booking.updateMany.mockResolvedValue({ count: 0 });
      await expect(
        service.updateStatus(15, client, { status: 'cancelled' }),
      ).rejects.toThrow(ConflictException);
    });

    it("completing marks the client's saved place visited, in one transaction", async () => {
      const { prisma, service } = withBooking('confirmed');
      await service.updateStatus(15, owner, { status: 'completed' });
      expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function));
      const key = { user_id: 7, establishment_id: 12 };
      const upsert = (
        prisma.savedPlace.upsert.mock.calls[0] as [
          { where: object; create: { visited_at: Date }; update: object },
        ]
      )[0];
      expect(upsert.where).toEqual({ user_id_establishment_id: key });
      expect(upsert.create.visited_at).toBeInstanceOf(Date);
      expect(upsert.update).toEqual({}); // never overwrite an earlier visit
      expect(prisma.savedPlace.updateMany).toHaveBeenCalledWith({
        where: { ...key, visited_at: null },
        data: { visited_at: expect.any(Date) as Date },
      });
    });

    it('does not touch saved places when completion loses a race', async () => {
      const { prisma, service } = withBooking('confirmed');
      prisma.booking.updateMany.mockResolvedValue({ count: 0 });
      await expect(
        service.updateStatus(15, owner, { status: 'completed' }),
      ).rejects.toThrow(ConflictException);
      expect(prisma.savedPlace.upsert).not.toHaveBeenCalled();
    });
  });
});
