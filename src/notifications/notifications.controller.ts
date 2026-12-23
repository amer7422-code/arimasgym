import { Body, Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { MarkNotificationsReadDto, UpdateNotificationSettingsDto, type NotificationsResponse } from './notifications.dto';
import type { NotificationSettingsResponse } from './notification-settings';
import { NotificationsService } from './notifications.service';

// Any signed-in staff member may open the bell; each alert is filtered by the permission it needs, per branch.
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentStaff() staff: StaffContext): Promise<NotificationsResponse> {
    return this.notifications.list(staff);
  }

  // SET-NOTIFY-05: the club-wide switches and limits (Settings > notification centre).
  @Get('settings') @RequirePermission('role.manage', { scope: 'org' })
  settings(@CurrentStaff() staff: StaffContext): Promise<NotificationSettingsResponse> {
    return this.notifications.settings(staff);
  }

  @Put('settings') @RequirePermission('role.manage', { scope: 'org' })
  updateSettings(@CurrentStaff() staff: StaffContext, @Body() dto: UpdateNotificationSettingsDto): Promise<NotificationSettingsResponse> {
    return this.notifications.updateSettings(staff, dto);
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
