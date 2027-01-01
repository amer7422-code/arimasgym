import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { CreateFollowUpDto, HealthProfileDto, ListFollowUpsDto, RecordContactDto, UpdateFollowUpDto } from './member-care.dto';
import { MemberCareService } from './member-care.service';
import type { FollowUpPageResponse, FollowUpResponse, HealthProfileResponse, MemberCodeResponse } from './member-care.response';

// MEM-ADD-002: follow-ups need member.followup.manage; the sport and health profile has its own read and
// write permissions because it holds health data.
@Controller('members/:memberId')
export class MemberCareController {
  constructor(private readonly care: MemberCareService) {}

  @Get('follow-ups')
  @RequirePermission('member.followup.manage', { scope: 'branch' })
  followUps(@CurrentStaff() staff: StaffContext, @Param('memberId', ParseUUIDPipe) memberId: string): Promise<FollowUpResponse[]> {
    return this.care.listForMember(staff, memberId);
  }

  @Post('follow-ups')
  @RequirePermission('member.followup.manage', { scope: 'branch' })
  createFollowUp(@CurrentStaff() staff: StaffContext, @Param('memberId', ParseUUIDPipe) memberId: string, @Body() dto: CreateFollowUpDto): Promise<FollowUpResponse> {
    return this.care.create(staff, memberId, dto);
  }

  // FOLLOW-UP-01: a contact that nobody had planned.
  @Post('contacts')
  @RequirePermission('member.followup.manage', { scope: 'branch' })
  recordContact(@CurrentStaff() staff: StaffContext, @Param('memberId', ParseUUIDPipe) memberId: string, @Body() dto: RecordContactDto): Promise<FollowUpResponse> {
    return this.care.recordContact(staff, memberId, dto);
  }

  @Get('member-code')
  @RequirePermission('member.read', { scope: 'branch' })
  memberCode(@CurrentStaff() staff: StaffContext, @Param('memberId', ParseUUIDPipe) memberId: string): Promise<MemberCodeResponse> {
    return this.care.memberCode(staff, memberId);
  }

  @Get('health-profile')
  @RequirePermission('member.health.read', { scope: 'branch' })
  health(@CurrentStaff() staff: StaffContext, @Param('memberId', ParseUUIDPipe) memberId: string): Promise<HealthProfileResponse> {
    return this.care.getHealth(staff, memberId);
  }

  @Put('health-profile')
  @RequirePermission('member.health.write', { scope: 'branch' })
  saveHealth(@CurrentStaff() staff: StaffContext, @Param('memberId', ParseUUIDPipe) memberId: string, @Body() dto: HealthProfileDto): Promise<HealthProfileResponse> {
    return this.care.saveHealth(staff, memberId, dto);
  }
}

@Controller('member-follow-ups')
@RequirePermission('member.followup.manage', { scope: 'branch' })
export class MemberFollowUpsController {
  constructor(private readonly care: MemberCareService) {}

  @Get()
  list(@CurrentStaff() staff: StaffContext, @Query() query: ListFollowUpsDto): Promise<FollowUpPageResponse> {
    return this.care.listForBranch(staff, query);
  }

  @Patch(':id')
  update(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateFollowUpDto): Promise<FollowUpResponse> {
    return this.care.update(staff, id, dto);
  }
}
