export type CheckInInput =
  | { memberNo: number }
  | { qrToken: string };

export function parseCheckInInput(value: string): CheckInInput | null {
  const input = value.trim();
  if (!input) return null;

  if (/^\\d{1,9}$/.test(input)) {
    const memberNo = Number(input);
    return Number.isSafeInteger(memberNo) && memberNo > 0 ? { memberNo } : null;
  }

  if (input.includes('.') && input.length <= 400) {
    return { qrToken: input };
  }

  return null;
}
