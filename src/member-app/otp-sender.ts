import { Logger } from '@nestjs/common';

// Delivery of member login codes. The SMS/WhatsApp provider is not chosen yet;
// it plugs in here as another implementation of this interface.
export interface OtpSender {
  readonly enabled: boolean;
  send(phone: string, code: string): Promise<void>;
}

export const OTP_SENDER = Symbol('OTP_SENDER');

// OTP_SENDER=disabled (default in production): member login is switched off.
export class DisabledOtpSender implements OtpSender {
  readonly enabled = false;
  async send(): Promise<void> {
    throw new Error('OTP sending is disabled');
  }
}

// OTP_SENDER=log: development only. Writes the code to the server log.
export class LogOtpSender implements OtpSender {
  readonly enabled = true;
  private readonly logger = new Logger('OtpSender');
  async send(phone: string, code: string): Promise<void> {
    this.logger.warn(`DEV ONLY login code for ${phone}: ${code}`);
  }
}

// OTP_SENDER=memory: tests read the last code sent to a phone.
export class MemoryOtpSender implements OtpSender {
  readonly enabled = true;
  readonly sent = new Map<string, string>();
  async send(phone: string, code: string): Promise<void> {
    this.sent.set(phone, code);
  }
}
