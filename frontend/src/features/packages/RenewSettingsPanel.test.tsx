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

import RenewSettingsPanel, { pickRenewSettings, type RenewSettings } from './RenewSettingsPanel';

// SUB-RENEW-01: the release defaults, which keep selling as it was.
const defaults: RenewSettings = { renewAutoTag: false, expiringWindowDays: 7, renewDashboardCard: false, returningDays: 0 };

let stored: RenewSettings & { freezeDefaultMaxDays: number };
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

async function render() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<RenewSettingsPanel isArabic />));
  return container;
}

const button = (view: HTMLElement, label: string) => Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes(label)) as HTMLButtonElement;

describe('Subscription settings → Renewals and returning customers', () => {
  it('starts with every rule off and 7 days, and saves only the renewal fields', async () => {
    const view = await render();
    expect(view.textContent).toContain('التجديدات والعملاء العائدون');
    expect(view.textContent).toContain('0 يعني أن سعر العميل العائد متوقف.');
    const switches = () => Array.from(view.querySelectorAll('input[role="switch"]')) as HTMLInputElement[];
    expect(switches().map((s) => s.checked)).toEqual([false, false]);
    expect((view.querySelector('input[name="expiringWindowDays"]') as HTMLInputElement).value).toBe('7');

    await act(async () => { switches()[0]?.click(); });
    await act(async () => { setValue(view.querySelector('input[name="expiringWindowDays"]') as HTMLInputElement, '60'); });
    await act(async () => { setValue(view.querySelector('input[name="returningDays"]') as HTMLInputElement, '3'); });
    expect(view.textContent).toContain('منذ 3 يوماً أو أكثر يُعد عائداً');
    await act(async () => { button(view, 'حفظ').click(); });

    const put = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/subscription-settings' && init?.method === 'PUT');
    expect(put?.[1].body).toEqual({ renewAutoTag: true, expiringWindowDays: 60, renewDashboardCard: false, returningDays: 3 });
    expect(view.textContent).toContain('حُفظت إعدادات التجديدات.');
  });

  it('keeps the list days between 1 and 90 and only the renewal fields', async () => {
    const view = await render();
    await act(async () => { setValue(view.querySelector('input[name="expiringWindowDays"]') as HTMLInputElement, '500'); });
    expect((view.querySelector('input[name="expiringWindowDays"]') as HTMLInputElement).value).toBe('90');
    expect(Object.keys(pickRenewSettings({ ...defaults, freezeDefaultMaxDays: 30 } as RenewSettings))).toHaveLength(4);
  });
});
