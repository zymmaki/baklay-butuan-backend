import { ApiProperty } from '@nestjs/swagger';
import type { Prisma } from '../../generated/prisma/client';

// ---- Response shape (SKILL.md section 6.5) ---------------------------------

export class CategoryResponse {
  @ApiProperty({ example: 3 })
  category_id!: number;

  @ApiProperty({ example: 'Cafes' })
  category_name!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Coffee shops and light meals',
  })
  description!: string | null;

  @ApiProperty({
    example: 4,
    description: 'Derived: listings in this category',
  })
  establishment_count!: number;
}

// ---- Prisma select + mapper ------------------------------------------------

/** Everything toCategory needs; establishment_count comes from _count. */
export const categorySelect = {
  category_id: true,
  category_name: true,
  description: true,
  _count: { select: { establishments: true } },
} satisfies Prisma.CategorySelect;

export type CategoryRow = Prisma.CategoryGetPayload<{
  select: typeof categorySelect;
}>;

export function toCategory(row: CategoryRow): CategoryResponse {
  return {
    category_id: row.category_id,
    category_name: row.category_name,
    description: row.description,
    establishment_count: row._count.establishments,
  };
}
