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

import CancelRequestBox, { type PendingCancel } from './CancelRequestBox';

const request = (extra: Partial<PendingCancel> = {}): PendingCancel => ({
  id: 'req-1', status: 'PENDING_FINAL', reason: 'سفر', estimatedCredit: '15000.00', estimatedFee: '0.00', currency: 'SDG',
  requestedById: 'desk', requestedAt: '2026-12-24T08:00:00.000Z', firstApprovedById: null, ...extra,
});

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockResolvedValue({ status: 'APPROVED', result: { credit: '15000.00', fee: '0.00', refund: null } });
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

async function render(props: { request?: PendingCancel; me?: string; first?: boolean; final?: boolean; onDone?: (m: string) => Promise<void> } = {}) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(
    <CancelRequestBox
      canApproveFinal={props.final ?? false}
      canApproveFirst={props.first ?? false}
      currentUserId={props.me ?? 'owner'}
      disabled={false}
      isArabic
      onDone={props.onDone ?? (async () => undefined)}
      request={props.request ?? request()}
    />,
  ));
  return container;
}

const button = (view: HTMLElement, label: string) => Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined;

describe('Member profile → cancel request waiting for approval', () => {
  it('shows the estimate and lets a final approver cancel with an Idempotency-Key', async () => {
    const onDone = vi.fn(async (_message: string) => undefined);
    const view = await render({ final: true, onDone });
    expect(view.textContent).toContain('بانتظار الموافقة النهائية');
    expect(view.textContent).toContain('يُحسب المبلغ الفعلي يوم الموافقة');
    await act(async () => { button(view, 'موافقة وإلغاء')?.click(); });
    const post = mocks.apiRequest.mock.calls[0];
    expect(post?.[0]).toBe('/subscriptions/cancel-requests/req-1/approve');
    expect(post?.[1].headers['Idempotency-Key']).toBeTruthy();
    expect(String(onDone.mock.calls[0]?.[0])).toContain('أُلغي الاشتراك');
  });

  it('never lets the requester approve or reject their own request, only withdraw it', async () => {
    const view = await render({ me: 'desk', final: true });
    expect(button(view, 'موافقة')).toBeUndefined();
    expect(button(view, 'رفض')).toBeUndefined();
    await act(async () => { button(view, 'سحب الطلب')?.click(); });
    expect(mocks.apiRequest.mock.calls[0]?.[0]).toBe('/subscriptions/cancel-requests/req-1/withdraw');
  });

  it('asks the first approver for the first step, and a reason before a rejection', async () => {
    const view = await render({ request: request({ status: 'PENDING_FIRST' }), first: true });
    expect(button(view, 'موافقة أولى')).toBeDefined();
    await act(async () => { button(view, 'رفض')?.click(); });
    expect(button(view, 'تأكيد الرفض')?.disabled).toBe(true);
  });
});
