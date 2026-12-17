import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import {
  AddPayrollLineDto,
  CalculatePayrollDto,
  MyPayrollQueryDto,
  PayPayrollDto,
  PayrollPeriodsQueryDto,
  RemovePayrollLineDto,
  ReturnPayrollDto,
  UpdatePayrollSettingsDto,
} from './payroll.dto';
import {
  PayrollService,
  type MyPayrollResponse,
  type PayrollPeriodResponse,
  type PayrollPeriodSummary,
  type PayrollSettingsResponse,
} from './payroll.service';

// HR-PAYROLL-05: monthly payroll. Each step has its own permission; the service also refuses a step to the person
// who did the step before it, and to anyone whose own payslip is in the month.
@Controller('hr/payroll')
export class PayrollController {
  constructor(private readonly payroll: PayrollService) {}

  // The owner's payroll settings; any staff account may read them (they hold no amounts).
  @Get('settings')
  settings(): Promise<PayrollSettingsResponse> {
    return this.payroll.settings();
  }

  @Put('settings') @RequirePermission('hr.payroll.manage', { scope: 'org' })
  updateSettings(@CurrentStaff() actor: StaffContext, @Body() dto: UpdatePayrollSettingsDto): Promise<PayrollSettingsResponse> {
    return this.payroll.updateSettings(actor, dto);
  }

  // The caller's own payslips of approved months, when the owner lets staff see them. Never the kiosk.
  @Get('me')
  mine(@CurrentStaff() actor: StaffContext, @Query() q: MyPayrollQueryDto): Promise<MyPayrollResponse> {
    return this.payroll.mine(actor, q.year);
  }

  @Get('periods') @RequirePermission('hr.payroll.read', { scope: 'branch' })
  list(@CurrentStaff() actor: StaffContext, @Query() q: PayrollPeriodsQueryDto): Promise<PayrollPeriodSummary[]> {
    return this.payroll.list(actor, q.branchId, q.year);
  }

  @Post('periods/calculate') @HttpCode(200) @RequirePermission('hr.payroll.read', 'hr.payroll.calculate', { scope: 'branch' })
  calculate(@CurrentStaff() actor: StaffContext, @Body() dto: CalculatePayrollDto): Promise<PayrollPeriodResponse> {
    return this.payroll.calculate(actor, dto);
  }

  @Get('periods/:id') @RequirePermission('hr.payroll.read', { scope: 'branch' })
  get(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<PayrollPeriodResponse> {
    return this.payroll.get(actor, id);
  }

  @Post('periods/:id/lines') @HttpCode(200) @RequirePermission('hr.payroll.read', 'hr.payroll.calculate', { scope: 'branch' })
  addLine(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddPayrollLineDto): Promise<PayrollPeriodResponse> {
    return this.payroll.addLine(actor, id, dto);
  }

  @Post('periods/:id/lines/:lineId/remove') @HttpCode(200) @RequirePermission('hr.payroll.read', 'hr.payroll.calculate', { scope: 'branch' })
  removeLine(
    @CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Param('lineId', ParseUUIDPipe) lineId: string, @Body() dto: RemovePayrollLineDto,
  ): Promise<PayrollPeriodResponse> {
    return this.payroll.removeLine(actor, id, lineId, dto.reason);
  }

  @Post('periods/:id/review') @HttpCode(200) @RequirePermission('hr.payroll.read', 'hr.payroll.review', { scope: 'branch' })
  review(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<PayrollPeriodResponse> {
    return this.payroll.review(actor, id);
  }

  @Post('periods/:id/return') @HttpCode(200) @RequirePermission('hr.payroll.read', 'hr.payroll.review', { scope: 'branch' })
  returnToCalculation(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReturnPayrollDto): Promise<PayrollPeriodResponse> {
    return this.payroll.returnToCalculation(actor, id, dto.note);
  }

  @Post('periods/:id/approve') @HttpCode(200) @RequirePermission('hr.payroll.approve', { scope: 'org' })
  approve(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<PayrollPeriodResponse> {
    return this.payroll.approve(actor, id);
  }

  @Post('periods/:id/slips/:slipId/pay') @HttpCode(200) @RequirePermission('hr.payroll.read', 'hr.payroll.disburse', { scope: 'branch' })
  pay(
    @CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Param('slipId', ParseUUIDPipe) slipId: string, @Body() dto: PayPayrollDto,
  ): Promise<PayrollPeriodResponse> {
    return this.payroll.pay(actor, id, slipId, dto);
  }

  @Post('periods/:id/pay-all') @HttpCode(200) @RequirePermission('hr.payroll.read', 'hr.payroll.disburse', { scope: 'branch' })
  payAll(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PayPayrollDto): Promise<PayrollPeriodResponse> {
    return this.payroll.payAll(actor, id, dto);
  }
}
