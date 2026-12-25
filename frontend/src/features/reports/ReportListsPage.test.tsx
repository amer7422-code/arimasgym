// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn(), can: vi.fn(), downloadText: vi.fn(), hidden: { list: '' } }));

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
vi.mock('../../shared/screenLayout/screenLayouts', () => ({
  useScreenLayout: () => ({}),
  isShown: (_layout: unknown, _group: string, key: string) => !mocks.hidden.list.split(' ').includes(key),
}));
vi.mock('../hr/attendanceCsv', () => ({ downloadText: mocks.downloadText }));

import ReportListsPage from './ReportListsPage';
import { rememberReportList } from './reportListChoice';

const sara = { id: 'm1', memberNo: 7, fullName: 'سارة علي', phone: '+249912000001' };
const omar = { id: 'm2', memberNo: 8, fullName: 'عمر حسن', phone: null };
const answers: Record<string, unknown> = {
  instalments: {
    days: 30, count: 2, truncated: false,
    rows: [
      { branch: 'B1', member: sara, subscriptionId: 's1', plan: 'سنوي', seq: 2, dueDate: '2026-12-20', daysOverdue: 5, remaining: '2500.00', currency: 'SDG' },
      { branch: 'B1', member: omar, subscriptionId: 's2', plan: 'شهري', seq: 3, dueDate: '2027-01-05', daysOverdue: 0, remaining: '3000.00', currency: 'SDG' },
    ],
    totals: [{ currency: 'SDG', overdue: '2500.00', overdueCount: 1, upcoming: '3000.00', upcomingCount: 1 }],
  },
  absent: { days: 14, count: 1, truncated: false, rows: [{ branch: 'B1', member: omar, plan: 'شهري', endDate: '2027-01-30', lastVisit: null, daysAway: 21 }] },
  refunds: { count: 0, truncated: false, rows: [], totals: [] },
  sellers: {
    view: 'all', mayChooseView: true,
    rows: [{ sellerId: 'u1', sellerName: 'منى', currency: 'SDG', subscriptions: { amount: '9000.00', count: 1 }, shop: { amount: '1400.00', count: 1 }, services: { amount: '0.00', count: 0 }, total: '10400.00' }],
  },
  subscriptions: { count: 1200, renewals: 3, truncated: true, rows: [] },
};
const asked = () => mocks.apiRequest.mock.calls.map(([path]) => String(path));

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  sessionStorage.clear();
  window.location.hash = '';
  mocks.hidden.list = '';
  for (const mock of [mocks.apiRequest, mocks.can, mocks.downloadText]) mock.mockReset();
  mocks.can.mockReturnValue(true);
  mocks.apiRequest.mockImplementation(async (path: string) => answers[/lists\/(\w+)/.exec(path)?.[1] ?? '']);
});
afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

const button = (text: string) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === text) as HTMLButtonElement;

async function mount(props: Partial<Parameters<typeof ReportListsPage>[0]> = {}) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<ReportListsPage isArabic {...props} />));
  return container;
}

describe('REP-LISTS-01: the report lists', () => {
  it('opens on the instalments with their totals, and a row opens the member', async () => {
    const view = await mount();
    expect(asked()).toEqual(['/reports/lists/instalments?branchId=b1&days=30']);
    expect(view.textContent).toContain('متأخر 5 يوم');
    expect(view.textContent).toContain('متأخرة (1)');
    expect(view.textContent).toContain('2,500.00 SDG');
    await act(async () => (Array.from(view.querySelectorAll('td button')).find((b) => b.textContent?.includes('سارة علي')) as HTMLButtonElement).click());
    expect(window.location.hash).toBe('#/members/m1');
  });

  it('asks the server for the list and the branches chosen', async () => {
    const view = await mount();
    await act(async () => button('الأعضاء الغائبون').click());
    expect(asked().at(-1)).toBe('/reports/lists/absent?branchId=b1&days=14');
    expect(view.textContent).toContain('لم يحضر بعد');
    await act(async () => button('كل فروعي').click());
    expect(asked().at(-1)).toBe('/reports/lists/absent?days=14');
    await act(async () => button('مقارنة البائعين').click());
    expect(asked().at(-1)).toMatch(/^\/reports\/lists\/sellers\?view=all&from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}$/);
    expect(view.textContent).toContain('10,400.00 SDG');
  });

  it('downloads the rows on screen, without the phone when the club hides it', async () => {
    await mount();
    await act(async () => button('تنزيل').click());
    const [name, text] = mocks.downloadText.mock.calls[0] as [string, string];
    expect(name).toMatch(/^instalments-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(text).toContain('الهاتف');
    expect(text.split('\n')).toHaveLength(3);
    act(() => root?.unmount());
    container?.remove();

    mocks.hidden.list = 'phone';
    const view = await mount();
    expect(view.textContent).not.toContain('+249912000001');
    const search = view.querySelector('input[type="search"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(search, 'سارة');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('تنزيل').click());
    const second = (mocks.downloadText.mock.calls[1] as [string, string])[1];
    expect(second).not.toContain('الهاتف');
    expect(second.split('\n')).toHaveLength(2);
  });

  it('shows only the lists the club and the role allow, and says when a list is cut', async () => {
    mocks.can.mockImplementation((permission: string) => !permission.startsWith('report.sales.'));
    mocks.hidden.list = 'instalments export';
    rememberReportList('subscriptions');
    const view = await mount();
    expect(button('الأقساط')).toBeUndefined();
    expect(button('مقارنة البائعين')).toBeUndefined();
    expect(button('تنزيل')).toBeUndefined();
    expect(asked()[0]).toContain('/reports/lists/subscriptions?branchId=b1&from=');
    expect(view.textContent).toContain('القائمة طويلة');
  });
});
