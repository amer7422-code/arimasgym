import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { LeadAssignService } from './lead-assign.service';
import { LeadViewsService } from './lead-views.service';
import { LeadsService } from './leads.service';
import {
  AssignLeadsDto,
  ConvertLeadDto,
  CreateLeadDto,
  InviteAllowanceQueryDto,
  InviteOverrideDecisionDto,
  InviteOverrideRequestDto,
  CreateMemberDto,
  FollowUpDto,
  ImportLeadsDto,
  LeadBoardQueryDto,
  LeadBranchQueryDto,
  LeadCalendarQueryDto,
  LeadFunnelQueryDto,
  ListLeadsDto,
  SearchMembersDto,
  SetMemberPhotoDto,
  TransferMemberDto,
  UpdateLeadDto,
  UpdateMemberDto,
} from './members.dto';
import { MembersService } from './members.service';
import type { MemberDetailResponse, MemberListItem, MemberPageResponse, MemberPhotoResponse, MemberStatementLine } from './members.response';
import type {
  AssignLeadsResponse, ImportLeadsResponse, InviteAllowanceResponse, InviteCardResponse, InviteOverrideRequestResponse, LeadBoardResponse, LeadCalendarResponse, LeadConversionResponse, LeadFunnelResponse,
  LeadPageResponse, LeadResponse, LeadSourcesResponse, LeadStaffResponse, LeadWithFollowUpsResponse,
} from './leads.response';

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
    return this.members.transfer(staff, id, dto.homeBranchId, dto.moveSubscriptions !== false);
  }

  @Get(':id/statement')
  @RequirePermission('member.finance.read', { scope: 'branch' })
  statement(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<MemberStatementLine[]> {
    return this.members.statement(staff, id);
  }

  // MEM-ADD-004: staff who may see the member may see the photo, to recognise them at the desk.
  @Get(':id/photo')
  @RequirePermission('member.read', { scope: 'branch' })
  photo(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<MemberPhotoResponse> {
    return this.members.getPhoto(staff, id);
  }

  @Put(':id/photo')
  @RequirePermission('member.write', { scope: 'branch' })
  setPhoto(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetMemberPhotoDto): Promise<MemberPhotoResponse> {
    return this.members.setPhoto(staff, id, dto.image);
  }

  @Delete(':id/photo')
  @RequirePermission('member.write', { scope: 'branch' })
  removePhoto(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<{ removed: boolean }> {
    return this.members.removePhoto(staff, id);
  }
}

@Controller('leads')
@RequirePermission('lead.manage', { scope: 'branch' })
export class LeadsController {
  constructor(private readonly leads: LeadsService, private readonly views: LeadViewsService, private readonly assigning: LeadAssignService) {}

  @Get()
  list(@CurrentStaff() staff: StaffContext, @Query() query: ListLeadsDto): Promise<LeadPageResponse> {
    return this.leads.list(staff, query);
  }

  @Post()
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateLeadDto): Promise<LeadResponse> {
    return this.leads.create(staff, dto);
  }

  // LEADS-01: the same leads by stage, by follow-up day and in numbers, and the names offered for a source.
  @Get('board')
  board(@CurrentStaff() staff: StaffContext, @Query() query: LeadBoardQueryDto): Promise<LeadBoardResponse> {
    return this.views.board(staff, query);
  }

  @Get('calendar')
  calendar(@CurrentStaff() staff: StaffContext, @Query() query: LeadCalendarQueryDto): Promise<LeadCalendarResponse> {
    return this.views.calendar(staff, query);
  }

  @Get('funnel')
  funnel(@CurrentStaff() staff: StaffContext, @Query() query: LeadFunnelQueryDto): Promise<LeadFunnelResponse> {
    return this.views.funnel(staff, query);
  }

  @Get('sources')
  sources(@CurrentStaff() staff: StaffContext, @Query() query: LeadBranchQueryDto): Promise<LeadSourcesResponse> {
    return this.views.sources(staff, query);
  }

  // LEADS-02: who the leads of the branch can be given to, and giving them. Without lead.assign the service lets a
  // person take a lead that nobody has, or give back their own.
  @Get('staff')
  staff(@CurrentStaff() staff: StaffContext, @Query() query: LeadBranchQueryDto): Promise<LeadStaffResponse> {
    return this.assigning.staff(staff, query);
  }

  @Post('assign')
  @HttpCode(HttpStatus.OK)
  assign(@CurrentStaff() staff: StaffContext, @Body() dto: AssignLeadsDto): Promise<AssignLeadsResponse> {
    return this.assigning.assign(staff, dto);
  }

  // LEADS-01: leads from a CSV file; needs the import permission as well, like the members import.
  @Post('import')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('lead.manage', 'import.run', { scope: 'branch' })
  importLeads(@CurrentStaff() staff: StaffContext, @Body() dto: ImportLeadsDto): Promise<ImportLeadsResponse> {
    return this.views.importLeads(staff, dto);
  }

  // REF-001: before inviting, whether the feature is on and how many invitations the member has left.
  @Get('invite-allowance')
  @RequirePermission('lead.manage', 'member.read', { scope: 'branch' })
  inviteAllowance(@CurrentStaff() staff: StaffContext, @Query() query: InviteAllowanceQueryDto): Promise<InviteAllowanceResponse> {
    return this.leads.inviteAllowance(staff, query);
  }

  // SUB-INVITES-02: an invitation a limit stopped, sent for the approval of a holder of lead.invite.override.
  @Post('invite-override-requests')
  requestOverride(@CurrentStaff() staff: StaffContext, @Body() dto: InviteOverrideRequestDto): Promise<InviteOverrideRequestResponse> {
    return this.leads.requestOverride(staff, dto);
  }

  @Post('invite-override-requests/:id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('lead.invite.override', { scope: 'branch' })
  approveOverride(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: InviteOverrideDecisionDto): Promise<InviteOverrideRequestResponse> {
    return this.leads.decideOverride(staff, id, true, dto);
  }

  @Post('invite-override-requests/:id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('lead.invite.override', { scope: 'branch' })
  rejectOverride(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: InviteOverrideDecisionDto): Promise<InviteOverrideRequestResponse> {
    return this.leads.decideOverride(staff, id, false, dto);
  }

  @Post('invite-override-requests/:id/withdraw')
  @HttpCode(HttpStatus.OK)
  withdrawOverride(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<InviteOverrideRequestResponse> {
    return this.leads.withdrawOverride(staff, id);
  }

  // REF-001: the invited friend's pass picture.
  @Get(':id/invite-card')
  inviteCard(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<InviteCardResponse> {
    return this.leads.inviteCard(staff, id);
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
