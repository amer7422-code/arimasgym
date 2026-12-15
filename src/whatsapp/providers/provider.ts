import type { WhatsappAccountStatus, WhatsappProvider } from '@prisma/client';

// WA-002: one interface for every way of connecting a WhatsApp number. Templates, automations, the inbox and
// campaigns talk only to this interface, so the official Cloud API can be added beside the QR provider without
// changing them.

export type LinkMethod = 'QR' | 'PAIRING_CODE';

export type ProviderAvailability = { ok: true } | { ok: false; reason: string };

// What the person linking the number sees right now. qr is the raw QR payload (the server renders it as SVG).
export interface LinkSnapshot {
  qr: string | null;
  pairingCode: string | null;
  lastError: string | null;
}

export interface StatusChange {
  accountId: string;
  status: WhatsappAccountStatus;
  phoneNumber?: string | null;
  reason?: string | null;
}

export interface InboundText {
  accountId: string;
  fromPhone: string;
  text: string;
}

export interface ProviderHandlers {
  onStatus(change: StatusChange): Promise<void>;
  onInbound(message: InboundText): Promise<void>;
}

export interface WhatsappChannelProvider {
  readonly kind: WhatsappProvider;
  available(): ProviderAvailability;
  setHandlers(handlers: ProviderHandlers): void;
  // Opens the connection. With no stored session it shows a QR, or a pairing code for pairingPhone (E.164).
  start(accountId: string, options: { method: LinkMethod; pairingPhone?: string | null }): Promise<void>;
  // Reopens a stored session after a restart. Does nothing when there is none.
  resume(accountId: string): Promise<void>;
  isRunning(accountId: string): boolean;
  snapshot(accountId: string): LinkSnapshot | null;
  // Closes the connection. With logout the device is removed from the phone and the stored session deleted.
  stop(accountId: string, options: { logout: boolean }): Promise<void>;
  sendText(accountId: string, toPhone: string, text: string): Promise<{ providerMessageId: string | null }>;
  // WA-006: one PNG image with the text as its caption, sent as a single message.
  sendImage(accountId: string, toPhone: string, image: Buffer, caption: string): Promise<{ providerMessageId: string | null }>;
}

export class ProviderUnavailableError extends Error {
  constructor(readonly reason: string) {
    super(`WhatsApp provider unavailable: ${reason}`);
  }
}

export class NotConnectedError extends Error {
  constructor() {
    super('WhatsApp account is not connected');
  }
}
