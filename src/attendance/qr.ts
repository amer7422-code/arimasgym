import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Member entry code: base64url(JSON{m,e,n}).base64url(HMAC-SHA256).
// m = member id, e = expiry (unix seconds), n = random nonce used once.
// Short-lived and single-use, so a screenshot or a replayed scan is refused.

export const QR_TTL_SECONDS = 60;

export interface QrPayload {
  m: string;
  e: number;
  n: string;
}

export type QrCheck = { ok: true; payload: QrPayload } | { ok: false; reason: 'INVALID_QR' | 'QR_EXPIRED' };

export function deriveQrKey(jwtSecret: string): Buffer {
  return createHmac('sha256', jwtSecret).update('arimas-member-qr-v1').digest();
}

function sign(key: Buffer, body: string): string {
  return createHmac('sha256', key).update(body).digest('base64url');
}

export function issueQr(key: Buffer, memberId: string, nowMs = Date.now()): { token: string; expiresAt: string } {
  const payload: QrPayload = { m: memberId, e: Math.floor(nowMs / 1000) + QR_TTL_SECONDS, n: randomBytes(12).toString('base64url') };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return { token: `${body}.${sign(key, body)}`, expiresAt: new Date(payload.e * 1000).toISOString() };
}

export function verifyQr(key: Buffer, token: string, nowMs = Date.now()): QrCheck {
  const parts = token.split('.');
  if (parts.length !== 2 || token.length > 400) return { ok: false, reason: 'INVALID_QR' };
  const [body, sig] = parts;
  const expected = Buffer.from(sign(key, body));
  const actual = Buffer.from(sig);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return { ok: false, reason: 'INVALID_QR' };
  let payload: QrPayload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as QrPayload;
  } catch {
    return { ok: false, reason: 'INVALID_QR' };
  }
  if (typeof payload.m !== 'string' || typeof payload.e !== 'number' || typeof payload.n !== 'string') return { ok: false, reason: 'INVALID_QR' };
  if (payload.e * 1000 < nowMs) return { ok: false, reason: 'QR_EXPIRED' };
  return { ok: true, payload };
}
