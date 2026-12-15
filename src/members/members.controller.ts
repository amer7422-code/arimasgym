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
import type { MemberDetailResponse, MemberListItem, MemberPageResponse, MemberStatementLine } from './members.response';
import type { LeadConversionResponse, LeadPageResponse, LeadResponse, LeadWithFollowUpsResponse } from './leads.response';

@Controller('members')
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get()
  @RequirePermission('member.read', { scope: 'branch' })
  search(@CurrentStaff() staff: StaffContext, @Query() query: SearchMembersDto): Promise<MemberPageResponse> {
    return this.members.search(staff, query);
  }

  @Post()
  @RequirePermission('member.write', { scope: 'branch' })
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateMemberDto): Promise<MemberListItem> {
    return this.members.create(staff, dto);
  }

  @Get(':id')
  @RequirePermission('member.read', { scope: 'branch' })
  get(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<MemberDetailResponse> {
    return this.members.get(staff, id);
  }

  @Patch(':id')
  @RequirePermission('member.write', { scope: 'branch' })
  update(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMemberDto): Promise<MemberDetailResponse> {
    return this.members.update(staff, id, dto);
  }

  @Post(':id/transfer')
  @RequirePermission('member.write', { scope: 'branch' })
  transfer(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TransferMemberDto): Promise<MemberDetailResponse> {
    return this.members.transfer(staff, id, dto.homeBranchId);
  }

  @Get(':id/statement')
  @RequirePermission('member.finance.read', { scope: 'branch' })
  statement(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<MemberStatementLine[]> {
    return this.members.statement(staff, id);
  }
}

@Controller('leads')
@RequirePermission('lead.manage', { scope: 'branch' })
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Get()
  list(@CurrentStaff() staff: StaffContext, @Query() query: ListLeadsDto): Promise<LeadPageResponse> {
    return this.leads.list(staff, query);
  }

  @Post()
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateLeadDto): Promise<LeadResponse> {
    return this.leads.create(staff, dto);
  }

  @Patch(':id')
  update(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeadDto): Promise<LeadResponse> {
    return this.leads.update(staff, id, dto);
  }

  @Post(':id/follow-ups')
  followUp(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FollowUpDto): Promise<LeadWithFollowUpsResponse> {
    return this.leads.followUp(staff, id, dto);
  }

  @Post(':id/convert')
  @RequirePermission('lead.manage', 'member.write', { scope: 'branch' })
  convert(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConvertLeadDto): Promise<LeadConversionResponse> {
    return this.leads.convert(staff, id, dto);
  }
}
