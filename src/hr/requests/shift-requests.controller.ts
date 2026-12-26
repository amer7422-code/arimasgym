import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../../auth/decorators";
import type { StaffContext } from "../../auth/staff-scope";
import { Idempotent } from "../../common/idempotency";
import {
  AnswerSwapDto,
  ApproveShiftRequestDto,
  CreatePermitDto,
  CreateSwapDto,
  RejectShiftRequestDto,
  ShiftRequestsQueryDto,
  SwapColleaguesQueryDto,
} from "./shift-requests.dto";
import type {
  MyShiftRequestsResponse,
  PermitResponse,
  ShiftRequestsResponse,
  SwapColleaguesResponse,
  SwapResponse,
} from "./shift-requests.response";
import { ShiftRequestsService } from "./shift-requests.service";
import { ShiftSwapsService } from "./shift-swaps.service";
import { TimePermitsService } from "./time-permits.service";

// SHIFT-SWAP-01. The routes assume no screen, so a staff app can use them as they are. Where a route asks only for a
// staff account, the service decides, because the answer depends on whose shift or request it is.
@Controller("hr/shift-requests")
export class ShiftRequestsController {
  constructor(private readonly requests: ShiftRequestsService) {}

  // Whoever approves swaps sees the swaps, and whoever approves permits the permits.
  @Get()
  list(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ShiftRequestsQueryDto,
  ): Promise<ShiftRequestsResponse> {
    return this.requests.list(actor, q);
  }

  @Get("me")
  @RequirePermission("hr.requests.create", { scope: "branch" })
  mine(@CurrentStaff() actor: StaffContext): Promise<MyShiftRequestsResponse> {
    return this.requests.mine(actor);
  }

  @Get("colleagues")
  @RequirePermission("hr.requests.create", { scope: "branch" })
  colleagues(
    @CurrentStaff() actor: StaffContext,
    @Query() q: SwapColleaguesQueryDto,
  ): Promise<SwapColleaguesResponse> {
    return this.requests.colleagues(actor, q.shiftId);
  }
}

@Controller("hr/shift-swaps")
export class ShiftSwapsController {
  constructor(private readonly swaps: ShiftSwapsService) {}

  @Post()
  @Idempotent()
  @RequirePermission("hr.requests.create", { scope: "branch" })
  create(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: CreateSwapDto,
  ): Promise<SwapResponse> {
    return this.swaps.create(actor, dto);
  }

  // Only the colleague who was asked.
  @Post(":id/answer")
  @HttpCode(200)
  @RequirePermission("hr.requests.create", { scope: "branch" })
  answer(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AnswerSwapDto,
  ): Promise<SwapResponse> {
    return this.swaps.answer(actor, id, dto);
  }

  @Post(":id/approve")
  @HttpCode(200)
  @RequirePermission("hr.swaps.approve", { scope: "branch" })
  approve(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ApproveShiftRequestDto,
  ): Promise<SwapResponse> {
    return this.swaps.approve(actor, id, dto.note ?? null);
  }

  @Post(":id/reject")
  @HttpCode(200)
  @RequirePermission("hr.swaps.approve", { scope: "branch" })
  reject(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: RejectShiftRequestDto,
  ): Promise<SwapResponse> {
    return this.swaps.reject(actor, id, dto.note);
  }

  // Only the one who asked, so it still works after the role loses the permission.
  @Post(":id/cancel")
  @HttpCode(200)
  cancel(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<SwapResponse> {
    return this.swaps.cancel(actor, id);
  }
}

@Controller("hr/time-permits")
export class TimePermitsController {
  constructor(private readonly permits: TimePermitsService) {}

  // One's own needs hr.requests.create; for another person's shift, hr.permits.approve.
  @Post()
  @Idempotent()
  create(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: CreatePermitDto,
  ): Promise<PermitResponse> {
    return this.permits.create(actor, dto);
  }

  @Post(":id/approve")
  @HttpCode(200)
  @RequirePermission("hr.permits.approve", { scope: "branch" })
  approve(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ApproveShiftRequestDto,
  ): Promise<PermitResponse> {
    return this.permits.approve(actor, id, dto.note ?? null);
  }

  @Post(":id/reject")
  @HttpCode(200)
  @RequirePermission("hr.permits.approve", { scope: "branch" })
  reject(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: RejectShiftRequestDto,
  ): Promise<PermitResponse> {
    return this.permits.reject(actor, id, dto.note);
  }

  // One's own while it waits, or an approved one of somebody else by whoever approves permits.
  @Post(":id/cancel")
  @HttpCode(200)
  cancel(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<PermitResponse> {
    return this.permits.cancel(actor, id);
  }
}
