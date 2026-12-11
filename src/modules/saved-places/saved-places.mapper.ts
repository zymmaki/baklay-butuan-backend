import { ApiProperty } from '@nestjs/swagger';
import type { AssetUrlService } from '../../common/storage/asset-url.service';
import type { Prisma } from '../../generated/prisma/client';
import {
  EstablishmentSummary,
  establishmentSummarySelect,
  toEstablishmentSummary,
} from '../establishments/establishments.mapper';

// ---- Response shape (SKILL.md section 6.5) ---------------------------------

export class SavedPlace {
  @ApiProperty({ example: 9 })
  saved_place_id!: number;

  @ApiProperty({ example: 12 })
  establishment_id!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  saved_at!: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'null = still "to visit"',
  })
  visited_at!: Date | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: null,
    description:
      'The client\'s review of this place (derived). Show "How was it?" when visited_at is set and this is null.',
  })
  review_id!: number | null;

  @ApiProperty({ type: () => EstablishmentSummary })
  establishment!: EstablishmentSummary;
}

// ---- Prisma include + mapper -----------------------------------------------

export const savedPlaceInclude = {
  establishment: { select: establishmentSummarySelect },
} satisfies Prisma.SavedPlaceInclude;

export type SavedPlaceRow = Prisma.SavedPlaceGetPayload<{
  include: typeof savedPlaceInclude;
}>;

/** `review_id` is looked up by the service (reviews by the same user and establishment). */
export function toSavedPlace(
  row: SavedPlaceRow,
  review_id: number | null,
  assets: AssetUrlService,
): SavedPlace {
  return {
    saved_place_id: row.saved_place_id,
    establishment_id: row.establishment_id,
    saved_at: row.saved_at,
    visited_at: row.visited_at,
    review_id,
    establishment: toEstablishmentSummary(row.establishment, assets),
  };
}
