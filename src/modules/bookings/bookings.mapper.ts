import { ApiProperty } from '@nestjs/swagger';
import type { AssetUrlService } from '../../common/storage/asset-url.service';
import { fromDateOnly, fromTimeOnly } from '../../common/utils/date.util';
import type { Prisma } from '../../generated/prisma/client';
import { BookingStatus } from '../../generated/prisma/enums';
import {
  EstablishmentSummary,
  establishmentSummarySelect,
  toEstablishmentSummary,
} from '../establishments/establishments.mapper';
import {
  PublicAuthor,
  publicAuthorSelect,
  toPublicAuthor,
} from '../users/users.mapper';

// ---- Response shape (SKILL.md section 6.5) ---------------------------------

export class Booking {
  @ApiProperty({ example: 15 })
  booking_id!: number;

  @ApiProperty({ example: 7 })
  user_id!: number;

  @ApiProperty({ example: 12 })
  establishment_id!: number;

  @ApiProperty({ example: '2026-12-05', description: 'Asia/Manila date' })
  booking_date!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '18:30',
    description: 'Asia/Manila time, HH:mm',
  })
  booking_time!: string | null;

  @ApiProperty({ type: String, nullable: true, example: null })
  end_date!: string | null;

  @ApiProperty({ example: 4 })
  party_size!: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Window table if possible',
  })
  special_request!: string | null;

  @ApiProperty({
    enum: Object.values(BookingStatus),
    example: BookingStatus.pending,
  })
  status!: BookingStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ type: () => EstablishmentSummary })
  establishment!: EstablishmentSummary;

  @ApiProperty({ type: () => PublicAuthor })
  client!: PublicAuthor;
}

// ---- Prisma include + mapper -----------------------------------------------

export const bookingInclude = {
  establishment: { select: establishmentSummarySelect },
  user: { select: publicAuthorSelect },
} satisfies Prisma.BookingInclude;

export type BookingRow = Prisma.BookingGetPayload<{
  include: typeof bookingInclude;
}>;

export function toBooking(row: BookingRow, assets: AssetUrlService): Booking {
  return {
    booking_id: row.booking_id,
    user_id: row.user_id,
    establishment_id: row.establishment_id,
    booking_date: fromDateOnly(row.booking_date),
    booking_time: row.booking_time ? fromTimeOnly(row.booking_time) : null,
    end_date: row.end_date ? fromDateOnly(row.end_date) : null,
    party_size: row.party_size,
    special_request: row.special_request,
    status: row.status,
    created_at: row.created_at,
    establishment: toEstablishmentSummary(row.establishment, assets),
    client: toPublicAuthor(row.user, assets),
  };
}
