import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Min } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { InquiryStatus } from '../../../generated/prisma/enums';

/** GET /inquiries: `?page=&limit=&status=&establishment_id=` (SKILL.md section 6.4). */
export class InquiryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: Object.values(InquiryStatus) })
  @IsOptional()
  @IsIn(Object.values(InquiryStatus))
  status?: InquiryStatus;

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
