const E164 = /^\+[1-9]\d{7,14}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type LoginIdentifier = { kind: 'phone'; phone: string } | { kind: 'email'; email: string } | { kind: 'invalid' };

// Spaces, dashes and brackets are dropped from phones; emails are lower-cased.
export function parseLoginIdentifier(raw: string): LoginIdentifier {
  const value = raw.trim();
  if (value.includes('@')) {
    const email = value.toLowerCase();
    return EMAIL.test(email) ? { kind: 'email', email } : { kind: 'invalid' };
  }
  const phone = value.replace(/[\s\-()]/g, '');
  return E164.test(phone) ? { kind: 'phone', phone } : { kind: 'invalid' };
}

export function normalizePhone(raw: string): string | null {
  const parsed = parseLoginIdentifier(raw);
  return parsed.kind === 'phone' ? parsed.phone : null;
}
