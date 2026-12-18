// LIVE-SYNC-01: turns the code-only service worker (public/sw.js) on or off.
// Owner's decision (Dec 18): only the app's code is kept on staff devices; no member, payment or other
// personal data. The worker itself ignores every API address, so nothing the server returns is stored.

const SCRIPT = '/admin/sw.js';
const SCOPE = '/admin/';
const CACHE_PREFIX = 'arimas-admin-code-';

type Container = Pick<ServiceWorkerContainer, 'register' | 'getRegistrations'>;

function container(): Container | null {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  return navigator.serviceWorker;
}

export async function enableOfflineShell(target: Container | null = container()): Promise<boolean> {
  if (!target) return false;
  try {
    await target.register(SCRIPT, { scope: SCOPE });
    return true;
  } catch {
    // A browser that refuses workers (private mode, policy) still works online.
    return false;
  }
}

// Switching "Prepare screens for offline" off removes the worker and every kept copy of the code.
export async function disableOfflineShell(target: Container | null = container(), store: Pick<CacheStorage, 'keys' | 'delete'> | null = typeof caches === 'undefined' ? null : caches): Promise<void> {
  try {
    const registrations = target ? await target.getRegistrations() : [];
    await Promise.all(registrations.filter((registration) => registration.scope.endsWith(SCOPE)).map((registration) => registration.unregister()));
    const names = store ? await store.keys() : [];
    await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX)).map((name) => store?.delete(name)));
  } catch {
    // Nothing to remove, or the browser does not allow it here.
  }
}

// Only a built console registers the worker: the development server serves files from other addresses.
export function syncOfflineShell(enabled: boolean, production = import.meta.env.PROD): void {
  if (!production) return;
  void (enabled ? enableOfflineShell() : disableOfflineShell());
}
