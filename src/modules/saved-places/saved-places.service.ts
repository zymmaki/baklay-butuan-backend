import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { paginate, type Paginated } from '../../common/dto/paginated';
import { AssetUrlService } from '../../common/storage/asset-url.service';
import { isPrismaError } from '../../common/utils/prisma-errors';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateSavedPlaceDto } from './dto/create-saved-place.dto';
import type { SavedPlaceQueryDto } from './dto/saved-place-query.dto';
import type { UpdateSavedPlaceDto } from './dto/update-saved-place.dto';
import {
  type SavedPlace,
  savedPlaceInclude,
  type SavedPlaceRow,
  toSavedPlace,
} from './saved-places.mapper';

/** Saved places lifecycle: to visit → visited → reviewed (SKILL.md section 7.2). */
@Injectable()
export class SavedPlacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assets: AssetUrlService,
  ) {}

  async list(
    actor: AuthUser,
    query: SavedPlaceQueryDto,
  ): Promise<Paginated<SavedPlace>> {
    const where: Prisma.SavedPlaceWhereInput = { user_id: actor.user_id };
    if (query.status === 'to_visit') where.visited_at = null;
    if (query.status === 'visited') where.visited_at = { not: null };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.savedPlace.findMany({
        where,
        include: savedPlaceInclude,
        orderBy: [{ saved_at: 'desc' }, { saved_place_id: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.savedPlace.count({ where }),
    ]);
    return paginate(await this.withReviewIds(actor, rows), total, query);
  }

  async create(actor: AuthUser, dto: CreateSavedPlaceDto): Promise<SavedPlace> {
    const exists = await this.prisma.establishment.findUnique({
      where: { establishment_id: dto.establishment_id },
      select: { establishment_id: true },
    });
    if (!exists) throw new NotFoundException('Establishment not found');

    // Unique per (user, establishment): insert and catch P2002, never check-then-insert.
    try {
      const row = await this.prisma.savedPlace.create({
        data: {
          user_id: actor.user_id,
          establishment_id: dto.establishment_id,
          visited_at: dto.visited ? new Date() : null,
        },
        include: savedPlaceInclude,
      });
      return (await this.withReviewIds(actor, [row]))[0];
    } catch (e) {
      if (isPrismaError(e, 'P2002'))
        throw new ConflictException('Place already saved');
      if (isPrismaError(e, 'P2003'))
        throw new NotFoundException('Establishment not found'); // deleted in between
      throw e;
    }
  }

  async update(
    saved_place_id: number,
    actor: AuthUser,
    dto: UpdateSavedPlaceDto,
  ): Promise<SavedPlace> {
    const current = await this.findOwned(saved_place_id, actor);
    // visited: true keeps an existing visit date; false clears it (a mistaken tap).
    const visited_at = dto.visited ? (current.visited_at ?? new Date()) : null;
    const row = await this.prisma.savedPlace.update({
      where: { saved_place_id },
      data: { visited_at },
      include: savedPlaceInclude,
    });
    return (await this.withReviewIds(actor, [row]))[0];
  }

  async remove(saved_place_id: number, actor: AuthUser): Promise<void> {
    await this.findOwned(saved_place_id, actor);
    try {
      await this.prisma.savedPlace.delete({ where: { saved_place_id } });
    } catch (e) {
      if (isPrismaError(e, 'P2025'))
        throw new NotFoundException('Saved place not found');
      throw e;
    }
  }

  /** 404 when the row doesn't exist, 403 when it belongs to someone else. */
  private async findOwned(saved_place_id: number, actor: AuthUser) {
    const row = await this.prisma.savedPlace.findUnique({
      where: { saved_place_id },
      select: { user_id: true, visited_at: true },
    });
    if (!row) throw new NotFoundException('Saved place not found');
    if (row.user_id !== actor.user_id)
      throw new ForbiddenException('You can only change your own saved places');
    return row;
  }

  /** Derives review_id: the actor's review of each saved establishment, in one query. */
  private async withReviewIds(
    actor: AuthUser,
    rows: SavedPlaceRow[],
  ): Promise<SavedPlace[]> {
    if (!rows.length) return [];
    const reviews = await this.prisma.review.findMany({
      where: {
        user_id: actor.user_id,
        establishment_id: { in: rows.map((r) => r.establishment_id) },
      },
      select: { review_id: true, establishment_id: true },
    });
    const byEstablishment = new Map(
      reviews.map((r) => [r.establishment_id, r.review_id]),
    );
    return rows.map((row) =>
      toSavedPlace(
        row,
        byEstablishment.get(row.establishment_id) ?? null,
        this.assets,
      ),
    );
  }
}
