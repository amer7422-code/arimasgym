import { Module } from '@nestjs/common';
import { WhatsappAccountsService } from './accounts.service';
import { WhatsappConsentService } from './consent.service';
import { MetaCloudProvider } from './providers/meta-cloud.provider';
import { WebQrProvider } from './providers/web-qr.provider';
import {
  WhatsappAccountsController,
  WhatsappConsentsController,
  WhatsappSettingsController,
  WhatsappTemplatesController,
} from './whatsapp.controller';
import { WhatsappService } from './whatsapp.service';

// WA-001/WA-002: owns the whatsapp_* tables and is their only writer. Phase 1 holds templates and settings;
// phase 2 adds linked numbers behind one provider interface (QR/pairing code now, the official Cloud API as a
// ready slot), contact consent and stop keywords. Nothing here sends automatically yet.
@Module({
  controllers: [WhatsappTemplatesController, WhatsappSettingsController, WhatsappAccountsController, WhatsappConsentsController],
  providers: [WhatsappService, WhatsappConsentService, WhatsappAccountsService, WebQrProvider, MetaCloudProvider],
  exports: [WhatsappService, WhatsappConsentService, WhatsappAccountsService],
})
export class WhatsappModule {}
