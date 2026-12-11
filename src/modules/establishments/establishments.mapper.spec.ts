import { ConfigService } from '@nestjs/config';
import { AssetUrlService } from '../../common/storage/asset-url.service';
import {
  EstablishmentSummaryRow,
  toEstablishmentSummary,
} from './establishments.mapper';

describe('toEstablishmentSummary', () => {
  const assets = new AssetUrlService(
    new ConfigService({ PUBLIC_BASE_URL: 'http://localhost:3001' }),
  );

  const row: EstablishmentSummaryRow = {
    establishment_id: 12,
    establishment_name: 'Sample Cafe',
    address: 'Sample address, Butuan City',
    cover_photo: '/uploads/establishments/3f1c.jpg',
    category: { category_id: 3, category_name: 'Cafes' },
  };

  it('returns the EstablishmentSummary shape with an absolute cover_photo', () => {
    expect(toEstablishmentSummary(row, assets)).toStrictEqual({
      establishment_id: 12,
      establishment_name: 'Sample Cafe',
      address: 'Sample address, Butuan City',
      cover_photo: 'http://localhost:3001/uploads/establishments/3f1c.jpg',
      category: { category_id: 3, category_name: 'Cafes' },
    });
  });

  it('keeps a Supabase URL and a null cover_photo as they are', () => {
    const url =
      'https://abc.supabase.co/storage/v1/object/public/baklay-images/establishments/x.webp';
    expect(
      toEstablishmentSummary({ ...row, cover_photo: url }, assets).cover_photo,
    ).toBe(url);
    expect(
      toEstablishmentSummary({ ...row, cover_photo: null }, assets).cover_photo,
    ).toBeNull();
  });

  it('never leaks fields outside the summary', () => {
    const withExtra = { ...row, owner_user_id: 5, description: 'x' };
    expect(
      Object.keys(toEstablishmentSummary(withExtra, assets)).sort(),
    ).toEqual([
      'address',
      'category',
      'cover_photo',
      'establishment_id',
      'establishment_name',
    ]);
  });
});
