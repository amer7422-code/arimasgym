import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { CreateFinancialPeriodDto, ListFinancialPeriodsDto, PeriodReasonDto } from './financial-period.dto';
import { FinancialPeriodService } from './financial-period.service';
@Controller('finance/periods')
export class FinancialPeriodsController {
  constructor(private readonly periods: FinancialPeriodService) {}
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
