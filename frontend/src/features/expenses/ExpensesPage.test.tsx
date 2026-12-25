// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn(), can: vi.fn(), askConfirm: vi.fn(), askText: vi.fn(), notify: vi.fn() }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(message: string, readonly status: number) { super(message); }
  },
  apiRequest: mocks.apiRequest,
}));
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ branchId: 'b1', branches: [{ id: 'b1', code: 'B1', name: 'الفرع الرئيسي' }, { id: 'b2', code: 'B2', name: 'فرع دبي' }], hasPermission: mocks.can }),
}));
vi.mock('../../shared/liveSync/useAutoRefresh', () => ({ useAutoRefresh: () => undefined }));
vi.mock('../../shared/ui/ConfirmDialog', () => ({ askConfirm: mocks.askConfirm, askText: mocks.askText }));
vi.mock('../../shared/ui/Toast', () => ({ notify: mocks.notify }));

import ExpensesPage from './ExpensesPage';
import type { Expense, ExpenseOptions } from './expensesShared';

const rent = { id: 'c1', nameAr: 'إيجار', nameEn: 'Rent', accountCode: '5200', isActive: true };
const row: Expense = {
  id: 'e1', expenseNo: 'B1-EXP-000001', branchId: 'b1', branchName: 'الفرع الرئيسي', category: rent, amount: '900.00', currency: 'SDG', method: 'CASH',
  payee: 'مالك المبنى', reference: null, note: null, spentOn: '2026-12-24', status: 'PENDING', requestedBy: { id: 'u2', name: 'سارة' }, requestedAt: '2026-12-24T10:00:00.000Z',
  decidedBy: null, decidedAt: null, decisionNote: null, reversedBy: null, reversedAt: null, reversalReason: null, purchase: null,
  actions: { approve: true, reject: true, withdraw: false, reverse: false },
};
const options: ExpenseOptions = {
  branchId: 'b1', currency: 'SDG', enabled: true, approvalLimit: '500.00', referenceRequired: true, payeeRequired: false, noteRequired: false, backdateDays: 31,
  today: '2026-12-25', drawerOpen: true, approves: false, categories: [rent],
};
let current: ExpenseOptions;

beforeEach(() => {
  current = options;
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.can.mockReturnValue(true);
  mocks.apiRequest.mockImplementation(async (path: string, init?: Init) => {
    if (init?.method === 'POST') return { ...row, status: path === '/expenses' ? 'PENDING' : 'APPROVED' };
    if (path.startsWith('/expenses/options?')) return current;
    if (path === '/expenses/categories') return [rent];
    if (path.startsWith('/expenses?')) {
      return {
        items: [row], total: 1, page: 1, pageSize: 25, pendingCount: 1,
        totals: [{ categoryId: 'c1', nameAr: 'إيجار', nameEn: 'Rent', currency: 'SDG', amount: '1200.00', count: 2 }],
      };
    }
    throw new Error(`unexpected ${path}`);
  });
});

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

function setValue(input: HTMLInputElement | HTMLSelectElement, value: string) {
  const type = input instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(type.prototype, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

const field = <T extends HTMLElement>(name: string) => document.querySelector(`[name="${name}"]`) as unknown as T;
const button = (text: string) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === text) as HTMLButtonElement;
type Init = { method?: string; body?: Record<string, unknown>; headers?: Record<string, string> };
const sent = (method: string) => mocks.apiRequest.mock.calls.filter(([, init]) => (init as Init | undefined)?.method === method) as [string, Init][];

async function mount(props: Partial<Parameters<typeof ExpensesPage>[0]> = {}) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<ExpensesPage isArabic {...props} />));
  return container;
}

describe('EXP-01: the expenses page', () => {
  it('lists the branch, its totals and what waits for approval', async () => {
    const view = await mount();
    expect(view.textContent).toContain('B1-EXP-000001');
    expect(view.textContent).toContain('مالك المبنى');
    expect(view.textContent).toContain('المصروفات المعتمدة');
    expect(view.textContent).toContain('مصروف واحد ينتظر الموافقة');
    await act(async () => button('عرضها').click());
    expect(mocks.apiRequest.mock.calls.some(([path]) => String(path).includes('status=PENDING'))).toBe(true);
  });

  it('approves after a question, with a key so a repeat is not posted twice', async () => {
    await mount();
    mocks.askConfirm.mockResolvedValueOnce(false);
    await act(async () => button('موافقة').click());
    expect(sent('POST')).toHaveLength(0);

    mocks.askConfirm.mockResolvedValueOnce(true);
    await act(async () => button('موافقة').click());
    expect(sent('POST')).toHaveLength(1);
    expect(sent('POST')[0]?.[0]).toBe('/expenses/e1/approve');
    expect(sent('POST')[0]?.[1].headers?.['Idempotency-Key']).toBeTruthy();
  });

  it('asks for a reason before rejecting', async () => {
    await mount();
    mocks.askText.mockResolvedValueOnce('  لا يخص الفرع ');
    await act(async () => button('رفض').click());
    expect(sent('POST')[0]?.[0]).toBe('/expenses/e1/reject');
    expect(sent('POST')[0]?.[1].body).toEqual({ note: 'لا يخص الفرع' });
  });

  it('opens with the form for the quick add, and says when the amount will wait', async () => {
    const onStarted = vi.fn();
    await mount({ startWithForm: true, onStarted });
    expect(onStarted).toHaveBeenCalled();
    await act(async () => setValue(field<HTMLSelectElement>('categoryId'), 'c1'));
    await act(async () => setValue(field<HTMLInputElement>('amount'), '500'));
    expect(document.body.textContent).toContain('سيُسجَّل فوراً ويخرج المبلغ من الدرج المفتوح.');
    await act(async () => setValue(field<HTMLInputElement>('amount'), '750.50'));
    expect(document.body.textContent).toContain('سينتظر الموافقة');
    await act(async () => button('إرسال للموافقة').click());
    expect(sent('POST')[0]?.[0]).toBe('/expenses');
    expect(sent('POST')[0]?.[1].body).toEqual({ branchId: 'b1', categoryId: 'c1', amount: '750.50', method: 'CASH', spentOn: '2026-12-25' });
  });

  it('stops a cash expense when no drawer is open, and offers the cash page', async () => {
    current = { ...options, drawerOpen: false };
    const onOpenCash = vi.fn();
    await mount({ startWithForm: true, onOpenCash });
    await act(async () => setValue(field<HTMLSelectElement>('categoryId'), 'c1'));
    await act(async () => setValue(field<HTMLInputElement>('amount'), '100'));
    expect(button('تسجيل المصروف').disabled).toBe(true);
    await act(async () => button('فتح الصندوق').click());
    expect(onOpenCash).toHaveBeenCalled();

    // A transfer needs no drawer, but it needs its reference.
    await act(async () => setValue(field<HTMLSelectElement>('method'), 'BANK_TRANSFER'));
    await act(async () => button('تسجيل المصروف').click());
    expect(sent('POST')).toHaveLength(0);
    expect(document.body.textContent).toContain('اكتب رقم مرجع التحويل أو المحفظة.');
  });

  it('hides recording without expense.record and while the branch has it switched off', async () => {
    mocks.can.mockImplementation((permission: string) => permission !== 'expense.record');
    await mount({ startWithForm: true });
    expect(button('مصروف جديد')).toBeUndefined();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    act(() => root?.unmount());
    container?.remove();

    mocks.can.mockReturnValue(true);
    current = { ...options, enabled: false };
    const view = await mount();
    expect(button('مصروف جديد')).toBeUndefined();
    expect(view.textContent).toContain('تسجيل المصروفات متوقف في هذا الفرع');
  });
});
