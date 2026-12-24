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

import { asMemberPoints, entryLabel, MemberPointsPanel, pointsWorth, type MemberPoints, type PointEntry } from './MemberPointsPanel';

const entry = (over: Partial<PointEntry>): PointEntry => ({
  id: 'e1', kind: 'SALE', points: 250, earnedOn: '2026-12-24', expiresOn: '2027-12-24', reason: null, subscriptionId: 's1', createdAt: '2026-12-24T10:00:00.000Z', ...over,
});

const points = (over: Partial<MemberPoints> = {}): MemberPoints => ({
  enabled: true, balance: 260, pointsPerFreeDay: 100, expiryDays: 365, freeDaysAvailable: 2,
  nextExpiry: { points: 260, on: '2027-12-24' }, canRedeem: true, canAdjust: true, discountRates: [],
  entries: [entry({ id: 'e2', kind: 'VISIT', points: 10 }), entry({})], ...over,
});

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.apiRequest.mockReset();
  mocks.askConfirm.mockReset();
  mocks.askConfirm.mockResolvedValue(true);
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

const button = (view: HTMLElement, label: string) => Array.from(view.querySelectorAll('button')).find((b) => b.textContent === label) as HTMLButtonElement;

async function render() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<MemberPointsPanel isArabic memberId="m1" />));
  return container;
}

describe('the member file → reward points (SUB-POINTS-01)', () => {
  it('shows nothing while points are off and the member never had any', async () => {
    mocks.apiRequest.mockResolvedValue(points({ enabled: false, balance: 0, freeDaysAvailable: 0, nextExpiry: null, entries: [] }));
    const view = await render();
    expect(view.querySelector('[data-member-points]')).toBeNull();
  });

  it('swaps points for free days after asking, and changes them by hand with a reason', async () => {
    mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: Record<string, unknown> }) => {
      if (path === '/members/m1/points' && !init) return points();
      if (path === '/members/m1/points/redeem') return points({ balance: 60, freeDaysAvailable: 0 });
      if (path === '/members/m1/points/adjust') return points({ balance: 100, freeDaysAvailable: 1 });
      throw new Error(`unexpected ${path}`);
    });
    const view = await render();
    expect(view.querySelector('[data-points-balance]')?.textContent).toBe('260');
    expect(view.textContent).toContain('تكفي لـ 2 يوم مجاني');
    expect(view.textContent).toContain('زيارة');

    await act(async () => { button(view, 'استبدال').click(); });
    await act(async () => { type(view.querySelector('input[name="redeemDays"]') as HTMLInputElement, '2'); });
    await act(async () => { (view.querySelector('form button[type="submit"]') as HTMLButtonElement).click(); });
    expect(mocks.askConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'استبدال 200 نقطة بـ 2 يوم مجاني؟' }));
    expect(mocks.apiRequest).toHaveBeenCalledWith('/members/m1/points/redeem', { method: 'POST', body: { days: 2 } });
    expect(view.querySelector('[data-points-balance]')?.textContent).toBe('60');

    await act(async () => { button(view, 'تعديل').click(); });
    await act(async () => { type(view.querySelector('input[name="adjustPoints"]') as HTMLInputElement, '40'); });
    await act(async () => { (view.querySelector('form button[type="submit"]') as HTMLButtonElement).click(); });
    expect(view.textContent).toContain('سبباً من 3 أحرف');
    await act(async () => { type(view.querySelector('input[name="adjustReason"]') as HTMLInputElement, 'هدية العيد'); });
    await act(async () => { (view.querySelector('form button[type="submit"]') as HTMLButtonElement).click(); });
    expect(mocks.apiRequest).toHaveBeenCalledWith('/members/m1/points/adjust', { method: 'POST', body: { points: 40, reason: 'هدية العيد' } });
    expect(view.querySelector('[data-points-balance]')?.textContent).toBe('100');
  });

  it('hides the buttons from staff without the permissions, and words each change', async () => {
    mocks.apiRequest.mockResolvedValue(points({ canRedeem: false, canAdjust: false }));
    const view = await render();
    expect(button(view, 'استبدال')).toBeUndefined();
    expect(button(view, 'تعديل')).toBeUndefined();
    expect(entryLabel(entry({ kind: 'REDEEM', points: -200, reason: '2' }), true)).toBe('استبدال بـ 2 يوم مجاني');
    expect(entryLabel(entry({ kind: 'ADJUST', points: 40, reason: 'هدية' }), false)).toBe('Changed by hand: هدية');
    expect(entryLabel(entry({ kind: 'REVERSE', points: -50 }), true)).toBe('سحب عند إلغاء الاشتراك');
    expect(entryLabel(entry({ kind: 'DISCOUNT', points: -3, reason: '300.00 SDG' }), true)).toBe('خصم من سعر اشتراك: 300.00 SDG');
    expect(entryLabel(entry({ kind: 'INVITE', points: 100 }), false)).toBe('Invited a friend');
  });

  it('keeps the member file standing when the points answer is not a points answer', async () => {
    mocks.apiRequest.mockResolvedValue({ id: 'm1', fullName: 'أحمد علي', subscriptions: [] });
    const view = await render();
    expect(view.querySelector('[data-member-points]')).toBeNull();
    expect(asMemberPoints(null)).toMatchObject({ enabled: false, balance: 0, entries: [], discountRates: [] });
    expect(asMemberPoints({ ...points(), discountRates: undefined }).discountRates).toEqual([]);
  });

  it('counts what points are worth in whole cents, rounded down as the server does', () => {
    expect(pointsWorth(3, { amount: '100.00', points: 1 })).toBe('300.00');
    expect(pointsWorth(1, { amount: '0.29', points: 1 })).toBe('0.29');
    expect(pointsWorth(5, { amount: '1.00', points: 3 })).toBe('1.66');
  });
});
