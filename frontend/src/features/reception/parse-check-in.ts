export type CheckInInput =
  | { memberNo: number }
  | { qrToken: string }
  | { inviteCode: string }
  // HR-SHIFTS-03: a staff member's one-minute attendance code, shown on their phone.
  | { staffCode: string };

// REF-001: an invited friend's one-visit pass, as printed under its barcode (scanners may send lower case).
const INVITE_CODE = /^INV-[A-HJ-NP-Z2-9]{8}$/;
// STF- then base64url text, a dot and its signature. Case matters in it, so it is read as scanned.
const STAFF_CODE = /^STF-[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export function parseCheckInInput(value: string): CheckInInput | null {
  const input = value.trim();
  if (!input) return null;

  const upper = input.toUpperCase();
  if (INVITE_CODE.test(upper)) return { inviteCode: upper };

  if (STAFF_CODE.test(input)) return input.length <= 400 ? { staffCode: input } : null;

  if (/^\d{1,9}$/.test(input)) {
    const memberNo = Number(input);
    return Number.isSafeInteger(memberNo) && memberNo > 0 ? { memberNo } : null;
  }

  if (input.includes('.') && input.length <= 400) {
    return { qrToken: input };
  }

  return null;
}
