import { ApiProperty } from '@nestjs/swagger';

export class PaginationMeta {
  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;

  @ApiProperty({ example: 42 })
  total!: number;

  @ApiProperty({ example: 5, description: 'ceil(total / limit); 0 when empty' })
  total_pages!: number;
}

/** Every list response (SKILL.md section 6.5). Document it with @ApiPaginatedResponse(Model). */
export interface Paginated<T> {
  data: T[];
  meta: PaginationMeta;
}

/**
 * Wraps one page of rows. Fetch the page with
 * `skip: (query.page - 1) * query.limit, take: query.limit`.
 */
export function paginate<T>(
  data: T[],
  total: number,
  query: { page: number; limit: number },
): Paginated<T> {
  return {
    data,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
  };
}
