import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { CreateFinancialPeriodDto, ListFinancialPeriodsDto, PeriodReasonDto, UpdateFinancialPeriodSettingsDto } from './financial-period.dto';
import { FinancialPeriodService } from './financial-period.service';
import { FinancialMonthEndFinalizationService } from './financial-month-end-finalization.service';
import { OperatingCalendarRevisionService } from './operating-calendar-revision.service';
import { ReconcileOperatingCalendarDto } from './financial-period.dto';
@Controller('finance/periods')
export class FinancialPeriodsController {
  constructor(private readonly periods: FinancialPeriodService, private readonly monthEnd: FinancialMonthEndFinalizationService, private readonly calendarHistory: OperatingCalendarRevisionService) {}

  @Get('calendar-history/:branchId')
  @RequirePermission('finance.period.read', { scope: 'branch' })
  listCalendarHistory(@CurrentStaff() staff: StaffContext, @Param('branchId', ParseUUIDPipe) branchId: string) { return this.calendarHistory.list(staff, branchId); }

  @Post('calendar-history/:branchId/reconciliation/preview')
  @RequirePermission('finance.period.settings.manage', { scope: 'branch' })
  previewCalendarReconciliation(@CurrentStaff() staff: StaffContext, @Param('branchId', ParseUUIDPipe) branchId: string, @Body() dto: ReconcileOperatingCalendarDto) { return this.calendarHistory.previewReconciliation(staff, branchId, dto); }

  @Post('calendar-history/:branchId/reconciliation/confirm')
  @RequirePermission('finance.period.settings.manage', { scope: 'branch' })
  confirmCalendarReconciliation(@CurrentStaff() staff: StaffContext, @Param('branchId', ParseUUIDPipe) branchId: string, @Body() dto: ReconcileOperatingCalendarDto) { return this.calendarHistory.reconcileLegacy(staff, branchId, dto); }

  @Get('month-end/:branchId/completeness')
  @RequirePermission('finance.period.read', { scope: 'branch' })
  inspectMonthEnd(@CurrentStaff() staff: StaffContext, @Param('branchId', ParseUUIDPipe) branchId: string, @Query('year') year: string, @Query('month') month: string) { return this.monthEnd.inspectMonth(staff, branchId, Number(year), Number(month)); }

  @Get('month-end/:branchId')
  @RequirePermission('finance.period.read', { scope: 'branch' })
  listMonthEnd(@CurrentStaff() staff: StaffContext, @Param('branchId', ParseUUIDPipe) branchId: string) { return this.monthEnd.list(staff, branchId); }
  @Get('settings/:branchId')
  @RequirePermission('finance.period.read', { scope: 'branch' })
  getSettings(@CurrentStaff() staff: StaffContext, @Param('branchId', ParseUUIDPipe) branchId: string) { return this.periods.getSettings(staff, branchId); }

  @Put('settings/:branchId')
  @RequirePermission('finance.period.settings.manage', { scope: 'branch' })
  updateSettings(@CurrentStaff() staff: StaffContext, @Param('branchId', ParseUUIDPipe) branchId: string, @Body() dto: UpdateFinancialPeriodSettingsDto) { return this.periods.updateSettings(staff, branchId, dto); }

  @Get()
  @RequirePermission('finance.period.read', { scope: 'branch' })
  list(@CurrentStaff() staff: StaffContext, @Query() query: ListFinancialPeriodsDto) { return this.periods.list(staff, query.branchId); }
  @Post()
  @RequirePermission('finance.period.create', { scope: 'branch' })
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateFinancialPeriodDto) { return this.periods.create(staff, dto); }
  @Post(':id/review')
  @RequirePermission('finance.period.review', { scope: 'branch' })
  review(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PeriodReasonDto) { return this.periods.review(staff, id, dto); }
  @Post(':id/close')
  @RequirePermission('finance.period.close', { scope: 'branch' })
  close(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PeriodReasonDto) { return this.periods.close(staff, id, dto); }
  @Post(':id/reopen')
  @RequirePermission('finance.period.reopen', { scope: 'branch' })
  reopen(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PeriodReasonDto) { return this.periods.reopen(staff, id, dto); }
}
