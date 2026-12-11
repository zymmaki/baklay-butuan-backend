import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { paginate, type Paginated } from '../../common/dto/paginated';
import type { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { AssetUrlService } from '../../common/storage/asset-url.service';
import {
  MAX_REVIEW_PHOTOS,
  verifyImage,
} from '../../common/storage/image-upload.options';
import { StorageService } from '../../common/storage/storage.service';
import { isPrismaError } from '../../common/utils/prisma-errors';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateReviewDto } from './dto/create-review.dto';
import type { ReviewQueryDto, ReviewSort } from './dto/review-query.dto';
import type { UpdateReviewDto } from './dto/update-review.dto';
import {
  type Review,
  type ReviewPhoto,
  reviewInclude,
  type ReviewRow,
  toReview,
  toReviewPhoto,
} from './reviews.mapper';

export const ESTABLISHMENT_NOT_FOUND = 'Establishment not found';
export const REVIEW_NOT_FOUND = 'Review not found';
export const PHOTO_NOT_FOUND = 'Photo not found';
export const NOT_AUTHOR = 'You can only change your own review';
export const NOT_VISITED = 'Mark this place as visited before reviewing it';
export const ALREADY_REVIEWED = 'You already reviewed this place';
export const DAILY_REVIEW_LIMIT = 5;
export const DAILY_CAP_REACHED = `You can post at most ${DAILY_REVIEW_LIMIT} reviews in 24 hours`;
export const DUPLICATE_TEXT =
  'You already posted this review text for another place';
export const EMPTY_UPDATE =
  'Send at least one of rating, review_title or review_text';
export const FILES_REQUIRED = 'files is required';
export const PHOTO_LIMIT = `A review can have at most ${MAX_REVIEW_PHOTOS} photos`;

const DAY_MS = 24 * 60 * 60 * 1000;

const ORDER_BY: Record<ReviewSort, Prisma.ReviewOrderByWithRelationInput[]> = {
  newest: [{ created_at: 'desc' }, { review_id: 'desc' }],
  highest: [{ rating: 'desc' }, { created_at: 'desc' }, { review_id: 'desc' }],
  lowest: [{ rating: 'asc' }, { created_at: 'desc' }, { review_id: 'desc' }],
};

/** Reviews, review validation R1–R9 and photos (SKILL.md section 7.3). */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly assets: AssetUrlService,
  ) {}

  // ---- Reads -----------------------------------------------------------------

  async findForEstablishment(
    establishment_id: number,
    q: ReviewQueryDto,
  ): Promise<Paginated<Review>> {
    await this.assertEstablishmentExists(establishment_id);
    return this.list({ establishment_id }, ORDER_BY[q.sort ?? 'newest'], q);
  }

  /** GET /users/me/reviews: the token client's reviews, newest first. */
  findMine(actor: AuthUser, q: PaginationQueryDto): Promise<Paginated<Review>> {
    return this.list({ user_id: actor.user_id }, ORDER_BY.newest, q);
  }

  async findOne(review_id: number): Promise<Review> {
    const row = await this.prisma.review.findUnique({
      where: { review_id },
      include: reviewInclude,
    });
    if (!row) throw new NotFoundException(REVIEW_NOT_FOUND);
    return (await this.toReviews([row]))[0];
  }

  // ---- Writes ----------------------------------------------------------------

  /**
   * Checks in the order of section 7.3: R1 (client role) is the guard and
   * R2/R3 the DTO; then the place exists (404), R4 visited (403), R5 one
   * review per place (409), R6 daily cap (429), R7 copy-paste text (409).
   */
  async create(
    establishment_id: number,
    actor: AuthUser,
    dto: CreateReviewDto,
  ): Promise<Review> {
    await this.assertEstablishmentExists(establishment_id);
    const key = { user_id: actor.user_id, establishment_id };

    const [saved, existing] = await Promise.all([
      this.prisma.savedPlace.findUnique({
        where: { user_id_establishment_id: key },
        select: { visited_at: true },
      }),
      this.prisma.review.findUnique({
        where: { user_id_establishment_id: key },
        select: { review_id: true },
      }),
    ]);
    if (!saved?.visited_at) throw new ForbiddenException(NOT_VISITED); // R4
    if (existing) throw new ConflictException(ALREADY_REVIEWED); // R5

    const recent = await this.prisma.review.count({
      where: {
        user_id: actor.user_id,
        created_at: { gte: new Date(Date.now() - DAY_MS) },
      },
    });
    if (recent >= DAILY_REVIEW_LIMIT) {
      throw new HttpException(DAILY_CAP_REACHED, HttpStatus.TOO_MANY_REQUESTS); // R6
    }
    await this.assertTextNotReused(actor.user_id, dto.review_text); // R7

    try {
      const row = await this.prisma.review.create({
        data: {
          ...key,
          rating: dto.rating,
          review_title: dto.review_title,
          review_text: dto.review_text,
        },
        include: reviewInclude,
      });
      return (await this.toReviews([row]))[0];
    } catch (e) {
      // R5 again: a second request for the same place won the race.
      if (isPrismaError(e, 'P2002')) {
        throw new ConflictException(ALREADY_REVIEWED);
      }
      if (isPrismaError(e, 'P2003')) {
        throw new NotFoundException(ESTABLISHMENT_NOT_FOUND); // deleted in between
      }
      throw e;
    }
  }

  /** Author only. Re-runs R2 and R3 (DTO) and R7. */
  async update(
    review_id: number,
    actor: AuthUser,
    dto: UpdateReviewDto,
  ): Promise<Review> {
    // NOT NULL columns: null in the body is treated as "unchanged".
    const data = {
      rating: dto.rating ?? undefined,
      review_title: dto.review_title ?? undefined,
      review_text: dto.review_text ?? undefined,
    };
    if (Object.values(data).every((v) => v === undefined)) {
      throw new BadRequestException(EMPTY_UPDATE);
    }
    await this.assertAuthor(review_id, actor);
    if (data.review_text !== undefined) {
      await this.assertTextNotReused(
        actor.user_id,
        data.review_text,
        review_id,
      );
    }
    try {
      const row = await this.prisma.review.update({
        where: { review_id },
        data,
        include: reviewInclude,
      });
      return (await this.toReviews([row]))[0];
    } catch (e) {
      if (isPrismaError(e, 'P2025')) {
        throw new NotFoundException(REVIEW_NOT_FOUND);
      }
      throw e;
    }
  }

  /** Author or admin (R9). Photo rows cascade; stored files are removed after. */
  async remove(review_id: number, actor: AuthUser): Promise<void> {
    const review = await this.prisma.review.findUnique({
      where: { review_id },
      select: { user_id: true, photos: { select: { photo_url: true } } },
    });
    if (!review) throw new NotFoundException(REVIEW_NOT_FOUND);
    if (!actor.is_admin && review.user_id !== actor.user_id) {
      throw new ForbiddenException(NOT_AUTHOR);
    }
    try {
      await this.prisma.review.delete({ where: { review_id } });
    } catch (e) {
      if (isPrismaError(e, 'P2025')) {
        throw new NotFoundException(REVIEW_NOT_FOUND);
      }
      throw e;
    }
    await Promise.all(
      review.photos.map((p) => this.storage.remove(p.photo_url)),
    );
  }

  /**
   * Author only. 1–5 files per call and at most 5 per review in total. Every
   * file's magic bytes are checked before anything is stored; the rows are
   * inserted in one transaction, and if that fails the stored files are removed.
   */
  async addPhotos(
    review_id: number,
    actor: AuthUser,
    files: Express.Multer.File[] | undefined,
  ): Promise<ReviewPhoto[]> {
    if (!files?.length) throw new BadRequestException(FILES_REQUIRED);
    await this.assertAuthor(review_id, actor);
    const existing = await this.prisma.reviewPhoto.count({
      where: { review_id },
    });
    if (existing + files.length > MAX_REVIEW_PHOTOS) {
      throw new BadRequestException(PHOTO_LIMIT);
    }
    for (const file of files) await verifyImage(file); // 400 before anything is stored

    const stored: string[] = [];
    try {
      for (const file of files) {
        stored.push(await this.storage.save(file, 'reviews'));
      }
      const rows = await this.prisma.$transaction(
        stored.map((photo_url) =>
          this.prisma.reviewPhoto.create({ data: { review_id, photo_url } }),
        ),
      );
      return rows.map((row) => toReviewPhoto(row, this.assets));
    } catch (e) {
      await Promise.all(stored.map((value) => this.storage.remove(value)));
      if (isPrismaError(e, 'P2003')) {
        throw new NotFoundException(REVIEW_NOT_FOUND); // deleted in between
      }
      throw e;
    }
  }

  /** Author only; the photo must belong to this review (404 otherwise). */
  async removePhoto(
    review_id: number,
    photo_id: number,
    actor: AuthUser,
  ): Promise<void> {
    await this.assertAuthor(review_id, actor);
    const photo = await this.prisma.reviewPhoto.findUnique({
      where: { photo_id },
      select: { review_id: true, photo_url: true },
    });
    if (!photo || photo.review_id !== review_id) {
      throw new NotFoundException(PHOTO_NOT_FOUND);
    }
    try {
      await this.prisma.reviewPhoto.delete({ where: { photo_id } });
    } catch (e) {
      if (isPrismaError(e, 'P2025')) {
        throw new NotFoundException(PHOTO_NOT_FOUND);
      }
      throw e;
    }
    await this.storage.remove(photo.photo_url);
  }

  // ---- Helpers ---------------------------------------------------------------

  private async list(
    where: Prisma.ReviewWhereInput,
    orderBy: Prisma.ReviewOrderByWithRelationInput[],
    q: PaginationQueryDto,
  ): Promise<Paginated<Review>> {
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({
        where,
        include: reviewInclude,
        orderBy,
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.review.count({ where }),
    ]);
    return paginate(await this.toReviews(rows), total, q);
  }

  private async assertEstablishmentExists(
    establishment_id: number,
  ): Promise<void> {
    const row = await this.prisma.establishment.findUnique({
      where: { establishment_id },
      select: { establishment_id: true },
    });
    if (!row) throw new NotFoundException(ESTABLISHMENT_NOT_FOUND);
  }

  /** 404 if the review is missing, 403 if the actor didn't write it. */
  private async assertAuthor(
    review_id: number,
    actor: AuthUser,
  ): Promise<void> {
    const review = await this.prisma.review.findUnique({
      where: { review_id },
      select: { user_id: true },
    });
    if (!review) throw new NotFoundException(REVIEW_NOT_FOUND);
    if (review.user_id !== actor.user_id) {
      throw new ForbiddenException(NOT_AUTHOR);
    }
  }

  /** R7: the same text (case-insensitive) on another review by this user → 409. */
  private async assertTextNotReused(
    user_id: number,
    review_text: string,
    except_review_id?: number,
  ): Promise<void> {
    const duplicate = await this.prisma.review.findFirst({
      where: {
        user_id,
        review_text: { equals: review_text, mode: 'insensitive' },
        ...(except_review_id !== undefined && {
          review_id: { not: except_review_id },
        }),
      },
      select: { review_id: true },
    });
    if (duplicate) throw new ConflictException(DUPLICATE_TEXT);
  }

  /**
   * R8: is_verified_visit = the author has a completed booking at the place.
   * One query for the whole page.
   */
  private async toReviews(rows: ReviewRow[]): Promise<Review[]> {
    if (!rows.length) return [];
    const pairKey = (user_id: number, establishment_id: number) =>
      `${user_id}:${establishment_id}`;
    const completed = await this.prisma.booking.findMany({
      where: {
        status: 'completed',
        OR: rows.map((r) => ({
          user_id: r.user_id,
          establishment_id: r.establishment_id,
        })),
      },
      select: { user_id: true, establishment_id: true },
      distinct: ['user_id', 'establishment_id'],
    });
    const verified = new Set(
      completed.map((b) => pairKey(b.user_id, b.establishment_id)),
    );
    return rows.map((row) =>
      toReview(
        row,
        verified.has(pairKey(row.user_id, row.establishment_id)),
        this.assets,
      ),
    );
  }
}
