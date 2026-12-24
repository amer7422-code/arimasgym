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

import InstalmentSettingsPanel, { pickInstalmentSettings, type InstalmentSettings } from './InstalmentSettingsPanel';

// SUB-INST-01/02: the release defaults, which keep selling and the door as they were.
const defaults: InstalmentSettings = {
  instalmentsEnabled: false, instalmentMaxCount: 3, instalmentIntervalDays: 30, instalmentMinFirstType: 'FIXED',
  instalmentMinFirstValue: '0.00', instalmentEarlyPay: true, instalmentBell: false, instalmentRemindDays: 3, instalmentOverdueBanner: false,
  instalmentGraceDays: 3, instalmentFollowUp: false, instalmentFollowUpDays: 1, instalmentBookingBlock: false,
  instalmentBookingBlockDays: 7, instalmentEntryStop: false, instalmentEntryStopDays: 14,
};

let stored: InstalmentSettings & { freezeDefaultMaxDays: number };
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

function setValue(input: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

async function render() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<InstalmentSettingsPanel isArabic />));
  return container;
}

const button = (view: HTMLElement, label: string) => Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes(label)) as HTMLButtonElement;
const field = (view: HTMLElement, name: string) => view.querySelector(`[name="${name}"]`) as HTMLInputElement;

describe('Subscription settings → Instalments and debt', () => {
  it('starts off with early payment allowed, and saves only the instalment fields', async () => {
    const view = await render();
    expect(view.textContent).toContain('الأقساط والمديونية');
    const switches = () => Array.from(view.querySelectorAll('input[role="switch"]')) as HTMLInputElement[];
    expect(switches().map((s) => s.checked)).toEqual([false, true, false, false, false, false, false]);
    expect(field(view, 'instalmentMaxCount').value).toBe('3');
    expect(field(view, 'instalmentIntervalDays').value).toBe('30');

    await act(async () => { switches()[0]?.click(); });
    await act(async () => { setValue(field(view, 'instalmentMinFirstType'), 'PERCENT'); });
    await act(async () => { setValue(field(view, 'instalmentMinFirstValue'), '25'); });
    await act(async () => { setValue(field(view, 'instalmentMaxCount'), '4'); });
    await act(async () => { button(view, 'حفظ').click(); });

    const put = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/subscription-settings' && init?.method === 'PUT');
    expect(put?.[1].body).toEqual({ ...defaults, instalmentsEnabled: true, instalmentMaxCount: 4, instalmentMinFirstType: 'PERCENT', instalmentMinFirstValue: '25.00' });
    expect(view.textContent).toContain('حُفظت إعدادات الأقساط.');
  });

  it('refuses a percent above 100 and keeps the count between 2 and 24', async () => {
    const view = await render();
    await act(async () => { setValue(field(view, 'instalmentMinFirstType'), 'PERCENT'); });
    await act(async () => { setValue(field(view, 'instalmentMinFirstValue'), '150'); });
    expect(view.textContent).toContain('اكتب نسبة من 0 إلى 100.');
    expect(button(view, 'حفظ').disabled).toBe(true);
    await act(async () => { setValue(field(view, 'instalmentMaxCount'), '99'); });
    expect(field(view, 'instalmentMaxCount').value).toBe('24');
    expect(Object.keys(pickInstalmentSettings({ ...defaults, freezeDefaultMaxDays: 30 } as InstalmentSettings))).toHaveLength(16);
  });

  it('keeps each late step off with its days locked until it is turned on, then saves the days', async () => {
    const view = await render();
    expect(view.textContent).toContain('خطوات التأخر في السداد');
    expect(field(view, 'instalmentGraceDays').value).toBe('3');
    expect(field(view, 'instalmentEntryStopDays').disabled).toBe(true);
    const switches = () => Array.from(view.querySelectorAll('input[role="switch"]')) as HTMLInputElement[];
    await act(async () => { switches()[6]?.click(); });
    expect(field(view, 'instalmentEntryStopDays').disabled).toBe(false);
    await act(async () => { setValue(field(view, 'instalmentEntryStopDays'), '500'); });
    expect(field(view, 'instalmentEntryStopDays').value).toBe('365');
    await act(async () => { setValue(field(view, 'instalmentEntryStopDays'), '21'); });
    await act(async () => { setValue(field(view, 'instalmentGraceDays'), '5'); });
    await act(async () => { button(view, 'حفظ').click(); });
    const put = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/subscription-settings' && init?.method === 'PUT');
    expect(put?.[1].body).toEqual({ ...defaults, instalmentGraceDays: 5, instalmentEntryStop: true, instalmentEntryStopDays: 21 });
  });
});
