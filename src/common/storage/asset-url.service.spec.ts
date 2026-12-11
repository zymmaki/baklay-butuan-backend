import { ConfigService } from '@nestjs/config';
import { AssetUrlService } from './asset-url.service';

const make = (PUBLIC_BASE_URL?: string) =>
  new AssetUrlService(new ConfigService({ PUBLIC_BASE_URL }));

describe('AssetUrlService.toPublic', () => {
  const assets = make('http://localhost:3001');

  it('passes http and https URLs through unchanged', () => {
    const supabase =
      'https://abc.supabase.co/storage/v1/object/public/baklay-images/reviews/x.webp';
    expect(assets.toPublic(supabase)).toBe(supabase);
    expect(assets.toPublic('http://example.com/a.png')).toBe(
      'http://example.com/a.png',
    );
  });

  it('prefixes relative paths with PUBLIC_BASE_URL', () => {
    expect(assets.toPublic('/uploads/establishments/3f1c.jpg')).toBe(
      'http://localhost:3001/uploads/establishments/3f1c.jpg',
    );
  });

  it('handles a trailing slash on the base and a missing leading slash', () => {
    expect(
      make('http://localhost:3001/').toPublic('uploads/profiles/a.png'),
    ).toBe('http://localhost:3001/uploads/profiles/a.png');
  });

  it('returns null for empty values', () => {
    expect(assets.toPublic(null)).toBeNull();
    expect(assets.toPublic(undefined)).toBeNull();
    expect(assets.toPublic('')).toBeNull();
  });
});
