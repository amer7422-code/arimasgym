import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { MemberPointsAdjustDto, MemberPointsRedeemDto } from './members.dto';
import type { MemberPointsResponse } from './members.response';
import { MemberPointsService } from './points.service';

// SUB-POINTS-01: the member's points. Anyone who may see the member sees the balance; swapping points for free days
// and changing them by hand each need their own permission, held by the owner until he grants it in Roles.
@Controller('members')
export class MemberPointsController {
  constructor(private readonly points: MemberPointsService) {}

  @Get(':id/points')
  @RequirePermission('member.read', { scope: 'branch' })
  view(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<MemberPointsResponse> {
    return this.points.view(staff, id);
  }

  @Post(':id/points/redeem')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('member.points.redeem', { scope: 'branch' })
  redeem(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MemberPointsRedeemDto): Promise<MemberPointsResponse> {
    return this.points.redeem(staff, id, dto);
  }

  @Post(':id/points/adjust')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('member.points.adjust', { scope: 'branch' })
  adjust(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MemberPointsAdjustDto): Promise<MemberPointsResponse> {
    return this.points.adjust(staff, id, dto);
  }
}
