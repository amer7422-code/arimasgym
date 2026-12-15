import { Module } from '@nestjs/common';
import { WhatsappAccountsService } from './accounts.service';
import { WhatsappConsentService } from './consent.service';
import { WhatsappMessagesService } from './messages.service';
import { MetaCloudProvider } from './providers/meta-cloud.provider';
import { WebQrProvider } from './providers/web-qr.provider';
import {
  WhatsappAccountsController,
  WhatsappConsentsController,
  WhatsappMessagesController,
  WhatsappSettingsController,
  WhatsappTemplatesController,
} from './whatsapp.controller';
import { WhatsappService } from './whatsapp.service';

// WA-001/WA-002/WA-003: owns the whatsapp_* tables and is their only writer. Phase 1 holds templates and
// settings; phase 2 adds linked numbers behind one provider interface (QR/pairing code now, the official Cloud
// API as a ready slot), contact consent and stop keywords; phase 3 adds the send queue. Messages are queued by
// staff only; nothing is queued automatically from events yet.
@Module({
  controllers: [
    WhatsappTemplatesController,
    WhatsappSettingsController,
    WhatsappAccountsController,
    WhatsappConsentsController,
    WhatsappMessagesController,
  ],
  providers: [WhatsappService, WhatsappConsentService, WhatsappAccountsService, WhatsappMessagesService, WebQrProvider, MetaCloudProvider],
  exports: [WhatsappService, WhatsappConsentService, WhatsappAccountsService, WhatsappMessagesService],
})
export class WhatsappModule {}
