import { Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { CurrentMemberId, MemberRoute } from '../auth/decorators';
import { MemberNotificationsService } from './member-notifications.service';

@Controller('member/notifications')
@MemberRoute()
export class MemberNotificationsController {
  constructor(private readonly notifications: MemberNotificationsService) {}

  @Get()
  list(
    @CurrentMemberId() memberId: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.notifications.list(memberId, cursor, limit);
  }

  @Get('unread-count')
  unreadCount(@CurrentMemberId() memberId: string) {
    return this.notifications.unreadCount(memberId);
  }

  @Patch('read-all')
  markAllRead(@CurrentMemberId() memberId: string) {
    return this.notifications.markAllRead(memberId);
  }

  @Patch(':id/read')
  markRead(
    @CurrentMemberId() memberId: string,
    @Param('id', ParseUUIDPipe) notificationId: string,
  ) {
    return this.notifications.markRead(memberId, notificationId);
  }
}
