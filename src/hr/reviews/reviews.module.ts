import { Module } from "@nestjs/common";
import { StaffShiftsModule } from "../shifts.module";
import { ReviewCriteriaService } from "./review-criteria.service";
import { ReviewFactsService } from "./review-facts.service";
import { ReviewsController } from "./reviews.controller";
import { ReviewsService } from "./reviews.service";

// REVIEWS-01: monthly reviews of the team. This module owns staff_reviews, staff_review_scores and staff_review_criteria;
// attendance, tasks, sales, trainer sessions and warnings are only read.
@Module({
  imports: [StaffShiftsModule],
  controllers: [ReviewsController],
  providers: [ReviewsService, ReviewFactsService, ReviewCriteriaService],
})
export class ReviewsModule {}
