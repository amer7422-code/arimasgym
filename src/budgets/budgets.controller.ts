import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import { BudgetMonthDto, CopyBudgetsDto, SaveBudgetsDto } from "./budgets.dto";
import type { BudgetsResponse } from "./budgets.response";
import { BudgetsService } from "./budgets.service";

// FIN-PAGES-01: monthly budgets of a branch's expense categories.
@Controller("budgets")
export class BudgetsController {
  constructor(private readonly budgets: BudgetsService) {}

  @Get()
  @RequirePermission("budget.read", { scope: "branch" })
  read(
    @CurrentStaff() actor: StaffContext,
    @Query() q: BudgetMonthDto,
  ): Promise<BudgetsResponse> {
    return this.budgets.read(actor, q.branchId, q.month);
  }

  @Put()
  @RequirePermission("budget.read", "budget.manage", { scope: "branch" })
  save(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: SaveBudgetsDto,
  ): Promise<BudgetsResponse> {
    return this.budgets.save(actor, dto);
  }

  @Post("copy")
  @HttpCode(200)
  @RequirePermission("budget.read", "budget.manage", { scope: "branch" })
  copy(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: CopyBudgetsDto,
  ): Promise<BudgetsResponse> {
    return this.budgets.copy(actor, dto);
  }
}
