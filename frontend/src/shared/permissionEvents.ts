// One message for every missing permission in the system (owner decision 2026-12-16): what a staff member
// cannot use is hidden, and where something still shows, this short note appears instead of an error.
export const PERMISSION_DENIED_TEXT = {
  ar: 'ليس لديك الصلاحية، راجع مدير فرعك.',
  en: "You don't have permission. Please check with your branch manager.",
} as const;

export const PERMISSION_DENIED_EVENT = 'arimas:permission-denied';

const REPEAT_GAP_MS = 1500;
let lastNotice = 0;

/** Asks the app to show the permission note. Several refusals in a row show it once. */
export function notifyPermissionDenied(now: number = Date.now()): boolean {
  if (now - lastNotice < REPEAT_GAP_MS) return false;
  lastNotice = now;
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(PERMISSION_DENIED_EVENT));
  return true;
}

/** For tests: forget the last notice so the next one shows. */
export function resetPermissionNotices(): void {
  lastNotice = 0;
}
