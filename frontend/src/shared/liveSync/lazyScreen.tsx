import { lazy, useEffect, type ComponentType } from 'react';
import { CloudOff } from '../ui/solidGlyphs';
import { getSyncSnapshot, subscribeSync } from './syncStore';

// LIVE-SYNC-01: screens whose code loads on first use (React.lazy) without a dead end offline.
// - prepareScreens() loads every such screen's code in the background after sign-in (Settings:
//   "Prepare screens for offline"), so a screen opens even after the connection drops. Code only: no data.
// - If a screen's code cannot be fetched, it waits for the connection and tries again; if it still fails,
//   it shows a calm note that reloads the app by itself once the connection is back, instead of a blank page.

type Loader<T> = () => Promise<{ default: T }>;

const loaders: Loader<unknown>[] = [];

function waitForConnection(): Promise<void> {
  const online = () => (typeof navigator === 'undefined' || navigator.onLine !== false) && !getSyncSnapshot().offline;
  if (online()) return Promise.resolve();
  return new Promise((resolve) => {
    let unsubscribe = () => {};
    const done = () => {
      if (!online()) return;
      unsubscribe();
      window.removeEventListener('online', done);
      resolve();
    };
    unsubscribe = subscribeSync(done);
    window.addEventListener('online', done);
  });
}

function ScreenWaiting() {
  const arabic = typeof document === 'undefined' || document.documentElement.lang !== 'en';
  useEffect(() => {
    const reload = () => window.location.reload();
    window.addEventListener('online', reload);
    return () => window.removeEventListener('online', reload);
  }, []);
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800" role="status">
      <CloudOff aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
      <p>{arabic ? 'هذه الشاشة لم تُجهَّز بعد على هذا الجهاز، وتحتاج اتصالاً لتفتح. ستفتح وحدها عند عودة الاتصال.' : 'This screen is not ready on this device yet and needs a connection to open. It will open by itself when the connection returns.'}</p>
    </div>
  );
}

export async function loadWithRetry<T>(load: Loader<T>, wait: () => Promise<void> = waitForConnection): Promise<{ default: T }> {
  try {
    return await load();
  } catch {
    await wait();
    try {
      return await load();
    } catch {
      return { default: ScreenWaiting as unknown as T };
    }
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the same constraint React.lazy uses.
export function lazyScreen<T extends ComponentType<any>>(load: Loader<T>) {
  loaders.push(load as Loader<unknown>);
  return lazy(() => loadWithRetry(load));
}

let prepared = false;

// Loads the code of every lazy screen, one at a time, when the browser is idle. Safe to call again.
export function prepareScreens(): () => void {
  if (prepared || typeof window === 'undefined') return () => undefined;
  let cancelled = false;
  const run = async () => {
    for (const load of loaders) {
      if (cancelled) return;
      try {
        await load();
      } catch {
        // A screen that could not load now will be fetched when it is opened.
      }
    }
    prepared = !cancelled;
  };
  const timer = setTimeout(() => { void run(); }, 3_000);
  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}
