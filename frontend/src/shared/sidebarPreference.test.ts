import { describe, expect, it } from 'vitest';
import {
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
  it('defaults to the dark sidebar on the start side', () => {
    const storage = memoryStorage();
    expect(readSidebarTheme('u1', storage)).toBe('dark');
    expect(readSidebarSide('u1', storage)).toBe('start');
  });

  it('keeps each user choice separately', () => {
    const storage = memoryStorage();
    persistSidebarTheme('u1', 'light', storage);
    persistSidebarSide('u1', 'end', storage);
    expect(readSidebarTheme('u1', storage)).toBe('light');
    expect(readSidebarSide('u1', storage)).toBe('end');
    expect(readSidebarTheme('u2', storage)).toBe('dark');
    expect(readSidebarSide('u2', storage)).toBe('start');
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
    expect(readSidebarTheme('u1', storage)).toBe('dark');
    expect(readSidebarSide('u1', storage)).toBe('start');
  });
});
