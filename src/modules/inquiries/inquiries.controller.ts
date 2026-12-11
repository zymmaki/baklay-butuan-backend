import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { Paginated } from '../../common/dto/paginated';
import { Role } from '../../common/enums/role.enum';
import { CreateInquiryDto } from './dto/create-inquiry.dto';
import { CreateMessageDto } from './dto/create-message.dto';
import { InquiryQueryDto } from './dto/inquiry-query.dto';
import { MessageQueryDto } from './dto/message-query.dto';
import { UpdateInquiryStatusDto } from './dto/update-inquiry-status.dto';
import { Inquiry, InquiryMessage, MessagePage } from './inquiries.mapper';
import { InquiriesService } from './inquiries.service';

/** POST on inquiries and messages: 20 per minute per IP (SKILL.md section 6.3). */
const POST_THROTTLE = { default: { limit: 20, ttl: 60_000 } };
const POST_THROTTLE_DOC = { description: 'More than 20 requests per minute' };

/** Nested create route: lives here, in the child module (SKILL.md section 3.3). */
@ApiTags('inquiries')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@Controller('establishments')
export class EstablishmentInquiriesController {
  constructor(private readonly inquiries: InquiriesService) {}

  @Post(':establishment_id/inquiries')
  @Roles(Role.Client)
  @Throttle(POST_THROTTLE)
  @ApiTooManyRequestsResponse(POST_THROTTLE_DOC)
  @ApiCreatedResponse({
    type: Inquiry,
    description: 'Created with its first message',
  })
  @ApiForbiddenResponse({ description: 'Not a client account' })
  @ApiNotFoundResponse({ description: 'Establishment not found' })
  create(
    @Param('establishment_id', ParseIntPipe) establishment_id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateInquiryDto,
  ): Promise<Inquiry> {
    return this.inquiries.create(establishment_id, user, dto);
  }
}

@ApiTags('inquiries')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@Controller('inquiries')
export class InquiriesController {
  constructor(private readonly inquiries: InquiriesService) {}

  @Get()
  @Roles(Role.Client, Role.Establishment)
  @ApiPaginatedResponse(Inquiry)
  @ApiForbiddenResponse({
    description: 'establishment_id is not one of your listings',
  })
  @ApiNotFoundResponse({ description: 'Establishment not found' })
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: InquiryQueryDto,
  ): Promise<Paginated<Inquiry>> {
    return this.inquiries.list(user, query);
  }

  @Get(':inquiry_id')
  @ApiOkResponse({ type: Inquiry })
  @ApiForbiddenResponse({ description: 'Not a participant of this inquiry' })
  @ApiNotFoundResponse({ description: 'Inquiry not found' })
  findOne(
    @Param('inquiry_id', ParseIntPipe) inquiry_id: number,
    @CurrentUser() user: AuthUser,
  ): Promise<Inquiry> {
    return this.inquiries.findOne(inquiry_id, user);
  }

  @Get(':inquiry_id/messages')
  @ApiOkResponse({
    type: MessagePage,
    description:
      "Ascending; also marks the other participant's unread messages as read",
  })
  @ApiForbiddenResponse({ description: 'Not a participant of this inquiry' })
  @ApiNotFoundResponse({ description: 'Inquiry not found' })
  listMessages(
    @Param('inquiry_id', ParseIntPipe) inquiry_id: number,
    @CurrentUser() user: AuthUser,
    @Query() query: MessageQueryDto,
  ): Promise<MessagePage> {
    return this.inquiries.listMessages(inquiry_id, user, query);
  }

  @Post(':inquiry_id/messages')
  @Throttle(POST_THROTTLE)
  @ApiTooManyRequestsResponse(POST_THROTTLE_DOC)
  @ApiCreatedResponse({ type: InquiryMessage })
  @ApiForbiddenResponse({ description: 'Not a participant of this inquiry' })
  @ApiNotFoundResponse({ description: 'Inquiry not found' })
  @ApiConflictResponse({ description: 'Inquiry is closed' })
  postMessage(
    @Param('inquiry_id', ParseIntPipe) inquiry_id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateMessageDto,
  ): Promise<InquiryMessage> {
    return this.inquiries.postMessage(inquiry_id, user, dto);
  }

  @Patch(':inquiry_id/status')
  @ApiOkResponse({ type: Inquiry })
  @ApiForbiddenResponse({ description: 'Not a participant of this inquiry' })
  @ApiNotFoundResponse({ description: 'Inquiry not found' })
  updateStatus(
    @Param('inquiry_id', ParseIntPipe) inquiry_id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateInquiryStatusDto,
  ): Promise<Inquiry> {
    return this.inquiries.updateStatus(inquiry_id, user, dto);
  }
}
