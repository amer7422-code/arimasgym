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

import ChangePackageForm, { type ChangeQuote, type ChangeRules } from './ChangePackageForm';

const rules: ChangeRules = { upgradeEnabled: true, downgradeEnabled: true, reasonMode: 'OPTIONAL', reasons: ['رغبة العضو'], startMode: 'TODAY_FULL', fee: '500.00' };

const quote = (extra: Partial<ChangeQuote> = {}): ChangeQuote => ({
  direction: 'UPGRADE', listPrice: '30000.00', credit: '15000.00', newPrice: '15000.00', fee: '500.00', total: '15500.00', excess: '0.00',
  excessToBalance: false, currency: 'SDG', startDate: '2026-12-23', endDate: '2027-03-22', remainingDays: 15, breaks: [], canOverride: false, ...extra,
});

let currentQuote = quote();
let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  currentQuote = quote();
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path.startsWith('/plans?')) {
      return [
        { id: 'p-now', name: 'باقة شهر', durationDays: 30, isActive: true, priceAtBranch: { branchId: 'b-1', price: '30000.00', currency: 'SDG' } },
        { id: 'p-3m', name: 'باقة ثلاثة أشهر', durationDays: 90, isActive: true, priceAtBranch: { branchId: 'b-1', price: '30000.00', currency: 'SDG' } },
      ];
    }
    if (path === '/subscriptions/s-1/change-quote?planId=p-3m') return currentQuote;
    if (path === '/subscriptions/s-1/change' && init?.method === 'POST') {
      return { direction: 'UPGRADE', newPrice: '15000.00', fee: '500.00', currency: 'SDG', endDate: '2027-03-22' };
    }
    throw new Error(`unexpected ${path}`);
  });
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

function choose(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  setter?.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function setValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function render(onDone = vi.fn(async () => undefined)) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(
    <ChangePackageForm branchId="b-1" canDiscount={false} currentPlanId="p-now" disabled={false} isArabic onDone={onDone} rules={rules} subscriptionId="s-1" />,
  ));
  return container;
}

const button = (view: HTMLElement, label: string) => Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes(label)) as HTMLButtonElement;

describe('Member profile → change a subscription to another package', () => {
  it('lists the other packages, shows the credit and the total, and changes with one Idempotency-Key', async () => {
    const onDone = vi.fn(async () => undefined);
    const view = await render(onDone);
    await act(async () => { button(view, 'تغيير الباقة').click(); });
    const select = view.querySelector('select') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['', 'p-3m']);
    await act(async () => { choose(select, 'p-3m'); });
    const shown = view.querySelector('[data-testid="change-quote"]')?.textContent ?? '';
    expect(shown).toContain('ترقية');
    expect(shown).toContain('15');
    await act(async () => { button(view, 'تأكيد تغيير الباقة').click(); });

    const post = mocks.apiRequest.mock.calls.find(([path]) => path === '/subscriptions/s-1/change');
    expect(post?.[1].body).toEqual({ planId: 'p-3m' });
    expect(post?.[1].headers['Idempotency-Key']).toBeTruthy();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('blocks a change that breaks a rule unless the staff member may pass it with a reason', async () => {
    currentQuote = quote({ breaks: [{ rule: 'window', message: 'window' }], canOverride: false });
    let view = await render();
    await act(async () => { button(view, 'تغيير الباقة').click(); });
    await act(async () => { choose(view.querySelector('select') as HTMLSelectElement, 'p-3m'); });
    expect(view.textContent).toContain('انتهت المهلة الزمنية');
    expect(button(view, 'تأكيد تغيير الباقة').disabled).toBe(true);
    act(() => root?.unmount());
    container?.remove();

    currentQuote = quote({ breaks: [{ rule: 'window', message: 'window' }], canOverride: true });
    view = await render();
    await act(async () => { button(view, 'تغيير الباقة').click(); });
    await act(async () => { choose(view.querySelector('select') as HTMLSelectElement, 'p-3m'); });
    const reasons = Array.from(view.querySelectorAll('input')) as HTMLInputElement[];
    await act(async () => { setValue(reasons[0] as HTMLInputElement, 'موافقة المدير'); });
    expect(button(view, 'تأكيد تغيير الباقة').disabled).toBe(false);
    await act(async () => { button(view, 'تأكيد تغيير الباقة').click(); });
    const post = mocks.apiRequest.mock.calls.find(([path]) => path === '/subscriptions/s-1/change');
    expect(post?.[1].body).toEqual({ planId: 'p-3m', overrideReason: 'موافقة المدير' });
  });
});
