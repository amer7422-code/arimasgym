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

import TransferSubscriptionForm, { startingFee, type TransferRules } from './TransferSubscriptionForm';

const rules: TransferRules = {
  enabled: true, otherBranch: false, minRemainingDays: 0, blockDebt: true, noRetransfer: false, queueAfterActive: false,
  reasonMode: 'REQUIRED', reasons: ['سفر'], feeType: 'FIXED', feeValue: '2000.00', feeLocked: false, feePayer: 'RECEIVER',
  approvalRequired: false, approvalFirstStep: false,
};

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path.startsWith('/members?')) {
      return { items: [{ id: 'm-self', memberNo: 1, fullName: 'سارة صاحبة الاشتراك' }, { id: 'm-2', memberNo: 2, fullName: 'سامي المستلم' }] };
    }
    if (path === '/subscriptions/s-1/transfer-requests' && init?.method === 'POST') {
      return { id: 'r-1', status: 'PENDING_FINAL' };
    }
    if (path === '/subscriptions/s-1/transfer' && init?.method === 'POST') {
      return { toMember: { id: 'm-2', memberNo: 2, fullName: 'سامي المستلم' }, startDate: '2026-12-22', endDate: '2027-01-20', remainingDays: 30, fee: '1500.00', currency: 'SDG' };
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

function setValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function render(override: Partial<TransferRules> = {}, onDone = vi.fn(async () => undefined), canApprove = false) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(
    <TransferSubscriptionForm branchId="b-1" canApprove={canApprove} canOverride={false} currency="SDG" disabled={false} isArabic memberId="m-self" onDone={onDone} price="15000.00" rules={{ ...rules, ...override }} subscriptionId="s-1" />,
  ));
  return container;
}

const button = (view: HTMLElement, label: string) => Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes(label)) as HTMLButtonElement;

describe('Member profile → transfer a subscription', () => {
  it('finds the receiver in the same branch, and sends the reason, the fee and one Idempotency-Key', async () => {
    const onDone = vi.fn(async () => undefined);
    const view = await render({}, onDone);
    await act(async () => { button(view, 'تحويل لعضو آخر').click(); });
    expect(view.textContent).toContain('لا تحويل مع وجود دين');
    const search = view.querySelector('input[autocomplete="off"]') as HTMLInputElement;
    await act(async () => { setValue(search, 'سا'); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 300)); });
    const searched = mocks.apiRequest.mock.calls.find(([path]) => String(path).startsWith('/members?'));
    expect(String(searched?.[0])).toContain('branchId=b-1');
    const options = Array.from(view.querySelectorAll('[role="option"]'));
    expect(options.map((o) => o.textContent)).toEqual(['سامي المستلم (2)']);
    await act(async () => { (options[0] as HTMLButtonElement).click(); });

    const inputs = () => Array.from(view.querySelectorAll('form input')) as HTMLInputElement[];
    const fee = inputs().find((i) => i.type === 'number') as HTMLInputElement;
    expect(fee.value).toBe('2000.00');
    await act(async () => { setValue(inputs().find((i) => i.required) as HTMLInputElement, 'سفر'); });
    await act(async () => { setValue(fee, '1500'); });
    await act(async () => { button(view, 'تأكيد التحويل').click(); });

    const post = mocks.apiRequest.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(post?.[1].body).toEqual({ toMemberId: 'm-2', reason: 'سفر', fee: '1500.00' });
    expect(post?.[1].headers['Idempotency-Key']).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
    expect(onDone).toHaveBeenCalledWith(expect.stringContaining('سامي المستلم'));
  });

  it('sends no fee when the settings lock it, and shows it as it stands', async () => {
    const view = await render({ feeLocked: true, reasonMode: 'HIDDEN' });
    await act(async () => { button(view, 'تحويل لعضو آخر').click(); });
    const fee = view.querySelector('form input[type="number"]') as HTMLInputElement;
    expect(fee.disabled).toBe(true);
    expect(view.textContent).toContain('الرسوم ثابتة من الإعدادات.');
    expect(view.textContent).not.toContain('سبب التحويل');
  });

  // SUB-TRANSFER-02: without the final approval, the form sends a request; with it, it transfers directly.
  it('sends a request instead of transferring when the settings require approval', async () => {
    const onDone = vi.fn(async () => undefined);
    const view = await render({ approvalRequired: true, approvalFirstStep: true, reasonMode: 'HIDDEN' }, onDone);
    await act(async () => { button(view, 'تحويل لعضو آخر').click(); });
    expect(view.textContent).toContain('التحويل يحتاج موافقتين');
    await act(async () => { setValue(view.querySelector('input[autocomplete="off"]') as HTMLInputElement, 'سا'); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 300)); });
    await act(async () => { (view.querySelector('[role="option"]') as HTMLButtonElement).click(); });
    await act(async () => { button(view, 'إرسال طلب التحويل').click(); });
    const post = mocks.apiRequest.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(post?.[0]).toBe('/subscriptions/s-1/transfer-requests');
    expect(onDone).toHaveBeenCalledWith(expect.stringContaining('الموافقة الأولى'));
  });

  it('transfers directly for a final approver even when approval is required', async () => {
    const view = await render({ approvalRequired: true, reasonMode: 'HIDDEN' }, vi.fn(async () => undefined), true);
    await act(async () => { button(view, 'تحويل لعضو آخر').click(); });
    expect(view.textContent).not.toContain('التحويل يحتاج موافقة');
    expect(button(view, 'تأكيد التحويل')).toBeDefined();
  });

  it('works out a percent fee from the price, and leaves it empty without one', () => {
    expect(startingFee({ feeType: 'PERCENT', feeValue: '10.00' }, '15000.00')).toBe('1500.00');
    expect(startingFee({ feeType: 'PERCENT', feeValue: '10.00' })).toBe('');
    expect(startingFee({ feeType: 'FIXED', feeValue: '2000.00' })).toBe('2000.00');
  });
});
