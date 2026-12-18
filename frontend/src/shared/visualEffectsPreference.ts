import { useSyncExternalStore } from 'react';

// UI-FX-01: per-user, per-device switches for the Magic UI motion effects. Stored locally like the accent and
// sidebar appearance; nothing is sent to the server. Every effect has its own switch, and one main switch turns
// them all off. The device's "reduce motion" setting always wins over these switches.

export type VisualEffectId = 'numberTicker' | 'blurFade' | 'borderBeam';
export type VisualEffectsPreference = { enabled: boolean } & Record<VisualEffectId, boolean>;

export const VISUAL_EFFECT_IDS: readonly VisualEffectId[] = ['numberTicker', 'blurFade', 'borderBeam'];
export const DEFAULT_VISUAL_EFFECTS: VisualEffectsPreference = { enabled: true, numberTicker: true, blurFade: true, borderBeam: true };

const CHANGE_EVENT = 'arimas:visual-effects-changed';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

type EffectsStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function visualEffectsStorageKey(userId: string | null | undefined): string {
  return `arimas.visual-effects:${userId ?? 'anonymous'}`;
}

export function readVisualEffects(userId: string | null | undefined, storage: Pick<EffectsStorage, 'getItem'>): VisualEffectsPreference {
  try {
    const parsed = JSON.parse(storage.getItem(visualEffectsStorageKey(userId)) ?? 'null') as Partial<Record<keyof VisualEffectsPreference, unknown>> | null;
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_VISUAL_EFFECTS };
    const result = { ...DEFAULT_VISUAL_EFFECTS };
    for (const key of ['enabled', ...VISUAL_EFFECT_IDS] as const) {
      if (typeof parsed[key] === 'boolean') result[key] = parsed[key];
    }
    return result;
  } catch {
    return { ...DEFAULT_VISUAL_EFFECTS };
  }
}

export function persistVisualEffects(
  userId: string | null | undefined,
  preference: VisualEffectsPreference,
  storage: Pick<EffectsStorage, 'setItem'>,
): void {
  try {
    storage.setItem(visualEffectsStorageKey(userId), JSON.stringify(preference));
  } catch {
    // A full or blocked storage keeps the effects as they are on this visit.
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Whether one effect may play now: its own switch and the main switch are on, and the device does not ask for
 * reduced motion. */
export function isEffectActive(preference: VisualEffectsPreference, effect: VisualEffectId, reducedMotion: boolean): boolean {
  return !reducedMotion && preference.enabled && preference[effect];
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  const media = typeof window.matchMedia === 'function' ? window.matchMedia(REDUCED_MOTION_QUERY) : null;
  media?.addEventListener?.('change', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
    media?.removeEventListener?.('change', onChange);
  };
}

function localStore(): Pick<Storage, 'getItem'> {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null };
  }
}

/** The signed-in person's switches, kept in step with Settings and other tabs. The snapshot is a string so React
 * sees a stable value between changes. */
export function useVisualEffects(userId: string | null | undefined): { preference: VisualEffectsPreference; reducedMotion: boolean } {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => `${prefersReducedMotion() ? 1 : 0}|${JSON.stringify(readVisualEffects(userId, localStore()))}`,
    () => `0|${JSON.stringify(DEFAULT_VISUAL_EFFECTS)}`,
  );
  const separator = snapshot.indexOf('|');
  return {
    reducedMotion: snapshot.slice(0, separator) === '1',
    preference: JSON.parse(snapshot.slice(separator + 1)) as VisualEffectsPreference,
  };
}
