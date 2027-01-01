import { Module } from "@nestjs/common";
import { FollowUpModule } from "../follow-up/follow-up.module";
import { StaffShiftsModule } from "../hr/shifts.module";
import { HandoverService } from "./handover.service";
import { SalesTeamController } from "./sales-team.controller";
import { SalesTeamService } from "./sales-team.service";

// SALES-TEAM-01: the sellers of a branch. This module owns seller_handovers and seller_handover_subscriptions; targets,
// contacts, leads, tasks, reviews and attendance are only read.
@Module({
  imports: [FollowUpModule, StaffShiftsModule],
  controllers: [SalesTeamController],
  providers: [SalesTeamService, HandoverService],
})
export class SalesTeamModule {}
