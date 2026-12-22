import { useSyncExternalStore } from 'react';

// LIVE-SYNC-01: how this staff member's screens keep their data fresh, chosen in
// Settings > General > "Auto refresh and connection". It is kept per person per device (localStorage),
// like the sidebar and accent choices: one switch for every behaviour, all on by default, and it holds
// only these switches — never member, payment or other personal data.

export type RefreshIntervalSeconds = 15 | 30 | 60 | 120;

export type LiveSyncPreference = {
  // Screens fetch their data again in the background, every intervalSeconds while the tab is visible.
  autoRefresh: boolean;
  intervalSeconds: RefreshIntervalSeconds;
  // Fetch again when the staff member comes back to the tab or window.
  refreshOnFocus: boolean;
  // Fetch again, with growing waits between tries, when the connection comes back.
  refreshOnReconnect: boolean;
  // A small "syncing" dot in the top bar, only while a background fetch is running.
  syncIndicator: boolean;
  // A calm bar under the top bar while the connection is lost.
  offlineBanner: boolean;
  // Rows and cards appear one after another (about 60 ms apart) instead of all at once.
  cascade: boolean;
  // UI-MOTION-01: a short fade when a screen opens.
  pageTransitions: boolean;
  // UI-MOTION-01: buttons and clickable cards press in slightly when tapped.
  pressFeedback: boolean;
  // UI-MOTION-01: loaded data fades in over the loading placeholder, and what is on screen dims softly
  // while the connection is lost, then comes back to full when it returns.
  crossfade: boolean;
  // Load the app code of every screen in the background, so a screen opens even when the connection drops.
  prepareScreens: boolean;
  // UI-MOTION-02: screens, rows and cards arrive with a short glide, a slight scale settle and a soft blur
  // that clears, instead of a plain fade (off: the plain fade).
  kineticMotion: boolean;
  // UI-MOTION-02: when the connection returns, the screen settles back into place with a light sheen
  // passing over it, and its rows and cards settle again one after another.
  reconnectMotion: boolean;
  // UI-MOTION-02: the highlight of tabs, period switchers and other choice buttons slides to the new
  // choice, and cards that move or change size when data updates glide to their new place.
  layoutMorph: boolean;
  // UI-MOTION-02: numbers count to their new value when the data updates, instead of jumping.
  liveNumbers: boolean;
};

export const REFRESH_INTERVALS: RefreshIntervalSeconds[] = [15, 30, 60, 120];

export const DEFAULT_LIVE_SYNC: LiveSyncPreference = {
  autoRefresh: true,
  intervalSeconds: 30,
  refreshOnFocus: true,
  refreshOnReconnect: true,
  syncIndicator: true,
  offlineBanner: true,
  cascade: true,
  pageTransitions: true,
  pressFeedback: true,
  crossfade: true,
  prepareScreens: true,
  kineticMotion: true,
  reconnectMotion: true,
  layoutMorph: true,
  liveNumbers: true,
};

const PREFIX = 'arimas.live-sync:';
const BOOLEAN_KEYS = ['autoRefresh', 'refreshOnFocus', 'refreshOnReconnect', 'syncIndicator', 'offlineBanner', 'cascade', 'pageTransitions', 'pressFeedback', 'crossfade', 'prepareScreens', 'kineticMotion', 'reconnectMotion', 'layoutMorph', 'liveNumbers'] as const;

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function liveSyncKey(userId: string | undefined): string {
  return `${PREFIX}${userId ?? 'anonymous'}`;
}

// A stored value is used only where it has the right type; anything else falls back to the default.
export function parseLiveSync(raw: string | null): LiveSyncPreference {
  if (!raw) return { ...DEFAULT_LIVE_SYNC };
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const next: LiveSyncPreference = { ...DEFAULT_LIVE_SYNC };
    for (const key of BOOLEAN_KEYS) if (typeof value[key] === 'boolean') next[key] = value[key] as boolean;
    if (REFRESH_INTERVALS.includes(value.intervalSeconds as RefreshIntervalSeconds)) next.intervalSeconds = value.intervalSeconds as RefreshIntervalSeconds;
    return next;
  } catch {
    return { ...DEFAULT_LIVE_SYNC };
  }
}

export function readLiveSync(userId: string | undefined, store: ReadableStorage | null = storage()): LiveSyncPreference {
  try {
    return parseLiveSync(store?.getItem(liveSyncKey(userId)) ?? null);
  } catch {
    return { ...DEFAULT_LIVE_SYNC };
  }
}

export function persistLiveSync(userId: string | undefined, preference: LiveSyncPreference, store: WritableStorage | null = storage()): void {
  try {
    store?.setItem(liveSyncKey(userId), JSON.stringify(preference));
  } catch {
    // A full or blocked storage keeps the choice for this visit only.
  }
}

// One current preference for the signed-in person, shared by every screen through useLiveSync().
let currentUser: string | undefined;
let current: LiveSyncPreference = { ...DEFAULT_LIVE_SYNC };
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function activateLiveSyncFor(userId: string | undefined): void {
  if (userId === currentUser) return;
  currentUser = userId;
  current = readLiveSync(userId);
  applyDocumentFlags(current);
  emit();
}

export function updateLiveSync(patch: Partial<LiveSyncPreference>): LiveSyncPreference {
  current = { ...current, ...patch };
  persistLiveSync(currentUser, current);
  applyDocumentFlags(current);
  emit();
  return current;
}

export function getLiveSync(): LiveSyncPreference {
  return current;
}

export function subscribeLiveSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLiveSync(): LiveSyncPreference {
  return useSyncExternalStore(subscribeLiveSync, getLiveSync, getLiveSync);
}

// The motion is pure CSS (liveSync.css); these attributes turn each part on or off for the whole app.
function applyDocumentFlags(preference: LiveSyncPreference) {
  if (typeof document === 'undefined') return;
  const flags = document.documentElement.dataset;
  flags.cascade = preference.cascade ? 'on' : 'off';
  flags.pageMotion = preference.pageTransitions ? 'on' : 'off';
  flags.press = preference.pressFeedback ? 'on' : 'off';
  flags.crossfade = preference.crossfade ? 'on' : 'off';
  flags.kinetic = preference.kineticMotion ? 'on' : 'off';
  flags.reconnectMotion = preference.reconnectMotion ? 'on' : 'off';
}

// For tests: forget the signed-in person and go back to the defaults.
export function resetLiveSyncForTests(): void {
  currentUser = undefined;
  current = { ...DEFAULT_LIVE_SYNC };
  listeners.clear();
}
