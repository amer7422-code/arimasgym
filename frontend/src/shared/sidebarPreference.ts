// Per-user, per-device sidebar appearance: its colour and which side of the screen it sits on.
// Stored locally like the accent preference; nothing is sent to the server.

import type { AccentMode } from './accentPreference';

export type SidebarTheme = 'dark' | 'navy' | 'light' | 'glass';
export type SidebarSide = 'start' | 'end';

export const SIDEBAR_THEMES: readonly SidebarTheme[] = ['dark', 'navy', 'light', 'glass'];
export const SIDEBAR_SIDES: readonly SidebarSide[] = ['start', 'end'];

type SidebarStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function sidebarThemeStorageKey(userId: string | null | undefined): string {
  return `arimas.sidebar-theme:${userId ?? 'anonymous'}`;
}

export function sidebarSideStorageKey(userId: string | null | undefined): string {
  return `arimas.sidebar-side:${userId ?? 'anonymous'}`;
}

/** The colour this person chose, or null while they have not chosen one. */
export function readSidebarTheme(userId: string | null | undefined, storage: Pick<SidebarStorage, 'getItem'>): SidebarTheme | null {
  const stored = storage.getItem(sidebarThemeStorageKey(userId));
  return SIDEBAR_THEMES.includes(stored as SidebarTheme) ? (stored as SidebarTheme) : null;
}

export function readSidebarSide(userId: string | null | undefined, storage: Pick<SidebarStorage, 'getItem'>): SidebarSide {
  return storage.getItem(sidebarSideStorageKey(userId)) === 'end' ? 'end' : 'start';
}

export function persistSidebarTheme(userId: string | null | undefined, theme: SidebarTheme, storage: Pick<SidebarStorage, 'setItem'>): void {
  storage.setItem(sidebarThemeStorageKey(userId), theme);
}

export function persistSidebarSide(userId: string | null | undefined, side: SidebarSide, storage: Pick<SidebarStorage, 'setItem'>): void {
  storage.setItem(sidebarSideStorageKey(userId), side);
}

/** The colour to show. Until somebody chooses one, the sidebar is clear glass in the liquid glass style (APPLE-01: Apple's
 * sidebars are glass) and dark in every other style, as before. */
export function effectiveSidebarTheme(chosen: SidebarTheme | null, accentMode: AccentMode): SidebarTheme {
  return chosen ?? (accentMode === 'liquid' ? 'glass' : 'dark');
}
