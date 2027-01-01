import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import { Idempotent } from "../common/idempotency";
import { AllowancesService } from "./allowances.service";
import { OvertimeService } from "./overtime.service";
import {
  ApproveAllowanceDto,
  ApproveOvertimeDto,
  MyPayExtrasQueryDto,
  OvertimeMonthQueryDto,
  PayExtraBranchQueryDto,
  RecordAllowanceDto,
  RejectPayExtraDto,
  StopAllowanceDto,
  UpdatePayExtraSettingsDto,
} from "./pay-extras.dto";
import type {
  AllowancePersonResponse,
  AllowanceResponse,
  AllowancesResponse,
  MyPayExtrasResponse,
  OvertimeMonthResponse,
  OvertimeResponse,
  PayExtraSettingsResponse,
} from "./pay-extras.response";

// PAY-EXTRAS-01: overtime waits under its shift until somebody decides it, so those two routes name the shift; taking a
// decision back names the decision. The routes hold no screen of their own, so a staff app can use them as they are.
@Controller("overtime")
export class OvertimeController {
  constructor(private readonly overtime: OvertimeService) {}

  @Get("me")
  @RequirePermission("overtime.own", { scope: "branch" })
  mine(
    @CurrentStaff() actor: StaffContext,
    @Query() q: MyPayExtrasQueryDto,
  ): Promise<MyPayExtrasResponse> {
    return this.overtime.mine(actor, q.month);
  }

  @Get("settings")
  @RequirePermission("pay.extras.manage", { scope: "org" })
  settings(
    @CurrentStaff() actor: StaffContext,
    @Query() q: PayExtraBranchQueryDto,
  ): Promise<PayExtraSettingsResponse> {
    return this.overtime.settings(actor, q.branchId);
  }

  @Put("settings")
  @RequirePermission("pay.extras.manage", { scope: "org" })
  updateSettings(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: UpdatePayExtraSettingsDto,
  ): Promise<PayExtraSettingsResponse> {
    return this.overtime.updateSettings(actor, dto);
  }

  @Get()
  @RequirePermission("overtime.approve", { scope: "branch" })
  month(
    @CurrentStaff() actor: StaffContext,
    @Query() q: OvertimeMonthQueryDto,
  ): Promise<OvertimeMonthResponse> {
    return this.overtime.month(actor, q.branchId, q.month);
  }

  @Post("shifts/:shiftId/approve")
  @HttpCode(200)
  @RequirePermission("overtime.approve", { scope: "branch" })
  approve(
    @CurrentStaff() actor: StaffContext,
    @Param("shiftId", ParseUUIDPipe) shiftId: string,
    @Body() dto: ApproveOvertimeDto,
  ): Promise<OvertimeResponse> {
    return this.overtime.approve(actor, shiftId, dto);
  }

  @Post("shifts/:shiftId/reject")
  @HttpCode(200)
  @RequirePermission("overtime.approve", { scope: "branch" })
  reject(
    @CurrentStaff() actor: StaffContext,
    @Param("shiftId", ParseUUIDPipe) shiftId: string,
    @Body() dto: RejectPayExtraDto,
  ): Promise<OvertimeResponse> {
    return this.overtime.reject(actor, shiftId, dto.note);
  }

  @Post(":id/undo")
  @HttpCode(200)
  @RequirePermission("overtime.approve", { scope: "branch" })
  undo(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<{ undone: true }> {
    return this.overtime.undo(actor, id);
  }
}

@Controller("allowances")
export class AllowancesController {
  constructor(private readonly allowances: AllowancesService) {}

  // For whoever writes them and whoever approves them: the service checks that it is one of the two.
  @Get()
  list(
    @CurrentStaff() actor: StaffContext,
    @Query() q: PayExtraBranchQueryDto,
  ): Promise<AllowancesResponse> {
    return this.allowances.list(actor, q.branchId);
  }

  @Get("people")
  @RequirePermission("allowance.record", { scope: "branch" })
  people(
    @CurrentStaff() actor: StaffContext,
    @Query() q: PayExtraBranchQueryDto,
  ): Promise<AllowancePersonResponse[]> {
    return this.allowances.people(actor, q.branchId);
  }

  @Post()
  @Idempotent()
  @RequirePermission("allowance.record", { scope: "branch" })
  record(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: RecordAllowanceDto,
  ): Promise<AllowanceResponse> {
    return this.allowances.record(actor, dto);
  }

  @Post(":id/approve")
  @HttpCode(200)
  @RequirePermission("allowance.approve", { scope: "branch" })
  approve(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ApproveAllowanceDto,
  ): Promise<AllowanceResponse> {
    return this.allowances.approve(actor, id, dto.note);
  }

  @Post(":id/reject")
  @HttpCode(200)
  @RequirePermission("allowance.approve", { scope: "branch" })
  reject(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: RejectPayExtraDto,
  ): Promise<AllowanceResponse> {
    return this.allowances.reject(actor, id, dto.note);
  }

  @Post(":id/withdraw")
  @HttpCode(200)
  @RequirePermission("allowance.record", { scope: "branch" })
  withdraw(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<AllowanceResponse> {
    return this.allowances.withdraw(actor, id);
  }

  @Post(":id/stop")
  @HttpCode(200)
  @RequirePermission("allowance.approve", { scope: "branch" })
  stop(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: StopAllowanceDto,
  ): Promise<AllowanceResponse> {
    return this.allowances.stop(actor, id, dto.lastMonth);
  }
}
