import { Module } from '@nestjs/common';
import { MemberNotificationsController, StaffNotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { NotificationConsumerService } from './notification-consumer.service';

@Module({
  controllers: [StaffNotificationsController, MemberNotificationsController],
  providers: [NotificationsService, NotificationConsumerService],
})
export class NotificationsModule {}
