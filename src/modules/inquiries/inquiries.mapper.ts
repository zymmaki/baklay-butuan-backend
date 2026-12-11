import { ApiProperty } from '@nestjs/swagger';
import type { AssetUrlService } from '../../common/storage/asset-url.service';
import type { Prisma } from '../../generated/prisma/client';
import { InquiryStatus } from '../../generated/prisma/enums';
import {
  EstablishmentSummary,
  establishmentSummarySelect,
  toEstablishmentSummary,
} from '../establishments/establishments.mapper';
import {
  PublicAuthor,
  publicAuthorSelect,
  toPublicAuthor,
} from '../users/users.mapper';

// ---- Response shapes (SKILL.md section 6.5) --------------------------------

export class InquiryMessage {
  @ApiProperty({ example: 41 })
  message_id!: number;

  @ApiProperty({ example: 3 })
  inquiry_id!: number;

  @ApiProperty({ example: 5 })
  sender_id!: number;

  @ApiProperty({ example: 'Yes, until 8 PM.' })
  message_text!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
    description: 'When the other participant read it; null = unread',
  })
  read_at!: Date | null;

  @ApiProperty({ example: false, description: 'sender_id is the token user' })
  is_mine!: boolean;
}

export class MessagePageMeta {
  @ApiProperty({ example: false })
  has_more!: boolean;
}

/** GET /inquiries/:id/messages: ascending, cursor-based (not Paginated<T>). */
export class MessagePage {
  @ApiProperty({ type: () => [InquiryMessage] })
  data!: InquiryMessage[];

  @ApiProperty({ type: () => MessagePageMeta })
  meta!: MessagePageMeta;
}

export class Inquiry {
  @ApiProperty({ example: 3 })
  inquiry_id!: number;

  @ApiProperty({ example: 7 })
  user_id!: number;

  @ApiProperty({ example: 12 })
  establishment_id!: number;

  @ApiProperty({ example: 'Do you accept walk-ins?' })
  subject!: string;

  @ApiProperty({
    enum: Object.values(InquiryStatus),
    example: InquiryStatus.open,
  })
  status!: InquiryStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ type: () => EstablishmentSummary })
  establishment!: EstablishmentSummary;

  @ApiProperty({ type: () => PublicAuthor })
  client!: PublicAuthor;

  @ApiProperty({
    type: () => InquiryMessage,
    nullable: true,
    description:
      'Newest message. Every inquiry starts with one, so null only if it was removed.',
  })
  last_message!: InquiryMessage | null;

  @ApiProperty({
    example: 1,
    description: 'Messages from the other participant not yet read',
  })
  unread_count!: number;
}

// ---- Prisma includes + mappers ---------------------------------------------

export const inquiryInclude = {
  establishment: { select: establishmentSummarySelect },
  user: { select: publicAuthorSelect },
} satisfies Prisma.InquiryInclude;

export type InquiryRow = Prisma.InquiryGetPayload<{
  include: typeof inquiryInclude;
}>;

export const inquiryMessageSelect = {
  message_id: true,
  inquiry_id: true,
  sender_id: true,
  message_text: true,
  created_at: true,
  read_at: true,
} satisfies Prisma.InquiryMessageSelect;

export type InquiryMessageRow = Prisma.InquiryMessageGetPayload<{
  select: typeof inquiryMessageSelect;
}>;

/** `actor_id` is the token user's id, for `is_mine`. */
export function toInquiryMessage(
  row: InquiryMessageRow,
  actor_id: number,
): InquiryMessage {
  return {
    message_id: row.message_id,
    inquiry_id: row.inquiry_id,
    sender_id: row.sender_id,
    message_text: row.message_text,
    created_at: row.created_at,
    read_at: row.read_at,
    is_mine: row.sender_id === actor_id,
  };
}

export function toInquiry(
  row: InquiryRow,
  last_message: InquiryMessageRow | null,
  unread_count: number,
  actor_id: number,
  assets: AssetUrlService,
): Inquiry {
  return {
    inquiry_id: row.inquiry_id,
    user_id: row.user_id,
    establishment_id: row.establishment_id,
    subject: row.subject,
    status: row.status,
    created_at: row.created_at,
    establishment: toEstablishmentSummary(row.establishment, assets),
    client: toPublicAuthor(row.user, assets),
    last_message: last_message
      ? toInquiryMessage(last_message, actor_id)
      : null,
    unread_count,
  };
}
