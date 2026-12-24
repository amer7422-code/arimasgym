import { useSyncExternalStore } from 'react';

// APPLE-03: light or dark. Apple's guidance is to follow the device, so that is the default; a person may also keep one
// look on this device. The choice is per device and not per person, so the sign-in screen has it too. Nothing is sent
// to the server. The colours themselves are in ui/appleDark.css and belong to the liquid glass style.

export type Appearance = 'auto' | 'light' | 'dark';
export type ShownAppearance = 'light' | 'dark';

export const APPEARANCES: readonly Appearance[] = ['auto', 'light', 'dark'];
export const DEFAULT_APPEARANCE: Appearance = 'auto';
export const APPEARANCE_STORAGE_KEY = 'arimas.appearance';

const CHANGE_EVENT = 'arimas:appearance-changed';
const DEVICE_DARK = '(prefers-color-scheme: dark)';
/** The colour of the browser's own bar around the page. */
const BAR_COLOURS: Record<ShownAppearance, string> = {
  light: '#f8fafc',
  dark: '#000000',
};

type AppearanceStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function readAppearance(
  storage: Pick<AppearanceStorage, 'getItem'>,
): Appearance {
  try {
    const stored = storage.getItem(APPEARANCE_STORAGE_KEY);
    return APPEARANCES.find((item) => item === stored) ?? DEFAULT_APPEARANCE;
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function persistAppearance(
  appearance: Appearance,
  storage: Pick<AppearanceStorage, 'setItem'>,
): void {
  try {
    storage.setItem(APPEARANCE_STORAGE_KEY, appearance);
    chosen = null;
  } catch {
    // Storage blocked: the choice lasts until the page closes.
    chosen = appearance;
  }
  if (typeof window !== 'undefined')
    window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function shownAppearance(
  appearance: Appearance,
  deviceIsDark: boolean,
): ShownAppearance {
  if (appearance === 'auto') return deviceIsDark ? 'dark' : 'light';
  return appearance;
}

// The choice made on this page, only for a browser that refuses to keep it.
let chosen: Appearance | null = null;

function currentAppearance(): Appearance {
  if (typeof window === 'undefined') return DEFAULT_APPEARANCE;
  try {
    return window.localStorage.getItem(APPEARANCE_STORAGE_KEY) === null
      ? (chosen ?? DEFAULT_APPEARANCE)
      : readAppearance(window.localStorage);
  } catch {
    return chosen ?? DEFAULT_APPEARANCE;
  }
}

function deviceQuery(): MediaQueryList | null {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function'
    ? window.matchMedia(DEVICE_DARK)
    : null;
}

function currentlyShown(): ShownAppearance {
  return shownAppearance(currentAppearance(), deviceQuery()?.matches ?? false);
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const device = deviceQuery();
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  device?.addEventListener?.('change', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
    device?.removeEventListener?.('change', onChange);
  };
}

/** What the person chose: follow the device, light or dark. */
export function useAppearance(): Appearance {
  return useSyncExternalStore(
    subscribe,
    currentAppearance,
    () => DEFAULT_APPEARANCE,
  );
}

/** The browser's bar takes the page's own colour. The dark look exists in the liquid glass style only. */
export function paintBrowserBar(liquid = true): void {
  const bar = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (bar) bar.content = BAR_COLOURS[liquid ? currentlyShown() : 'light'];
}

/** Marks the page light or dark and keeps it in step with the device and with Settings, in every open tab.
 * Returns a function that stops it. */
export function startAppearance(): () => void {
  const apply = () => {
    document.documentElement.dataset.appearance = currentlyShown();
    const style =
      document.querySelector<HTMLElement>('[data-accent-mode]')?.dataset
        .accentMode;
    paintBrowserBar(style === undefined || style === 'liquid');
  };
  apply();
  return subscribe(apply);
}
