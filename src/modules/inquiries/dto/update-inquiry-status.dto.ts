import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { InquiryStatus } from '../../../generated/prisma/enums';

/** PATCH /inquiries/:id/status: either participant may close or reopen (SKILL.md section 7.6). */
export class UpdateInquiryStatusDto {
  @ApiProperty({
    enum: Object.values(InquiryStatus),
    example: InquiryStatus.closed,
  })
  @IsIn(Object.values(InquiryStatus))
  status!: InquiryStatus;
}
