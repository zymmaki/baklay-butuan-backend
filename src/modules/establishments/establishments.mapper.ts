import { ApiProperty } from '@nestjs/swagger';
import type { AssetUrlService } from '../../common/storage/asset-url.service';
import type { Prisma } from '../../generated/prisma/client';

// ---- Response shapes (SKILL.md section 6.5) --------------------------------

export class CategoryRef {
  @ApiProperty({ example: 3 })
  category_id!: number;

  @ApiProperty({ example: 'Cafes' })
  category_name!: string;
}

/** Embedded in SavedPlace, Booking and Inquiry responses. */
export class EstablishmentSummary {
  @ApiProperty({ example: 12 })
  establishment_id!: number;

  @ApiProperty({ example: 'Sample Cafe' })
  establishment_name!: string;

  @ApiProperty({ example: 'Sample address, Butuan City' })
  address!: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  cover_photo!: string | null;

  @ApiProperty({ type: () => CategoryRef })
  category!: CategoryRef;
}

// ---- Prisma select + mapper ------------------------------------------------

/**
 * Select exactly what toEstablishmentSummary needs, e.g.
 *   include: { establishment: { select: establishmentSummarySelect } }
 */
export const establishmentSummarySelect = {
  establishment_id: true,
  establishment_name: true,
  address: true,
  cover_photo: true,
  category: { select: { category_id: true, category_name: true } },
} satisfies Prisma.EstablishmentSelect;

export type EstablishmentSummaryRow = Prisma.EstablishmentGetPayload<{
  select: typeof establishmentSummarySelect;
}>;

export function toEstablishmentSummary(
  row: EstablishmentSummaryRow,
  assets: AssetUrlService,
): EstablishmentSummary {
  return {
    establishment_id: row.establishment_id,
    establishment_name: row.establishment_name,
    address: row.address,
    cover_photo: assets.toPublic(row.cover_photo),
    category: {
      category_id: row.category.category_id,
      category_name: row.category.category_name,
    },
  };
}

// ---- Directory responses (step 7) ------------------------------------------

export class EstablishmentListItem {
  @ApiProperty({ example: 12 })
  establishment_id!: number;

  @ApiProperty({ example: 'Sample Cafe' })
  establishment_name!: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  description!: string | null;

  @ApiProperty({ example: 'Sample address, Butuan City' })
  address!: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  contact_number!: string | null;

  @ApiProperty({ type: String, nullable: true, example: null })
  opening_hours!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'http://localhost:3001/uploads/establishments/3f1c.jpg',
  })
  cover_photo!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ type: () => CategoryRef })
  category!: CategoryRef;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 4.3,
    description: 'Derived: average rating, 1 decimal; null with no reviews',
  })
  average_rating!: number | null;

  @ApiProperty({ example: 18, description: 'Derived: number of reviews' })
  review_count!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: null,
    description: "Derived: the token client's saved place, null otherwise",
  })
  saved_place_id!: number | null;
}

export class EstablishmentDetail extends EstablishmentListItem {
  @ApiProperty({ example: 5 })
  owner_user_id!: number;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
    description: 'Derived: when the token client visited, null otherwise',
  })
  visited_at!: Date | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: null,
    description: "Derived: the token client's review of this place",
  })
  my_review_id!: number | null;
}

/** Every column toEstablishmentListItem / toEstablishmentDetail needs. */
export const establishmentSelect = {
  establishment_id: true,
  owner_user_id: true,
  establishment_name: true,
  description: true,
  address: true,
  contact_number: true,
  opening_hours: true,
  cover_photo: true,
  created_at: true,
  category: { select: { category_id: true, category_name: true } },
} satisfies Prisma.EstablishmentSelect;

export type EstablishmentRow = Prisma.EstablishmentGetPayload<{
  select: typeof establishmentSelect;
}>;

export interface RatingStats {
  average_rating: number | null;
  review_count: number;
}

/** Rounds the average to 1 decimal; no reviews → null and 0. Never stored. */
export function toRatingStats(
  avg: number | null | undefined,
  count: number | null | undefined,
): RatingStats {
  if (!count || avg == null) return { average_rating: null, review_count: 0 };
  return { average_rating: Math.round(avg * 10) / 10, review_count: count };
}

export function toEstablishmentListItem(
  row: EstablishmentRow,
  stats: RatingStats,
  saved_place_id: number | null,
  assets: AssetUrlService,
): EstablishmentListItem {
  return {
    establishment_id: row.establishment_id,
    establishment_name: row.establishment_name,
    description: row.description,
    address: row.address,
    contact_number: row.contact_number,
    opening_hours: row.opening_hours,
    cover_photo: assets.toPublic(row.cover_photo),
    created_at: row.created_at,
    category: {
      category_id: row.category.category_id,
      category_name: row.category.category_name,
    },
    average_rating: stats.average_rating,
    review_count: stats.review_count,
    saved_place_id,
  };
}

export interface PersonalFields {
  saved_place_id: number | null;
  visited_at: Date | null;
  my_review_id: number | null;
}

export function toEstablishmentDetail(
  row: EstablishmentRow,
  stats: RatingStats,
  personal: PersonalFields,
  assets: AssetUrlService,
): EstablishmentDetail {
  return {
    ...toEstablishmentListItem(row, stats, personal.saved_place_id, assets),
    owner_user_id: row.owner_user_id,
    visited_at: personal.visited_at,
    my_review_id: personal.my_review_id,
  };
}
