import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { StaffReportMonthQueryDto, StaffReportYearQueryDto, UpdateStaffScreenSettingsDto } from './staff-screens.dto';
import { StaffScreensService } from './staff-screens.service';

// HR-SCREENS-06: the switches of the staff screens, the full employee file, the staff reports and the trainer
// workspace. Each report needs the reports permission and the HR permission of the data it shows, in its branch.
@Controller('hr')
export class StaffScreensController {
  constructor(private readonly screens: StaffScreensService) {}

  // Every staff screen reads the switches to know what to show.
  @Get('screen-settings')
  settings() { return this.screens.settings(); }

  @Put('screen-settings') @RequirePermission('hr.screens.manage', { scope: 'org' })
  updateSettings(@CurrentStaff() actor: StaffContext, @Body() dto: UpdateStaffScreenSettingsDto) { return this.screens.updateSettings(actor, dto); }

  @Get('employees/:id/file') @RequirePermission('hr.employee.read', { scope: 'branch' })
  file(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string) { return this.screens.file(actor, id); }

  @Get('reports/headcount') @RequirePermission('report.view', 'hr.employee.read', { scope: 'branch' })
  headcount(@CurrentStaff() actor: StaffContext, @Query() q: StaffReportMonthQueryDto) { return this.screens.headcount(actor, q.branchId, q.year, q.month); }

  @Get('reports/attendance') @RequirePermission('report.view', 'hr.attendance.read', { scope: 'branch' })
  attendance(@CurrentStaff() actor: StaffContext, @Query() q: StaffReportMonthQueryDto) { return this.screens.attendanceMonth(actor, q.branchId, q.year, q.month); }

  @Get('reports/leaves') @RequirePermission('report.view', 'hr.leaves.read', { scope: 'branch' })
  leaves(@CurrentStaff() actor: StaffContext, @Query() q: StaffReportYearQueryDto) { return this.screens.leaveUsage(actor, q.branchId, q.year); }

  @Get('reports/payroll-cost') @RequirePermission('report.view', 'hr.payroll.read', { scope: 'branch' })
  payrollCost(@CurrentStaff() actor: StaffContext, @Query() q: StaffReportYearQueryDto) { return this.screens.payrollCost(actor, q.branchId, q.year); }

  // Any staff account; the service lets in trainers only (TRAINER role or trainer classification).
  @Get('trainer/me')
  trainer(@CurrentStaff() actor: StaffContext) { return this.screens.trainerWorkspace(actor); }
}
