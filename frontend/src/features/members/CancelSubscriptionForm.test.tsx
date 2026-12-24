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

import CancelSubscriptionForm, { type CancelQuote, type CancelRefund } from './CancelSubscriptionForm';

const quote = (extra: Partial<CancelQuote> = {}): CancelQuote => ({
  creditMode: 'UNUSED', credit: '7500.00', fee: '1500.00', currency: 'SDG', remainingDays: 15, reasonMode: 'OPTIONAL',
  reasons: ['ظروف صحية'], refundNow: true, breaks: [], canOverride: false, ...extra,
});
const refund: CancelRefund = { amount: '6000.00', currency: 'SDG', payments: [{ paymentId: 'pay-1', method: 'CARD', amount: '6000.00' }] };

let currentQuote = quote();
let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  currentQuote = quote();
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path === '/subscriptions/s-1/cancel-quote') return currentQuote;
    if (path === '/subscriptions/s-1/cancel' && init?.method === 'POST') return { credit: '7500.00', fee: '1500.00', refund };
    if (path === '/payments/pay-1/refund' && init?.method === 'POST') return { kind: 'REFUND', amount: '6000.00' };
    if (path === '/subscriptions/s-1/cancel-requests' && init?.method === 'POST') return { id: 'req-1', status: 'PENDING_FINAL' };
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

async function render(canRefund = true, onCancelled = vi.fn(async () => undefined)) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(
    <CancelSubscriptionForm canRefund={canRefund} disabled={false} isArabic onCancelled={onCancelled} onDismiss={() => undefined} subscriptionId="s-1" />,
  ));
  return container;
}

const button = (view: HTMLElement, label: string) => Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes(label)) as HTMLButtonElement;

describe('Member profile → cancel a subscription', () => {
  it('shows the credit and the fee, cancels, then returns the money to the card with an Idempotency-Key', async () => {
    const onCancelled = vi.fn(async () => undefined);
    const view = await render(true, onCancelled);
    const shown = view.querySelector('[data-testid="cancel-quote"]')?.textContent ?? '';
    expect(shown).toContain('15');
    expect(shown).toContain('رسوم الإلغاء');
    await act(async () => { button(view, 'تأكيد الإلغاء').click(); });
    expect(mocks.apiRequest.mock.calls.find(([path]) => path === '/subscriptions/s-1/cancel')?.[1].body).toEqual({});
    expect(view.querySelector('[data-testid="cancel-refund"]')?.textContent).toContain('بطاقة');
    expect(onCancelled).not.toHaveBeenCalled();

    await act(async () => { button(view, 'رد المبلغ لطريقة الدفع').click(); });
    const post = mocks.apiRequest.mock.calls.find(([path]) => path === '/payments/pay-1/refund');
    expect(post?.[1].body).toEqual({ amount: '6000.00', reason: 'إلغاء الاشتراك' });
    expect(post?.[1].headers['Idempotency-Key']).toBeTruthy();
    expect(onCancelled).toHaveBeenCalledTimes(1);
  });

  // SUB-CANCEL-02: while cancellations need approval, the form sends a request and the subscription stays.
  it('sends a cancel request with an Idempotency-Key when the settings require approval', async () => {
    currentQuote = quote({ needsApproval: true });
    const onCancelled = vi.fn(async () => undefined);
    const view = await render(true, onCancelled);
    expect(view.querySelector('[data-testid="cancel-needs-approval"]')).not.toBeNull();
    expect(view.textContent).not.toContain('بعد التأكيد يمكنك رد المبلغ');
    await act(async () => { button(view, 'إرسال طلب الإلغاء').click(); });
    const post = mocks.apiRequest.mock.calls.find(([path]) => path === '/subscriptions/s-1/cancel-requests');
    expect(post?.[1].body).toEqual({});
    expect(post?.[1].headers['Idempotency-Key']).toBeTruthy();
    expect(mocks.apiRequest.mock.calls.some(([path]) => path === '/subscriptions/s-1/cancel')).toBe(false);
    expect(onCancelled).toHaveBeenCalledWith('أُرسل طلب الإلغاء وهو بانتظار الموافقة.');
  });

  it('keeps the money as credit for staff who may not refund', async () => {
    const onCancelled = vi.fn(async () => undefined);
    const view = await render(false, onCancelled);
    await act(async () => { button(view, 'تأكيد الإلغاء').click(); });
    expect(view.querySelector('[data-testid="cancel-refund"]')).toBeNull();
    expect(onCancelled).toHaveBeenCalledTimes(1);
    expect(mocks.apiRequest.mock.calls.some(([path]) => String(path).includes('/refund'))).toBe(false);
  });

  it('blocks a cancel that breaks a rule unless the staff member may pass it with a reason', async () => {
    currentQuote = quote({ breaks: [{ rule: 'visit', message: 'visit' }], canOverride: false });
    let view = await render();
    expect(view.textContent).toContain('الإلغاء بعد أول زيارة ممنوع');
    expect(button(view, 'تأكيد الإلغاء').disabled).toBe(true);
    act(() => root?.unmount());
    container?.remove();

    currentQuote = quote({ breaks: [{ rule: 'window', message: 'window' }], canOverride: true, reasonMode: 'REQUIRED' });
    view = await render();
    const inputs = () => Array.from(view.querySelectorAll('input')) as HTMLInputElement[];
    await act(async () => { setValue(inputs()[0] as HTMLInputElement, 'موافقة المالك'); });
    expect(button(view, 'تأكيد الإلغاء').disabled).toBe(true);
    await act(async () => { setValue(inputs()[1] as HTMLInputElement, 'ظروف صحية'); });
    await act(async () => { button(view, 'تأكيد الإلغاء').click(); });
    expect(mocks.apiRequest.mock.calls.find(([path]) => path === '/subscriptions/s-1/cancel')?.[1].body).toEqual({ reason: 'ظروف صحية', overrideReason: 'موافقة المالك' });
  });
});
