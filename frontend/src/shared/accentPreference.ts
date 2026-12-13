export type AccentMode = 'current' | 'functional';

type AccentStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function accentModeStorageKey(userId: string | null | undefined): string {
  return `arimas.accent-mode:${userId ?? 'anonymous'}`;
}

export function readAccentMode(userId: string | null | undefined, storage: Pick<AccentStorage, 'getItem'>): AccentMode {
  return storage.getItem(accentModeStorageKey(userId)) === 'functional' ? 'functional' : 'current';
}

export function persistAccentMode(
  userId: string | null | undefined,
  mode: AccentMode,
  storage: Pick<AccentStorage, 'setItem'>,
): void {
  storage.setItem(accentModeStorageKey(userId), mode);
}
