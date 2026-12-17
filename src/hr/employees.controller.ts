import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { CloseEmploymentPeriodDto, ClosePlacementDto, CreateEmployeeDto, CreateEmploymentPeriodDto, CreatePlacementDto, TransferPlacementDto, UpdateEmployeeDto } from './employees.dto';
import { EmployeesService } from './employees.service';

@Controller('hr/employees')
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}
  @Get() @RequirePermission('hr.employee.read', { scope: 'branch' })
  list(@CurrentStaff() actor: StaffContext) { return this.employees.list(actor); }
  @Get(':id') @RequirePermission('hr.employee.read', { scope: 'branch' })
  get(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string) { return this.employees.get(actor, id); }
  @Post() @RequirePermission('hr.employee.manage', { scope: 'branch' })
  create(@CurrentStaff() actor: StaffContext, @Body() dto: CreateEmployeeDto) { return this.employees.create(actor, dto); }
  @Patch(':id') @RequirePermission('hr.employee.manage', { scope: 'branch' })
  update(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEmployeeDto) { return this.employees.update(actor, id, dto); }
}

@Controller('hr/employment-periods')
export class EmploymentPeriodsController {
  constructor(private readonly employees: EmployeesService) {}
  @Patch(':id/close') @RequirePermission('hr.employment.manage', { scope: 'branch' })
  close(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CloseEmploymentPeriodDto) { return this.employees.closePeriod(actor, id, dto.endsOn); }
  @Get() @RequirePermission('hr.employee.read', { scope: 'branch' })
  list(@CurrentStaff() actor: StaffContext, @Query('employeeProfileId', new ParseUUIDPipe({ optional: true })) employeeProfileId?: string) { return this.employees.periods(actor, employeeProfileId); }
  @Post() @RequirePermission('hr.employment.manage', { scope: 'branch' })
  create(@CurrentStaff() actor: StaffContext, @Body() dto: CreateEmploymentPeriodDto) { return this.employees.createPeriod(actor, dto); }
}

@Controller('hr/placements')
export class EmploymentPlacementsController {
  constructor(private readonly employees: EmployeesService) {}
  @Patch(':id/close') @RequirePermission('hr.employment.manage', { scope: 'branch' })
  close(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ClosePlacementDto) { return this.employees.closePlacement(actor, id, dto.endsOn); }
  @Post() @RequirePermission('hr.employment.manage', { scope: 'branch' })
  create(@CurrentStaff() actor: StaffContext, @Body() dto: CreatePlacementDto) { return this.employees.createPlacement(actor, dto); }
  // HR-SCREENS-06: one step for a move between branches (close the current main workplace, open the new one).
  @Post('transfer') @HttpCode(200) @RequirePermission('hr.employment.manage', { scope: 'branch' })
  transfer(@CurrentStaff() actor: StaffContext, @Body() dto: TransferPlacementDto) { return this.employees.transfer(actor, dto); }
}
