import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isPrismaError } from '../../common/utils/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import {
  categorySelect,
  CategoryResponse,
  toCategory,
} from './categories.mapper';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

export const CATEGORY_NOT_FOUND = 'Category not found';
export const CATEGORY_NAME_TAKEN = 'A category with this name already exists';
export const CATEGORY_IN_USE =
  'Category is still used by establishments; move or delete them first';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Unpaginated, ordered by name (SKILL.md section 6.3). */
  async findAll(): Promise<CategoryResponse[]> {
    const rows = await this.prisma.category.findMany({
      select: categorySelect,
      orderBy: [{ category_name: 'asc' }, { category_id: 'asc' }],
    });
    return rows.map(toCategory);
  }

  async findOne(category_id: number): Promise<CategoryResponse> {
    const row = await this.prisma.category.findUnique({
      where: { category_id },
      select: categorySelect,
    });
    if (!row) throw new NotFoundException(CATEGORY_NOT_FOUND);
    return toCategory(row);
  }

  async create(dto: CreateCategoryDto): Promise<CategoryResponse> {
    await this.assertNameFree(dto.category_name);
    const row = await this.prisma.category.create({
      data: {
        category_name: dto.category_name,
        description: dto.description ?? null,
      },
      select: categorySelect,
    });
    return toCategory(row);
  }

  async update(
    category_id: number,
    dto: UpdateCategoryDto,
  ): Promise<CategoryResponse> {
    await this.assertExists(category_id);
    // category_name is NOT NULL: a null in the body is treated as "unchanged".
    const category_name = dto.category_name ?? undefined;
    if (category_name !== undefined) {
      await this.assertNameFree(category_name, category_id);
    }
    try {
      const row = await this.prisma.category.update({
        where: { category_id },
        // description may be set to null to clear it
        data: { category_name, description: dto.description },
        select: categorySelect,
      });
      return toCategory(row);
    } catch (e) {
      if (isPrismaError(e, 'P2025')) {
        throw new NotFoundException(CATEGORY_NOT_FOUND);
      }
      throw e;
    }
  }

  /** 409 while any establishment uses the category (FK is RESTRICT). */
  async remove(category_id: number): Promise<void> {
    const row = await this.prisma.category.findUnique({
      where: { category_id },
      select: { _count: { select: { establishments: true } } },
    });
    if (!row) throw new NotFoundException(CATEGORY_NOT_FOUND);
    if (row._count.establishments > 0) {
      throw new ConflictException(CATEGORY_IN_USE);
    }
    try {
      await this.prisma.category.delete({ where: { category_id } });
    } catch (e) {
      // A listing was added between the count and the delete.
      if (isPrismaError(e, 'P2003')) {
        throw new ConflictException(CATEGORY_IN_USE);
      }
      if (isPrismaError(e, 'P2025')) {
        throw new NotFoundException(CATEGORY_NOT_FOUND);
      }
      throw e;
    }
  }

  private async assertExists(category_id: number): Promise<void> {
    const row = await this.prisma.category.findUnique({
      where: { category_id },
      select: { category_id: true },
    });
    if (!row) throw new NotFoundException(CATEGORY_NOT_FOUND);
  }

  /** The schema has no UNIQUE on category_name: compare case-insensitively here. */
  private async assertNameFree(
    category_name: string,
    exceptId?: number,
  ): Promise<void> {
    const clash = await this.prisma.category.findFirst({
      where: {
        category_name: { equals: category_name, mode: 'insensitive' },
        ...(exceptId !== undefined ? { category_id: { not: exceptId } } : {}),
      },
      select: { category_id: true },
    });
    if (clash) throw new ConflictException(CATEGORY_NAME_TAKEN);
  }
}
