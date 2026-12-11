import { objectPathFromPublicUrl } from './supabase-storage.service';

describe('objectPathFromPublicUrl', () => {
  const base = 'https://abc.supabase.co/storage/v1/object/public';

  it('extracts the object path of this bucket', () => {
    expect(
      objectPathFromPublicUrl(
        `${base}/baklay-images/reviews/9a2e.webp`,
        'baklay-images',
      ),
    ).toBe('reviews/9a2e.webp');
  });

  it('decodes the path and drops a query string', () => {
    expect(
      objectPathFromPublicUrl(
        `${base}/baklay-images/profiles/a%20b.png?t=1`,
        'baklay-images',
      ),
    ).toBe('profiles/a b.png');
  });

  it('returns null for local paths and other buckets', () => {
    expect(
      objectPathFromPublicUrl('/uploads/reviews/x.png', 'baklay-images'),
    ).toBeNull();
    expect(
      objectPathFromPublicUrl(`${base}/other/reviews/x.png`, 'baklay-images'),
    ).toBeNull();
  });
});
