import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/** GET /inquiries/:id/messages: `?after_message_id=&limit=` for polling (SKILL.md section 6.4). */
export class MessageQueryDto {
  @ApiPropertyOptional({
    minimum: 0,
    default: 0,
    description:
      'Return only messages with a larger message_id (the last one you have)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  after_message_id: number = 0;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 50;
}
