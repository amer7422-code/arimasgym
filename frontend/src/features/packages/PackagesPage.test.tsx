// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  permissions: new Set<string>(['plan.manage']),
  auth: {
    hasPermission: (permission: string) => mocks.permissions.has(permission),
    isOwner: true,
    user: { id: 'u1' },
    branches: [
      { id: 'b1', code: 'KRT', name: 'الخرطوم', currency: 'SDG', timezone: 'Africa/Khartoum' },
      { id: 'b2', code: 'OMD', name: 'أم درمان', currency: 'SDG', timezone: 'Africa/Khartoum' },
    ],
    branchId: 'b1' as string | null,
  },
}));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(message: string, readonly status: number) { super(message); }
  },
  apiRequest: mocks.apiRequest,
}));
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => mocks.auth }));

import PackagesPage from './PackagesPage';
import { averagePrice, priceListHtml, type Package } from './packagesApi';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const pkg = (over: Partial<Package>): Package => ({
  id: 'p1', branchId: null, name: 'شهري', durationDays: 30, sessions: null, price: '1000.00', currency: 'SDG',
  access: 'ALL_BRANCHES', allowedBranchIds: [], maxFreezeDays: 30, isActive: true, branchPrices: [],
  priceAtBranch: { branchId: 'b1', price: '1000.00', currency: 'SDG' }, ...over,
  typeId: over.typeId ?? null, typeName: over.typeName ?? null, archivedAt: over.archivedAt ?? null, showInApp: over.showInApp ?? false,
} as Package);
const monthly = pkg({});
const pt = pkg({ id: 'p2', branchId: 'b1', name: 'تدريب شخصي 8 جلسات', sessions: 8, price: '2500.50', durationDays: 60, access: 'HOME_BRANCH', priceAtBranch: { branchId: 'b1', price: '2500.50', currency: 'SDG' } });
const old = pkg({ id: 'p3', name: 'عرض قديم', isActive: false, price: '700.00', priceAtBranch: { branchId: 'b1', price: '700.00', currency: 'SDG' } });

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let list: Package[] = [];

async function render(node: React.ReactNode) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root?.render(node); });
  await act(async () => { await Promise.resolve(); });
  return container;
}
const buttonNamed = (view: ParentNode, label: string) =>
  Array.from(view.querySelectorAll('button')).find((button) => button.getAttribute('aria-label') === label || button.textContent?.trim() === label);
function setValue(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')?.set;
  setter?.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}
const cards = (view: ParentNode) => Array.from(view.querySelectorAll('[data-testid^="plan-card-"]')).map((card) => card.querySelector('h3')?.textContent);

beforeEach(() => {
  mocks.auth.isOwner = true;
  list = [monthly, pt, old];
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: Record<string, unknown> }) => {
    if (path.startsWith('/plans?')) return list;
    if (path.startsWith('/plans/stats?')) return { branchId: 'b1', archivedCount: 0, inAppCount: 0, items: list.map((item) => ({ planId: item.id, name: item.name, typeName: item.typeName, sold: 0, active: 0, activeMembers: 0, remainingSessions: 0, seatsLeft: null })) };
    if (path === '/plan-types') return [];
    if (init?.method === 'PATCH') {
      // Mirrors the server: the PATCH response is the plan view with no branch, so priceAtBranch is null.
      const id = path.split('/')[2];
      const found = list.find((item) => item.id === id) as Package;
      return { ...found, ...init.body, priceAtBranch: null };
    }
    if (path.includes('/branch-prices/') && init?.method === 'PUT') {
      const [, , id, , target] = path.split('/');
      const found = list.find((item) => item.id === id) as Package;
      return { ...found, priceAtBranch: null, branchPrices: [...found.branchPrices.filter((item) => item.branchId !== target), { branchId: target, price: String(init.body?.price), currency: 'SDG' }] };
    }
    // DELETE answers 204 No Content, which the client turns into null.
    if (path.includes('/branch-prices/') && init?.method === 'DELETE') return null;
    if (path === '/plans' && init?.method === 'POST') return pkg({ id: 'new', ...(init.body as Partial<Package>) });
    throw new Error(`unexpected ${path}`);
  });
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

describe('package math', () => {
  it('averages the branch sale price in cents, rounding half up, and ignores other currencies', () => {
    expect(averagePrice([monthly, pt], 'SDG')).toBe('1750.25');
    expect(averagePrice([pkg({ priceAtBranch: { branchId: 'b1', price: '0.01', currency: 'SDG' } }), pkg({ priceAtBranch: { branchId: 'b1', price: '0.02', currency: 'SDG' } })], 'SDG')).toBe('0.02');
    expect(averagePrice([pkg({ priceAtBranch: { branchId: 'b1', price: '10.00', currency: 'USD' } })], 'SDG')).toBeNull();
  });

  it('escapes package names in the printable price list', () => {
    const html = priceListHtml({ title: 'قائمة', branchName: 'الخرطوم', isArabic: true, printedAt: 'اليوم', headers: ['أ', 'ب', 'ج', 'د'], rows: [{ name: '<img src=x onerror=alert(1)>', days: '30', sessions: '∞', price: '1 SDG' }] });
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('dir="rtl"');
  });
});

describe('packages page', () => {
  it('shows the statistics, and filters by search, status and ownership', async () => {
    const view = await render(<PackagesPage isArabic />);
    expect(view.querySelector('h1')?.textContent).toBe('الباقات');
    const stats = view.querySelector('[aria-label="إحصاءات الباقات"]')?.textContent ?? '';
    expect(stats).toContain('إجمالي الباقات3');
    expect(stats).toContain('الباقات النشطة2');
    expect(stats).toContain('الباقات غير النشطة1');
    expect(stats).toContain('1,400.17 SDG');
    expect(cards(view)).toEqual(['شهري', 'تدريب شخصي 8 جلسات', 'عرض قديم']);
    await act(async () => { setValue(view.querySelector('input[type="search"]') as HTMLInputElement, '2500'); });
    expect(cards(view)).toEqual(['تدريب شخصي 8 جلسات']);
    await act(async () => { setValue(view.querySelector('input[type="search"]') as HTMLInputElement, ''); });
    const [status, ownership] = Array.from(view.querySelectorAll('select'));
    await act(async () => { setValue(status as HTMLSelectElement, 'inactive'); });
    expect(cards(view)).toEqual(['عرض قديم']);
    await act(async () => { setValue(status as HTMLSelectElement, 'all'); setValue(ownership as HTMLSelectElement, 'branch'); });
    expect(cards(view)).toEqual(['تدريب شخصي 8 جلسات']);
    await act(async () => { setValue(view.querySelector('input[type="search"]') as HTMLInputElement, 'غير موجود'); });
    expect(view.textContent).toContain('لا توجد باقات تطابق البحث أو الفلاتر.');
  });

  it('switches a package off with the quick toggle through PATCH isActive only', async () => {
    const view = await render(<PackagesPage isArabic />);
    const toggle = buttonNamed(view, 'تفعيل الباقة: شهري') as HTMLButtonElement;
    expect(toggle.getAttribute('role')).toBe('switch');
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    await act(async () => { toggle.click(); });
    const call = mocks.apiRequest.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(call).toEqual(['/plans/p1', { method: 'PATCH', body: { isActive: false } }]);
    expect(view.textContent).toContain('تم إيقاف الباقة؛ لن تُباع لاشتراكات جديدة.');
    expect((buttonNamed(view, 'تفعيل الباقة: شهري') as HTMLButtonElement).getAttribute('aria-checked')).toBe('false');
    // The branch sale price survives the toggle (the PATCH response has no priceAtBranch).
    expect(view.querySelector('[data-testid="plan-card-p1"]')?.textContent).not.toContain('لا يوجد سعر صالح');
    expect(view.querySelector('[aria-label="إحصاءات الباقات"]')?.textContent).toContain('1,400.17 SDG');
  });

  it('removes a branch price override and reports success on the 204 response', async () => {
    list = [pkg({ branchPrices: [{ branchId: 'b2', price: '900.00', currency: 'SDG' }] })];
    const view = await render(<PackagesPage isArabic />);
    await act(async () => { buttonNamed(view, 'تعديل: شهري')?.click(); });
    const input = view.querySelector('input[aria-label="شهري — أم درمان"]') as HTMLInputElement;
    expect(input.value).toBe('900.00');
    await act(async () => { setValue(input, ''); });
    await act(async () => { (input.parentElement?.querySelector('button') as HTMLButtonElement).click(); });
    expect(mocks.apiRequest.mock.calls.some(([path, init]) => path === '/plans/p1/branch-prices/b2' && init?.method === 'DELETE')).toBe(true);
    expect(view.querySelector('[role="alert"]')).toBeNull();
    expect(view.textContent).toContain('أزيل السعر الخاص');
    expect((view.querySelector('input[aria-label="شهري — أم درمان"]') as HTMLInputElement).value).toBe('');
  });

  it('rejects a branch price that the server would refuse, without calling the API', async () => {
    const view = await render(<PackagesPage isArabic />);
    await act(async () => { buttonNamed(view, 'تعديل: شهري')?.click(); });
    const input = view.querySelector('input[aria-label="شهري — الخرطوم"]') as HTMLInputElement;
    await act(async () => { setValue(input, '١٥٠٠'); });
    await act(async () => { (input.parentElement?.querySelector('button') as HTMLButtonElement).click(); });
    expect(mocks.apiRequest.mock.calls.some(([path]) => String(path).includes('/branch-prices/'))).toBe(false);
    expect(view.querySelector('[role="alert"]')?.textContent).toContain('بأرقام إنجليزية');
  });

  it('returns to the list when the packages menu item is clicked again', async () => {
    const view = await render(<PackagesPage isArabic navigationRequest={1} />);
    await act(async () => { buttonNamed(view, 'تعديل: شهري')?.click(); });
    expect(view.querySelector('h1')?.textContent).toBe('تعديل باقة');
    const listCalls = () => mocks.apiRequest.mock.calls.filter(([path]) => String(path).startsWith('/plans?')).length;
    const before = listCalls();
    await act(async () => { root?.render(<PackagesPage isArabic navigationRequest={2} />); });
    await act(async () => { await Promise.resolve(); });
    expect(view.querySelector('h1')?.textContent).toBe('الباقات');
    // Branch prices may have been saved in the form, so the list is reloaded.
    expect(listCalls()).toBe(before + 1);
  });

  it('prices a non-owner\'s duplicate of an organization package in the branch currency', async () => {
    mocks.auth.isOwner = false;
    list = [pkg({ id: 'usd', name: 'دولي', price: '50.00', currency: 'USD', priceAtBranch: null })];
    const view = await render(<PackagesPage isArabic />);
    await act(async () => { buttonNamed(view, 'تكرار: دولي')?.click(); });
    expect((view.querySelector('input[name="currency"]') as HTMLInputElement).value).toBe('SDG');
    expect((view.querySelector('input[name="price"]') as HTMLInputElement).value).toBe('');
  });

  it('does not offer edit or the toggle on another branch\'s or organization packages to a non-owner', async () => {
    mocks.auth.isOwner = false;
    const view = await render(<PackagesPage isArabic />);
    expect(buttonNamed(view, 'تعديل: شهري')).toBeUndefined();
    expect(buttonNamed(view, 'تفعيل الباقة: شهري')).toBeUndefined();
    expect(buttonNamed(view, 'تعديل: تدريب شخصي 8 جلسات')).toBeDefined();
  });

  it('edits with the new-subscriptions-only notice and sends only the editable fields', async () => {
    const view = await render(<PackagesPage isArabic />);
    await act(async () => { buttonNamed(view, 'تعديل: شهري')?.click(); });
    expect(view.textContent).toContain('تنطبق تعديلات الباقة على الاشتراكات الجديدة فقط');
    expect(view.querySelector('input[name="durationDays"]')).toBeNull();
    await act(async () => { setValue(view.querySelector('input[name="price"]') as HTMLInputElement, '1100.00'); });
    await act(async () => { view.querySelector('form')?.requestSubmit(); });
    const call = mocks.apiRequest.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(call?.[1].body).toEqual({ name: 'شهري', price: '1100.00', maxFreezeDays: 30, isActive: true, typeId: null, showInApp: false, guardianRequired: false, firstVisitPolicy: 'INHERIT', guestPasses: 0, points: 0, trainerSessions: null, trainerSessionDeductionMode: 'ON_TRAINING_COMPLETION', attendanceDays: [], attendanceDaysEnabled: false, attendanceDaysEnforced: false, attendanceTimesEnabled: false, attendanceTimesEnforced: false, accessWindows: [] });
    expect(view.textContent).toContain('تم تحديث الباقة.');
  });

  // PKG-DAYS-01: the attendance-day limit is off until chosen, and only then sent.
  it('limits the attendance days of a package', async () => {
    const view = await render(<PackagesPage isArabic />);
    await act(async () => { buttonNamed(view, 'تعديل: شهري')?.click(); });
    expect(view.querySelector('input[name="visitDaysLimit"]')).toBeNull();
    const row = Array.from(view.querySelectorAll('.setting-toggle-row')).find((item) => item.textContent?.includes('تحديد عدد أيام الحضور'));
    await act(async () => { (row?.querySelector('input[role="switch"]') as HTMLInputElement).click(); });
    await act(async () => { setValue(view.querySelector('input[name="visitDaysLimit"]') as HTMLInputElement, '12'); });
    await act(async () => { setValue(view.querySelector('select[name="visitDaysPeriod"]') as HTMLSelectElement, 'MONTH'); });
    await act(async () => { view.querySelector('form')?.requestSubmit(); });
    const call = mocks.apiRequest.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(call?.[1].body).toMatchObject({ visitDaysLimit: 12, visitDaysPeriod: 'MONTH' });
  });

  it('duplicates a package into the create form, and the duration chips fill the days', async () => {
    const view = await render(<PackagesPage isArabic />);
    await act(async () => { buttonNamed(view, 'تكرار: تدريب شخصي 8 جلسات')?.click(); });
    expect(view.querySelector('h1')?.textContent).toBe('تكرار باقة');
    expect((view.querySelector('input[name="name"]') as HTMLInputElement).value).toBe('تدريب شخصي 8 جلسات - نسخة');
    expect((view.querySelector('input[name="sessions"]') as HTMLInputElement).value).toBe('8');
    await act(async () => { buttonNamed(view, '3 أشهر (90)')?.click(); });
    expect((view.querySelector('input[name="durationDays"]') as HTMLInputElement).value).toBe('90');
    await act(async () => { view.querySelector('form')?.requestSubmit(); });
    const call = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/plans' && init?.method === 'POST');
    expect(call?.[1].body).toEqual({
      name: 'تدريب شخصي 8 جلسات - نسخة', durationDays: 90, sessions: 8, price: '2500.50', currency: 'SDG', access: 'HOME_BRANCH', maxFreezeDays: 30, branchId: 'b1', showInApp: false, guardianRequired: false, firstVisitPolicy: 'INHERIT', guestPasses: 0, points: 0, trainerSessionDeductionMode: 'ON_TRAINING_COMPLETION', attendanceDays: [], attendanceDaysEnabled: false, attendanceDaysEnforced: false, attendanceTimesEnabled: false, attendanceTimesEnforced: false, accessWindows: []
    });
    expect(view.textContent).toContain('تم إنشاء الباقة.');
  });

  it('opens the create form from the navigation and returns to the list when cancelled', async () => {
    const done = vi.fn();
    const view = await render(<PackagesPage isArabic onCreateDone={done} startInCreate />);
    expect(view.querySelector('h1')?.textContent).toBe('إنشاء باقة');
    await act(async () => { buttonNamed(view, 'إلغاء')?.click(); });
    expect(done).toHaveBeenCalledTimes(1);
    expect(view.querySelector('h1')?.textContent).toBe('الباقات');
  });

  it('previews a package with its branch prices', async () => {
    list = [pkg({ branchPrices: [{ branchId: 'b2', price: '900.00', currency: 'SDG' }] })];
    const view = await render(<PackagesPage isArabic />);
    await act(async () => { buttonNamed(view, 'معاينة: شهري')?.click(); });
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.textContent).toContain('أم درمان');
    expect(dialog.textContent).toContain('900.00 SDG');
  });
});
