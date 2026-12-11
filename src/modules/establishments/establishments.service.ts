import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { paginate, Paginated } from '../../common/dto/paginated';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { Role } from '../../common/enums/role.enum';
import { AssetUrlService } from '../../common/storage/asset-url.service';
import { StorageService } from '../../common/storage/storage.service';
import { escapeLike } from '../../common/utils/like.util';
import { isPrismaError } from '../../common/utils/prisma-errors';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEstablishmentDto } from './dto/create-establishment.dto';
import { EstablishmentQueryDto } from './dto/establishment-query.dto';
import { UpdateEstablishmentDto } from './dto/update-establishment.dto';
import {
  EstablishmentDetail,
  EstablishmentListItem,
  EstablishmentRow,
  establishmentSelect,
  RatingStats,
  toEstablishmentDetail,
  toEstablishmentListItem,
  toRatingStats,
} from './establishments.mapper';

export const ESTABLISHMENT_NOT_FOUND = 'Establishment not found';
export const CATEGORY_NOT_FOUND = 'Category not found';
export const NOT_LISTING_OWNER = 'You can only manage your own listings';
export const COVER_PHOTO_REQUIRED = 'file is required';

@Injectable()
export class EstablishmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly assets: AssetUrlService,
  ) {}

  // ---- Reads -----------------------------------------------------------------

  /**
   * The directory (SKILL.md section 8). Step 1: a raw query returns the page of
   * ids and the total with search, category, min_rating and sort applied in
   * SQL. Steps 2–4 load the rows, rating stats and the client's saved places.
   * Only whitelisted DTO values reach ORDER BY; every user value is a parameter.
   */
  async findAll(
    q: EstablishmentQueryDto,
    actor: AuthUser | null,
  ): Promise<Paginated<EstablishmentListItem>> {
    const conds: Prisma.Sql[] = [];
    if (q.search) {
      const term = `%${escapeLike(q.search)}%`;
      conds.push(
        Prisma.sql`(e.establishment_name ILIKE ${term} OR e.address ILIKE ${term} OR e.description ILIKE ${term})`,
      );
    }
    if (q.category_id) conds.push(Prisma.sql`e.category_id = ${q.category_id}`);
    const where = conds.length
      ? Prisma.sql`WHERE ${Prisma.join(conds, ' AND ')}`
      : Prisma.empty;
    // Compare the same 1-decimal value users see (toRatingStats), so a place
    // shown as 4.0 is never left out of "4+". Sorting keeps the exact average.
    const having =
      q.min_rating != null
        ? Prisma.sql`HAVING ROUND(COALESCE(AVG(r.rating), 0), 1) >= ${q.min_rating}`
        : Prisma.empty;

    const sort = q.sort ?? 'newest';
    const dir =
      (q.order ?? (sort === 'name' ? 'asc' : 'desc')) === 'asc'
        ? Prisma.sql`ASC`
        : Prisma.sql`DESC`;
    const orderBy =
      sort === 'rating'
        ? Prisma.sql`ORDER BY COALESCE(AVG(r.rating), 0) ${dir}, e.establishment_id DESC`
        : sort === 'name'
          ? Prisma.sql`ORDER BY e.establishment_name ${dir}, e.establishment_id DESC`
          : Prisma.sql`ORDER BY e.created_at ${dir}, e.establishment_id DESC`;

    const base = Prisma.sql`
      FROM establishments e LEFT JOIN reviews r ON r.establishment_id = e.establishment_id
      ${where} GROUP BY e.establishment_id ${having}`;

    const [idRows, countRows] = await Promise.all([
      this.prisma.$queryRaw<{ establishment_id: number }[]>`
        SELECT e.establishment_id ${base} ${orderBy}
        LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
      this.prisma.$queryRaw<{ total: bigint }[]>`
        SELECT COUNT(*) AS total FROM (SELECT e.establishment_id ${base}) t`,
    ]);
    const ids = idRows.map((r) => r.establishment_id);
    const total = Number(countRows[0]?.total ?? 0);

    const rows = ids.length
      ? await this.prisma.establishment.findMany({
          where: { establishment_id: { in: ids } },
          select: establishmentSelect,
        })
      : [];
    // findMany ignores the order of `in`: restore the SQL order.
    const position = new Map(ids.map((id, i) => [id, i]));
    rows.sort(
      (a, b) =>
        position.get(a.establishment_id)! - position.get(b.establishment_id)!,
    );

    return paginate(await this.toListItems(rows, actor), total, q);
  }

  /** GET /users/me/establishments: the token establishment's own listings, newest first. */
  async findMine(
    actor: AuthUser,
    q: PaginationQueryDto,
  ): Promise<Paginated<EstablishmentListItem>> {
    const where = { owner_user_id: actor.user_id };
    const [rows, total] = await Promise.all([
      this.prisma.establishment.findMany({
        where,
        select: establishmentSelect,
        orderBy: [{ created_at: 'desc' }, { establishment_id: 'desc' }],
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.establishment.count({ where }),
    ]);
    return paginate(await this.toListItems(rows, actor), total, q);
  }

  async findOne(
    establishment_id: number,
    actor: AuthUser | null,
  ): Promise<EstablishmentDetail> {
    const row = await this.prisma.establishment.findUnique({
      where: { establishment_id },
      select: establishmentSelect,
    });
    if (!row) throw new NotFoundException(ESTABLISHMENT_NOT_FOUND);
    return this.toDetail(row, actor);
  }

  // ---- Writes (owner = token user) -------------------------------------------

  async create(
    actor: AuthUser,
    dto: CreateEstablishmentDto,
  ): Promise<EstablishmentDetail> {
    await this.assertCategoryExists(dto.category_id);
    try {
      const row = await this.prisma.establishment.create({
        data: {
          category_id: dto.category_id,
          owner_user_id: actor.user_id,
          establishment_name: dto.establishment_name,
          description: dto.description ?? null,
          address: dto.address,
          contact_number: dto.contact_number ?? null,
          opening_hours: dto.opening_hours ?? null,
        },
        select: establishmentSelect,
      });
      return this.toDetail(row, actor);
    } catch (e) {
      // The category was deleted between the check and the insert.
      if (isPrismaError(e, 'P2003')) {
        throw new NotFoundException(CATEGORY_NOT_FOUND);
      }
      throw e;
    }
  }

  async update(
    establishment_id: number,
    actor: AuthUser,
    dto: UpdateEstablishmentDto,
  ): Promise<EstablishmentDetail> {
    await this.assertOwner(establishment_id, actor);
    // NOT NULL columns: null in the body is treated as "unchanged".
    const category_id = dto.category_id ?? undefined;
    if (category_id !== undefined) await this.assertCategoryExists(category_id);
    try {
      const row = await this.prisma.establishment.update({
        where: { establishment_id },
        data: {
          category_id,
          establishment_name: dto.establishment_name ?? undefined,
          address: dto.address ?? undefined,
          // nullable columns: undefined leaves them, null clears them
          description: dto.description,
          contact_number: dto.contact_number,
          opening_hours: dto.opening_hours,
        },
        select: establishmentSelect,
      });
      return this.toDetail(row, actor);
    } catch (e) {
      if (isPrismaError(e, 'P2025')) {
        throw new NotFoundException(ESTABLISHMENT_NOT_FOUND);
      }
      if (isPrismaError(e, 'P2003')) {
        throw new NotFoundException(CATEGORY_NOT_FOUND);
      }
      throw e;
    }
  }

  /** Stores the new image, points the row at it, then removes the old file. */
  async updateCoverPhoto(
    establishment_id: number,
    actor: AuthUser,
    file: Express.Multer.File | undefined,
  ): Promise<EstablishmentDetail> {
    if (!file) throw new BadRequestException(COVER_PHOTO_REQUIRED);
    const { cover_photo: previous } = await this.assertOwner(
      establishment_id,
      actor,
    );
    const stored = await this.storage.save(file, 'establishments'); // 400 on a bad image
    let row: EstablishmentRow;
    try {
      row = await this.prisma.establishment.update({
        where: { establishment_id },
        data: { cover_photo: stored },
        select: establishmentSelect,
      });
    } catch (e) {
      await this.storage.remove(stored);
      if (isPrismaError(e, 'P2025')) {
        throw new NotFoundException(ESTABLISHMENT_NOT_FOUND);
      }
      throw e;
    }
    await this.storage.remove(previous);
    return this.toDetail(row, actor);
  }

  /**
   * Owner or admin. Cascades to reviews, photos, saves, bookings and
   * inquiries. Stored images are collected first, removed after the delete.
   */
  async remove(establishment_id: number, actor: AuthUser): Promise<void> {
    const row = await this.prisma.establishment.findUnique({
      where: { establishment_id },
      select: { owner_user_id: true, cover_photo: true },
    });
    if (!row) throw new NotFoundException(ESTABLISHMENT_NOT_FOUND);
    if (!actor.is_admin && row.owner_user_id !== actor.user_id) {
      throw new ForbiddenException(NOT_LISTING_OWNER);
    }
    const photos = await this.prisma.reviewPhoto.findMany({
      where: { review: { establishment_id } },
      select: { photo_url: true },
    });
    try {
      await this.prisma.establishment.delete({ where: { establishment_id } });
    } catch (e) {
      if (isPrismaError(e, 'P2025')) {
        throw new NotFoundException(ESTABLISHMENT_NOT_FOUND);
      }
      throw e;
    }
    await Promise.all(
      [row.cover_photo, ...photos.map((p) => p.photo_url)].map((v) =>
        this.storage.remove(v),
      ),
    );
  }

  // ---- Helpers ---------------------------------------------------------------

  /** 404 if missing, 403 if the actor doesn't own it. Returns the current cover_photo. */
  private async assertOwner(
    establishment_id: number,
    actor: AuthUser,
  ): Promise<{ cover_photo: string | null }> {
    const row = await this.prisma.establishment.findUnique({
      where: { establishment_id },
      select: { owner_user_id: true, cover_photo: true },
    });
    if (!row) throw new NotFoundException(ESTABLISHMENT_NOT_FOUND);
    if (row.owner_user_id !== actor.user_id) {
      throw new ForbiddenException(NOT_LISTING_OWNER);
    }
    return { cover_photo: row.cover_photo };
  }

  private async assertCategoryExists(category_id: number): Promise<void> {
    const category = await this.prisma.category.findUnique({
      where: { category_id },
      select: { category_id: true },
    });
    if (!category) throw new NotFoundException(CATEGORY_NOT_FOUND);
  }

  /** Personal fields are only for client tokens (SKILL.md section 6.5). */
  private clientId(actor: AuthUser | null): number | null {
    return actor?.role === (Role.Client as string) ? actor.user_id : null;
  }

  /** Steps 3–4 of section 8: one groupBy for ratings, one query for saved places. */
  private async toListItems(
    rows: EstablishmentRow[],
    actor: AuthUser | null,
  ): Promise<EstablishmentListItem[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.establishment_id);
    const user_id = this.clientId(actor);
    const [groups, saved] = await Promise.all([
      this.prisma.review.groupBy({
        by: ['establishment_id'],
        where: { establishment_id: { in: ids } },
        _avg: { rating: true },
        _count: { _all: true },
      }),
      user_id === null
        ? Promise.resolve([])
        : this.prisma.savedPlace.findMany({
            where: { user_id, establishment_id: { in: ids } },
            select: { saved_place_id: true, establishment_id: true },
          }),
    ]);
    const stats = new Map<number, RatingStats>(
      groups.map((g) => [
        g.establishment_id,
        toRatingStats(g._avg.rating, g._count._all),
      ]),
    );
    const savedIds = new Map(
      saved.map((s) => [s.establishment_id, s.saved_place_id]),
    );
    return rows.map((row) =>
      toEstablishmentListItem(
        row,
        stats.get(row.establishment_id) ?? toRatingStats(null, 0),
        savedIds.get(row.establishment_id) ?? null,
        this.assets,
      ),
    );
  }

  private async toDetail(
    row: EstablishmentRow,
    actor: AuthUser | null,
  ): Promise<EstablishmentDetail> {
    const { establishment_id } = row;
    const user_id = this.clientId(actor);
    const key = user_id === null ? null : { user_id, establishment_id };
    const [agg, saved, review] = await Promise.all([
      this.prisma.review.aggregate({
        where: { establishment_id },
        _avg: { rating: true },
        _count: { _all: true },
      }),
      key
        ? this.prisma.savedPlace.findUnique({
            where: { user_id_establishment_id: key },
            select: { saved_place_id: true, visited_at: true },
          })
        : null,
      key
        ? this.prisma.review.findUnique({
            where: { user_id_establishment_id: key },
            select: { review_id: true },
          })
        : null,
    ]);
    return toEstablishmentDetail(
      row,
      toRatingStats(agg._avg.rating, agg._count._all),
      {
        saved_place_id: saved?.saved_place_id ?? null,
        visited_at: saved?.visited_at ?? null,
        my_review_id: review?.review_id ?? null,
      },
      this.assets,
    );
  }
}
