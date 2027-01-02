import { Module } from "@nestjs/common";
import { FollowUpReportsService } from "./follow-up-reports.service";
import { FollowUpRunsService } from "./follow-up-runs.service";
import { FollowUpSetupService } from "./follow-up-setup.service";
import { FollowUpController } from "./follow-up.controller";

// FOLLOW-UP-01: the contact log, ready texts, steps, the on-time report and the stage funnel. This module owns
// follow_up_templates, follow_up_sequences, follow_up_runs and follow_up_settings. The leads, the members' follow-ups and the
// sales call the functions of follow-up-runs.ts inside their own transactions.
@Module({
  controllers: [FollowUpController],
  providers: [
    FollowUpSetupService,
    FollowUpRunsService,
    FollowUpReportsService,
  ],
  // SALES-TEAM-01 reads the on-time figures of the month.
  exports: [FollowUpReportsService],
})
export class FollowUpModule {}
