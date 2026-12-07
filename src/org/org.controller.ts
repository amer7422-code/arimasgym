import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { BranchResourcesService } from './branch-resources.service';
import { BranchScheduleService } from './branch-schedule.service';
import { CreateBranchClosureDto, CreateBranchDto, CreateBranchResourceDto, UpdateBranchResourceDto, CreateStaffDto, SetBranchHoursDto, ResetStaffPasswordDto, SetAssignmentsDto, UpdateBranchDto, UpdateStaffDto } from './org.dto';
import { OrgService } from './org.service';
import type { BranchClosureResponse, BranchResourceResponse, BranchResponse, BranchScheduleResponse, ResetStaffPasswordResponse, StaffResponse } from './org.response';

@Controller('branches')
export class BranchesController {
  constructor(
    private readonly org: OrgService,
    private readonly schedule: BranchScheduleService,
    private readonly resources: BranchResourcesService,
  ) {}

  // Each staff member sees only the branches in their scope.
  @Get()
  list(@CurrentStaff() staff: StaffContext, @Query('includeInactive') includeInactive?: string): Promise<BranchResponse[]> {
    return this.org.listBranches(staff, includeInactive === 'true');
  }

  @Post()
  @RequirePermission('branch.manage')
  create(@Body() dto: CreateBranchDto): Promise<BranchResponse> {
    return this.org.createBranch(dto);
  }

  @Patch(':id')
  @RequirePermission('branch.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBranchDto): Promise<BranchResponse> {
    return this.org.updateBranch(id, dto);
  }

  // F-52: weekly hours and upcoming closures, for any staff member with the branch in scope.
  @Get(':id/schedule')
  getSchedule(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<BranchScheduleResponse> {
    return this.schedule.get(staff, id);
  }

  // Replaces the whole week; an empty list means always open.
  @Put(':id/hours')
  @RequirePermission('branch.manage')
  setHours(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetBranchHoursDto): Promise<BranchScheduleResponse> {
    return this.schedule.setHours(staff, id, dto);
  }

  @Post(':id/closures')
  @RequirePermission('branch.manage')
  addClosure(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateBranchClosureDto): Promise<BranchClosureResponse> {
    return this.schedule.addClosure(staff, id, dto);
  }

  @Delete(':id/closures/:closureId')
  @RequirePermission('branch.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeClosure(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Param('closureId', ParseUUIDPipe) closureId: string): Promise<void> {
    await this.schedule.removeClosure(staff, id, closureId);
  }

  // F-54: rooms, zones and resources. Any staff with the branch in scope may read.
  @Get(':id/resources')
  listResources(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Query('includeInactive') includeInactive?: string): Promise<BranchResourceResponse[]> {
    return this.resources.list(staff, id, includeInactive === 'true');
  }

  @Post(':id/resources')
  @RequirePermission('branch.manage')
  createResource(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateBranchResourceDto): Promise<BranchResourceResponse> {
    return this.resources.create(staff, id, dto);
  }

  @Patch(':id/resources/:resourceId')
  @RequirePermission('branch.manage')
  updateResource(
    @CurrentStaff() staff: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('resourceId', ParseUUIDPipe) resourceId: string,
    @Body() dto: UpdateBranchResourceDto,
  ): Promise<BranchResourceResponse> {
    return this.resources.update(staff, id, resourceId, dto);
  }

  @Post(':id/resources/:resourceId/deactivate')
  @RequirePermission('branch.manage')
  @HttpCode(HttpStatus.OK)
  deactivateResource(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Param('resourceId', ParseUUIDPipe) resourceId: string): Promise<BranchResourceResponse> {
    return this.resources.setActive(staff, id, resourceId, false);
  }

  @Post(':id/resources/:resourceId/reactivate')
  @RequirePermission('branch.manage')
  @HttpCode(HttpStatus.OK)
  reactivateResource(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Param('resourceId', ParseUUIDPipe) resourceId: string): Promise<BranchResourceResponse> {
    return this.resources.setActive(staff, id, resourceId, true);
  }
}

@Controller('staff')
@RequirePermission('staff.manage')
export class StaffController {
  constructor(private readonly org: OrgService) {}

  @Get()
  list(@CurrentStaff() staff: StaffContext): Promise<StaffResponse[]> {
    return this.org.listStaff(staff);
  }

  @Post()
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateStaffDto): Promise<StaffResponse> {
    return this.org.createStaff(staff, dto);
  }

  @Patch(':userId')
  update(@CurrentStaff() staff: StaffContext, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: UpdateStaffDto): Promise<StaffResponse> {
    return this.org.updateStaff(staff, userId, dto);
  }

  @Post(':userId/password')
  @HttpCode(HttpStatus.OK)
  resetPassword(@CurrentStaff() staff: StaffContext, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: ResetStaffPasswordDto): Promise<ResetStaffPasswordResponse> {
    return this.org.resetPassword(staff, userId, dto.password);
  }

  @Put(':userId/assignments')
  setAssignments(@CurrentStaff() staff: StaffContext, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: SetAssignmentsDto): Promise<StaffResponse> {
    return this.org.setAssignments(staff, userId, dto.assignments);
  }

  @Post(':userId/disable')
  @HttpCode(HttpStatus.OK)
  disable(@CurrentStaff() staff: StaffContext, @Param('userId', ParseUUIDPipe) userId: string): Promise<StaffResponse> {
    return this.org.setStatus(staff, userId, 'DISABLED');
  }

  @Post(':userId/enable')
  @HttpCode(HttpStatus.OK)
  enable(@CurrentStaff() staff: StaffContext, @Param('userId', ParseUUIDPipe) userId: string): Promise<StaffResponse> {
    return this.org.setStatus(staff, userId, 'ACTIVE');
  }
}
