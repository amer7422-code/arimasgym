import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentStaff } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { MarkNotificationsReadDto, type NotificationsResponse } from './notifications.dto';
import { NotificationsService } from './notifications.service';

// Any signed-in staff member may open the bell; each alert is filtered by the permission it needs, per branch.
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentStaff() staff: StaffContext): Promise<NotificationsResponse> {
    return this.notifications.list(staff);
  }

  @Post('read')
  @HttpCode(200)
  markRead(@CurrentStaff() staff: StaffContext, @Body() dto: MarkNotificationsReadDto): Promise<NotificationsResponse> {
    return this.notifications.markRead(staff, dto.keys);
  }

  @Post('read-all')
  @HttpCode(200)
  markAllRead(@CurrentStaff() staff: StaffContext): Promise<NotificationsResponse> {
    return this.notifications.markRead(staff, 'all');
  }
}
