import { Module } from '@nestjs/common';
import { OutboxModule } from '../events/outbox.module';
import { WhatsappAccountsService } from './accounts.service';
import { WhatsappAutomationsService } from './automations.service';
import { WhatsappConsentService } from './consent.service';
import { WhatsappDailySummaryService } from './daily-summary.service';
import { WhatsappInboxController } from './inbox/inbox.controller';
import { WhatsappInboxService } from './inbox/inbox.service';
import { WhatsappLease } from './lease';
import { WhatsappMessagesService } from './messages.service';
import { MetaCloudProvider } from './providers/meta-cloud.provider';
import { WebQrProvider } from './providers/web-qr.provider';
import {
  WhatsappAccountsController,
  WhatsappAutomationsController,
  WhatsappConsentsController,
  WhatsappDailySummaryController,
  WhatsappMessagesController,
  WhatsappSettingsController,
  WhatsappTemplatesController,
} from './whatsapp.controller';
import { WhatsappService } from './whatsapp.service';

// WA-001/WA-002/WA-003: owns the whatsapp_* tables and is their only writer. Phase 1 holds templates and
// settings; phase 2 adds linked numbers behind one provider interface (QR/pairing code now, the official Cloud
// API as a ready slot), contact consent and stop keywords; phase 3 adds the send queue. Messages are queued by
// staff, and by phase 4 automations from outbox events (consumed in this web service, see automations.service).
@Module({
  controllers: [
    WhatsappTemplatesController,
    WhatsappSettingsController,
    WhatsappAccountsController,
    WhatsappConsentsController,
    WhatsappMessagesController,
    WhatsappAutomationsController,
    WhatsappDailySummaryController,
    WhatsappInboxController,
  ],
  imports: [OutboxModule],
  providers: [
    WhatsappService,
    WhatsappConsentService,
    WhatsappLease,
    WhatsappAccountsService,
    WhatsappMessagesService,
    WhatsappAutomationsService,
    WhatsappDailySummaryService,
    WhatsappInboxService,
    WebQrProvider,
    MetaCloudProvider,
  ],
  exports: [WhatsappService, WhatsappConsentService, WhatsappAccountsService, WhatsappMessagesService],
})
export class WhatsappModule {}
