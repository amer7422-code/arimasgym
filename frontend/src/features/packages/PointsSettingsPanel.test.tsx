// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn(), askConfirm: vi.fn() }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(message: string, readonly status: number) { super(message); }
  },
  apiRequest: mocks.apiRequest,
}));
vi.mock('../../shared/ui/ConfirmDialog', () => ({ askConfirm: mocks.askConfirm }));

import PointsSettingsPanel, { pickPoints, type PointRate, type PointsSettings } from './PointsSettingsPanel';

// SUB-POINTS-01: everything is off at release, with the owner's decisions and picture as the starting values.
const defaults: PointsSettings = {
  pointsEnabled: false, pointsPerVisit: 0, pointsPerFreeDay: 100, pointsExpiryDays: 365, pointsRenewalEnabled: false,
  pointsRenewalDays: 7, pointsReminderEnabled: false, pointsInviteEnabled: false, pointsPerInvite: 100,
};

const plans = [
  { id: 'p1', name: 'شهر', price: '270000.00', currency: 'SDG', isActive: true, archivedAt: null, points: 0 },
  { id: 'p2', name: 'سنة', price: '2500000.00', currency: 'SDG', isActive: true, archivedAt: null, points: 5 },
];

let rates: PointRate[] = [];
let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  rates = [];
  mocks.askConfirm.mockReset();
  mocks.askConfirm.mockResolvedValue(true);
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: Record<string, unknown> }) => {
    if (path === '/subscription-settings' && !init) return { ...defaults, freezeDefaultMaxDays: 30 };
    if (path === '/subscription-settings' && init?.method === 'PUT') return { ...defaults, ...init.body };
    if (path === '/subscription-settings/point-rates' && !init) return { rates, currencies: ['SDG', 'USD'] };
    if (path === '/subscription-settings/point-rates' && init?.method === 'POST') {
      const made = { id: `r${rates.length + 1}`, isActive: true, updatedAt: '2026-12-24T00:00:00.000Z', ...(init.body as { currency: string; amount: string; points: number }) };
      rates = [...rates, made];
      return made;
    }
    if (path.startsWith('/subscription-settings/point-rates/') && init?.method === 'PATCH') {
      rates = rates.map((r) => (path.endsWith(r.id) ? { ...r, ...(init.body as Partial<PointRate>) } : r));
      return rates[0];
    }
    if (path === '/plans?includeInactive=true') return plans;
    if (path.startsWith('/plans/') && init?.method === 'PATCH') return { ...plans[0], ...init.body };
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

function choose(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  setter?.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

async function render() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<PointsSettingsPanel isArabic />));
  return container;
}

const switchFor = (view: HTMLElement, label: string) =>
  Array.from(view.querySelectorAll<HTMLInputElement>('input[role="switch"], button[role="switch"]')).find((el) => (el.closest('.setting-toggle-row')?.textContent ?? '').trim().startsWith(label)) as HTMLElement;

const input = (view: HTMLElement, name: string) => view.querySelector(`input[name="${name}"]`) as HTMLInputElement;

describe('Subscription settings → Rewards and points', () => {
  it('follows the picture: starts off, and saves only its own switches and numbers', async () => {
    const view = await render();
    expect(view.textContent).toContain('تفعيل نظام النقاط التلقائية');
    expect(view.textContent).toContain('الأيام المتبقية قبل نهاية الاشتراك');
    expect(view.textContent).toContain('خيارات تطبيق النقاط');
    expect(view.textContent).toContain('استبدال خصم النقاط بالسعر');
    expect(view.textContent).toContain('تعيين النقاط حسب الحزمة');
    expect(input(view, 'pointsRenewalDays').value).toBe('7');
    expect(input(view, 'pointsRenewalDays').disabled).toBe(true);

    await act(async () => { switchFor(view, 'تفعيل نظام النقاط التلقائية').click(); });
    await act(async () => { switchFor(view, 'تطبيق النقاط عند تجديد الاشتراكات').click(); });
    await act(async () => { switchFor(view, 'تطبيق النقاط عند إرسال التذكيرات لصديق').click(); });
    await act(async () => { type(input(view, 'pointsRenewalDays'), '99'); });
    await act(async () => { type(input(view, 'pointsPerInvite'), '50'); });
    await act(async () => { type(input(view, 'pointsPerVisit'), '10'); });
    await act(async () => { type(input(view, 'pointsPerFreeDay'), '0'); });
    await act(async () => { (Array.from(view.querySelectorAll('button')).find((b) => b.textContent === 'حفظ') as HTMLButtonElement).click(); });

    const put = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/subscription-settings' && init?.method === 'PUT');
    // The renewal days stop at 90 and the free-day price never drops below 1.
    expect(put?.[1].body).toEqual({
      ...defaults, pointsEnabled: true, pointsRenewalEnabled: true, pointsRenewalDays: 90, pointsInviteEnabled: true,
      pointsPerInvite: 50, pointsPerVisit: 10, pointsPerFreeDay: 1,
    });
    expect(view.textContent).toContain('حُفظت الإعدادات.');
    expect(Object.keys(pickPoints({ ...defaults, freezeDefaultMaxDays: 30 } as PointsSettings))).toHaveLength(9);
  });

  it('adds a points rate for a currency, turns it off, and refuses an empty amount', async () => {
    const view = await render();
    expect(view.textContent).toContain('لا أسعار بعد');
    const form = view.querySelector('[data-point-rate-form]') as HTMLFormElement;
    await act(async () => { form.requestSubmit(); });
    expect(view.textContent).toContain('اكتب سعراً أكبر من صفر');

    await act(async () => { type(input(view, 'rateAmount'), '100.00'); });
    await act(async () => { choose(view.querySelector('select[name="rateCurrency"]') as HTMLSelectElement, 'SDG'); });
    await act(async () => { form.requestSubmit(); });
    expect(mocks.apiRequest).toHaveBeenCalledWith('/subscription-settings/point-rates', { method: 'POST', body: { currency: 'SDG', amount: '100.00', points: 1 } });
    expect(view.querySelectorAll('[data-point-rates] tbody tr')).toHaveLength(1);
    expect(view.querySelector('[data-point-rates]')?.textContent).toContain('نشط');

    await act(async () => { (Array.from(view.querySelectorAll('[data-point-rates] button')).find((b) => b.textContent === 'إيقاف') as HTMLButtonElement).click(); });
    expect(mocks.apiRequest).toHaveBeenCalledWith('/subscription-settings/point-rates/r1', { method: 'PATCH', body: { isActive: false } });
  });

  it("lists the packages that have points and sets a package's points", async () => {
    const view = await render();
    const rows = view.querySelectorAll('[data-package-points] tbody tr');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toContain('سنة');

    await act(async () => { choose(view.querySelector('select[name="pointsPlan"]') as HTMLSelectElement, 'p1'); });
    await act(async () => { type(input(view, 'planPoints'), '3'); });
    await act(async () => { (view.querySelector('[data-package-points-form]') as HTMLFormElement).requestSubmit(); });
    expect(mocks.apiRequest).toHaveBeenCalledWith('/plans/p1', { method: 'PATCH', body: { points: 3 } });
  });
});
