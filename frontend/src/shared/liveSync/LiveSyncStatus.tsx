import { CloudOff } from '../ui/solidGlyphs';
import { useLiveSync } from './liveSyncPreference';
import { useSyncSnapshot } from './syncStore';

// LIVE-SYNC-01: the two quiet signs of syncing. Each has its own switch in Settings.

// A small pulsing dot in the top bar, shown only while a background fetch is running.
export function SyncIndicator({ isArabic }: { isArabic: boolean }) {
  const preference = useLiveSync();
  const { activeCount, offline } = useSyncSnapshot();
  if (!preference.syncIndicator || offline || activeCount === 0) return null;
  const label = isArabic ? 'جارٍ المزامنة…' : 'Syncing…';
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-500" role="status" title={label}>
      <span aria-hidden="true" className="sync-dot h-2 w-2 rounded-full bg-emerald-500" />
      <span className="hidden sm:inline">{label}</span>
      <span className="sr-only sm:hidden">{label}</span>
    </span>
  );
}

// A calm bar while the connection is lost: what is on screen stays, and it catches up by itself.
export function OfflineBanner({ isArabic }: { isArabic: boolean }) {
  const preference = useLiveSync();
  const { offline, nextRetryAt } = useSyncSnapshot();
  if (!preference.offlineBanner || !offline) return null;
  const main = isArabic
    ? 'غير متصل — تُعرض آخر البيانات المحمّلة، وستتم المزامنة تلقائياً.'
    : 'Offline — showing the last loaded data, will sync automatically.';
  const retry = nextRetryAt
    ? (isArabic ? 'نحاول الاتصال مجدداً تلقائياً.' : 'Trying to reconnect automatically.')
    : (isArabic ? 'ننتظر عودة الشبكة.' : 'Waiting for the network.');
  return (
    <div aria-live="polite" className="sticky top-18 z-10 flex items-center justify-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800" role="status">
      <CloudOff aria-hidden="true" className="h-4 w-4 shrink-0" />
      <span>{main}</span>
      <span className="hidden font-normal text-amber-700 sm:inline">{retry}</span>
    </div>
  );
}
