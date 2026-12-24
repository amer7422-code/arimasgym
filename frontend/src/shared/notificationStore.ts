import { useSyncExternalStore } from 'react';
import type { NotificationItem } from './NotificationBell';

// DASH-LOOK-01: what the bell last read, for the dashboard's notifications panel. The bell is on every page and already
// keeps this fresh, so the panel shows the same cards without asking the server again.
export type NotificationSnapshot = {
  items: NotificationItem[];
  truncated: boolean;
  receiving?: string[];
};

let current: NotificationSnapshot | null = null;
const listeners = new Set<() => void>();

export function publishNotifications(next: NotificationSnapshot | null): void {
  if (next === current) return;
  current = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** null until the bell has read the alerts, and while the reader receives none. */
export function useNotificationSnapshot(): NotificationSnapshot | null {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  return snapshot?.receiving?.length === 0 ? null : snapshot;
}
