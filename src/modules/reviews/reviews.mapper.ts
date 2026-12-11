import { ApiProperty } from '@nestjs/swagger';
import type { AssetUrlService } from '../../common/storage/asset-url.service';
import {
  RATING_LABELS,
  type RatingGroup,
  toRatingLabel,
} from '../../common/utils/rating.util';
import type { Prisma } from '../../generated/prisma/client';
import {
  PublicAuthor,
  publicAuthorSelect,
  toPublicAuthor,
} from '../users/users.mapper';

// ---- Response shapes (SKILL.md section 6.5) --------------------------------

export class ReviewPhoto {
  @ApiProperty({ example: 4 })
  photo_id!: number;

  @ApiProperty({ example: 31 })
  review_id!: number;

  @ApiProperty({
    example: 'http://localhost:3001/uploads/reviews/9a2e.webp',
  })
  photo_url!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  uploaded_at!: Date;
}

export class Review {
  @ApiProperty({ example: 31 })
  review_id!: number;

  @ApiProperty({ example: 7 })
  user_id!: number;

  @ApiProperty({ example: 12 })
  establishment_id!: number;

  @ApiProperty({ minimum: 1, maximum: 5, example: 4 })
  rating!: number;

  @ApiProperty({
    enum: RATING_LABELS,
    example: 'Very good',
    description: 'Derived from rating',
  })
  rating_label!: string;

  @ApiProperty({
    enum: ['good', 'bad'],
    example: 'good',
    description: 'Derived: 1–2 bad, 3–5 good',
  })
  rating_group!: RatingGroup;

  @ApiProperty({ example: 'Good coffee, slow service' })
  review_title!: string;

  @ApiProperty({
    example: 'The iced latte was great but we waited twenty minutes for it.',
  })
  review_text!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  @ApiProperty({
    example: true,
    description:
      'Derived: the author has a completed booking at this establishment',
  })
  is_verified_visit!: boolean;

  @ApiProperty({ type: () => PublicAuthor })
  author!: PublicAuthor;

  @ApiProperty({ type: () => ReviewPhoto, isArray: true })
  photos!: ReviewPhoto[];
}

// ---- Prisma include + mappers ----------------------------------------------

/** `include` for every review query that is mapped with toReview(). */
export const reviewInclude = {
  user: { select: publicAuthorSelect },
  photos: { orderBy: { photo_id: 'asc' } },
} satisfies Prisma.ReviewInclude;

export type ReviewRow = Prisma.ReviewGetPayload<{
  include: typeof reviewInclude;
}>;

export type ReviewPhotoRow = ReviewRow['photos'][number];

export function toReviewPhoto(
  row: ReviewPhotoRow,
  assets: AssetUrlService,
): ReviewPhoto {
  return {
    photo_id: row.photo_id,
    review_id: row.review_id,
    // photo_url is NOT NULL, so toPublic never returns null here.
    photo_url: assets.toPublic(row.photo_url) ?? row.photo_url,
    uploaded_at: row.uploaded_at,
  };
}

/** `is_verified_visit` is derived by the caller (a completed booking exists). */
export function toReview(
  row: ReviewRow,
  is_verified_visit: boolean,
  assets: AssetUrlService,
): Review {
  return {
    review_id: row.review_id,
    user_id: row.user_id,
    establishment_id: row.establishment_id,
    rating: row.rating,
    ...toRatingLabel(row.rating),
    review_title: row.review_title,
    review_text: row.review_text,
    created_at: row.created_at,
    is_verified_visit,
    author: toPublicAuthor(row.user, assets),
    photos: row.photos.map((p) => toReviewPhoto(p, assets)),
  };
}
