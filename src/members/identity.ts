// Identity document numbers are compared without spaces or dashes and in upper case.
export function normalizeIdentityNumber(raw: string): string {
  return raw.replace(/[\s-]/g, '').toUpperCase();
}
