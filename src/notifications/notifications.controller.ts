import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { CurrentMemberId, CurrentStaff, MemberRoute } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { ListNotificationsDto, NotificationPreferenceDto } from './notifications.dto';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class StaffNotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentStaff() staff: StaffContext, @Query() query: ListNotificationsDto) {
    return this.notifications.listStaff(staff, query);
  }

  @Get('unread-count')
  unreadCount(@CurrentStaff() staff: StaffContext) {
    return this.notifications.unreadStaff(staff);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  markRead(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.markStaff(staff, id, 'read');
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  archive(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.markStaff(staff, id, 'archive');
  }

  @Get('preferences')
  preferences(@CurrentStaff() staff: StaffContext) {
    return this.notifications.preferences(staff.userId);
  }

  @Put('preferences')
  setPreference(@CurrentStaff() staff: StaffContext, @Body() dto: NotificationPreferenceDto) {
    return this.notifications.setPreference(staff.userId, dto);
  }
}

@Controller('member/me/notifications')
@MemberRoute()
export class MemberNotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentMemberId() memberId: string, @Query() query: ListNotificationsDto) {
    return this.notifications.listMember(memberId, query);
  }

  @Get('unread-count')
  unreadCount(@CurrentMemberId() memberId: string) {
    return this.notifications.unreadMember(memberId);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  markRead(@CurrentMemberId() memberId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.markMember(memberId, id, 'read');
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  archive(@CurrentMemberId() memberId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.markMember(memberId, id, 'archive');
  }

  @Get('preferences')
  preferences(@CurrentMemberId() memberId: string) {
    return this.notifications.memberPreferences(memberId);
  }

  @Put('preferences')
  setPreference(@CurrentMemberId() memberId: string, @Body() dto: NotificationPreferenceDto) {
    return this.notifications.setMemberPreference(memberId, dto);
  }
}
