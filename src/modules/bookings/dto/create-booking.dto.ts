import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Trim } from '../../../common/decorators/trim.decorator';
import { DATE_YYYYMMDD, TIME_HHMM } from '../../../common/utils/date.util';

/**
 * POST /bookings (SKILL.md section 6.4). The calendar rules (real date,
 * today to today + 180 days, end_date within 30 days) are checked by the
 * service, which knows today's Manila date.
 */
export class CreateBookingDto {
  @ApiProperty({ example: 12, minimum: 1 })
  @IsInt()
  @Min(1)
  establishment_id!: number;

  @ApiProperty({
    example: '2026-12-20',
    description: 'Asia/Manila date, YYYY-MM-DD; today to today + 180 days',
  })
  @Trim()
  @IsString()
  @Matches(DATE_YYYYMMDD, { message: 'booking_date must be YYYY-MM-DD' })
  booking_date!: string;

  @ApiPropertyOptional({
    example: '18:30',
    description: 'Asia/Manila time, 24-hour HH:mm',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @Matches(TIME_HHMM, { message: 'booking_time must be HH:mm (00:00-23:59)' })
  booking_time?: string;

  @ApiPropertyOptional({
    example: '2026-12-22',
    description:
      'Multi-day stays: YYYY-MM-DD, from booking_date to booking_date + 30 days',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @Matches(DATE_YYYYMMDD, { message: 'end_date must be YYYY-MM-DD' })
  end_date?: string;

  @ApiProperty({ example: 4, minimum: 1, maximum: 50 })
  @IsInt()
  @Min(1)
  @Max(50)
  party_size!: number;

  @ApiPropertyOptional({ example: 'Window table if possible', maxLength: 500 })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  special_request?: string;
}
