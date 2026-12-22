// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnimatedValue } from './AnimatedValue';
import { invert, pairChoices, settleAfterReconnect } from './layoutMotion';
import { between, formatLike, parseNumberText } from './liveNumber';
import { DEFAULT_LIVE_SYNC, parseLiveSync, resetLiveSyncForTests, updateLiveSync } from './liveSyncPreference';
import { RECONNECT_MOTION_MS, reportNetworkFailure, reportNetworkSuccess, resetSyncForTests } from './syncStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('UI-MOTION-02 switches', () => {
  beforeEach(() => resetLiveSyncForTests());

  it('adds four switches, on by default, and keeps a stored choice', () => {
    for (const key of ['kineticMotion', 'reconnectMotion', 'layoutMorph', 'liveNumbers'] as const) {
      expect(DEFAULT_LIVE_SYNC[key]).toBe(true);
      expect(parseLiveSync(JSON.stringify({ [key]: false }))[key]).toBe(false);
    }
  });

  it('turns the kinetic and reconnect motion on and off for the whole page', () => {
    updateLiveSync({ kineticMotion: false, reconnectMotion: false });
    expect(document.documentElement.dataset.kinetic).toBe('off');
    expect(document.documentElement.dataset.reconnectMotion).toBe('off');
    updateLiveSync({ kineticMotion: true, reconnectMotion: true });
    expect(document.documentElement.dataset.kinetic).toBe('on');
    expect(document.documentElement.dataset.reconnectMotion).toBe('on');
  });
});

describe('UI-MOTION-02 reconnect', () => {
  beforeEach(() => { resetLiveSyncForTests(); resetSyncForTests(); vi.useFakeTimers(); });
  afterEach(() => { resetSyncForTests(); vi.useRealTimers(); });

  it('marks the page as reconnected for a moment when the connection returns', () => {
    reportNetworkFailure();
    reportNetworkSuccess();
    expect(document.documentElement.dataset.reconnected).toBe('true');
    vi.advanceTimersByTime(RECONNECT_MOTION_MS);
    expect(document.documentElement.dataset.reconnected).toBeUndefined();
  });

  it('does not mark it when the switch is off, or when the connection never dropped', () => {
    reportNetworkSuccess();
    expect(document.documentElement.dataset.reconnected).toBeUndefined();
    updateLiveSync({ reconnectMotion: false });
    reportNetworkFailure();
    reportNetworkSuccess();
    expect(document.documentElement.dataset.reconnected).toBeUndefined();
  });

  it('settles rows and cards one after another, and none when the switch is off', () => {
    document.body.innerHTML = '<main><table><tbody><tr></tr><tr></tr></tbody></table><div class="cascade-list"><p></p></div></main>';
    const calls: number[] = [];
    for (const element of Array.from(document.querySelectorAll('tr, .cascade-list > *'))) {
      (element as HTMLElement).animate = ((_keyframes: Keyframe[], options: KeyframeAnimationOptions) => { calls.push(Number(options.delay)); return {} as Animation; }) as HTMLElement['animate'];
    }
    expect(settleAfterReconnect()).toBe(3);
    expect(calls).toEqual([0, 60, 120]);
    updateLiveSync({ reconnectMotion: false });
    expect(settleAfterReconnect()).toBe(0);
    document.body.innerHTML = '';
  });
});

describe('UI-MOTION-02 layout motion', () => {
  it('works out the move from the old box to the new one, and nothing when it did not move', () => {
    expect(invert({ left: 10, top: 20, width: 100, height: 40 }, { left: 0, top: 0, width: 50, height: 40 })).toEqual({ x: 10, y: 20, scaleX: 2, scaleY: 1 });
    expect(invert({ left: 0, top: 0, width: 50, height: 40 }, { left: 0.2, top: 0, width: 50, height: 40 })).toBeNull();
  });

  it('pairs the choice switched off with the one switched on in the same group', () => {
    document.body.innerHTML = '<div role="group"><button id="a" aria-pressed="false"></button><button id="b" aria-pressed="true"></button></div><div role="group"><button id="c" aria-pressed="false"></button></div>';
    const a = document.getElementById('a')!;
    const b = document.getElementById('b')!;
    const c = document.getElementById('c')!;
    const pairs = pairChoices([
      { target: a, attributeName: 'aria-pressed', oldValue: 'true' },
      { target: b, attributeName: 'aria-pressed', oldValue: 'false' },
      { target: c, attributeName: 'aria-pressed', oldValue: 'true' },
    ]);
    expect(pairs).toEqual([[a, b]]);
    document.body.innerHTML = '';
  });
});

describe('UI-MOTION-02 counting numbers', () => {
  it('reads and writes numbers in the same shape, Latin or Arabic-Indic', () => {
    const latin = parseNumberText('15,000.00 SDG')!;
    expect(latin.value).toBe(15000);
    expect(formatLike(latin, 1234.5)).toBe('1,234.50 SDG');
    const arabic = parseNumberText('٣٬٤٥٠')!;
    expect(arabic.value).toBe(3450);
    expect(formatLike(arabic, 1200)).toBe('١٬٢٠٠');
    expect(parseNumberText('—')).toBeNull();
  });

  it('counts between two values, and not between values with different text around them', () => {
    expect(between('0', '100', 0)).toBe('0');
    expect(between('0', '100', 1)).toBe('100');
    expect(between('10 SDG', '20 USD', 0.5)).toBeNull();
  });

  describe('AnimatedValue', () => {
    let container: HTMLDivElement;
    let root: Root;
    let frames: FrameRequestCallback[];

    beforeEach(() => {
      resetLiveSyncForTests();
      frames = [];
      vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.push(callback); return frames.length; });
      vi.stubGlobal('cancelAnimationFrame', () => undefined);
      container = document.createElement('div');
      document.body.appendChild(container);
      root = createRoot(container);
    });

    afterEach(() => {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    });

    function runFrame(time: number) {
      const pending = frames;
      frames = [];
      for (const callback of pending) callback(time);
    }

    it('shows the first value at once, then counts to a new one', () => {
      act(() => root.render(<AnimatedValue value="10" />));
      expect(container.textContent).toBe('10');
      act(() => root.render(<AnimatedValue value="20" />));
      expect(container.textContent).toBe('10');
      runFrame(0);
      runFrame(350);
      const middle = Number(container.textContent);
      expect(middle).toBeGreaterThan(10);
      expect(middle).toBeLessThan(20);
      runFrame(700);
      expect(container.textContent).toBe('20');
    });

    it('changes at once when counting numbers is off', () => {
      act(() => root.render(<AnimatedValue value="10" />));
      act(() => { updateLiveSync({ liveNumbers: false }); });
      act(() => root.render(<AnimatedValue value="20" />));
      expect(container.textContent).toBe('20');
      expect(frames).toHaveLength(0);
    });
  });
});
