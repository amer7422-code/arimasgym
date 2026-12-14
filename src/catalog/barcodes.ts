import { randomInt } from 'node:crypto';
import type { BarcodeSymbology } from '@prisma/client';

// Owner-approved rules (APP-007): trim surrounding whitespace for linear symbologies; keep leading zeros
// (EAN-13/UPC-A) and letter case (Code 128); keep a QR payload exactly as entered.

export type BarcodeCheck = { ok: true; value: string } | { ok: false; reason: string };

const MAX_CODE128_LENGTH = 80;
const MAX_QR_LENGTH = 512;

// GS1 mod-10 check digit for the digits that precede it.
export function gs1CheckDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) {
    const digit = body.charCodeAt(body.length - 1 - i) - 48;
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

function checkGs1(value: string, length: number, label: string): BarcodeCheck {
  if (!new RegExp(`^\\d{${length}}$`).test(value)) return { ok: false, reason: `${label} must be exactly ${length} digits` };
  const expected = gs1CheckDigit(value.slice(0, -1));
  if (Number(value.at(-1)) !== expected) return { ok: false, reason: `${label} check digit is wrong (expected ${expected})` };
  return { ok: true, value };
}

export function normalizeBarcode(symbology: BarcodeSymbology, raw: string): BarcodeCheck {
  if (typeof raw !== 'string') return { ok: false, reason: 'Barcode value is required' };
  if (symbology === 'QR') {
    if (raw.length === 0 || raw.trim().length === 0) return { ok: false, reason: 'QR payload is required' };
    if (raw.length > MAX_QR_LENGTH) return { ok: false, reason: `QR payload must be at most ${MAX_QR_LENGTH} characters` };
    return { ok: true, value: raw };
  }
  const value = raw.trim();
  if (symbology === 'EAN13') return checkGs1(value, 13, 'EAN-13');
  if (symbology === 'UPCA') return checkGs1(value, 12, 'UPC-A');
  // Code 128: printable ASCII, case preserved.
  if (value.length === 0 || value.length > MAX_CODE128_LENGTH) {
    return { ok: false, reason: `Code 128 value must be 1 to ${MAX_CODE128_LENGTH} characters` };
  }
  if (!/^[\x20-\x7E]+$/.test(value)) return { ok: false, reason: 'Code 128 value must use printable ASCII characters' };
  return { ok: true, value };
}

// In-store EAN-13 (GS1 prefix 2 is reserved for restricted, in-store use): "2" + 11 random digits + check digit.
export function generateInStoreEan13(random: (max: number) => number = randomInt): string {
  let body = '2';
  for (let i = 0; i < 11; i += 1) body += String(random(10));
  return body + String(gs1CheckDigit(body));
}
