// WA-002: phone numbers as staff type them, in E.164 (+ and 8 to 15 digits).
// "0912345678" and "912345678" take the default country code (Sudan, 249, unless the settings say otherwise);
// "00249..." and "+249..." keep their own.

const E164 = /^\+[1-9]\d{7,14}$/;

export function toE164(raw: string, defaultCountryCode: string): string | null {
  const compact = raw.trim().replace(/[\s\-().]/g, '');
  if (compact.length === 0 || compact.length > 20) return null;
  let candidate: string;
  if (compact.startsWith('+')) candidate = compact;
  else if (!/^\d+$/.test(compact)) return null;
  else if (compact.startsWith('00')) candidate = `+${compact.slice(2)}`;
  else if (compact.startsWith('0')) candidate = `+${defaultCountryCode}${compact.slice(1)}`;
  else if (compact.startsWith(defaultCountryCode) && compact.length > 10) candidate = `+${compact}`;
  else candidate = `+${defaultCountryCode}${compact}`;
  return E164.test(candidate) ? candidate : null;
}

// A WhatsApp user id ("249912345678@s.whatsapp.net", maybe with ":12" for a device) as E.164.
export function jidToE164(jid: string | null | undefined): string | null {
  if (!jid) return null;
  const match = /^(\d{8,15})(?::\d+)?@s\.whatsapp\.net$/.exec(jid);
  return match ? `+${match[1]}` : null;
}

export function e164ToJid(phone: string): string {
  return `${phone.slice(1)}@s.whatsapp.net`;
}
