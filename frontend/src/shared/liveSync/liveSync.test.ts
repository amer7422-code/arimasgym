// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LIVE_SYNC, activateLiveSyncFor, getLiveSync, liveSyncKey, parseLiveSync, persistLiveSync, readLiveSync,
  resetLiveSyncForTests, updateLiveSync,
} from './liveSyncPreference';
import {
  PROBE_PATH, RETRY_DELAYS_MS, getSyncSnapshot, probe, refreshAll, registerRefresher, reportNetworkFailure,
  reportNetworkSuccess, resetSyncForTests, trackSync,
} from './syncStore';
import { runOptimistic } from './optimistic';
import { clearLoadError } from './loadError';
import { loadWithRetry } from './lazyScreen';
import { disableOfflineShell, enableOfflineShell } from './offlineShell';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

describe('LIVE-SYNC-01 preference', () => {
  beforeEach(() => resetLiveSyncForTests());

  it('defaults every switch on, with a 30 second interval', () => {
    expect(parseLiveSync(null)).toEqual(DEFAULT_LIVE_SYNC);
    expect(DEFAULT_LIVE_SYNC.intervalSeconds).toBe(30);
    expect(Object.entries(DEFAULT_LIVE_SYNC).filter(([key]) => key !== 'intervalSeconds').every(([, value]) => value === true)).toBe(true);
  });

  it('keeps a valid stored choice and ignores broken or foreign values', () => {
    expect(parseLiveSync(JSON.stringify({ autoRefresh: false, intervalSeconds: 60, cascade: 'no', extra: 1 }))).toEqual({ ...DEFAULT_LIVE_SYNC, autoRefresh: false, intervalSeconds: 60 });
    expect(parseLiveSync(JSON.stringify({ intervalSeconds: 7 })).intervalSeconds).toBe(30);
    expect(parseLiveSync('{not json')).toEqual(DEFAULT_LIVE_SYNC);
  });

  it('stores the choice per person on this device and holds only the switches', () => {
    const store = memoryStorage();
    persistLiveSync('user-1', { ...DEFAULT_LIVE_SYNC, offlineBanner: false }, store);
    expect(readLiveSync('user-1', store).offlineBanner).toBe(false);
    expect(readLiveSync('user-2', store).offlineBanner).toBe(true);
    expect(Object.keys(JSON.parse(store.getItem(liveSyncKey('user-1')) ?? '{}')).sort()).toEqual(Object.keys(DEFAULT_LIVE_SYNC).sort());
  });

  it('marks the page so the CSS motion follows each switch', () => {
    activateLiveSyncFor('user-3');
    updateLiveSync({ cascade: false, pressFeedback: false });
    expect(document.documentElement.dataset.cascade).toBe('off');
    expect(document.documentElement.dataset.press).toBe('off');
    expect(document.documentElement.dataset.pageMotion).toBe('on');
    expect(document.documentElement.dataset.crossfade).toBe('on');
    expect(getLiveSync().cascade).toBe(false);
  });
});

describe('LIVE-SYNC-01 sync store', () => {
  beforeEach(() => {
    resetSyncForTests();
    resetLiveSyncForTests();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('counts background fetches while they run', async () => {
    let finish: () => void = () => {};
    const work = trackSync(new Promise<void>((resolve) => { finish = resolve; }));
    expect(getSyncSnapshot().activeCount).toBe(1);
    finish();
    await work;
    expect(getSyncSnapshot().activeCount).toBe(0);
  });

  it('goes offline on a failed request and retries with growing waits until the server answers', async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', fetcher);
    reportNetworkFailure();
    expect(getSyncSnapshot().offline).toBe(true);
    expect(document.documentElement.dataset.offline).toBe('true');
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0] ?? 0);
    expect(fetcher).toHaveBeenCalledWith(PROBE_PATH, expect.objectContaining({ method: 'GET' }));
    expect(getSyncSnapshot().attempt).toBe(1);
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[1] ?? 0);
    expect(getSyncSnapshot().offline).toBe(false);
    expect(document.documentElement.dataset.offline).toBe('false');
    vi.unstubAllGlobals();
  });

  it('refreshes every registered screen when the connection comes back, and one failure stops none', async () => {
    const ok = vi.fn().mockResolvedValue(undefined);
    const broken = vi.fn().mockRejectedValue(new Error('500'));
    registerRefresher(ok);
    registerRefresher(broken);
    reportNetworkFailure();
    reportNetworkSuccess();
    await vi.runOnlyPendingTimersAsync();
    expect(ok).toHaveBeenCalledTimes(1);
    expect(broken).toHaveBeenCalledTimes(1);
    await refreshAll();
    expect(ok).toHaveBeenCalledTimes(2);
  });

  it('does not refresh on reconnect when that switch is off', async () => {
    activateLiveSyncFor('user-4');
    updateLiveSync({ refreshOnReconnect: false });
    const screen = vi.fn();
    registerRefresher(screen);
    reportNetworkFailure();
    expect(getSyncSnapshot().nextRetryAt).toBeNull();
    reportNetworkSuccess();
    expect(screen).not.toHaveBeenCalled();
  });

  it('probe reports success on any answer from the server', async () => {
    reportNetworkFailure();
    await expect(probe(vi.fn().mockResolvedValue(new Response('', { status: 503 })))).resolves.toBe(true);
    expect(getSyncSnapshot().offline).toBe(false);
  });
});

describe('LIVE-SYNC-01 helpers', () => {
  it('shows a change at once and undoes it when the server refuses', async () => {
    let state = ['a', 'b'];
    const setState = (next: string[] | ((current: string[]) => string[])) => { state = typeof next === 'function' ? next(state) : next; };
    await expect(runOptimistic(setState, (list) => list.filter((x) => x !== 'a'), (list) => ['a', ...list], async () => {
      expect(state).toEqual(['b']);
      throw new Error('refused');
    })).rejects.toThrow('refused');
    expect(state).toEqual(['a', 'b']);
    await runOptimistic(setState, (list) => list.filter((x) => x !== 'a'), (list) => ['a', ...list], async () => undefined);
    expect(state).toEqual(['b']);
  });

  it('clears only the load failure it set, never a refused change', () => {
    let error: string | null = 'Could not load';
    const setError = (next: string | null | ((current: string | null) => string | null)) => { error = typeof next === 'function' ? next(error) : next; };
    const ref = { current: 'Could not load' as string | null };
    clearLoadError(setError, ref);
    expect(error).toBeNull();
    error = 'Refund refused';
    ref.current = 'Could not load';
    clearLoadError(setError, ref);
    expect(error).toBe('Refund refused');
  });

  it('a screen whose code fails waits for the connection, tries again, then shows a calm note', async () => {
    const screen = () => null;
    const load = vi.fn().mockRejectedValueOnce(new Error('chunk')).mockResolvedValue({ default: screen });
    const wait = vi.fn().mockResolvedValue(undefined);
    await expect(loadWithRetry(load, wait)).resolves.toEqual({ default: screen });
    expect(wait).toHaveBeenCalledTimes(1);
    const failing = vi.fn().mockRejectedValue(new Error('chunk'));
    const result = await loadWithRetry(failing, wait);
    expect(typeof result.default).toBe('function');
    expect(result.default).not.toBe(screen);
  });
});

describe('LIVE-SYNC-01 code-only offline shell', () => {
  it('registers the worker for the console only', async () => {
    const register = vi.fn().mockResolvedValue({});
    await expect(enableOfflineShell({ register, getRegistrations: vi.fn() } as never)).resolves.toBe(true);
    expect(register).toHaveBeenCalledWith('/admin/sw.js', { scope: '/admin/' });
  });

  it('switching it off removes the worker and only its own code copies', async () => {
    const unregister = vi.fn().mockResolvedValue(true);
    const other = vi.fn();
    const getRegistrations = vi.fn().mockResolvedValue([{ scope: 'https://gym.example/admin/', unregister }, { scope: 'https://gym.example/other/', unregister: other }]);
    const remove = vi.fn().mockResolvedValue(true);
    await disableOfflineShell({ register: vi.fn(), getRegistrations } as never, { keys: vi.fn().mockResolvedValue(['arimas-admin-code-v1', 'someone-else']), delete: remove });
    expect(unregister).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledWith('arimas-admin-code-v1');
    expect(remove).not.toHaveBeenCalledWith('someone-else');
  });
});
