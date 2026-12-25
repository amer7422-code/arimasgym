import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import {
  ApproveExpenseDto,
  CreateExpenseCategoryDto,
  ExpenseSettingsQueryDto,
  ListExpensesDto,
  RecordExpenseDto,
  RejectExpenseDto,
  ReverseExpenseDto,
  UpdateExpenseCategoryDto,
  UpdateExpenseSettingsDto,
} from './expenses.dto';
import type {
  ExpenseAccountResponse,
  ExpenseCategoryResponse,
  ExpenseOptionsResponse,
  ExpensePageResponse,
  ExpenseResponse,
  ExpenseSettingsResponse,
} from './expenses.response';
import { ExpensesService } from './expenses.service';

// EXP-01: what the club spends. The fixed paths come before ':id', which would otherwise take them. Every step has its
// own permission; the service also refuses a decision to the person who recorded the expense. The routes hold no
// screen of their own, so a staff app can use them as they are.
@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get('options') @RequirePermission('expense.read', { scope: 'branch' })
  options(@CurrentStaff() actor: StaffContext, @Query() q: ExpenseSettingsQueryDto): Promise<ExpenseOptionsResponse> {
    return this.expenses.options(actor, q.branchId);
  }

  @Get('settings') @RequirePermission('expense.settings.manage', { scope: 'org' })
  settings(@CurrentStaff() actor: StaffContext, @Query() q: ExpenseSettingsQueryDto): Promise<ExpenseSettingsResponse> {
    return this.expenses.settings(actor, q.branchId);
  }

  @Put('settings') @RequirePermission('expense.settings.manage', { scope: 'org' })
  updateSettings(@CurrentStaff() actor: StaffContext, @Body() dto: UpdateExpenseSettingsDto): Promise<ExpenseSettingsResponse> {
    return this.expenses.updateSettings(actor, dto);
  }

  // Active and switched-off categories, for the filter and the settings screen.
  @Get('categories') @RequirePermission('expense.read', { scope: 'branch' })
  categories(): Promise<ExpenseCategoryResponse[]> {
    return this.expenses.categories();
  }

  @Post('categories') @RequirePermission('expense.settings.manage', { scope: 'org' })
  createCategory(@Body() dto: CreateExpenseCategoryDto): Promise<ExpenseCategoryResponse> {
    return this.expenses.createCategory(dto);
  }

  @Patch('categories/:id') @RequirePermission('expense.settings.manage', { scope: 'org' })
  updateCategory(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateExpenseCategoryDto): Promise<ExpenseCategoryResponse> {
    return this.expenses.updateCategory(id, dto);
  }

  // The expense accounts a category may post to.
  @Get('accounts') @RequirePermission('expense.settings.manage', { scope: 'org' })
  accounts(): Promise<ExpenseAccountResponse[]> {
    return this.expenses.accounts();
  }

  @Get() @RequirePermission('expense.read', { scope: 'branch' })
  list(@CurrentStaff() actor: StaffContext, @Query() q: ListExpensesDto): Promise<ExpensePageResponse> {
    return this.expenses.list(actor, q);
  }

  @Post() @Idempotent() @RequirePermission('expense.read', 'expense.record', { scope: 'branch' })
  record(@CurrentStaff() actor: StaffContext, @Body() dto: RecordExpenseDto): Promise<ExpenseResponse> {
    return this.expenses.record(actor, dto);
  }

  @Post(':id/approve') @HttpCode(200) @Idempotent() @RequirePermission('expense.approve', { scope: 'branch' })
  approve(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ApproveExpenseDto): Promise<ExpenseResponse> {
    return this.expenses.approve(actor, id, dto.note);
  }

  @Post(':id/reject') @HttpCode(200) @RequirePermission('expense.approve', { scope: 'branch' })
  reject(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectExpenseDto): Promise<ExpenseResponse> {
    return this.expenses.reject(actor, id, dto.note);
  }

  // The person who recorded it takes it back before anyone decides.
  @Post(':id/withdraw') @HttpCode(200) @RequirePermission('expense.record', { scope: 'branch' })
  withdraw(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<ExpenseResponse> {
    return this.expenses.withdraw(actor, id);
  }

  @Post(':id/reverse') @HttpCode(200) @Idempotent() @RequirePermission('expense.reverse', { scope: 'branch' })
  reverse(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReverseExpenseDto): Promise<ExpenseResponse> {
    return this.expenses.reverse(actor, id, dto.reason);
  }
}
