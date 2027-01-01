// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn(), can: vi.fn(), hidden: { list: '' } }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(message: string, readonly status: number) { super(message); }
  },
  apiRequest: mocks.apiRequest,
}));
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'me' }, branchId: 'b1', branches: [{ id: 'b1', code: 'B1', name: 'الفرع' }], hasPermission: mocks.can }) }));
vi.mock('../../shared/liveSync/useAutoRefresh', () => ({ useAutoRefresh: () => undefined }));
vi.mock('../../shared/analytics/uiAnalytics', () => ({ trackUiEvent: () => undefined }));
vi.mock('../../shared/screenLayout/screenLayouts', () => ({
  useScreenLayout: () => ({}),
  isShown: (_layout: unknown, _group: string, key: string) => !mocks.hidden.list.split(' ').includes(key),
  fieldShown: () => true,
  fieldRequired: () => false,
}));

import LeadsPage from './LeadsPage';
import { assigneeChoices, monthDays, percent, shiftMonth, type LeadStaff } from './leadsShared';

const lead = { id: 'l1', fullName: 'منى علي', phone: '+249913000101', source: 'إنستغرام', status: 'NEW', nextFollowUpAt: null };
// LEADS-02. Without it the screen has no staff to offer, as before.
const team: LeadStaff = { canAssign: true, unassigned: 1, staff: [
  { id: 'me', name: 'سارة', eligible: true, open: 2, overdue: 0 },
  { id: 'u2', name: 'عمر', eligible: true, open: 3, overdue: 1 },
  { id: 'u3', name: 'هند', eligible: false, open: 1, overdue: 0 },
] };
const month = new Date().toLocaleDateString('en-CA').slice(0, 7);
const answer = (path: string): unknown => {
  if (path.startsWith('/leads/sources')) return { sources: ['إنستغرام', 'صديق'] };
  if (path.startsWith('/leads/board')) return { stages: [{ status: 'NEW', count: 1, items: [lead] }, { status: 'LOST', count: 0, items: [] }] };
  if (path.startsWith('/leads/calendar')) return { month, today: `${month}-15`, overdue: 2, undated: 1, truncated: false, items: [{ ...lead, nextFollowUpAt: `${month}-15T09:00:00.000Z`, day: `${month}-15` }] };
  if (path.startsWith('/leads/funnel')) return { total: 4, contacted: 3, stages: [{ status: 'NEW', count: 1 }, { status: 'CONVERTED', count: 1 }], sources: [{ source: 'صديق', total: 4, converted: 1, lost: 0 }] };
  if (path.startsWith('/leads?')) return { items: [lead], total: 1, page: 1, pageSize: 50 };
  return {};
};
const asked = () => mocks.apiRequest.mock.calls.map(([path]) => String(path));

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.hidden.list = '';
  mocks.apiRequest.mockReset();
  mocks.can.mockReset();
  mocks.can.mockReturnValue(true);
  mocks.apiRequest.mockImplementation(async (path: string) => answer(path));
});
afterEach(() => {
  vi.useRealTimers();
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

const button = (text: string) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === text) as HTMLButtonElement;
const click = (text: string) => act(async () => button(text).click());
function type(field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string, event = 'input') {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')?.set?.call(field, value);
  field.dispatchEvent(new Event(event, { bubbles: true }));
}

async function mount() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<LeadsPage isArabic />));
  return container;
}

describe('LEADS-01: the leads screen', () => {
  it('moves a lead to another stage from its card', async () => {
    const view = await mount();
    await click('المراحل');
    expect(asked()).toContain('/leads/board?branchId=b1');
    await act(async () => type(view.querySelector('section li select') as HTMLSelectElement, 'TRIAL', 'change'));
    expect(mocks.apiRequest).toHaveBeenCalledWith('/leads/l1', { method: 'PATCH', body: { status: 'TRIAL' } });
    expect(asked().filter((path) => path.startsWith('/leads/board'))).toHaveLength(2);
  });

  it("opens today's follow-ups under the month, and records one with its next date", async () => {
    const view = await mount();
    await click('التقويم');
    expect(asked()).toContain(`/leads/calendar?branchId=b1&month=${month}`);
    expect(view.textContent).toContain('متأخرة: 2');
    await click('تسجيل متابعة');
    const form = view.querySelector('textarea')?.closest('form') as HTMLFormElement;
    await click('حدد موعد زيارة');
    await act(async () => {
      type(form.querySelector('textarea') as HTMLTextAreaElement, 'طلبت موعد زيارة');
      type(form.querySelector('input') as HTMLInputElement, '2027-01-10T10:00');
    });
    await act(async () => form.requestSubmit());
    expect(mocks.apiRequest).toHaveBeenCalledWith('/leads/l1/follow-ups', { method: 'POST', body: { channel: 'CALL', result: 'VISIT_BOOKED', note: 'طلبت موعد زيارة', nextFollowUpAt: new Date('2027-01-10T10:00').toISOString() } });
  });

  it('shows how many became members, and by source', async () => {
    const view = await mount();
    await click('التقرير');
    expect(asked().at(-1)).toMatch(/^\/leads\/funnel\?branchId=b1&from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}$/);
    expect(view.textContent).toContain('75%');
    expect(view.querySelector('table')?.textContent).toContain('صديق');
    expect(view.querySelector('table')?.textContent).toContain('25%');
  });

  it('hides the views and the import that Settings or the role leave out, and offers the known sources', async () => {
    mocks.hidden.list = 'board funnel';
    mocks.can.mockImplementation((permission: string) => permission !== 'import.run');
    await mount();
    expect(button('المراحل')).toBeUndefined();
    expect(button('التقرير')).toBeUndefined();
    expect(button('التقويم')).toBeDefined();
    expect(button('استيراد من ملف')).toBeUndefined();
    expect(Array.from(document.querySelectorAll('#lead-sources option')).map((option) => option.getAttribute('value'))).toEqual(['إنستغرام', 'صديق']);
  });

  it('checks a file before it offers to save it', async () => {
    const view = await mount();
    mocks.apiRequest.mockImplementation(async (path: string, options?: { body?: { dryRun?: boolean } }) => (path === '/leads/import'
      ? { dryRun: options?.body?.dryRun, ok: true, imported: options?.body?.dryRun ? 0 : 1, summary: { rows: 1, withFollowUp: 0 }, errors: [] }
      : answer(path)));
    await click('استيراد من ملف');
    const input = view.querySelector('input[type="file"]') as HTMLInputElement;
    const csv = 'full_name,phone\nمنى علي,+249913000101';
    const file = { name: 'leads.csv', size: csv.length, text: async () => csv };
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(mocks.apiRequest).toHaveBeenCalledWith('/leads/import', { method: 'POST', body: { branchId: 'b1', dryRun: true, csv } });
    await click('حفظ الاستفسارات');
    expect(mocks.apiRequest).toHaveBeenCalledWith('/leads/import', { method: 'POST', body: { branchId: 'b1', dryRun: false, csv } });
    expect(view.textContent).toContain('تم استيراد 1 استفسار.');
  });

  const withTeam = (staff: LeadStaff, one: object = lead) => mocks.apiRequest.mockImplementation(async (path: string) => {
    if (path.startsWith('/leads/staff')) return staff;
    if (path === '/leads/assign') return { assigned: 1, skipped: 0 };
    if (path.startsWith('/leads?')) return { items: [one], total: 1, page: 1, pageSize: 50 };
    return answer(path);
  });
  const field = (label: string) => {
    const found = Array.from(document.querySelectorAll('label')).find((item) => item.textContent?.trim() === label);
    return document.getElementById(found?.htmlFor ?? '') as HTMLSelectElement;
  };

  it('gives the ticked leads to a staff member, and shows one person’s leads', async () => {
    withTeam(team);
    const view = await mount();
    expect(view.textContent).toContain('بلا موظف');
    await act(async () => (view.querySelector('input[type="checkbox"]') as HTMLInputElement).click());
    const bar = view.querySelector('[aria-label="إسناد العملاء المختارين"]') as HTMLElement;
    expect(Array.from(bar.querySelectorAll('option')).map((option) => option.value)).toEqual(['', 'me', 'u2']);
    await act(async () => type(bar.querySelector('select') as HTMLSelectElement, 'u2', 'change'));
    await click('إسناد');
    expect(mocks.apiRequest).toHaveBeenCalledWith('/leads/assign', { method: 'POST', body: { branchId: 'b1', leadIds: ['l1'], assignedToId: 'u2' } });
    expect(view.textContent).toContain('أُسند 1 إلى عمر.');

    await act(async () => type(field('عملاء الموظف'), 'none', 'change'));
    expect(asked()).toContain('/leads?branchId=b1&page=1&pageSize=50&assignedTo=none');
    await click('المراحل');
    expect(asked()).toContain('/leads/board?branchId=b1&assignedTo=none');
  });

  it('offers only oneself without the permission: taking a free lead, and giving back one’s own', async () => {
    withTeam({ ...team, canAssign: false });
    const view = await mount();
    expect(view.querySelector('input[type="checkbox"]')).toBeNull();
    expect(Array.from(field('موظف المتابعة').options).map((option) => option.value)).toEqual(['', 'me']);
    expect(field('موظف المتابعة').value).toBe('me');
    await click('أتابعه أنا');
    expect(mocks.apiRequest).toHaveBeenCalledWith('/leads/assign', { method: 'POST', body: { branchId: 'b1', leadIds: ['l1'], assignedToId: 'me' } });
    expect(assigneeChoices(team, 'me').map((one) => one.id)).toEqual(['me', 'u2']);
  });

  it('gives back one’s own lead', async () => {
    withTeam({ ...team, canAssign: false }, { ...lead, assignedToId: 'me', assignedTo: { id: 'me', name: 'سارة' } });
    await mount();
    expect(button('أتابعه أنا')).toBeUndefined();
    await click('لن أتابعه');
    expect(mocks.apiRequest).toHaveBeenCalledWith('/leads/assign', { method: 'POST', body: { branchId: 'b1', leadIds: ['l1'], assignedToId: null } });
  });

  it('compares staff in the report, and a name opens that person’s leads', async () => {
    withTeam(team);
    const withStaff = mocks.apiRequest.getMockImplementation() as (path: string) => Promise<object>;
    const row = { id: 'u2', name: 'عمر', total: 4, contacted: 3, converted: 1, lost: 0, followUps: 6, open: 3, overdue: 1 };
    mocks.apiRequest.mockImplementation(async (path: string) => (path.startsWith('/leads/funnel') ? { ...(await withStaff(path)), staff: [row] } : withStaff(path)));
    const view = await mount();
    await click('التقرير');
    expect(view.textContent).toContain('مقارنة موظفي المتابعة');
    await click('عمر');
    expect(asked()).toContain('/leads?branchId=b1&page=1&pageSize=50&assignedTo=u2');
  });

  it('leaves the staff member out where Settings hide it', async () => {
    mocks.hidden.list = 'assignedTo assign staffReport';
    withTeam(team);
    const view = await mount();
    expect(field('عملاء الموظف')).toBeNull();
    expect(view.querySelector('input[type="checkbox"]')).toBeNull();
    expect(button('أتابعه أنا')).toBeUndefined();
  });

  it('works out months and shares', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(monthDays('2027-02')).toMatchObject({ blanks: 0 }); // 1 February 2027 is a Monday
    expect(monthDays('2028-02').days).toHaveLength(29);
    expect(percent(1, 3)).toBe(33);
    expect(percent(0, 0)).toBe(0);
  });
});
