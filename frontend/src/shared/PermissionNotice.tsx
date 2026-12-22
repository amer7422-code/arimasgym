import { useEffect, useState, type MouseEvent } from 'react';
import { X } from 'lucide-react';
import { Lock } from './ui/solidGlyphs';
import { notifyPermissionDenied, PERMISSION_DENIED_EVENT, PERMISSION_DENIED_TEXT } from './permissionEvents';

export const PERMISSION_NOTICE_MS = 4000;

/**
 * The small note shown when a staff member reaches something their role does not allow.
 * Mounted once at the top of the app; anything can ask for it with notifyPermissionDenied().
 */
export function PermissionNoticeHost({ isArabic }: { isArabic: boolean }) {
  const [shownAt, setShownAt] = useState<number | null>(null);

  useEffect(() => {
    const show = () => setShownAt(Date.now());
    window.addEventListener(PERMISSION_DENIED_EVENT, show);
    return () => window.removeEventListener(PERMISSION_DENIED_EVENT, show);
  }, []);

  useEffect(() => {
    if (shownAt === null) return;
    const timer = window.setTimeout(() => setShownAt(null), PERMISSION_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [shownAt]);

  if (shownAt === null) return null;
  return (
    <div className="permission-notice-layer" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="permission-notice" role="alert">
        <span aria-hidden="true" className="permission-notice-icon"><Lock className="h-4 w-4" /></span>
        <p className="permission-notice-text">{isArabic ? PERMISSION_DENIED_TEXT.ar : PERMISSION_DENIED_TEXT.en}</p>
        <button aria-label={isArabic ? 'إغلاق' : 'Close'} className="permission-notice-close" onClick={() => setShownAt(null)} type="button">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** The same message inside a page, for a screen that opens but holds nothing this role may use. */
export function NoPermission({ isArabic }: { isArabic: boolean }) {
  return (
    <div className="permission-inline" role="note">
      <span aria-hidden="true" className="permission-notice-icon"><Lock className="h-4 w-4" /></span>
      <p>{isArabic ? PERMISSION_DENIED_TEXT.ar : PERMISSION_DENIED_TEXT.en}</p>
    </div>
  );
}

/**
 * For a control that stays visible to everyone but only some may use: allowed runs the action,
 * otherwise the permission note shows and nothing else happens.
 */
export function guardedAction<E = MouseEvent>(allowed: boolean, action: (event: E) => void): (event: E) => void {
  return (event) => {
    if (allowed) action(event);
    else notifyPermissionDenied();
  };
}
