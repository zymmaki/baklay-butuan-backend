import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Trim } from '../../../common/decorators/trim.decorator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export const ESTABLISHMENT_SORTS = ['newest', 'name', 'rating'] as const;
export type EstablishmentSort = (typeof ESTABLISHMENT_SORTS)[number];
export const SORT_ORDERS = ['asc', 'desc'] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

/** GET /establishments (SKILL.md sections 6.4 and 8). */
export class EstablishmentQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Case-insensitive match on name, address and description',
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ minimum: 1, description: 'Classification filter' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  category_id?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 5, example: 4 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(1)
  @Max(5)
  min_rating?: number;

  @ApiPropertyOptional({ enum: ESTABLISHMENT_SORTS, default: 'newest' })
  @IsOptional()
  @IsIn(ESTABLISHMENT_SORTS)
  sort?: EstablishmentSort;

  @ApiPropertyOptional({
    enum: SORT_ORDERS,
    description: 'Default asc for name, desc otherwise',
  })
  @IsOptional()
  @IsIn(SORT_ORDERS)
  order?: SortOrder;
}
