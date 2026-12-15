/** current: neutral (default). functional: a calm colour per section. liquid: Apple-style liquid glass,
 * which keeps the functional section colours and adds glass surfaces and gradient icon tiles.
 * club: the club's own identity (name, logo, two colours) from the brand and identity settings. */
export type AccentMode = 'current' | 'functional' | 'liquid' | 'club';

const ACCENT_MODES: readonly AccentMode[] = ['current', 'functional', 'liquid', 'club'];

type AccentStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function accentModeStorageKey(userId: string | null | undefined): string {
  return `arimas.accent-mode:${userId ?? 'anonymous'}`;
}

export function readAccentMode(userId: string | null | undefined, storage: Pick<AccentStorage, 'getItem'>): AccentMode {
  const stored = storage.getItem(accentModeStorageKey(userId));
  return ACCENT_MODES.find((mode) => mode === stored) ?? 'current';
}

/** The colour style is chosen by the owner for everyone on this browser, so it is kept under one shared key. */
export const CLUB_ACCENT_SCOPE = 'club';

/** Reads the shared colour style. Until the owner has saved one, the owner's earlier personal choice carries over. */
export function readClubAccentMode(ownerUserId: string | null | undefined, storage: Pick<AccentStorage, 'getItem'>): AccentMode {
  const shared = storage.getItem(accentModeStorageKey(CLUB_ACCENT_SCOPE));
  const found = ACCENT_MODES.find((mode) => mode === shared);
  if (found) return found;
  return ownerUserId ? readAccentMode(ownerUserId, storage) : 'current';
}

export function persistAccentMode(
  userId: string | null | undefined,
  mode: AccentMode,
  storage: Pick<AccentStorage, 'setItem'>,
): void {
  storage.setItem(accentModeStorageKey(userId), mode);
}
