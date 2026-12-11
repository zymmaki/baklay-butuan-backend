import { PartialType } from '@nestjs/swagger';
import { CreateEstablishmentDto } from './create-establishment.dto';

/**
 * Every field optional. Optional columns (description, contact_number,
 * opening_hours) may be set to null to clear them; null on a required column
 * (category_id, establishment_name, address) means "unchanged".
 */
export class UpdateEstablishmentDto extends PartialType(
  CreateEstablishmentDto,
) {}
