import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// HR-SHIFTS-03: the attendance code a staff member shows from their own account, scanned at reception or by the
// kiosk. STF-base64url(JSON{p,e,n}).base64url(HMAC-SHA256), where p = employee profile id, e = expiry (unix seconds)
// and n = a random nonce. Short-lived, so a photo of the screen stops working within a minute; a scan inside the
// duplicate window of the last one is not recorded twice. The key is apart from the member code's key, so neither
// code is accepted in place of the other.

export const STAFF_CODE_PREFIX = 'STF-';
export const STAFF_CODE_TTL_SECONDS = 60;

export interface StaffCodePayload {
  p: string;
  e: number;
  n: string;
}

export type StaffCodeCheck = { ok: true; payload: StaffCodePayload } | { ok: false; reason: 'INVALID_CODE' | 'CODE_EXPIRED' };

export function deriveStaffCodeKey(jwtSecret: string): Buffer {
  return createHmac('sha256', jwtSecret).update('arimas-staff-attendance-code-v1').digest();
}

function sign(key: Buffer, body: string): string {
  return createHmac('sha256', key).update(body).digest('base64url');
}

export function issueStaffCode(key: Buffer, employeeProfileId: string, nowMs = Date.now()): { code: string; expiresAt: string } {
  const payload: StaffCodePayload = { p: employeeProfileId, e: Math.floor(nowMs / 1000) + STAFF_CODE_TTL_SECONDS, n: randomBytes(9).toString('base64url') };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return { code: `${STAFF_CODE_PREFIX}${body}.${sign(key, body)}`, expiresAt: new Date(payload.e * 1000).toISOString() };
}

export function verifyStaffCode(key: Buffer, code: string, nowMs = Date.now()): StaffCodeCheck {
  if (!code.startsWith(STAFF_CODE_PREFIX) || code.length > 400) return { ok: false, reason: 'INVALID_CODE' };
  const parts = code.slice(STAFF_CODE_PREFIX.length).split('.');
  if (parts.length !== 2) return { ok: false, reason: 'INVALID_CODE' };
  const [body, sig] = parts as [string, string];
  const expected = Buffer.from(sign(key, body));
  const actual = Buffer.from(sig);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return { ok: false, reason: 'INVALID_CODE' };
  let payload: StaffCodePayload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as StaffCodePayload;
  } catch {
    return { ok: false, reason: 'INVALID_CODE' };
  }
  if (typeof payload.p !== 'string' || typeof payload.e !== 'number' || typeof payload.n !== 'string') return { ok: false, reason: 'INVALID_CODE' };
  if (payload.e * 1000 < nowMs) return { ok: false, reason: 'CODE_EXPIRED' };
  return { ok: true, payload };
}
