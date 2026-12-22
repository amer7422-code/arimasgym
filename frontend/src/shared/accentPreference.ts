/** liquid (the default, owner, 22 Dec: "اجعل الزجاج السائل الوضع الافتراضي"): Apple-style liquid glass, with
 * the functional section colours, glass surfaces and gradient icon tiles. current: neutral. functional: a calm colour per section. liquid: Apple-style liquid glass,
 * which keeps the functional section colours and adds glass surfaces and gradient icon tiles.
 * club: the club's own identity (name, logo, two colours) from the brand and identity settings. */
export type AccentMode = 'current' | 'functional' | 'liquid' | 'club';

const ACCENT_MODES: readonly AccentMode[] = ['current', 'functional', 'liquid', 'club'];

/** The style shown until the club or the person picks another one. */
export const DEFAULT_ACCENT_MODE: AccentMode = 'liquid';

type AccentStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function accentModeStorageKey(userId: string | null | undefined): string {
  return `arimas.accent-mode:${userId ?? 'anonymous'}`;
}

export function readAccentMode(userId: string | null | undefined, storage: Pick<AccentStorage, 'getItem'>): AccentMode {
  const stored = storage.getItem(accentModeStorageKey(userId));
  return ACCENT_MODES.find((mode) => mode === stored) ?? DEFAULT_ACCENT_MODE;
}

export function persistAccentMode(
  userId: string | null | undefined,
  mode: AccentMode,
  storage: Pick<AccentStorage, 'setItem'>,
): void {
  storage.setItem(accentModeStorageKey(userId), mode);
}
