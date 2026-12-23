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

import TransferRequestBox, { allowedActions, type PendingTransfer } from './TransferRequestBox';

const request: PendingTransfer = {
  id: 'r-1', status: 'PENDING_FINAL', toMember: { id: 'm-2', memberNo: 2, fullName: 'سامي المستلم' }, reason: 'سفر',
  requestedById: 'u-desk', requestedAt: '2026-12-23T08:00:00.000Z', firstApprovedById: null,
};

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockResolvedValue({});
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

async function render(me: string, canApproveFinal: boolean, onDone = vi.fn(async () => undefined)) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(
    <TransferRequestBox canApproveFinal={canApproveFinal} canApproveFirst={false} currentUserId={me} disabled={false} isArabic onDone={onDone} request={request} />,
  ));
  return container;
}

const buttons = (view: HTMLElement) => Array.from(view.querySelectorAll('button')).map((b) => b.textContent);

describe('Member profile → transfer request waiting for approval', () => {
  it('follows the approval rules: never your own request, two people for two steps', () => {
    expect(allowedActions({ ...request, status: 'PENDING_FIRST' }, 'u-desk', true, true)).toEqual({ approve: false, reject: false, cancel: true });
    expect(allowedActions({ ...request, status: 'PENDING_FIRST' }, 'u-manager', true, false)).toEqual({ approve: true, reject: true, cancel: false });
    expect(allowedActions({ ...request, firstApprovedById: 'u-manager' }, 'u-manager', true, true)).toEqual({ approve: false, reject: true, cancel: true });
    expect(allowedActions({ ...request, firstApprovedById: 'u-manager' }, 'u-owner', false, true)).toEqual({ approve: true, reject: true, cancel: true });
    expect(allowedActions(request, 'u-other', false, false)).toEqual({ approve: false, reject: false, cancel: false });
  });

  it('lets the requester only withdraw the request', async () => {
    const view = await render('u-desk', true);
    expect(view.textContent).toContain('سامي المستلم');
    expect(buttons(view)).toEqual(['سحب الطلب']);
  });

  it('approves with an Idempotency-Key, and rejects only with a reason', async () => {
    const onDone = vi.fn(async () => undefined);
    const view = await render('u-owner', true, onDone);
    const approve = Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes('موافقة وتحويل')) as HTMLButtonElement;
    await act(async () => { approve.click(); });
    const [path, init] = mocks.apiRequest.mock.calls[0] as [string, { headers: Record<string, string> }];
    expect(path).toBe('/subscriptions/transfer-requests/r-1/approve');
    expect(init.headers['Idempotency-Key']).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
    expect(onDone).toHaveBeenCalledWith(expect.stringContaining('سامي المستلم'));

    const reject = Array.from(view.querySelectorAll('button')).find((b) => b.textContent === 'رفض') as HTMLButtonElement;
    await act(async () => { reject.click(); });
    const confirm = Array.from(view.querySelectorAll('button')).find((b) => b.textContent === 'تأكيد الرفض') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
  });
});
