import { Module } from '@nestjs/common';
import { OutboxModule } from '../events/outbox.module';
import { MemberNotificationsController } from '../member-app/member-notifications.controller';
import { MemberNotificationsService } from '../member-app/member-notifications.service';
import { MemberSubscriptionSoldHandler } from '../member-app/member-subscription-sold.handler';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

// One Notifications domain boundary, with separate staff live-alert and Member-owned durable-inbox adapters.
// The staff center's source computation/read preferences are intentionally unchanged by NOT-002.
@Module({
  imports: [OutboxModule],
  controllers: [NotificationsController, MemberNotificationsController],
  providers: [NotificationsService, MemberNotificationsService, MemberSubscriptionSoldHandler],
})
export class NotificationsModule {}
