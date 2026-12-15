/** current: neutral (default). functional: a calm colour per section. liquid: Apple-style liquid glass,
 * which keeps the functional section colours and adds glass surfaces and gradient icon tiles. */
export type AccentMode = 'current' | 'functional' | 'liquid';

const ACCENT_MODES: readonly AccentMode[] = ['current', 'functional', 'liquid'];

type AccentStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function accentModeStorageKey(userId: string | null | undefined): string {
  return `arimas.accent-mode:${userId ?? 'anonymous'}`;
}

export function readAccentMode(userId: string | null | undefined, storage: Pick<AccentStorage, 'getItem'>): AccentMode {
  const stored = storage.getItem(accentModeStorageKey(userId));
  return ACCENT_MODES.find((mode) => mode === stored) ?? 'current';
}

export function persistAccentMode(
  userId: string | null | undefined,
  mode: AccentMode,
  storage: Pick<AccentStorage, 'setItem'>,
): void {
  storage.setItem(accentModeStorageKey(userId), mode);
}
