import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import {
  MoveTrainerMembersDto,
  TrainerBranchQueryDto,
  TrainerMembersQueryDto,
  TrainerPeriodQueryDto,
} from "./trainers-desk.dto";
import type {
  TrainerCompareResponse,
  TrainerLoadResponse,
  TrainerMembersResponse,
  TrainerMoveResponse,
  TrainerSessionLogResponse,
} from "./trainers-desk.response";
import { TrainersDeskService } from "./trainers-desk.service";

// TRN-TEAM-01: the trainers of one branch, for whoever may change a subscription's trainer and see its members.
@Controller("trainers")
@RequirePermission("subscription.edit", "member.read", { scope: "branch" })
export class TrainersDeskController {
  constructor(private readonly desk: TrainersDeskService) {}

  @Get("load")
  load(
    @CurrentStaff() staff: StaffContext,
    @Query() q: TrainerBranchQueryDto,
  ): Promise<TrainerLoadResponse> {
    return this.desk.load(staff, q.branchId);
  }

  @Get("members")
  members(
    @CurrentStaff() staff: StaffContext,
    @Query() q: TrainerMembersQueryDto,
  ): Promise<TrainerMembersResponse> {
    return this.desk.members(staff, q.branchId, q.trainerId);
  }

  // Sent twice, the second one finds nobody left with the first trainer and moves none.
  @Post("move")
  @HttpCode(HttpStatus.OK)
  move(
    @CurrentStaff() staff: StaffContext,
    @Body() dto: MoveTrainerMembersDto,
  ): Promise<TrainerMoveResponse> {
    return this.desk.move(staff, dto);
  }

  @Get("sessions")
  sessions(
    @CurrentStaff() staff: StaffContext,
    @Query() q: TrainerPeriodQueryDto,
  ): Promise<TrainerSessionLogResponse> {
    return this.desk.sessions(staff, q.branchId, q.from, q.to);
  }

  @Get("compare")
  compare(
    @CurrentStaff() staff: StaffContext,
    @Query() q: TrainerPeriodQueryDto,
  ): Promise<TrainerCompareResponse> {
    return this.desk.compare(staff, q.branchId, q.from, q.to);
  }
}
