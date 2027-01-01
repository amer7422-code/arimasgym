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
import {
  AdvanceBranchQueryDto,
  ApproveAdvanceDto,
  AskAdvanceDto,
  ListAdvancesDto,
  PayAdvanceDto,
  RecordAdvanceDto,
  RejectAdvanceDto,
  ReturnAdvanceDto,
  UpdateAdvanceSettingsDto,
} from "./advances.dto";
import type {
  AdvanceOptionsResponse,
  AdvancePageResponse,
  AdvancePersonResponse,
  AdvanceResponse,
  AdvanceSettingsResponse,
  MyAdvancesResponse,
} from "./advances.response";
import { AdvancesService } from "./advances.service";

// ADV-01: salary advances. Every step has its own permission; the service also refuses a decision or a payment to the
// person the advance is for. The routes hold no screen of their own, so a staff app can use them as they are.
@Controller("advances")
export class AdvancesController {
  constructor(private readonly advances: AdvancesService) {}

  @Get("me")
  @RequirePermission("advance.own", { scope: "branch" })
  mine(@CurrentStaff() actor: StaffContext): Promise<MyAdvancesResponse> {
    return this.advances.mine(actor);
  }

  @Post("me")
  @Idempotent()
  @RequirePermission("advance.own", { scope: "branch" })
  ask(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: AskAdvanceDto,
  ): Promise<AdvanceResponse> {
    return this.advances.ask(actor, dto);
  }

  @Get("options")
  @RequirePermission("advance.read", { scope: "branch" })
  options(
    @CurrentStaff() actor: StaffContext,
    @Query() q: AdvanceBranchQueryDto,
  ): Promise<AdvanceOptionsResponse> {
    return this.advances.options(actor, q.branchId);
  }

  @Get("people")
  @RequirePermission("advance.record", { scope: "branch" })
  people(
    @CurrentStaff() actor: StaffContext,
    @Query() q: AdvanceBranchQueryDto,
  ): Promise<AdvancePersonResponse[]> {
    return this.advances.people(actor, q.branchId);
  }

  @Get("settings")
  @RequirePermission("advance.settings.manage", { scope: "org" })
  settings(
    @CurrentStaff() actor: StaffContext,
    @Query() q: AdvanceBranchQueryDto,
  ): Promise<AdvanceSettingsResponse> {
    return this.advances.settings(actor, q.branchId);
  }

  @Put("settings")
  @RequirePermission("advance.settings.manage", { scope: "org" })
  updateSettings(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: UpdateAdvanceSettingsDto,
  ): Promise<AdvanceSettingsResponse> {
    return this.advances.updateSettings(actor, dto);
  }

  @Get()
  @RequirePermission("advance.read", { scope: "branch" })
  list(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ListAdvancesDto,
  ): Promise<AdvancePageResponse> {
    return this.advances.list(actor, q);
  }

  @Post()
  @Idempotent()
  @RequirePermission("advance.record", { scope: "branch" })
  record(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: RecordAdvanceDto,
  ): Promise<AdvanceResponse> {
    return this.advances.record(actor, dto);
  }

  @Post(":id/approve")
  @HttpCode(200)
  @RequirePermission("advance.approve", { scope: "branch" })
  approve(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ApproveAdvanceDto,
  ): Promise<AdvanceResponse> {
    return this.advances.approve(actor, id, dto.note);
  }

  @Post(":id/reject")
  @HttpCode(200)
  @RequirePermission("advance.approve", { scope: "branch" })
  reject(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: RejectAdvanceDto,
  ): Promise<AdvanceResponse> {
    return this.advances.reject(actor, id, dto.note);
  }

  // The person it is for, or whoever recorded it, takes it back before it is paid: the service decides.
  @Post(":id/withdraw")
  @HttpCode(200)
  withdraw(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<AdvanceResponse> {
    return this.advances.withdraw(actor, id);
  }

  @Post(":id/pay")
  @HttpCode(200)
  @Idempotent()
  @RequirePermission("advance.pay", { scope: "branch" })
  pay(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: PayAdvanceDto,
  ): Promise<AdvanceResponse> {
    return this.advances.pay(actor, id, dto);
  }

  // The employee gives the money back instead of having it taken from the payslip.
  @Post(":id/return")
  @HttpCode(200)
  @Idempotent()
  @RequirePermission("advance.pay", { scope: "branch" })
  giveBack(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ReturnAdvanceDto,
  ): Promise<AdvanceResponse> {
    return this.advances.giveBack(actor, id, dto);
  }
}
