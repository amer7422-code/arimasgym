// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LiveSyncSettings from './LiveSyncSettings';
import { OfflineBanner, SyncIndicator } from './LiveSyncStatus';
import { activateLiveSyncFor, getLiveSync, resetLiveSyncForTests, updateLiveSync } from './liveSyncPreference';
import { reportNetworkFailure, resetSyncForTests, trackSync } from './syncStore';
import { MIN_GAP_MS, useAutoRefresh } from './useAutoRefresh';

function Screen({ refresh, enabled }: { refresh: () => Promise<void>; enabled?: boolean }) {
  useAutoRefresh(refresh, { enabled });
  return <p>screen</p>;
}

describe('LIVE-SYNC-01 interface', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    resetLiveSyncForTests();
    resetSyncForTests();
    localStorage.clear();
    activateLiveSyncFor('staff-1');
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it('shows the offline bar while the connection is lost, unless switched off', () => {
    act(() => root.render(<OfflineBanner isArabic />));
    expect(container.textContent).toBe('');
    act(() => reportNetworkFailure());
    expect(container.textContent).toContain('غير متصل');
    act(() => { updateLiveSync({ offlineBanner: false }); });
    expect(container.textContent).toBe('');
  });

  it('shows the sync dot only while a background fetch runs', async () => {
    act(() => root.render(<SyncIndicator isArabic />));
    expect(container.textContent).toBe('');
    let finish: () => void = () => {};
    let work: Promise<void> = Promise.resolve();
    act(() => { work = trackSync(new Promise<void>((resolve) => { finish = resolve; })); });
    expect(container.textContent).toContain('جارٍ المزامنة');
    await act(async () => { finish(); await work; });
    expect(container.textContent).toBe('');
  });

  it('refreshes a screen on its interval and on return, never more often than the gap, and not when disabled', async () => {
    vi.useFakeTimers();
    const refresh = vi.fn().mockResolvedValue(undefined);
    act(() => root.render(<Screen refresh={refresh} />));
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(refresh).toHaveBeenCalledTimes(1);
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(refresh).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(MIN_GAP_MS); window.dispatchEvent(new Event('focus')); });
    expect(refresh).toHaveBeenCalledTimes(2);
    act(() => root.render(<Screen enabled={false} refresh={refresh} />));
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('every behaviour has its own switch in Settings', () => {
    act(() => root.render(<LiveSyncSettings isArabic />));
    const switches = container.querySelectorAll('input[role="switch"]');
    // 10 from LIVE-SYNC-01 / UI-MOTION-01 and 4 from UI-MOTION-02 (kinetic, reconnect, sliding, numbers).
    expect(switches.length).toBe(14);
    for (const key of ['kineticMotion', 'reconnectMotion', 'layoutMorph', 'liveNumbers']) expect(container.querySelector(`#live-sync-${key}`)).not.toBeNull();
    const cascade = container.querySelector<HTMLInputElement>('#live-sync-cascade');
    act(() => cascade?.click());
    expect(getLiveSync().cascade).toBe(false);
    const interval = container.querySelector<HTMLSelectElement>('#live-sync-interval');
    act(() => {
      if (!interval) return;
      interval.value = '60';
      interval.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(getLiveSync().intervalSeconds).toBe(60);
  });
});
