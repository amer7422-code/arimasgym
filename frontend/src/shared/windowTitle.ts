// APPLE-03: Apple's guidance on windows: give each a useful title, and not the app's name alone.

export const APP_NAME = 'ARIMAS GYM';

/** Pages that open from a card or a link and have no line of their own in the sidebar. */
const OTHER_PAGES: Record<string, { ar: string; en: string }> = {
  home: { ar: 'نظرة عامة', en: 'Overview' },
  services: { ar: 'الخدمات', en: 'Services' },
  serviceBookings: { ar: 'حجوزات الخدمات', en: 'Service bookings' },
  employeeFile: { ar: 'ملف الموظف', en: 'Employee file' },
  trainerFile: { ar: 'ملف المدرب', en: 'Trainer file' },
};

export function windowTitle(
  section: string,
  label: string | undefined,
  clubName: string | undefined,
  isArabic: boolean,
): string {
  const other = OTHER_PAGES[section];
  const page = label ?? (other ? (isArabic ? other.ar : other.en) : undefined);
  const owner = clubName?.trim() || APP_NAME;
  return page ? `${page} · ${owner}` : owner;
}
