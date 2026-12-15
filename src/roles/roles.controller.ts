import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import {
  CloneCustomRoleDto,
  CreateCustomRoleDto,
  ResetRolePermissionsDto,
  RolePermissionHistoryQueryDto,
  RolePermissionsQueryDto,
  SetRolePermissionsDto,
  UpdateCustomRoleDto,
} from './roles.dto';
import type { DeleteCustomRoleResponse, RolePermissionChangeResponse, RolePermissionsResponse, RoleSummary } from './roles.response';
import { RolesService } from './roles.service';

// SEC-RBAC-01 §7. role.manage is organization-level: a holder controls every role, so it is held only through an
// all-branch assignment (default: OWNER) and every change is audited.
@Controller('roles')
@RequirePermission('role.manage', { scope: 'org' })
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  list(): Promise<RoleSummary[]> {
    return this.roles.listRoles();
  }

  @Get('permissions')
  permissions(@Query() query: RolePermissionsQueryDto): Promise<RolePermissionsResponse> {
    return this.roles.permissions(query.branchId);
  }

  @Get('permissions/history')
  history(@Query() query: RolePermissionHistoryQueryDto): Promise<RolePermissionChangeResponse[]> {
    return this.roles.history(query.role, query.branchId);
  }

  // {role}: a system role (BRANCH_MANAGER, RECEPTIONIST, ACCOUNTANT, TRAINER, KIOSK) or a custom role's id.
  @Put(':role/permissions')
  @Idempotent()
  setPermissions(@CurrentStaff() staff: StaffContext, @Param('role') role: string, @Body() dto: SetRolePermissionsDto): Promise<RolePermissionsResponse> {
    return this.roles.setPermissions(staff, role, dto);
  }

  @Post(':role/permissions/reset')
  @HttpCode(HttpStatus.OK)
  reset(@CurrentStaff() staff: StaffContext, @Param('role') role: string, @Body() dto: ResetRolePermissionsDto): Promise<RolePermissionsResponse> {
    return this.roles.resetPermissions(staff, role, dto);
  }

  @Post()
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateCustomRoleDto): Promise<RoleSummary> {
    return this.roles.createCustomRole(staff, dto);
  }

  @Post(':id/clone')
  clone(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CloneCustomRoleDto): Promise<RoleSummary> {
    return this.roles.cloneCustomRole(staff, id, dto);
  }

  @Patch(':id')
  update(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCustomRoleDto): Promise<RoleSummary> {
    return this.roles.updateCustomRole(staff, id, dto);
  }

  @Delete(':id')
  remove(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<DeleteCustomRoleResponse> {
    return this.roles.deleteCustomRole(staff, id);
  }
}
