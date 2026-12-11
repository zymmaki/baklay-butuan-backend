import { PartialType } from '@nestjs/swagger';
import { CreateReviewDto } from './create-review.dto';

/**
 * Every field optional, but at least one must be sent (400 otherwise, checked
 * in the service). All three columns are NOT NULL, so null means "unchanged".
 */
export class UpdateReviewDto extends PartialType(CreateReviewDto) {}
