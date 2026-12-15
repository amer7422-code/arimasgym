import { describe, expect, it } from 'vitest';
import { CLUB_ACCENT_SCOPE, persistAccentMode, readAccentMode, readClubAccentMode } from './accentPreference';

function createMemoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => Array.from(values.keys())[index] ?? null,
    removeItem: (key) => { values.delete(key); },
    setItem: (key, value) => { values.set(key, String(value)); },
  };
}

describe('per-user accent preference', () => {
  it('defaults to the current style when no preference exists', () => {
    const storage = createMemoryStorage();
    expect(readAccentMode('user-a', storage)).toBe('current');
  });

  it('persists and restores a preference for the same user', () => {
    const storage = createMemoryStorage();
    persistAccentMode('user-a', 'functional', storage);

    // A fresh read, equivalent to remounting the dashboard, restores the saved choice.
    expect(readAccentMode('user-a', storage)).toBe('functional');
  });

  it('keeps preferences isolated between users on the same device', () => {
    const storage = createMemoryStorage();
    persistAccentMode('user-a', 'functional', storage);
    persistAccentMode('user-b', 'current', storage);

    expect(readAccentMode('user-a', storage)).toBe('functional');
    expect(readAccentMode('user-b', storage)).toBe('current');
  });

  it('restores the liquid glass style', () => {
    const storage = createMemoryStorage();
    persistAccentMode('user-a', 'liquid', storage);

    expect(readAccentMode('user-a', storage)).toBe('liquid');
  });

  it('falls back safely when a stored value is not supported', () => {
    const storage = createMemoryStorage();
    storage.setItem('arimas.accent-mode:user-a', 'unexpected');

    expect(readAccentMode('user-a', storage)).toBe('current');
  });
});

describe('readClubAccentMode', () => {
  function memory() {
    const values = new Map<string, string>();
    return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
  }

  it('gives every user the style the owner saved for the club', () => {
    const storage = memory();
    persistAccentMode(CLUB_ACCENT_SCOPE, 'liquid', storage);
    expect(readClubAccentMode(null, storage)).toBe('liquid');
    expect(readClubAccentMode('owner-1', storage)).toBe('liquid');
  });

  it("carries the owner's earlier personal choice until a club style is saved", () => {
    const storage = memory();
    persistAccentMode('owner-1', 'functional', storage);
    expect(readClubAccentMode('owner-1', storage)).toBe('functional');
    expect(readClubAccentMode(null, storage)).toBe('current');
  });
});
