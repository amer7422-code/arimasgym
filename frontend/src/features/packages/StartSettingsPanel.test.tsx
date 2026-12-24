// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(message: string, readonly status: number) { super(message); }
  },
  apiRequest: mocks.apiRequest,
}));

import StartSettingsPanel, { pickStartSettings, type StartSettings } from './StartSettingsPanel';

// SUB-START-01: the release defaults, which keep selling as it was.
const defaults: StartSettings = { startFutureMaxDays: null, startPastMaxDays: 31, firstVisitStart: false, firstVisitWaitDays: 7, firstVisitLapse: 'KEEP_ORIGINAL', noShowFollowUp: false, noShowDays: 3 };

let stored: StartSettings & { freezeDefaultMaxDays: number };
let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  stored = { ...defaults, freezeDefaultMaxDays: 30 };
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: Record<string, unknown> }) => {
    if (path === '/subscription-settings' && !init) return stored;
    if (path === '/subscription-settings' && init?.method === 'PUT') return { ...stored, ...init.body };
    throw new Error(`unexpected ${path}`);
  });
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

function setValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function choose(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  setter?.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

async function render() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<StartSettingsPanel isArabic />));
  return container;
}

const button = (view: HTMLElement, label: string) => Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes(label)) as HTMLButtonElement;
const input = (view: HTMLElement, name: string) => view.querySelector(`input[name="${name}"]`) as HTMLInputElement | null;

describe('Subscription settings → Start and first attendance', () => {
  it('starts with every rule off, 7 waiting days that keep the original dates, and saves only the start fields', async () => {
    const view = await render();
    expect(view.textContent).toContain('البداية وأول حضور');
    const switches = () => Array.from(view.querySelectorAll('input[role="switch"]')) as HTMLInputElement[];
    expect(switches().map((s) => s.checked)).toEqual([false, false, false]);
    expect(input(view, 'startFutureMaxDays')).toBeNull();
    expect(input(view, 'startPastMaxDays')?.value).toBe('31');
    expect(input(view, 'firstVisitWaitDays')?.value).toBe('7');
    expect((view.querySelector('select[name="firstVisitLapse"]') as HTMLSelectElement).value).toBe('KEEP_ORIGINAL');
    expect(view.textContent).toContain('يحتفظ كل اشتراك بنسخة من سياسته');

    await act(async () => { switches()[0]?.click(); });
    expect(input(view, 'startFutureMaxDays')?.value).toBe('30');
    await act(async () => { setValue(input(view, 'startFutureMaxDays')!, '7'); });
    await act(async () => { setValue(input(view, 'startPastMaxDays')!, '3'); });
    await act(async () => { switches()[1]?.click(); });
    await act(async () => { setValue(input(view, 'firstVisitWaitDays')!, '14'); });
    const lapse = view.querySelector('select[name="firstVisitLapse"]') as HTMLSelectElement;
    await act(async () => { choose(lapse, 'START_LAST_DAY'); });
    await act(async () => { switches()[2]?.click(); });
    await act(async () => { button(view, 'حفظ').click(); });

    const put = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/subscription-settings' && init?.method === 'PUT');
    expect(put?.[1].body).toEqual({ startFutureMaxDays: 7, startPastMaxDays: 3, firstVisitStart: true, firstVisitWaitDays: 14, firstVisitLapse: 'START_LAST_DAY', noShowFollowUp: true, noShowDays: 3 });
    expect(view.textContent).toContain('حُفظت إعدادات البداية.');
  });

  it('keeps the days in range and turns the limit ahead off as null', async () => {
    stored = { ...stored, startFutureMaxDays: 10 };
    const view = await render();
    await act(async () => { setValue(input(view, 'startPastMaxDays')!, '90'); });
    expect(input(view, 'startPastMaxDays')?.value).toBe('31');
    await act(async () => { setValue(input(view, 'firstVisitWaitDays')!, '200'); });
    expect(input(view, 'firstVisitWaitDays')?.value).toBe('90');
    const limit = view.querySelectorAll('input[role="switch"]')[0] as HTMLInputElement;
    expect(limit.checked).toBe(true);
    await act(async () => { limit.click(); });
    expect(input(view, 'startFutureMaxDays')).toBeNull();
    await act(async () => { button(view, 'حفظ').click(); });
    const put = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/subscription-settings' && init?.method === 'PUT');
    expect(put?.[1].body.startFutureMaxDays).toBeNull();
    expect(Object.keys(pickStartSettings({ ...defaults, freezeDefaultMaxDays: 30 } as StartSettings))).toHaveLength(7);
  });
});
