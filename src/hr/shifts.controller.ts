import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import {
  AssignShiftsDto,
  AttendanceSettingsQueryDto,
  ClearShiftsDto,
  CreateShiftTemplateDto,
  GenerateRotationDto,
  ShiftPlanQueryDto,
  UpdateAttendanceSettingsDto,
  UpdateShiftTemplateDto,
} from './shifts.dto';
import {
  ShiftsService,
  type AttendanceSettingsResponse,
  type ShiftPlanResponse,
  type ShiftTemplateResponse,
  type ShiftWriteResult,
} from './shifts.service';

// HR-SHIFTS-03: shift templates and the weekly plan of one branch.
@Controller('hr/shift-templates')
export class ShiftTemplatesController {
  constructor(private readonly shifts: ShiftsService) {}

  @Get() @RequirePermission('hr.shifts.read', { scope: 'branch' })
  list(
    @CurrentStaff() actor: StaffContext,
    @Query('branchId', new ParseUUIDPipe({ optional: true })) branchId?: string,
    @Query('includeArchived') includeArchived?: string,
  ): Promise<ShiftTemplateResponse[]> {
    return this.shifts.listTemplates(actor, branchId, includeArchived === 'true');
  }

  @Post() @RequirePermission('hr.shifts.manage', { scope: 'branch' })
  create(@CurrentStaff() actor: StaffContext, @Body() dto: CreateShiftTemplateDto): Promise<ShiftTemplateResponse> {
    return this.shifts.createTemplate(actor, dto);
  }

  @Patch(':id') @RequirePermission('hr.shifts.manage', { scope: 'branch' })
  update(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateShiftTemplateDto): Promise<ShiftTemplateResponse> {
    return this.shifts.updateTemplate(actor, id, dto);
  }

  @Delete(':id') @HttpCode(204) @RequirePermission('hr.shifts.manage', { scope: 'branch' })
  remove(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.shifts.deleteTemplate(actor, id);
  }
}

@Controller('hr/shifts')
export class ShiftPlanController {
  constructor(private readonly shifts: ShiftsService) {}

  @Get() @RequirePermission('hr.shifts.read', { scope: 'branch' })
  plan(@CurrentStaff() actor: StaffContext, @Query() q: ShiftPlanQueryDto): Promise<ShiftPlanResponse> {
    return this.shifts.plan(actor, q.branchId, q.from, q.to);
  }

  @Post('assign') @HttpCode(200) @RequirePermission('hr.shifts.manage', { scope: 'branch' })
  assign(@CurrentStaff() actor: StaffContext, @Body() dto: AssignShiftsDto): Promise<ShiftWriteResult> {
    return this.shifts.assign(actor, dto);
  }

  @Post('clear') @HttpCode(200) @RequirePermission('hr.shifts.manage', { scope: 'branch' })
  clear(@CurrentStaff() actor: StaffContext, @Body() dto: ClearShiftsDto): Promise<ShiftWriteResult> {
    return this.shifts.clear(actor, dto);
  }

  @Post('rotation') @HttpCode(200) @RequirePermission('hr.shifts.manage', { scope: 'branch' })
  rotation(@CurrentStaff() actor: StaffContext, @Body() dto: GenerateRotationDto): Promise<ShiftWriteResult> {
    return this.shifts.rotation(actor, dto);
  }

  @Get('settings') @RequirePermission('hr.shifts.read', { scope: 'branch' })
  settings(@CurrentStaff() actor: StaffContext, @Query() q: AttendanceSettingsQueryDto): Promise<AttendanceSettingsResponse> {
    return this.shifts.settings(actor, q.branchId);
  }

  @Put('settings') @RequirePermission('hr.shifts.manage', { scope: 'branch' })
  updateSettings(@CurrentStaff() actor: StaffContext, @Body() dto: UpdateAttendanceSettingsDto): Promise<AttendanceSettingsResponse> {
    return this.shifts.updateSettings(actor, dto);
  }
}
