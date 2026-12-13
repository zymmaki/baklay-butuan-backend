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
import type { CreateInquiryDto } from './dto/create-inquiry.dto';
import type { CreateMessageDto } from './dto/create-message.dto';
import type { InquiryQueryDto } from './dto/inquiry-query.dto';
import type { MessageQueryDto } from './dto/message-query.dto';
import type { UpdateInquiryStatusDto } from './dto/update-inquiry-status.dto';
import {
  type Inquiry,
  inquiryInclude,
  type InquiryMessage,
  inquiryMessageSelect,
  type InquiryMessageRow,
  type InquiryRow,
  type MessagePage,
  toInquiry,
  toInquiryMessage,
} from './inquiries.mapper';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Inquiries: a client's thread with an establishment, and its messages
 * (chat over REST polling). SKILL.md section 7.6.
 */
@Injectable()
export class InquiriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assets: AssetUrlService,
  ) {}

  /** Opens a thread with its first message, in one transaction. */
  async create(
    establishment_id: number,
    actor: AuthUser,
    dto: CreateInquiryDto,
  ): Promise<Inquiry> {
    const exists = await this.prisma.establishment.findUnique({
      where: { establishment_id },
      select: { establishment_id: true },
    });
    if (!exists) throw new NotFoundException('Establishment not found');

    try {
      const inquiry_id = await this.prisma.$transaction(async (tx) => {
        const inquiry = await tx.inquiry.create({
          data: {
            user_id: actor.user_id, // identity from the token only
            establishment_id,
            subject: dto.subject,
          },
          select: { inquiry_id: true },
        });
        await tx.inquiryMessage.create({
          data: {
            inquiry_id: inquiry.inquiry_id,
            sender_id: actor.user_id,
            message_text: dto.message_text,
          },
        });
        return inquiry.inquiry_id;
      });
      return this.load(inquiry_id, actor);
    } catch (e) {
      if (isPrismaError(e, 'P2003'))
        throw new NotFoundException('Establishment not found'); // deleted in between
      throw e;
    }
  }

  /** Clients see their own threads; establishment accounts see threads for their listings. Newest first. */
  async list(
    actor: AuthUser,
    query: InquiryQueryDto,
  ): Promise<Paginated<Inquiry>> {
    const where: Prisma.InquiryWhereInput = {};
    if (actor.role === 'establishment') {
      if (query.establishment_id)
        await this.assertOwnsListing(actor, query.establishment_id);
      where.establishment = { owner_user_id: actor.user_id };
    } else {
      where.user_id = actor.user_id;
    }
    if (query.establishment_id) where.establishment_id = query.establishment_id;
    if (query.status) where.status = query.status;

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.inquiry.findMany({
        where,
        include: inquiryInclude,
        orderBy: [{ created_at: 'desc' }, { inquiry_id: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.inquiry.count({ where }),
    ]);
    return paginate(await this.withExtras(rows, actor), total, query);
  }

  async findOne(inquiry_id: number, actor: AuthUser): Promise<Inquiry> {
    await this.findAsParticipant(inquiry_id, actor);
    return this.load(inquiry_id, actor);
  }

  /**
   * Messages after `after_message_id`, ascending. Then marks the other
   * participant's unread messages in this thread as read.
   */
  async listMessages(
    inquiry_id: number,
    actor: AuthUser,
    query: MessageQueryDto,
  ): Promise<MessagePage> {
    await this.findAsParticipant(inquiry_id, actor);

    const rows = await this.prisma.inquiryMessage.findMany({
      where: { inquiry_id, message_id: { gt: query.after_message_id } },
      select: inquiryMessageSelect,
      orderBy: { message_id: 'asc' },
      take: query.limit + 1, // one extra to know whether there is more
    });
    const has_more = rows.length > query.limit;
    const page = has_more ? rows.slice(0, query.limit) : rows;

    // Mark read only what the caller has now seen: everything up to the last
    // message returned (or up to after_message_id when nothing new came back).
    // Messages past this page, or posted since the query above, stay unread
    // until a later poll returns them.
    const seenUpTo = page.length
      ? page[page.length - 1].message_id
      : query.after_message_id;
    await this.prisma.inquiryMessage.updateMany({
      where: {
        inquiry_id,
        message_id: { lte: seenUpTo },
        read_at: null,
        sender_id: { not: actor.user_id },
      },
      data: { read_at: new Date() },
    });

    return {
      data: page.map((m) => toInquiryMessage(m, actor.user_id)),
      meta: { has_more },
    };
  }

  async postMessage(
    inquiry_id: number,
    actor: AuthUser,
    dto: CreateMessageDto,
  ): Promise<InquiryMessage> {
    const inquiry = await this.findAsParticipant(inquiry_id, actor);
    if (inquiry.status === 'closed')
      throw new ConflictException(
        'This inquiry is closed; reopen it to send messages',
      );

    try {
      const row = await this.prisma.inquiryMessage.create({
        data: {
          inquiry_id,
          sender_id: actor.user_id,
          message_text: dto.message_text,
        },
        select: inquiryMessageSelect,
      });
      return toInquiryMessage(row, actor.user_id);
    } catch (e) {
      if (isPrismaError(e, 'P2003'))
        throw new NotFoundException('Inquiry not found'); // deleted in between
      throw e;
    }
  }

  /** Either participant may close or reopen the thread. */
  async updateStatus(
    inquiry_id: number,
    actor: AuthUser,
    dto: UpdateInquiryStatusDto,
  ): Promise<Inquiry> {
    await this.findAsParticipant(inquiry_id, actor);
    try {
      await this.prisma.inquiry.update({
        where: { inquiry_id },
        data: { status: dto.status },
      });
    } catch (e) {
      if (isPrismaError(e, 'P2025'))
        throw new NotFoundException('Inquiry not found');
      throw e;
    }
    return this.load(inquiry_id, actor);
  }

  // ---- helpers -------------------------------------------------------------

  /** 404 when the listing doesn't exist, 403 when it belongs to another account. */
  private async assertOwnsListing(actor: AuthUser, establishment_id: number) {
    const listing = await this.prisma.establishment.findUnique({
      where: { establishment_id },
      select: { owner_user_id: true },
    });
    if (!listing) throw new NotFoundException('Establishment not found');
    if (listing.owner_user_id !== actor.user_id)
      throw new ForbiddenException(
        'You can only view inquiries for your own listings',
      );
  }

  /**
   * 404 when the inquiry doesn't exist, 403 unless the actor is its client or
   * the listing's owner. Admins are not participants.
   */
  private async findAsParticipant(inquiry_id: number, actor: AuthUser) {
    const inquiry = await this.prisma.inquiry.findUnique({
      where: { inquiry_id },
      select: {
        user_id: true,
        status: true,
        establishment: { select: { owner_user_id: true } },
      },
    });
    if (!inquiry) throw new NotFoundException('Inquiry not found');
    if (
      inquiry.user_id !== actor.user_id &&
      inquiry.establishment.owner_user_id !== actor.user_id
    )
      throw new ForbiddenException('You are not part of this inquiry');
    return inquiry;
  }

  private async load(inquiry_id: number, actor: AuthUser): Promise<Inquiry> {
    const row = await this.prisma.inquiry.findUnique({
      where: { inquiry_id },
      include: inquiryInclude,
    });
    if (!row) throw new NotFoundException('Inquiry not found');
    const [inquiry] = await this.withExtras([row], actor);
    return inquiry;
  }

  /**
   * Adds the derived `last_message` (one findMany with distinct) and
   * `unread_count` (one groupBy) to a page of inquiries.
   */
  private async withExtras(
    rows: InquiryRow[],
    actor: AuthUser,
  ): Promise<Inquiry[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.inquiry_id);

    const [lastMessages, unread] = await Promise.all([
      this.prisma.inquiryMessage.findMany({
        where: { inquiry_id: { in: ids } },
        select: inquiryMessageSelect,
        orderBy: { message_id: 'desc' },
        distinct: ['inquiry_id'],
      }),
      this.prisma.inquiryMessage.groupBy({
        by: ['inquiry_id'],
        where: {
          inquiry_id: { in: ids },
          read_at: null,
          sender_id: { not: actor.user_id },
        },
        _count: { _all: true },
      }),
    ]);

    const lastById = new Map<number, InquiryMessageRow>(
      lastMessages.map((m) => [m.inquiry_id, m]),
    );
    const unreadById = new Map<number, number>(
      unread.map((u) => [u.inquiry_id, u._count._all]),
    );
    return rows.map((row) =>
      toInquiry(
        row,
        lastById.get(row.inquiry_id) ?? null,
        unreadById.get(row.inquiry_id) ?? 0,
        actor.user_id,
        this.assets,
      ),
    );
  }
}
