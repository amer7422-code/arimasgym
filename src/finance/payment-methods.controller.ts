import { Body, Controller, Get, Put, Query } from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import {
  PaymentMethodsQueryDto,
  PaymentMethodsService,
  SetPaymentMethodsDto,
  type PaymentMethodsResponse,
} from "./payment-methods.service";

// SMALL-01: Settings > Finance > Payment methods.
@Controller("payment-methods")
export class PaymentMethodsController {
  constructor(private readonly methods: PaymentMethodsService) {}

  // Whoever takes money here needs to know the ways, so any staff member of the branch may read them.
  @Get()
  read(
    @CurrentStaff() staff: StaffContext,
    @Query() query: PaymentMethodsQueryDto,
  ): Promise<PaymentMethodsResponse> {
    return this.methods.read(staff, query.branchId);
  }

  @Put()
  @RequirePermission("payment.methods.manage", { scope: "branch" })
  set(
    @CurrentStaff() staff: StaffContext,
    @Body() dto: SetPaymentMethodsDto,
  ): Promise<PaymentMethodsResponse> {
    return this.methods.set(staff, dto);
  }
}
