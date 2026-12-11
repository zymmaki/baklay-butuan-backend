import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { Trim } from '../../../common/decorators/trim.decorator';

/** POST /inquiries/:id/messages (SKILL.md section 6.4). */
export class CreateMessageDto {
  @ApiProperty({ example: 'Yes, until 8 PM.', minLength: 1, maxLength: 2000 })
  @Trim()
  @IsString()
  @Length(1, 2000)
  message_text!: string;
}
