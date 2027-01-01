import { Body, Controller, Get, Put, Query } from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import {
  CommissionDetailQueryDto,
  CommissionsQueryDto,
  SetCommissionRatesDto,
} from "./commissions.dto";
import type {
  CommissionDetailResponse,
  CommissionRatesResponse,
  CommissionsResponse,
} from "./commissions.response";
import { CommissionsService } from "./commissions.service";

// COMM-01. A seller or a trainer reads their own commissions, whoever holds commission.read reads everybody's: the service
// decides, as for the sales targets. Nothing here pays anybody; payroll does.
@Controller("commissions")
export class CommissionsController {
  constructor(private readonly commissions: CommissionsService) {}

  @Get()
  month(
    @CurrentStaff() actor: StaffContext,
    @Query() q: CommissionsQueryDto,
  ): Promise<CommissionsResponse> {
    return this.commissions.month(actor, q);
  }

  @Get("detail")
  detail(
    @CurrentStaff() actor: StaffContext,
    @Query() q: CommissionDetailQueryDto,
  ): Promise<CommissionDetailResponse> {
    return this.commissions.detail(actor, q);
  }

  @Get("rates")
  @RequirePermission("commission.manage", { scope: "branch" })
  rates(
    @CurrentStaff() actor: StaffContext,
    @Query() q: CommissionsQueryDto,
  ): Promise<CommissionRatesResponse> {
    return this.commissions.rates(actor, q);
  }

  @Put("rates")
  @RequirePermission("commission.manage", { scope: "branch" })
  setRates(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: SetCommissionRatesDto,
  ): Promise<CommissionRatesResponse> {
    return this.commissions.setRates(actor, dto);
  }
}
