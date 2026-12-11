import { ConfigService } from '@nestjs/config';
import { AssetUrlService } from '../../common/storage/asset-url.service';
import {
  EstablishmentRow,
  EstablishmentSummaryRow,
  toEstablishmentDetail,
  toEstablishmentListItem,
  toEstablishmentSummary,
  toRatingStats,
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

describe('toRatingStats', () => {
  it('no reviews → null average and 0 count', () => {
    expect(toRatingStats(null, 0)).toStrictEqual({
      average_rating: null,
      review_count: 0,
    });
    expect(toRatingStats(undefined, undefined)).toStrictEqual({
      average_rating: null,
      review_count: 0,
    });
  });

  it('rounds the average to 1 decimal', () => {
    expect(toRatingStats(4.26, 18)).toStrictEqual({
      average_rating: 4.3,
      review_count: 18,
    });
    expect(toRatingStats(5, 1).average_rating).toBe(5);
  });
});

describe('toEstablishmentListItem / toEstablishmentDetail', () => {
  const assets = new AssetUrlService(
    new ConfigService({ PUBLIC_BASE_URL: 'http://localhost:3001' }),
  );
  const created_at = new Date('2026-10-20T08:00:00.000Z');
  const row: EstablishmentRow = {
    establishment_id: 12,
    owner_user_id: 5,
    establishment_name: 'Sample Cafe',
    description: null,
    address: 'Sample address, Butuan City',
    contact_number: null,
    opening_hours: null,
    cover_photo: '/uploads/establishments/3f1c.jpg',
    created_at,
    category: { category_id: 3, category_name: 'Cafes' },
  };
  const stats = { average_rating: 4.3, review_count: 18 };

  it('list item has the section 6.5 shape and no owner_user_id', () => {
    expect(toEstablishmentListItem(row, stats, null, assets)).toStrictEqual({
      establishment_id: 12,
      establishment_name: 'Sample Cafe',
      description: null,
      address: 'Sample address, Butuan City',
      contact_number: null,
      opening_hours: null,
      cover_photo: 'http://localhost:3001/uploads/establishments/3f1c.jpg',
      created_at,
      category: { category_id: 3, category_name: 'Cafes' },
      average_rating: 4.3,
      review_count: 18,
      saved_place_id: null,
    });
  });

  it('detail adds owner_user_id, visited_at and my_review_id', () => {
    const visited_at = new Date('2026-11-18T09:30:00.000Z');
    const detail = toEstablishmentDetail(
      row,
      stats,
      { saved_place_id: 9, visited_at, my_review_id: 31 },
      assets,
    );
    expect(detail).toMatchObject({
      saved_place_id: 9,
      owner_user_id: 5,
      visited_at,
      my_review_id: 31,
    });
    expect(Object.keys(detail)).toHaveLength(15);
  });
});
