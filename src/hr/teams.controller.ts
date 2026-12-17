import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { CreateStaffTeamDto, SetStaffTeamMembersDto, UpdateStaffTeamDto } from './teams.dto';
import { StaffTeamsService, type StaffTeamResponse } from './teams.service';

// HR-STAFF-02: teams of staff inside one branch.
@Controller('hr/teams')
export class StaffTeamsController {
  constructor(private readonly teams: StaffTeamsService) {}

  @Get() @RequirePermission('hr.teams.read', { scope: 'branch' })
  list(@CurrentStaff() actor: StaffContext, @Query('includeArchived') includeArchived?: string): Promise<StaffTeamResponse[]> {
    return this.teams.list(actor, includeArchived === 'true');
  }

  @Post() @RequirePermission('hr.teams.manage', { scope: 'branch' })
  create(@CurrentStaff() actor: StaffContext, @Body() dto: CreateStaffTeamDto): Promise<StaffTeamResponse> {
    return this.teams.create(actor, dto);
  }

  @Patch(':id') @RequirePermission('hr.teams.manage', { scope: 'branch' })
  update(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStaffTeamDto): Promise<StaffTeamResponse> {
    return this.teams.update(actor, id, dto);
  }

  @Put(':id/members') @RequirePermission('hr.teams.manage', { scope: 'branch' })
  setMembers(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetStaffTeamMembersDto): Promise<StaffTeamResponse> {
    return this.teams.setMembers(actor, id, dto.members);
  }
}
