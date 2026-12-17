import { describe, expect, it } from 'vitest';
import { contrastRatio, dominantColours, generateClubPalette, normalizeHex, persistClubIdentity, readClubIdentity } from './clubIdentity';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

describe('club identity colours', () => {
  it('reads short and long hex colours and refuses anything else', () => {
    expect(normalizeHex('#2C888B')).toBe('#2c888b');
    expect(normalizeHex('f53')).toBe('#ff5533');
    expect(normalizeHex('red')).toBeNull();
  });

  it('keeps button text readable even when the brand colour is light', () => {
    const palette = generateClubPalette('#ffd84d', '#2c888b');
    expect(palette.onPrimary).toBe('#ffffff');
    expect(contrastRatio(palette.primary, palette.onPrimary)).toBeGreaterThanOrEqual(4.5);
    expect(palette.secondary).toBe('#2c888b');
  });

  it('keeps a dark brand colour as it is', () => {
    expect(generateClubPalette('#123456', '#f53433').primary).toBe('#123456');
  });

  it('finds the colourful shades of a logo and skips white and black', () => {
    const pixels: number[] = [];
    const push = (r: number, g: number, b: number, times: number) => { for (let i = 0; i < times; i += 1) pixels.push(r, g, b, 255); };
    push(255, 255, 255, 50);
    push(0, 0, 0, 30);
    push(44, 136, 139, 20);
    push(245, 52, 51, 10);
    const colours = dominantColours(new Uint8ClampedArray(pixels));
    expect(colours).toHaveLength(2);
    expect(colours[0]).toBe('#2c888b');
    expect(colours[1]).toBe('#f53433');
  });

  it('saves and restores an identity on this device, and clears it', () => {
    const storage = memoryStorage();
    persistClubIdentity({ name: 'Optimum Gym', logo: null, primary: '#2c888b', secondary: '#f53433' }, storage);
    expect(readClubIdentity(storage)).toEqual({ name: 'Optimum Gym', logo: null, primary: '#2c888b', secondary: '#f53433' });
    persistClubIdentity(null, storage);
    expect(readClubIdentity(storage)).toBeNull();
  });

  it('ignores a stored logo that is not an image', () => {
    const storage = memoryStorage();
    storage.setItem('arimas.club-identity.v1', JSON.stringify({ name: 'X', logo: 'javascript:alert(1)', primary: '#000', secondary: '#fff' }));
    expect(readClubIdentity(storage)?.logo).toBeNull();
  });
});
