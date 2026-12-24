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

import PointsSettingsPanel, { pickPoints, type PointsSettings } from './PointsSettingsPanel';

// SUB-POINTS-01: everything is off at release, with the owner's seven decisions as the starting values.
const defaults: PointsSettings = { pointsEnabled: false, pointsPerVisit: 0, pointsPerFreeDay: 100, pointsExpiryDays: 365 };

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: Record<string, unknown> }) => {
    if (path === '/subscription-settings' && !init) return { ...defaults, freezeDefaultMaxDays: 30 };
    if (path === '/subscription-settings' && init?.method === 'PUT') return { ...defaults, ...init.body };
    throw new Error(`unexpected ${path}`);
  });
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function render() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<PointsSettingsPanel isArabic />));
  return container;
}

const switchFor = (view: HTMLElement, label: string) =>
  Array.from(view.querySelectorAll<HTMLInputElement>('input[role="switch"], button[role="switch"]')).find((el) => (el.closest('.setting-toggle-row')?.textContent ?? '').includes(label)) as HTMLElement;

describe('Subscription settings → Rewards and points', () => {
  it('starts off, keeps the numbers locked until it is on, and saves only its fields', async () => {
    const view = await render();
    expect(view.textContent).toContain('المكافآت والنقاط');
    expect(view.querySelectorAll('[data-coming="true"]').length).toBe(1);
    expect(view.querySelector<HTMLAnchorElement>('[data-points-packages]')?.getAttribute('href')).toBe('#/plans');
    const visit = view.querySelector('input[name="pointsPerVisit"]') as HTMLInputElement;
    expect(visit.value).toBe('0');
    expect(visit.disabled).toBe(true);
    expect((view.querySelector('input[name="pointsPerFreeDay"]') as HTMLInputElement).value).toBe('100');
    expect((view.querySelector('input[name="pointsExpiryDays"]') as HTMLInputElement).value).toBe('365');

    await act(async () => { switchFor(view, 'تشغيل المكافآت والنقاط').click(); });
    expect(visit.disabled).toBe(false);
    await act(async () => { type(visit, '10'); });
    await act(async () => { type(view.querySelector('input[name="pointsPerFreeDay"]') as HTMLInputElement, '0'); });
    await act(async () => { type(view.querySelector('input[name="pointsExpiryDays"]') as HTMLInputElement, '99999'); });
    await act(async () => { (Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes('حفظ')) as HTMLButtonElement).click(); });

    const put = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/subscription-settings' && init?.method === 'PUT');
    // The free-day price never drops below 1 and the expiry never passes ten years.
    expect(put?.[1].body).toEqual({ pointsEnabled: true, pointsPerVisit: 10, pointsPerFreeDay: 1, pointsExpiryDays: 3650 });
    expect(view.textContent).toContain('حُفظت الإعدادات.');
    expect(Object.keys(pickPoints({ ...defaults, freezeDefaultMaxDays: 30 } as PointsSettings))).toHaveLength(4);
  });
});
