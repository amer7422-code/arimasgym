// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn(), can: vi.fn(), notify: vi.fn() }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(message: string, readonly status: number) { super(message); }
  },
  apiRequest: mocks.apiRequest,
}));
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ branchId: 'b1', branches: [{ id: 'b1', code: 'B1', name: 'الفرع الرئيسي' }, { id: 'b2', code: 'B2', name: 'فرع دبي' }], hasPermission: mocks.can }),
}));
vi.mock('../../shared/ui/Toast', () => ({ notify: mocks.notify }));

import ExpenseSettingsPanel from './ExpenseSettingsPanel';

const saved = (branchId: string) => ({
  branchId, currency: branchId === 'b1' ? 'SDG' : 'AED', enabled: true, approvalLimit: branchId === 'b1' ? '0.00' : '200.00',
  referenceRequired: true, payeeRequired: false, noteRequired: false, backdateDays: 31,
});
const rent = { id: 'c1', nameAr: 'إيجار', nameEn: 'Rent', accountCode: '5200', isActive: true };

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.can.mockReturnValue(true);
  mocks.apiRequest.mockImplementation(async (path: string, init?: Init) => {
    if (path.startsWith('/expenses/settings?')) return saved(new URLSearchParams(path.split('?')[1]).get('branchId') ?? '');
    if (path === '/expenses/settings' && init?.method === 'PUT') return { ...saved('b1'), ...init.body };
    if (path === '/expenses/categories' && !init) return [rent];
    if (path === '/expenses/categories') return { id: 'c2', isActive: true, ...init?.body };
    if (path === '/expenses/categories/c1') return { ...rent, ...init?.body };
    if (path === '/expenses/accounts') return [{ code: '5200', name: 'Rent expense' }, { code: '5290', name: 'Other expenses' }];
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

async function mount(onOpen = vi.fn()) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<ExpenseSettingsPanel canOpenRoles isArabic onOpen={onOpen} />));
  return container;
}
const toggle = (label: string) => document.querySelector(`input[role="switch"][aria-label="${label}"]`) as HTMLInputElement;

describe('Settings → Finance → Expenses', () => {
  it('saves the limit and the age of a receipt for one branch', async () => {
    const view = await mount();
    expect(view.textContent).toContain('حد الموافقة (SDG)');
    await act(async () => setValue(field<HTMLInputElement>('approvalLimit'), '500'));
    await act(async () => setValue(field<HTMLInputElement>('backdateDays'), '7'));
    await act(async () => button('حفظ').click());
    expect(sent('PUT')[0]?.[1].body).toEqual({
      branchId: 'b1', enabled: true, approvalLimit: '500', referenceRequired: true, payeeRequired: false, noteRequired: false, backdateDays: 7,
    });
  });

  it('refuses a limit that is not a number before sending', async () => {
    const view = await mount();
    await act(async () => setValue(field<HTMLInputElement>('approvalLimit'), '5,00'));
    await act(async () => button('حفظ').click());
    expect(sent('PUT')).toHaveLength(0);
    expect(view.querySelector('[role="alert"]')?.textContent).toContain('بالأرقام');
  });

  it('loads each branch with its own limit and currency', async () => {
    const view = await mount();
    await act(async () => setValue(field<HTMLSelectElement>('branchId'), 'b2'));
    expect(field<HTMLInputElement>('approvalLimit').value).toBe('200.00');
    expect(view.textContent).toContain('(AED)');
  });

  it('switches a category off and adds a new one', async () => {
    const view = await mount();
    await act(async () => toggle('تشغيل إيجار').click());
    expect(sent('PATCH')[0]).toEqual(['/expenses/categories/c1', { method: 'PATCH', body: { isActive: false } }]);
    expect(view.textContent).toContain('متوقفة');

    await act(async () => button('إضافة فئة').click());
    await act(async () => setValue(field<HTMLInputElement>('nameAr'), 'ضيافة'));
    await act(async () => button('حفظ الفئة').click());
    expect(sent('POST')[0]).toEqual(['/expenses/categories', { method: 'POST', body: { nameAr: 'ضيافة', nameEn: '', accountCode: '5290' } }]);
    expect(view.textContent).toContain('ضيافة');
  });

  it('opens the roles from the panel', async () => {
    const onOpen = vi.fn();
    await mount(onOpen);
    await act(async () => button('من يسجّل المصروفات ومن يوافق عليها').click());
    expect(onOpen).toHaveBeenCalledWith('roles');
  });
});
