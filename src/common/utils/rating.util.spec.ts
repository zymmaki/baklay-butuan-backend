import { toRatingLabel } from './rating.util';

describe('toRatingLabel', () => {
  it.each([
    [1, 'Very poor', 'bad'],
    [2, 'Poor', 'bad'],
    [3, 'Good', 'good'],
    [4, 'Very good', 'good'],
    [5, 'Excellent', 'good'],
  ])('%i → %s (%s)', (rating, rating_label, rating_group) => {
    expect(toRatingLabel(rating)).toStrictEqual({ rating_label, rating_group });
  });

  it.each([0, 6, 4.5])('rejects %p', (rating) => {
    expect(() => toRatingLabel(rating)).toThrow(RangeError);
  });
});
