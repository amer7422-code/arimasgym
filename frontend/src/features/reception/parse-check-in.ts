export type CheckInInput =
  | { memberNo: number }
  | { qrToken: string }
  | { inviteCode: string };

// REF-001: an invited friend's one-visit pass, as printed under its barcode (scanners may send lower case).
const INVITE_CODE = /^INV-[A-HJ-NP-Z2-9]{8}$/;

export function parseCheckInInput(value: string): CheckInInput | null {
  const input = value.trim();
  if (!input) return null;

  const upper = input.toUpperCase();
  if (INVITE_CODE.test(upper)) return { inviteCode: upper };

  if (/^\d{1,9}$/.test(input)) {
    const memberNo = Number(input);
    return Number.isSafeInteger(memberNo) && memberNo > 0 ? { memberNo } : null;
  }

  if (input.includes('.') && input.length <= 400) {
    return { qrToken: input };
  }

  return null;
}
