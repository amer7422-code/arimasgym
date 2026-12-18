// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import VisualEffectsSettings from './VisualEffectsSettings';
import { readVisualEffects } from './visualEffectsPreference';

describe('motion effects settings', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('gives each effect its own switch and a main switch that turns them all off', () => {
    act(() => root.render(<VisualEffectsSettings isArabic userId="u1" />));
    const main = container.querySelector<HTMLInputElement>('#visual-effects-enabled');
    const beam = container.querySelector<HTMLInputElement>('#visual-effect-borderBeam');
    expect(main?.checked).toBe(true);
    expect(beam?.checked).toBe(true);

    act(() => beam?.click());
    expect(readVisualEffects('u1', localStorage).borderBeam).toBe(false);
    expect(container.querySelector<HTMLInputElement>('#visual-effect-borderBeam')?.checked).toBe(false);

    act(() => container.querySelector<HTMLInputElement>('#visual-effects-enabled')?.click());
    expect(readVisualEffects('u1', localStorage).enabled).toBe(false);
    expect(container.querySelector<HTMLInputElement>('#visual-effect-numberTicker')?.disabled).toBe(true);
  });

  it('restores the default switches', () => {
    act(() => root.render(<VisualEffectsSettings isArabic={false} userId="u1" />));
    act(() => container.querySelector<HTMLInputElement>('#visual-effect-blurFade')?.click());
    const restore = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Restore the default');
    act(() => restore?.click());
    expect(readVisualEffects('u1', localStorage).blurFade).toBe(true);
  });
});
