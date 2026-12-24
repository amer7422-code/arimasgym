import { describe, expect, it } from 'vitest';
import {
  effectiveSidebarTheme,
  persistSidebarSide,
  persistSidebarTheme,
  readSidebarSide,
  readSidebarTheme,
  sidebarSideStorageKey,
  sidebarThemeStorageKey,
} from './sidebarPreference';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

describe('sidebar preference', () => {
  it('starts with no chosen colour, on the start side', () => {
    const storage = memoryStorage();
    expect(readSidebarTheme('u1', storage)).toBeNull();
    expect(readSidebarSide('u1', storage)).toBe('start');
  });

  it('keeps each user choice separately', () => {
    const storage = memoryStorage();
    persistSidebarTheme('u1', 'light', storage);
    persistSidebarSide('u1', 'end', storage);
    expect(readSidebarTheme('u1', storage)).toBe('light');
    expect(readSidebarSide('u1', storage)).toBe('end');
    expect(readSidebarTheme('u2', storage)).toBeNull();
    expect(readSidebarSide('u2', storage)).toBe('start');
  });

  it('shows clear glass in the liquid glass style and dark elsewhere, until somebody chooses a colour', () => {
    expect(effectiveSidebarTheme(null, 'liquid')).toBe('glass');
    expect(effectiveSidebarTheme(null, 'functional')).toBe('dark');
    expect(effectiveSidebarTheme(null, 'club')).toBe('dark');
    expect(effectiveSidebarTheme('navy', 'liquid')).toBe('navy');
  });

  it('keeps the clear glass colour', () => {
    const storage = memoryStorage();
    persistSidebarTheme('u1', 'glass', storage);
    expect(readSidebarTheme('u1', storage)).toBe('glass');
  });

  it('ignores unknown stored values', () => {
    const storage = memoryStorage();
    storage.setItem(sidebarThemeStorageKey('u1'), 'purple');
    storage.setItem(sidebarSideStorageKey('u1'), 'top');
    expect(readSidebarTheme('u1', storage)).toBeNull();
    expect(readSidebarSide('u1', storage)).toBe('start');
  });
});
