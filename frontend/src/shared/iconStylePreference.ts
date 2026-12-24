import { useSyncExternalStore } from 'react';

// UI-ICONS-01: a per-person, per-device switch for the coloured section icons of the liquid glass colour style.
// Kept locally like the motion effects and the sidebar look; nothing is sent to the server. On by default, so the
// liquid glass style looks as it did before the switch existed until someone turns it off.

const CHANGE_EVENT = 'arimas:color-icons-changed';

type IconStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function colorIconsStorageKey(userId: string | null | undefined): string {
  return `arimas.color-icons:${userId ?? 'anonymous'}`;
}

export function readColorIcons(userId: string | null | undefined, storage: Pick<IconStorage, 'getItem'>): boolean {
  try {
    return storage.getItem(colorIconsStorageKey(userId)) !== 'off';
  } catch {
    return true;
  }
}

export function persistColorIcons(userId: string | null | undefined, enabled: boolean, storage: Pick<IconStorage, 'setItem'>): void {
  try {
    storage.setItem(colorIconsStorageKey(userId), enabled ? 'on' : 'off');
  } catch {
    // A full or blocked storage keeps the icons as they are on this visit.
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function localStore(): Pick<Storage, 'getItem'> {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null };
  }
}

/** Whether the signed-in person wants coloured section icons, kept in step with Settings and other tabs. */
export function useColorIcons(userId: string | null | undefined): boolean {
  return useSyncExternalStore(subscribe, () => readColorIcons(userId, localStore()), () => true);
}

// UI-ICONS-07 (owner, 22 Dec): secondary icons (small icon buttons, rows, tables) sit on a white squircle with a light
// hairline, or stay as plain drawings where the person prefers less on screen. Kept on this device; tiles by default.

export type SecondaryIconStyle = 'tile' | 'plain';

export function secondaryIconsStorageKey(userId: string | null | undefined): string {
  return `arimas.secondary-icons:${userId ?? 'anonymous'}`;
}

export function readSecondaryIconStyle(userId: string | null | undefined, storage: Pick<IconStorage, 'getItem'>): SecondaryIconStyle {
  try {
    return storage.getItem(secondaryIconsStorageKey(userId)) === 'plain' ? 'plain' : 'tile';
  } catch {
    return 'tile';
  }
}

export function persistSecondaryIconStyle(userId: string | null | undefined, style: SecondaryIconStyle, storage: Pick<IconStorage, 'setItem'>): void {
  try {
    storage.setItem(secondaryIconsStorageKey(userId), style);
  } catch {
    // A full or blocked storage keeps the icons as they are on this visit.
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** How the signed-in person wants secondary icons drawn, kept in step with Settings and other tabs. */
export function useSecondaryIconStyle(userId: string | null | undefined): SecondaryIconStyle {
  return useSyncExternalStore(subscribe, () => readSecondaryIconStyle(userId, localStore()), () => 'tile');
}

// APPLE-04: the drawing beside a state or a payment, and the circle with a person's letter. The words always stay, so
// a person who wants fewer drawings loses nothing. Kept on this device; shown by default.

export function statusSymbolsStorageKey(userId: string | null | undefined): string {
  return `arimas.status-symbols:${userId ?? 'anonymous'}`;
}

export function readStatusSymbols(userId: string | null | undefined, storage: Pick<IconStorage, 'getItem'>): boolean {
  try {
    return storage.getItem(statusSymbolsStorageKey(userId)) !== 'off';
  } catch {
    return true;
  }
}

export function persistStatusSymbols(userId: string | null | undefined, shown: boolean, storage: Pick<IconStorage, 'setItem'>): void {
  try {
    storage.setItem(statusSymbolsStorageKey(userId), shown ? 'on' : 'off');
  } catch {
    // A full or blocked storage keeps the drawings as they are on this visit.
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Whether the signed-in person wants a drawing beside states, payments and names. */
export function useStatusSymbols(userId: string | null | undefined): boolean {
  return useSyncExternalStore(subscribe, () => readStatusSymbols(userId, localStore()), () => true);
}
