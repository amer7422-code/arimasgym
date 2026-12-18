import { useEffect, useRef } from 'react';
import { useLiveSync } from './liveSyncPreference';
import { getSyncSnapshot, registerRefresher, trackSync } from './syncStore';

// LIVE-SYNC-01: replaces the manual "Refresh" buttons. A screen hands over its own quiet reload, and this
// runs it again:
// - every few seconds while the tab is visible and online (Settings: auto refresh and its interval);
// - when the staff member returns to the tab or window (Settings: refresh on return);
// - when the connection comes back (Settings: refresh on reconnect, through the sync store).
// The reload must be quiet: it keeps what is on screen, shows no spinner, and leaves forms alone.
// A screen passes enabled: false while something would be lost by a reload (an open form, a dialog).

// Focus and visibility often fire together; a second reload within this gap is skipped.
export const MIN_GAP_MS = 5_000;

type Options = { enabled?: boolean };

export function useAutoRefresh(refresh: () => Promise<unknown> | unknown, options: Options = {}): void {
  const preference = useLiveSync();
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const enabledRef = useRef(options.enabled ?? true);
  enabledRef.current = options.enabled ?? true;
  const lastRun = useRef(Date.now());
  const running = useRef(false);

  // One run at a time; skipped while hidden, offline or disabled.
  const runRef = useRef(async (force = false) => {
    if (!enabledRef.current || running.current) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (!force && getSyncSnapshot().offline) return;
    if (!force && Date.now() - lastRun.current < MIN_GAP_MS) return;
    running.current = true;
    lastRun.current = Date.now();
    try {
      await trackSync(Promise.resolve(refreshRef.current()));
    } catch {
      // The screen keeps its data; the connection bar explains a lost connection.
    } finally {
      running.current = false;
    }
  });

  // Reconnect: the sync store calls every registered screen once the server answers again.
  useEffect(() => registerRefresher(() => runRef.current(true)), []);

  useEffect(() => {
    if (!preference.autoRefresh) return undefined;
    const timer = setInterval(() => { void runRef.current(); }, preference.intervalSeconds * 1000);
    return () => clearInterval(timer);
  }, [preference.autoRefresh, preference.intervalSeconds]);

  useEffect(() => {
    if (!preference.refreshOnFocus || typeof window === 'undefined') return undefined;
    const onFocus = () => { void runRef.current(); };
    const onVisible = () => { if (document.visibilityState === 'visible') void runRef.current(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [preference.refreshOnFocus]);
}
