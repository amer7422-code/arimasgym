import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VISUAL_EFFECTS,
  isEffectActive,
  persistVisualEffects,
  readVisualEffects,
  visualEffectsStorageKey,
} from './visualEffectsPreference';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

describe('visual effects preference', () => {
  it('turns every effect on by default', () => {
    expect(readVisualEffects('u1', memoryStorage())).toEqual(DEFAULT_VISUAL_EFFECTS);
  });

  it('keeps each person separately on the device', () => {
    const storage = memoryStorage();
    persistVisualEffects('u1', { ...DEFAULT_VISUAL_EFFECTS, borderBeam: false }, storage);
    expect(readVisualEffects('u1', storage).borderBeam).toBe(false);
    expect(readVisualEffects('u2', storage).borderBeam).toBe(true);
    expect(visualEffectsStorageKey(null)).toBe('arimas.visual-effects:anonymous');
  });

  it('ignores a damaged or partial copy and keeps the known switches', () => {
    const storage = memoryStorage();
    storage.setItem(visualEffectsStorageKey('u1'), '{not json');
    expect(readVisualEffects('u1', storage)).toEqual(DEFAULT_VISUAL_EFFECTS);
    storage.setItem(visualEffectsStorageKey('u1'), JSON.stringify({ blurFade: false, numberTicker: 'no', extra: true }));
    expect(readVisualEffects('u1', storage)).toEqual({ ...DEFAULT_VISUAL_EFFECTS, blurFade: false });
  });

  it('plays an effect only when its switch, the main switch and the device all allow it', () => {
    expect(isEffectActive(DEFAULT_VISUAL_EFFECTS, 'numberTicker', false)).toBe(true);
    expect(isEffectActive(DEFAULT_VISUAL_EFFECTS, 'numberTicker', true)).toBe(false);
    expect(isEffectActive({ ...DEFAULT_VISUAL_EFFECTS, enabled: false }, 'numberTicker', false)).toBe(false);
    expect(isEffectActive({ ...DEFAULT_VISUAL_EFFECTS, numberTicker: false }, 'numberTicker', false)).toBe(false);
    expect(isEffectActive({ ...DEFAULT_VISUAL_EFFECTS, numberTicker: false }, 'blurFade', false)).toBe(true);
  });
});
