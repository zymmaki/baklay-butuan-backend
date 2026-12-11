import { ApiProperty } from '@nestjs/swagger';
import type { AssetUrlService } from '../../common/storage/asset-url.service';
import type { Prisma } from '../../generated/prisma/client';

// ---- Response shapes (SKILL.md section 6.5) --------------------------------

export class CategoryRef {
  @ApiProperty({ example: 3 })
  category_id!: number;

  @ApiProperty({ example: 'Cafes' })
  category_name!: string;
}

/** Embedded in SavedPlace, Booking and Inquiry responses. */
export class EstablishmentSummary {
  @ApiProperty({ example: 12 })
  establishment_id!: number;

  @ApiProperty({ example: 'Sample Cafe' })
  establishment_name!: string;

  @ApiProperty({ example: 'Sample address, Butuan City' })
  address!: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  cover_photo!: string | null;

  @ApiProperty({ type: () => CategoryRef })
  category!: CategoryRef;
}

// ---- Prisma select + mapper ------------------------------------------------

/**
 * Select exactly what toEstablishmentSummary needs, e.g.
 *   include: { establishment: { select: establishmentSummarySelect } }
 */
export const establishmentSummarySelect = {
  establishment_id: true,
  establishment_name: true,
  address: true,
  cover_photo: true,
  category: { select: { category_id: true, category_name: true } },
} satisfies Prisma.EstablishmentSelect;

export type EstablishmentSummaryRow = Prisma.EstablishmentGetPayload<{
  select: typeof establishmentSummarySelect;
}>;

export function toEstablishmentSummary(
  row: EstablishmentSummaryRow,
  assets: AssetUrlService,
): EstablishmentSummary {
  return {
    establishment_id: row.establishment_id,
    establishment_name: row.establishment_name,
    address: row.address,
    cover_photo: assets.toPublic(row.cover_photo),
    category: {
      category_id: row.category.category_id,
      category_name: row.category.category_name,
    },
  };
}
