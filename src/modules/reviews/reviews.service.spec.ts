import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { AssetUrlService } from '../../common/storage/asset-url.service';
import type { PrismaService } from '../prisma/prisma.service';
import {
  ALREADY_REVIEWED,
  DAILY_REVIEW_LIMIT,
  DUPLICATE_TEXT,
  EMPTY_UPDATE,
  NOT_AUTHOR,
  NOT_VISITED,
  PHOTO_LIMIT,
  ReviewsService,
} from './reviews.service';

// The unit Jest config cannot load the generated Prisma client, so stand in
// for PrismaService and isPrismaError (as in categories.service.spec.ts).
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../../common/utils/prisma-errors', () => ({
  isPrismaError: (e: unknown, code: string) =>
    (e as { code?: string } | null)?.code === code,
}));

const author: AuthUser = {
  user_id: 7,
  email: 'a.client@example.com',
  role: 'client',
  is_admin: false,
};
const other: AuthUser = { ...author, user_id: 8, email: 'a.other@example.com' };
const admin: AuthUser = { ...other, user_id: 1, is_admin: true };

const reviewRow = (over: Record<string, unknown> = {}) => ({
  review_id: 31,
  user_id: 7,
  establishment_id: 12,
  rating: 4,
  review_title: 'Good coffee, slow service',
  review_text: 'The iced latte was great but we waited twenty minutes.',
  created_at: new Date('2026-11-20T05:00:00.000Z'),
  user: { user_id: 7, full_name: 'Sample Client', profile_photo: null },
  photos: [
    {
      photo_id: 4,
      review_id: 31,
      photo_url: '/uploads/reviews/9a2e.webp',
      uploaded_at: new Date('2026-11-20T05:01:00.000Z'),
    },
  ],
  ...over,
});

const dto = {
  rating: 4,
  review_title: 'Good coffee, slow service',
  review_text: 'The iced latte was great but we waited twenty minutes.',
};

function setup() {
  const prisma = {
    establishment: {
      findUnique: jest.fn().mockResolvedValue({ establishment_id: 12 }),
    },
    savedPlace: { findUnique: jest.fn() },
    review: {
      findUnique: jest.fn(),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    reviewPhoto: {
      count: jest.fn().mockResolvedValue(0),
      findUnique: jest.fn(),
      delete: jest.fn(),
    },
    booking: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const storage = {
    save: jest.fn(),
    remove: jest.fn().mockResolvedValue(undefined),
  };
  const assets = new AssetUrlService({
    get: () => 'http://localhost:3001',
  } as unknown as ConfigService);
  const service = new ReviewsService(
    prisma as unknown as PrismaService,
    storage,
    assets,
  );
  return { service, prisma, storage };
}

describe('ReviewsService.create (R4–R7)', () => {
  it('R4: 403 when the place is not marked visited', async () => {
    const { service, prisma } = setup();
    prisma.savedPlace.findUnique.mockResolvedValue({ visited_at: null });
    prisma.review.findUnique.mockResolvedValue(null);
    await expect(service.create(12, author, dto)).rejects.toThrow(
      new ForbiddenException(NOT_VISITED),
    );
    expect(prisma.review.create).not.toHaveBeenCalled();
  });

  it('404 when the establishment does not exist', async () => {
    const { service, prisma } = setup();
    prisma.establishment.findUnique.mockResolvedValue(null);
    await expect(service.create(99, author, dto)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('R5: 409 when already reviewed (and on a P2002 race)', async () => {
    const { service, prisma } = setup();
    prisma.savedPlace.findUnique.mockResolvedValue({ visited_at: new Date() });
    prisma.review.findUnique.mockResolvedValueOnce({ review_id: 31 });
    await expect(service.create(12, author, dto)).rejects.toThrow(
      new ConflictException(ALREADY_REVIEWED),
    );
    prisma.review.findUnique.mockResolvedValueOnce(null);
    prisma.review.create.mockRejectedValue(
      Object.assign(new Error('x'), { code: 'P2002' }),
    );
    await expect(service.create(12, author, dto)).rejects.toThrow(
      new ConflictException(ALREADY_REVIEWED),
    );
  });

  it('R6: 429 after 5 reviews in 24 hours', async () => {
    const { service, prisma } = setup();
    prisma.savedPlace.findUnique.mockResolvedValue({ visited_at: new Date() });
    prisma.review.findUnique.mockResolvedValue(null);
    prisma.review.count.mockResolvedValue(DAILY_REVIEW_LIMIT);
    await expect(service.create(12, author, dto)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
  });

  it('R7: 409 on text already used by this user (case-insensitive)', async () => {
    const { service, prisma } = setup();
    prisma.savedPlace.findUnique.mockResolvedValue({ visited_at: new Date() });
    prisma.review.findUnique.mockResolvedValue(null);
    prisma.review.findFirst.mockResolvedValue({ review_id: 2 });
    await expect(service.create(12, author, dto)).rejects.toThrow(
      new ConflictException(DUPLICATE_TEXT),
    );
    expect(prisma.review.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          user_id: 7,
          review_text: { equals: dto.review_text, mode: 'insensitive' },
        },
      }),
    );
  });

  it('creates with author from the token; labels, badge and absolute URLs', async () => {
    const { service, prisma } = setup();
    prisma.savedPlace.findUnique.mockResolvedValue({ visited_at: new Date() });
    prisma.review.findUnique.mockResolvedValue(null);
    prisma.review.create.mockResolvedValue(reviewRow());
    prisma.booking.findMany.mockResolvedValue([
      { user_id: 7, establishment_id: 12 },
    ]);
    const review = await service.create(12, author, dto);
    expect(prisma.review.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { user_id: 7, establishment_id: 12, ...dto },
      }),
    );
    expect(review).toMatchObject({
      rating_label: 'Very good',
      rating_group: 'good',
      is_verified_visit: true,
      author: { user_id: 7, full_name: 'Sample Client', profile_photo: null },
      photos: [
        { photo_url: 'http://localhost:3001/uploads/reviews/9a2e.webp' },
      ],
    });
    expect(review.author).not.toHaveProperty('email');
  });
});

describe('ReviewsService ownership', () => {
  it('update: 404 missing, 403 not the author, 400 empty body', async () => {
    const { service, prisma } = setup();
    prisma.review.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.update(31, author, { rating: 3 }),
    ).rejects.toBeInstanceOf(NotFoundException);
    prisma.review.findUnique.mockResolvedValueOnce({ user_id: 7 });
    await expect(service.update(31, other, { rating: 3 })).rejects.toThrow(
      new ForbiddenException(NOT_AUTHOR),
    );
    await expect(service.update(31, author, {})).rejects.toThrow(
      new BadRequestException(EMPTY_UPDATE),
    );
    expect(prisma.review.update).not.toHaveBeenCalled();
  });

  it('update: R7 ignores the review itself', async () => {
    const { service, prisma } = setup();
    prisma.review.findUnique.mockResolvedValue({ user_id: 7 });
    prisma.review.update.mockResolvedValue(reviewRow());
    await service.update(31, author, { review_text: dto.review_text });
    expect(prisma.review.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          user_id: 7,
          review_text: { equals: dto.review_text, mode: 'insensitive' },
          review_id: { not: 31 },
        },
      }),
    );
  });

  it('remove: other user 403; admin 204 and stored photos removed', async () => {
    const { service, prisma, storage } = setup();
    const found = {
      user_id: 7,
      photos: [{ photo_url: '/uploads/reviews/a.png' }],
    };
    prisma.review.findUnique.mockResolvedValue(found);
    await expect(service.remove(31, other)).rejects.toThrow(
      new ForbiddenException(NOT_AUTHOR),
    );
    expect(prisma.review.delete).not.toHaveBeenCalled();
    prisma.review.delete.mockResolvedValue({});
    await expect(service.remove(31, admin)).resolves.toBeUndefined();
    expect(storage.remove).toHaveBeenCalledWith('/uploads/reviews/a.png');
  });

  it('addPhotos: 400 when the review would pass 5 photos', async () => {
    const { service, prisma, storage } = setup();
    prisma.review.findUnique.mockResolvedValue({ user_id: 7 });
    prisma.reviewPhoto.count.mockResolvedValue(5);
    const file = {} as Express.Multer.File;
    await expect(service.addPhotos(31, author, [file])).rejects.toThrow(
      new BadRequestException(PHOTO_LIMIT),
    );
    expect(storage.save).not.toHaveBeenCalled();
  });

  it('removePhoto: 404 when the photo belongs to another review', async () => {
    const { service, prisma } = setup();
    prisma.review.findUnique.mockResolvedValue({ user_id: 7 });
    prisma.reviewPhoto.findUnique.mockResolvedValue({
      review_id: 99,
      photo_url: '/uploads/reviews/x.png',
    });
    await expect(service.removePhoto(31, 4, author)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.reviewPhoto.delete).not.toHaveBeenCalled();
  });
});
