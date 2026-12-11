import { Module } from '@nestjs/common';
import {
  EstablishmentInquiriesController,
  InquiriesController,
} from './inquiries.controller';
import { InquiriesService } from './inquiries.service';

@Module({
  controllers: [EstablishmentInquiriesController, InquiriesController],
  providers: [InquiriesService],
})
export class InquiriesModule {}
