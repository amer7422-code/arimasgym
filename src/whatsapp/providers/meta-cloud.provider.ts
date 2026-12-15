import { Injectable } from '@nestjs/common';
import { WhatsappProvider } from '@prisma/client';
import { type LinkSnapshot, type ProviderAvailability, ProviderUnavailableError, type WhatsappChannelProvider } from './provider';

// WA-002: the slot for the official WhatsApp Cloud API. Its identifiers are already kept in whatsapp_settings
// (phase 1) and its token in WHATSAPP_CLOUD_ACCESS_TOKEN. The adapter that calls Meta is written once the owner
// picks a provider; until then it reports itself unavailable and sends nothing.
@Injectable()
export class MetaCloudProvider implements WhatsappChannelProvider {
  readonly kind = WhatsappProvider.META_CLOUD_API;

  available(): ProviderAvailability {
    return { ok: false, reason: 'OFFICIAL_PROVIDER_NOT_CONNECTED' };
  }

  setHandlers(): void {}

  start(): Promise<void> {
    return Promise.reject(new ProviderUnavailableError('OFFICIAL_PROVIDER_NOT_CONNECTED'));
  }

  resume(): Promise<void> {
    return Promise.resolve();
  }

  isRunning(): boolean {
    return false;
  }

  snapshot(): LinkSnapshot | null {
    return null;
  }

  stop(): Promise<void> {
    return Promise.resolve();
  }

  sendText(): Promise<{ providerMessageId: string | null }> {
    return Promise.reject(new ProviderUnavailableError('OFFICIAL_PROVIDER_NOT_CONNECTED'));
  }

  sendImage(): Promise<{ providerMessageId: string | null }> {
    return Promise.reject(new ProviderUnavailableError('OFFICIAL_PROVIDER_NOT_CONNECTED'));
  }
}
