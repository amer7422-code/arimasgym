import { Module } from "@nestjs/common";
import { StaffShiftsModule } from "../shifts.module";
import {
  ShiftRequestsController,
  ShiftSwapsController,
  TimePermitsController,
} from "./shift-requests.controller";
import { ShiftRequestsService } from "./shift-requests.service";
import { ShiftSwapsService } from "./shift-swaps.service";
import { TimePermitsService } from "./time-permits.service";

// SHIFT-SWAP-01: shift swaps and time permits. This module owns shift_swap_requests and time_permits.
@Module({
  imports: [StaffShiftsModule],
  controllers: [
    ShiftRequestsController,
    ShiftSwapsController,
    TimePermitsController,
  ],
  providers: [ShiftRequestsService, ShiftSwapsService, TimePermitsService],
})
export class ShiftRequestsModule {}
