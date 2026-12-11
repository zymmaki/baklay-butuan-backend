import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export const BOOKING_TARGET_STATUSES = [
  'confirmed',
  'declined',
  'cancelled',
  'completed',
] as const;
export type BookingTargetStatus = (typeof BOOKING_TARGET_STATUSES)[number];

/** PATCH /bookings/:id/status. Who may make which change: SKILL.md section 7.5. */
export class UpdateBookingStatusDto {
  @ApiProperty({ enum: BOOKING_TARGET_STATUSES, example: 'confirmed' })
  @IsIn(BOOKING_TARGET_STATUSES)
  status!: BookingTargetStatus;
}
