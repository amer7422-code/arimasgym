import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import {
  ApproveLeaveDto,
  CreateLeaveRequestDto,
  CreateLeaveTypeDto,
  LeaveBalancesQueryDto,
  LeaveRequestsQueryDto,
  LeaveTypesQueryDto,
  MyLeavesQueryDto,
  RejectLeaveDto,
  SetLeaveAllowanceDto,
  UpdateLeaveTypeDto,
} from './leaves.dto';
import {
  LeavesService,
  type LeaveAllowanceResponse,
  type LeaveBalancesResponse,
  type LeaveRequestResponse,
  type LeaveTypeResponse,
  type MyLeavesResponse,
} from './leaves.service';

// HR-LEAVES-04: the kinds of leave are the same in every branch; any staff account may read them for its own
// request form.
@Controller('hr/leave-types')
export class LeaveTypesController {
  constructor(private readonly leaves: LeavesService) {}

  @Get()
  list(@Query() q: LeaveTypesQueryDto): Promise<LeaveTypeResponse[]> {
    return this.leaves.listTypes(q.includeArchived === 'true');
  }

  @Post() @RequirePermission('hr.leaves.manage', { scope: 'org' })
  create(@Body() dto: CreateLeaveTypeDto): Promise<LeaveTypeResponse> {
    return this.leaves.createType(dto);
  }

  @Patch(':id') @RequirePermission('hr.leaves.manage', { scope: 'org' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeaveTypeDto): Promise<LeaveTypeResponse> {
    return this.leaves.updateType(id, dto);
  }
}

@Controller('hr/leaves')
export class LeavesController {
  constructor(private readonly leaves: LeavesService) {}

  @Get() @RequirePermission('hr.leaves.read', { scope: 'branch' })
  list(@CurrentStaff() actor: StaffContext, @Query() q: LeaveRequestsQueryDto): Promise<LeaveRequestResponse[]> {
    return this.leaves.list(actor, q);
  }

  @Get('balances') @RequirePermission('hr.leaves.read', { scope: 'branch' })
  balances(@CurrentStaff() actor: StaffContext, @Query() q: LeaveBalancesQueryDto): Promise<LeaveBalancesResponse> {
    return this.leaves.balances(actor, q.branchId, q.year);
  }

  // The caller's own balances and requests: any staff account with an employee file, never the kiosk.
  @Get('me')
  mine(@CurrentStaff() actor: StaffContext, @Query() q: MyLeavesQueryDto): Promise<MyLeavesResponse> {
    return this.leaves.mine(actor, q.year);
  }

  // Anyone may ask for their own leave; the service checks hr.leaves.approve for anyone else's.
  @Post()
  create(@CurrentStaff() actor: StaffContext, @Body() dto: CreateLeaveRequestDto): Promise<LeaveRequestResponse> {
    return this.leaves.create(actor, dto);
  }

  @Post(':id/approve') @HttpCode(200) @RequirePermission('hr.leaves.approve', { scope: 'branch' })
  approve(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ApproveLeaveDto): Promise<LeaveRequestResponse> {
    return this.leaves.decide(actor, id, 'APPROVED', dto.note ?? null);
  }

  @Post(':id/reject') @HttpCode(200) @RequirePermission('hr.leaves.approve', { scope: 'branch' })
  reject(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectLeaveDto): Promise<LeaveRequestResponse> {
    return this.leaves.decide(actor, id, 'REJECTED', dto.note);
  }

  // The employee withdraws a waiting request of their own; the service checks hr.leaves.approve for anything else.
  @Post(':id/cancel') @HttpCode(200)
  cancel(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<LeaveRequestResponse> {
    return this.leaves.cancel(actor, id);
  }

  @Put('allowances') @RequirePermission('hr.leaves.manage', { scope: 'org' })
  setAllowance(@CurrentStaff() actor: StaffContext, @Body() dto: SetLeaveAllowanceDto): Promise<LeaveAllowanceResponse> {
    return this.leaves.setAllowance(actor, dto);
  }
}
