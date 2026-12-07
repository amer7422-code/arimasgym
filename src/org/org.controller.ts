import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { CreateBranchDto, CreateStaffDto, ResetStaffPasswordDto, SetAssignmentsDto, UpdateBranchDto, UpdateStaffDto } from './org.dto';
import { OrgService } from './org.service';
import type { BranchResponse, ResetStaffPasswordResponse, StaffResponse } from './org.response';

@Controller('branches')
export class BranchesController {
  constructor(private readonly org: OrgService) {}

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
