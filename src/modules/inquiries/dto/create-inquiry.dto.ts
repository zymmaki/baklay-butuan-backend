import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { Trim } from '../../../common/decorators/trim.decorator';

/** POST /establishments/:id/inquiries: the thread and its first message (SKILL.md section 6.4). */
export class CreateInquiryDto {
  @ApiProperty({
    example: 'Do you accept walk-ins?',
    minLength: 3,
    maxLength: 150,
  })
  @Trim()
  @IsString()
  @Length(3, 150)
  subject!: string;

  @ApiProperty({
    example: 'Hi! Can we walk in on a Saturday evening for four people?',
    minLength: 1,
    maxLength: 2000,
  })
  @Trim()
  @IsString()
  @Length(1, 2000)
  message_text!: string;
}
