/**
 * Rating scale labels (SKILL.md section 4.1). Derived in code, never stored.
 *
 * | rating | rating_label | rating_group |
 * |   1    | Very poor    | bad          |
 * |   2    | Poor         | bad          |
 * |   3    | Good         | good         |
 * |   4    | Very good    | good         |
 * |   5    | Excellent    | good         |
 */
export type RatingGroup = 'good' | 'bad';

export interface RatingLabel {
  rating_label: string;
  rating_group: RatingGroup;
}

const LABELS: Record<number, string> = {
  1: 'Very poor',
  2: 'Poor',
  3: 'Good',
  4: 'Very good',
  5: 'Excellent',
};

export const RATING_LABELS = Object.values(LABELS);

/** Throws on a value outside 1–5: the DTO and the DB CHECK make that impossible. */
export function toRatingLabel(rating: number): RatingLabel {
  const rating_label = LABELS[rating];
  if (!rating_label) throw new RangeError(`rating ${rating} is not 1 to 5`);
  return { rating_label, rating_group: rating >= 3 ? 'good' : 'bad' };
}
