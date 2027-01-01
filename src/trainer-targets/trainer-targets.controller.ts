import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import {
  CopyTrainerTargetsDto,
  SetTrainerTargetsDto,
  TrainerTargetHistoryQueryDto,
  TrainerTargetsQueryDto,
} from "./trainer-targets.dto";
import type {
  CopyTrainerTargetsResponse,
  TrainerTargetHistoryResponse,
  TrainerTargetsResponse,
} from "./trainer-targets.response";
import { TrainerTargetsService } from "./trainer-targets.service";

// TRN-TARGETS-01. A trainer reads their own target, a manager reads everybody's: one permission on a route cannot say that,
// so the reading routes ask for a staff account and TrainerTargetsService decides. They hold no screen of their own, so a
// staff app can use them as they are.
@Controller("trainer-targets")
export class TrainerTargetsController {
  constructor(private readonly targets: TrainerTargetsService) {}

  @Get()
  month(
    @CurrentStaff() actor: StaffContext,
    @Query() q: TrainerTargetsQueryDto,
  ): Promise<TrainerTargetsResponse> {
    return this.targets.month(actor, q);
  }

  @Get("history")
  history(
    @CurrentStaff() actor: StaffContext,
    @Query() q: TrainerTargetHistoryQueryDto,
  ): Promise<TrainerTargetHistoryResponse> {
    return this.targets.history(actor, q);
  }

  @Put()
  @RequirePermission("trainer.target.manage", { scope: "branch" })
  set(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: SetTrainerTargetsDto,
  ): Promise<TrainerTargetsResponse> {
    return this.targets.set(actor, dto);
  }

  @Post("copy")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("trainer.target.manage", { scope: "branch" })
  copy(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: CopyTrainerTargetsDto,
  ): Promise<CopyTrainerTargetsResponse> {
    return this.targets.copy(actor, dto);
  }
}
