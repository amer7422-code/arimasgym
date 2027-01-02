import { Module } from "@nestjs/common";
import { StaffShiftsModule } from "../shifts.module";
import { PointsWorkService } from "./points-work.service";
import { PointsController } from "./points.controller";
import { PointsService } from "./points.service";

// POINTS-01: points and badges of the staff. This module owns staff_point_rules and staff_point_awards; attendance, tasks,
// targets and reviews are only read.
@Module({
  imports: [StaffShiftsModule],
  controllers: [PointsController],
  providers: [PointsService, PointsWorkService],
})
export class PointsModule {}
