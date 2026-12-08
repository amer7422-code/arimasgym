import { Module } from '@nestjs/common';
import { MemberNotificationsController, StaffNotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  controllers: [StaffNotificationsController, MemberNotificationsController],
  providers: [NotificationsService],
})
export class NotificationsModule {}
