import { Module } from "@nestjs/common";
import { FeedbackFiguresService } from "./feedback-figures.service";
import {
  FeedbackController,
  MemberAppFeedbackController,
  MemberFileFeedbackController,
} from "./feedback.controller";
import { FeedbackService } from "./feedback.service";
import { MemberFeedbackService } from "./member-feedback.service";

// CARE-01: complaints and suggestions. This module owns member_feedback and member_feedback_events.
@Module({
  controllers: [
    FeedbackController,
    MemberFileFeedbackController,
    MemberAppFeedbackController,
  ],
  providers: [FeedbackService, FeedbackFiguresService, MemberFeedbackService],
})
export class FeedbackModule {}
