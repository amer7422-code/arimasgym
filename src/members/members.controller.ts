import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { LeadsService } from './leads.service';
import {
  ConvertLeadDto,
  CreateLeadDto,
  CreateMemberDto,
  FollowUpDto,
  ListLeadsDto,
  SearchMembersDto,
  TransferMemberDto,
  UpdateLeadDto,
  UpdateMemberDto,
} from './members.dto';
import { MembersService } from './members.service';

@Controller('members')
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get()
  @RequirePermission('member.read')
  search(@CurrentStaff() staff: StaffContext, @Query() query: SearchMembersDto) {
    return this.members.search(staff, query);
  }

  @Post()
  @RequirePermission('member.write')
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateMemberDto) {
    return this.members.create(staff, dto);
  }

  @Get(':id')
  @RequirePermission('member.read')
  get(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.members.get(staff, id);
  }

  @Patch(':id')
  @RequirePermission('member.write')
  update(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMemberDto) {
    return this.members.update(staff, id, dto);
  }

  @Post(':id/transfer')
  @RequirePermission('member.write')
  transfer(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TransferMemberDto) {
    return this.members.transfer(staff, id, dto.homeBranchId);
  }

  @Get(':id/statement')
  @RequirePermission('member.read')
  statement(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.members.statement(staff, id);
  }
}

@Controller('leads')
@RequirePermission('lead.manage')
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Get()
  list(@CurrentStaff() staff: StaffContext, @Query() query: ListLeadsDto) {
    return this.leads.list(staff, query);
  }

  @Post()
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateLeadDto) {
    return this.leads.create(staff, dto);
  }

  @Patch(':id')
  update(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeadDto) {
    return this.leads.update(staff, id, dto);
  }

  @Post(':id/follow-ups')
  followUp(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FollowUpDto) {
    return this.leads.followUp(staff, id, dto);
  }

  @Post(':id/convert')
  @RequirePermission('lead.manage', 'member.write')
  convert(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConvertLeadDto) {
    return this.leads.convert(staff, id, dto);
  }
}
