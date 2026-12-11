import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export const SAVED_PLACE_STATUSES = ['all', 'to_visit', 'visited'] as const;
export type SavedPlaceStatus = (typeof SAVED_PLACE_STATUSES)[number];

/** GET /saved-places: `?page=&limit=&status=` (SKILL.md section 6.4). */
export class SavedPlaceQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: SAVED_PLACE_STATUSES, default: 'all' })
  @IsOptional()
  @IsIn(SAVED_PLACE_STATUSES)
  status: SavedPlaceStatus = 'all';
}
