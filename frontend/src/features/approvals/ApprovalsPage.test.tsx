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

import ApprovalsPage from './ApprovalsPage';
import type { ApprovalItem, ApprovalsResponse } from './approvalTypes';

const item = (extra: Partial<ApprovalItem> = {}): ApprovalItem => ({
  id: 'c0ffee00-0000-4000-8000-000000000001', type: 'SUBSCRIPTION_CANCEL', status: 'PENDING', step: 'FINAL',
  subject: 'سارة أحمد', detail: 'شهري', reason: 'سفر', requestedBy: { id: 'desk', name: 'موظف الاستقبال' },
  requestedAt: '2026-12-24T08:00:00.000Z', decidedAt: null, decisionNote: null, branchId: 'b1', branchName: 'الفرع الرئيسي',
  amounts: { credit: '15000.00', fee: '0.00', currency: 'SDG' }, link: { kind: 'member', memberId: 'm-1' },
  actions: { approve: true, reject: true, withdraw: false }, rejectNeedsNote: true, ...extra,
});

const pending = { SUBSCRIPTION_TRANSFER: 0, SUBSCRIPTION_CANCEL: 1, LEAVE: 0, ATTENDANCE_CORRECTION: 0, CONTRACT: 0, PAYROLL: 0, INVITE_OVERRIDE: 0, EXPENSE: 0, SHIFT_SWAP: 0, TIME_PERMIT: 0, JOURNAL: 0, SALARY_ADVANCE: 0, OVERTIME: 0, ALLOWANCE: 0 };
let answer: ApprovalsResponse;
let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  answer = { items: [item()], pending, pendingTotal: 1, types: ['SUBSCRIPTION_CANCEL', 'LEAVE'], truncated: false };
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path.startsWith('/approvals?')) return answer;
    if (init?.method === 'POST') return { status: 'APPROVED', result: { credit: '15000.00', fee: '0.00', refund: null } };
    throw new Error(`unexpected ${path}`);
  });
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

async function render() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<ApprovalsPage isArabic />));
  return container;
}

const button = (_view: HTMLElement, label: string) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === label || b.textContent?.includes(label)) as HTMLButtonElement | undefined;

describe('Approvals center', () => {
  it('lists the requests that wait, with the pending count, and approves through the feature route with an Idempotency-Key', async () => {
    const view = await render();
    expect(mocks.apiRequest.mock.calls[0]?.[0]).toBe('/approvals?status=PENDING');
    expect(view.textContent).toContain('مركز الموافقات');
    expect(view.textContent).toContain('سارة أحمد');
    expect(view.textContent).toContain('إلغاء اشتراك');
    expect(view.textContent).toContain('موظف الاستقبال');
    expect(view.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('1');
    expect(view.querySelector('a[href="#/members/m-1"]')).not.toBeNull();

    await act(async () => { button(view, 'موافقة')?.click(); });
    const post = mocks.apiRequest.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(post?.[0]).toBe('/subscriptions/cancel-requests/c0ffee00-0000-4000-8000-000000000001/approve');
    expect(post?.[1].headers['Idempotency-Key']).toBeTruthy();
  });

  it('keeps the times of a permit in their order and writes an amount as 10,000.00', async () => {
    answer = { ...answer, items: [
      item({ id: 'a1', type: 'TIME_PERMIT', detail: 'الصباح · 2026-12-27 · 10:00 → 11:00' }),
      item({ id: 'a2', type: 'EXPENSE', detail: '6000.00 SDG · مطبعة النيل' }),
    ] };
    const view = await render();
    expect(view.textContent).toContain('\u206610:00 → 11:00\u2069');
    expect(view.textContent).toContain('\u20666,000.00 SDG\u2069');
  });

  it('names the month of a payroll, an advance and an allowance', async () => {
    answer = { ...answer, items: [
      item({ id: 'm1', type: 'PAYROLL', subject: '2026-12', detail: '529231.60 SDG' }),
      item({ id: 'm2', type: 'SALARY_ADVANCE', detail: '20,000.00 SDG · 2027-01' }),
      item({ id: 'm3', type: 'ALLOWANCE', detail: 'بدل مواصلات · 5,000.00 SDG · 2027-02' }),
      item({ id: 'm4', type: 'EXPENSE', detail: '2026-11-29 · 6000.00 SDG' }),
    ] };
    const view = await render();
    for (const month of ['ديسمبر 2026', 'يناير 2027', 'فبراير 2027']) expect(view.textContent).toContain(month);
    expect(view.textContent).not.toMatch(/2027-0[12]/);
    expect(view.textContent).toContain('2026-11-29');
  });

  it('asks for a reason before a rejection that needs one', async () => {
    const view = await render();
    await act(async () => { button(view, 'رفض')?.click(); });
    expect(document.body.textContent).toContain('سبب الرفض (مطلوب)');
    expect(button(view, 'تأكيد الرفض')?.disabled).toBe(true);
  });

  it('filters by tab, type and search, and shows the empty state from the owner screen', async () => {
    answer = { ...answer, items: [] };
    const view = await render();
    expect(view.textContent).toContain('لا توجد طلبات.');
    expect(view.textContent).toContain('ستظهر الطلبات الجديدة من تطبيق الموظفين وتطبيق الأعضاء هنا فور وصولها.');
    const tab = Array.from(view.querySelectorAll('[role="tab"]')).find((t) => t.textContent?.includes('مرفوض')) as HTMLButtonElement;
    await act(async () => { tab.click(); });
    expect(mocks.apiRequest.mock.calls.at(-1)?.[0]).toBe('/approvals?status=REJECTED');
    const options = Array.from(view.querySelectorAll('select option')).map((o) => o.textContent);
    expect(options).toEqual(['كل الأنواع', 'إلغاء اشتراك', 'إجازة']);
  });
});
