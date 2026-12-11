import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Min } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { BookingStatus } from '../../../generated/prisma/enums';

/** GET /bookings: `?page=&limit=&status=&establishment_id=` (SKILL.md section 6.4). */
export class BookingQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: Object.values(BookingStatus) })
  @IsOptional()
  @IsEnum(BookingStatus)
  status?: BookingStatus;

  @ApiPropertyOptional({
    minimum: 1,
    description:
      'Filter by listing. Establishment accounts may only pass their own (403).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  establishment_id?: number;
}
