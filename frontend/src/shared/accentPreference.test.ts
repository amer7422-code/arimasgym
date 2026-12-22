import { describe, expect, it } from 'vitest';
import { persistAccentMode, readAccentMode } from './accentPreference';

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
  it('defaults to liquid glass when no preference exists (owner, 22 Dec)', () => {
    const storage = createMemoryStorage();
    expect(readAccentMode('user-a', storage)).toBe('liquid');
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

    expect(readAccentMode('user-a', storage)).toBe('liquid');
  });
});
