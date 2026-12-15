import { Module } from '@nestjs/common';
import { WhatsappSettingsController, WhatsappTemplatesController } from './whatsapp.controller';
import { WhatsappService } from './whatsapp.service';

// WA-001: owns whatsapp_templates and whatsapp_settings and is their only writer. Phase 1 sends nothing;
// later phases add the provider adapter, consent and delivery on top of this module.
@Module({
  controllers: [WhatsappTemplatesController, WhatsappSettingsController],
  providers: [WhatsappService],
  exports: [WhatsappService],
})
export class WhatsappModule {}
