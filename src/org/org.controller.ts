import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { BranchScheduleService } from './branch-schedule.service';
import { CreateBranchClosureDto, CreateBranchDto, CreateStaffDto, RoleAccessQueryDto, SetBranchHoursDto, ResetStaffPasswordDto, SetAssignmentsDto, SetStaffPhotoDto, UpdateBranchDto, UpdateStaffDto } from './org.dto';
import { SetNotificationPreferencesDto, type NotificationPreferencesResponse } from '../notifications/notifications.dto';
import { OrgService } from './org.service';
import type { BranchClosureResponse, BranchResponse, BranchScheduleResponse, ResetStaffPasswordResponse, RoleAccessResponse, StaffPhotoResponse, StaffResponse } from './org.response';

@Controller('branches')
export class BranchesController {
  constructor(
    private readonly org: OrgService,
    private readonly schedule: BranchScheduleService,
  ) {}

  // Each staff member sees only the branches in their scope.
  @Get()
  list(@CurrentStaff() staff: StaffContext, @Query('includeInactive') includeInactive?: string): Promise<BranchResponse[]> {
    return this.org.listBranches(staff, includeInactive === 'true');
  }

  @Post()
  @RequirePermission('branch.manage', { scope: 'org' })
  create(@Body() dto: CreateBranchDto): Promise<BranchResponse> {
    return this.org.createBranch(dto);
  }

  @Patch(':id')
  @RequirePermission('branch.manage', { scope: 'org' })
  update(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBranchDto): Promise<BranchResponse> {
    return this.org.updateBranch(id, dto, staff.userId);
  }

  // F-52: weekly hours and upcoming closures, for any staff member with the branch in scope.
  @Get(':id/schedule')
  getSchedule(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<BranchScheduleResponse> {
    return this.schedule.get(staff, id);
  }

  // Replaces the whole week; an empty list means always open.
  @Put(':id/hours')
  @RequirePermission('branch.manage', { scope: 'org' })
  setHours(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetBranchHoursDto): Promise<BranchScheduleResponse> {
    return this.schedule.setHours(staff, id, dto);
  }

  @Post(':id/closures')
  @RequirePermission('branch.manage', { scope: 'org' })
  addClosure(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateBranchClosureDto): Promise<BranchClosureResponse> {
    return this.schedule.addClosure(staff, id, dto);
  }

  @Delete(':id/closures/:closureId')
  @RequirePermission('branch.manage', { scope: 'org' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeClosure(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Param('closureId', ParseUUIDPipe) closureId: string): Promise<void> {
    await this.schedule.removeClosure(staff, id, closureId);
  }
}

@Controller('staff')
export class StaffController {
  constructor(private readonly org: OrgService) {}

  @Get()
  @RequirePermission('staff.read', { scope: 'branch' })
  list(@CurrentStaff() staff: StaffContext): Promise<StaffResponse[]> {
    return this.org.listStaff(staff);
  }

  @Post()
  @RequirePermission('staff.create', 'staff.manage', { scope: 'branch' })
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateStaffDto): Promise<StaffResponse> {
    return this.org.createStaff(staff, dto);
  }

  @Patch('me')
  @RequirePermission('staff.self.update', { scope: 'branch' })
  updateOwnProfile(@CurrentStaff() staff: StaffContext, @Body() dto: UpdateStaffDto): Promise<StaffResponse> {
    return this.org.updateOwnStaffProfile(staff, dto);
  }

  // HR-STAFF-02: the pages and actions a role would open, shown on the add-staff screen before saving.
  @Get('role-access')
  @RequirePermission('staff.create', 'staff.manage', { scope: 'branch' })
  roleAccess(@CurrentStaff() staff: StaffContext, @Query() query: RoleAccessQueryDto): Promise<RoleAccessResponse> {
    return this.org.roleAccess(staff, query);
  }

  @Put('me/photo')
  @RequirePermission('staff.self.update', { scope: 'branch' })
  setOwnPhoto(@CurrentStaff() staff: StaffContext, @Body() dto: SetStaffPhotoDto): Promise<StaffPhotoResponse> {
    return this.org.setOwnPhoto(staff, dto.image);
  }

  @Get(':userId/photo')
  @RequirePermission('staff.read', { scope: 'branch' })
  photo(@CurrentStaff() staff: StaffContext, @Param('userId', ParseUUIDPipe) userId: string): Promise<StaffPhotoResponse> {
    return this.org.getPhoto(staff, userId);
  }

  @Put(':userId/photo')
  @RequirePermission('staff.update', 'staff.manage', { scope: 'branch' })
  setPhoto(@CurrentStaff() staff: StaffContext, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: SetStaffPhotoDto): Promise<StaffPhotoResponse> {
    return this.org.setPhoto(staff, userId, dto.image);
  }

  @Delete(':userId/photo')
  @RequirePermission('staff.update', 'staff.manage', { scope: 'branch' })
  removePhoto(@CurrentStaff() staff: StaffContext, @Param('userId', ParseUUIDPipe) userId: string): Promise<{ removed: boolean }> {
    return this.org.removePhoto(staff, userId);
  }

  @Patch(':userId')
  @RequirePermission('staff.update', 'staff.manage', { scope: 'branch' })
  update(@CurrentStaff() staff: StaffContext, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: UpdateStaffDto): Promise<StaffResponse> {
    return this.org.updateStaff(staff, userId, dto);
  }

  @Post(':userId/password')
  @RequirePermission('staff.password.reset', 'staff.manage', { scope: 'branch' })
  @HttpCode(HttpStatus.OK)
  resetPassword(@CurrentStaff() staff: StaffContext, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: ResetStaffPasswordDto): Promise<ResetStaffPasswordResponse> {
    return this.org.resetPassword(staff, userId, dto.password);
  }

  // NOTIF-RBAC-01: per-employee alert exceptions, managed like the rest of the employee's account.
  @Get(':userId/notification-preferences')
  @RequirePermission('staff.update', 'staff.manage', { scope: 'branch' })
  notificationPreferences(@CurrentStaff() staff: StaffContext, @Param('userId', ParseUUIDPipe) userId: string): Promise<NotificationPreferencesResponse> {
    return this.org.notificationPreferences(staff, userId);
  }

  @Put(':userId/notification-preferences')
  @RequirePermission('staff.update', 'staff.manage', { scope: 'branch' })
  setNotificationPreferences(@CurrentStaff() staff: StaffContext, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: SetNotificationPreferencesDto): Promise<NotificationPreferencesResponse> {
    return this.org.setNotificationPreferences(staff, userId, dto.preferences);
  }

  @Put(':userId/assignments')
  @RequirePermission('staff.manage', { scope: 'branch' })
  setAssignments(@CurrentStaff() staff: StaffContext, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: SetAssignmentsDto): Promise<StaffResponse> {
    return this.org.setAssignments(staff, userId, dto.assignments);
  }

  @Post(':userId/disable')
  @RequirePermission('staff.status', 'staff.manage', { scope: 'branch' })
  @HttpCode(HttpStatus.OK)
  disable(@CurrentStaff() staff: StaffContext, @Param('userId', ParseUUIDPipe) userId: string): Promise<StaffResponse> {
    return this.org.setStatus(staff, userId, 'DISABLED');
  }

  @Post(':userId/enable')
  @RequirePermission('staff.status', 'staff.manage', { scope: 'branch' })
  @HttpCode(HttpStatus.OK)
  enable(@CurrentStaff() staff: StaffContext, @Param('userId', ParseUUIDPipe) userId: string): Promise<StaffResponse> {
    return this.org.setStatus(staff, userId, 'ACTIVE');
  }
}
