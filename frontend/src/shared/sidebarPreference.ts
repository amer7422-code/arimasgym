// Per-user, per-device sidebar appearance: its colour and which side of the screen it sits on.
// Stored locally like the accent preference; nothing is sent to the server.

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

export function readSidebarTheme(userId: string | null | undefined, storage: Pick<SidebarStorage, 'getItem'>): SidebarTheme {
  const stored = storage.getItem(sidebarThemeStorageKey(userId));
  return SIDEBAR_THEMES.includes(stored as SidebarTheme) ? (stored as SidebarTheme) : 'dark';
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
