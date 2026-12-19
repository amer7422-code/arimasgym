import { useSyncSnapshot } from './syncStore';

// LIVE-SYNC-01: content-shaped placeholders; keep the offline wait message and automatic recovery.
const WIDTHS = ['w-11/12', 'w-10/12', 'w-9/12', 'w-11/12', 'w-8/12', 'w-10/12', 'w-9/12', 'w-7/12'];

function arabicDocument(): boolean {
  return typeof document === 'undefined' || document.documentElement.lang !== 'en';
}

export function SkeletonRows({ rows = 5, label }: { rows?: number; label?: string }) {
  const { offline } = useSyncSnapshot();
  const waiting = arabicDocument() ? 'بانتظار عودة الاتصال… ستفتح الشاشة وحدها.' : 'Waiting for the connection… the screen will open by itself.';
  const safeRows = Number.isFinite(rows) ? Math.max(0, Math.min(20, Math.floor(rows))) : 5;

  return (
    <div aria-busy="true" aria-live="polite" className="space-y-3" role="status">
      {label && <span className="sr-only">{label}</span>}
      {offline && <p className="text-xs font-semibold text-warning">{waiting}</p>}
      <div aria-hidden="true" className="cascade-list space-y-3">
        {Array.from({ length: safeRows }, (_, index) => (
          <div className="flex items-center gap-3 rounded-ui-card border border-border-subtle bg-surface p-3" key={index}>
            <span className="skeleton-block size-9 shrink-0 rounded-full" />
            <span className="flex-1 space-y-2">
              <span className={`skeleton-block block h-3 ${WIDTHS[index % WIDTHS.length]}`} />
              <span className="skeleton-block block h-3 w-5/12" />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Whole-screen Suspense fallback; deliberately reuses the same offline-aware row primitive.
export function PageSkeleton() {
  const label = arabicDocument() ? 'جارٍ فتح الشاشة…' : 'Opening the screen…';
  return (
    <div aria-label={label} className="space-y-6">
      <div aria-hidden="true" className="space-y-3">
        <span className="skeleton-block block h-3 w-24" />
        <span className="skeleton-block block h-7 w-56" />
      </div>
      <SkeletonRows label={label} rows={6} />
    </div>
  );
}
