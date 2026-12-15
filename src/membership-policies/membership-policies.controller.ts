import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { CreateMembershipPolicyDto, CreateMembershipPolicyVersionDto, MembershipPolicyListQueryDto } from './membership-policies.dto';
import { MembershipPoliciesService } from './membership-policies.service';
import type { MembershipPolicyPageResponse, MembershipPolicyResponse } from './membership-policies.response';

@Controller('membership-policies')
@RequirePermission('membership.policy.manage', { scope: 'mixed' })
export class MembershipPoliciesController {
  constructor(private readonly policies: MembershipPoliciesService) {}

  @Get()
  list(@CurrentStaff() staff: StaffContext, @Query() query: MembershipPolicyListQueryDto): Promise<MembershipPolicyPageResponse> {
    return this.policies.list(staff, query);
  }

  @Post()
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateMembershipPolicyDto): Promise<MembershipPolicyResponse> {
    return this.policies.create(staff, dto);
  }

  @Get(':id/versions')
  listVersions(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.policies.listVersions(staff, id);
  }

  @Get(':id')
  get(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<MembershipPolicyResponse> {
    return this.policies.get(staff, id);
  }

  @Post(':id/versions')
  createVersion(
    @CurrentStaff() staff: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateMembershipPolicyVersionDto,
  ): Promise<MembershipPolicyResponse> {
    return this.policies.createVersion(staff, id, dto);
  }
}
