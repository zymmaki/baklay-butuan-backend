import { Module } from '@nestjs/common';
import {
  EstablishmentReviewsController,
  MyReviewsController,
  ReviewsController,
} from './reviews.controller';
import { ReviewsService } from './reviews.service';

@Module({
  controllers: [
    EstablishmentReviewsController,
    ReviewsController,
    MyReviewsController,
  ],
  providers: [ReviewsService],
})
export class ReviewsModule {}
