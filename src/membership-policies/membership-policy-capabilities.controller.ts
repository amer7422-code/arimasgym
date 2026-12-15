import { Body,Controller,Get,Param,Put,Query } from '@nestjs/common';
import { CurrentStaff,RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { MembershipPolicyCapabilityScopeQueryDto,UpdateMembershipPolicyCapabilitySettingDto } from './membership-policy-capabilities.dto';
import { MembershipPolicyCapabilitiesService } from './membership-policy-capabilities.service';
@Controller('membership-policies/capabilities')
@RequirePermission('membership.policy.manage', { scope: 'mixed' })
export class MembershipPolicyCapabilitiesController{
constructor(private readonly service:MembershipPolicyCapabilitiesService){}
@Get() list(@CurrentStaff() staff:StaffContext,@Query() q:MembershipPolicyCapabilityScopeQueryDto){return this.service.list(staff,q);}
@Get(':key/versions') versions(@CurrentStaff() staff:StaffContext,@Param('key') key:string,@Query() q:MembershipPolicyCapabilityScopeQueryDto){return this.service.versions(staff,key,q);}
@Get(':key') get(@CurrentStaff() staff:StaffContext,@Param('key') key:string,@Query() q:MembershipPolicyCapabilityScopeQueryDto){return this.service.get(staff,key,q);}
@Put(':key') update(@CurrentStaff() staff:StaffContext,@Param('key') key:string,@Body() dto:UpdateMembershipPolicyCapabilitySettingDto){return this.service.update(staff,key,dto);}
}