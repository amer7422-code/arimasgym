import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put, Query } from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import {
  CopyTargetsDto,
  SetTargetsDto,
  TargetHistoryQueryDto,
  TargetsQueryDto,
} from "./targets.dto";
import type {
  CopyTargetsResponse,
  TargetHistoryResponse,
  TargetsResponse,
} from "./targets.response";
import { TargetsService } from "./targets.service";

// TARGETS-01. A seller reads their own target, whoever holds target.read reads everybody's: one permission on a route
// cannot say that, so the reading routes ask for a staff account and TargetsService decides. They hold no screen of their
// own, so a staff app can use them as they are.
@Controller("targets")
export class TargetsController {
  constructor(private readonly targets: TargetsService) {}

  @Get()
  month(
    @CurrentStaff() actor: StaffContext,
    @Query() q: TargetsQueryDto,
  ): Promise<TargetsResponse> {
    return this.targets.month(actor, q);
  }

  @Get("history")
  history(
    @CurrentStaff() actor: StaffContext,
    @Query() q: TargetHistoryQueryDto,
  ): Promise<TargetHistoryResponse> {
    return this.targets.history(actor, q);
  }

  @Put()
  @RequirePermission("target.manage", { scope: "branch" })
  set(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: SetTargetsDto,
  ): Promise<TargetsResponse> {
    return this.targets.set(actor, dto);
  }

  @Post("copy")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("target.manage", { scope: "branch" })
  copy(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: CopyTargetsDto,
  ): Promise<CopyTargetsResponse> {
    return this.targets.copy(actor, dto);
  }
}
