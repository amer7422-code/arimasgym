import { useSyncExternalStore } from 'react';
import { getLiveSync } from './liveSyncPreference';

// LIVE-SYNC-01: one place that knows whether the app is talking to the server.
// - activeCount: background fetches running now (the top bar shows a small dot while it is above zero).
// - offline: the browser says so, or the last request could not reach the server at all.
// - every screen that refreshes itself registers here, so when the connection returns they all fetch again,
//   with growing waits between tries (2, 4, 8, 16, 30, then every 60 seconds) until the server answers.
// Nothing here is stored on the device.

export type SyncSnapshot = {
  activeCount: number;
  offline: boolean;
  attempt: number;
  nextRetryAt: number | null;
  lastSyncedAt: number | null;
};

export const RETRY_DELAYS_MS = [2_000, 4_000, 8_000, 16_000, 30_000, 60_000];
// A lightweight address with no personal data that answers without signing in.
export const PROBE_PATH = '/health/live';

type Refresher = () => Promise<unknown> | unknown;

let snapshot: SyncSnapshot = { activeCount: 0, offline: false, attempt: 0, nextRetryAt: null, lastSyncedAt: null };
const listeners = new Set<() => void>();
const refreshers = new Set<Refresher>();
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let windowListenersOn = false;

function set(patch: Partial<SyncSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  // UI-MOTION-01: lets the screen dim softly while offline and come back to full when the data is live.
  if (typeof document !== 'undefined') document.documentElement.dataset.offline = snapshot.offline ? 'true' : 'false';
  for (const listener of listeners) listener();
}

export function getSyncSnapshot(): SyncSnapshot {
  return snapshot;
}

export function subscribeSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSyncSnapshot(): SyncSnapshot {
  return useSyncExternalStore(subscribeSync, getSyncSnapshot, getSyncSnapshot);
}

// Wraps one background fetch so the sync dot shows while it runs. The result passes through unchanged.
export async function trackSync<T>(work: Promise<T>): Promise<T> {
  set({ activeCount: snapshot.activeCount + 1 });
  try {
    return await work;
  } finally {
    set({ activeCount: Math.max(0, snapshot.activeCount - 1) });
  }
}

export function registerRefresher(refresher: Refresher): () => void {
  refreshers.add(refresher);
  return () => refreshers.delete(refresher);
}

// Every registered screen fetches again, quietly; one screen's error does not stop the others.
export async function refreshAll(): Promise<void> {
  const all = [...refreshers];
  await Promise.all(all.map(async (refresher) => {
    try {
      await trackSync(Promise.resolve(refresher()));
    } catch {
      // The screen keeps what it already shows; the banner tells the staff member why.
    }
  }));
}

function clearRetry() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
}

function browserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function scheduleRetry() {
  clearRetry();
  if (!getLiveSync().refreshOnReconnect) {
    set({ nextRetryAt: null });
    return;
  }
  // While the browser itself says it is offline, wait for its "online" event instead of trying.
  if (browserOffline()) {
    set({ nextRetryAt: null });
    return;
  }
  const delay = RETRY_DELAYS_MS[Math.min(snapshot.attempt, RETRY_DELAYS_MS.length - 1)] ?? 60_000;
  set({ nextRetryAt: Date.now() + delay });
  retryTimer = setTimeout(() => { void probe(); }, delay);
}

// Asks the server whether it is reachable; on an answer every screen catches up.
export async function probe(fetcher: typeof fetch = fetch): Promise<boolean> {
  retryTimer = null;
  try {
    const response = await fetcher(PROBE_PATH, { method: 'GET', cache: 'no-store', headers: { Accept: 'application/json' } });
    // Any answer, even an error status, means the network works.
    void response;
    reportNetworkSuccess();
    return true;
  } catch {
    set({ attempt: snapshot.attempt + 1 });
    scheduleRetry();
    return false;
  }
}

// Called by the API client when a request could not reach the server at all.
export function reportNetworkFailure(): void {
  if (!snapshot.offline) set({ offline: true, attempt: 0 });
  if (!retryTimer) scheduleRetry();
}

// Called by the API client on any answer from the server.
export function reportNetworkSuccess(): void {
  // The usual case: already online, nothing waiting. Note the time without waking every listener.
  if (!snapshot.offline && !retryTimer && snapshot.attempt === 0) {
    snapshot = { ...snapshot, lastSyncedAt: Date.now() };
    return;
  }
  const wasOffline = snapshot.offline;
  clearRetry();
  set({ offline: false, attempt: 0, nextRetryAt: null, lastSyncedAt: Date.now() });
  if (wasOffline) markReconnected();
  if (wasOffline && getLiveSync().refreshOnReconnect) void refreshAll();
}

// UI-MOTION-02: for a moment after the connection returns, html[data-reconnected="true"] lets the screen
// settle back into place (liveSync.css). Nothing else reads it.
export const RECONNECT_MOTION_MS = 900;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

function markReconnected() {
  if (typeof document === 'undefined' || !getLiveSync().reconnectMotion) return;
  const flags = document.documentElement.dataset;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  // Removing and setting again restarts the motion when the connection comes back twice in a row.
  delete flags.reconnected;
  void document.documentElement.offsetWidth;
  flags.reconnected = 'true';
  reconnectTimer = setTimeout(() => {
    delete flags.reconnected;
    reconnectTimer = null;
  }, RECONNECT_MOTION_MS);
}

function onBrowserOffline() {
  clearRetry();
  set({ offline: true, nextRetryAt: null });
}

function onBrowserOnline() {
  set({ attempt: 0 });
  void probe();
}

export function startConnectionWatch(): () => void {
  if (typeof window === 'undefined' || windowListenersOn) return () => undefined;
  windowListenersOn = true;
  window.addEventListener('offline', onBrowserOffline);
  window.addEventListener('online', onBrowserOnline);
  if (browserOffline()) onBrowserOffline();
  return () => {
    window.removeEventListener('offline', onBrowserOffline);
    window.removeEventListener('online', onBrowserOnline);
    windowListenersOn = false;
    clearRetry();
  };
}

// For tests: back to a fresh, online state with nothing registered.
export function resetSyncForTests(): void {
  clearRetry();
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = null;
  if (typeof document !== 'undefined') delete document.documentElement.dataset.reconnected;
  refreshers.clear();
  listeners.clear();
  snapshot = { activeCount: 0, offline: false, attempt: 0, nextRetryAt: null, lastSyncedAt: null };
}
