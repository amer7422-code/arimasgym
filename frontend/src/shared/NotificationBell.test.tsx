// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(message: string, readonly status: number) { super(message); }
  },
  apiRequest: mocks.apiRequest,
}));

import NotificationBell, { NOTIFICATION_PREVIEW_COUNT, notificationActions, notificationCopy, panelStyle, PHONE_MAX_WIDTH, relativeTime, type NotificationItem } from './NotificationBell';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = new Date(2026, 11, 17, 15, 0, 0);
const BRANCH = '00000000-0000-4000-8000-000000000001';
const SUB = '00000000-0000-4000-8000-00000000000a';
const expiring = (over: Partial<NotificationItem> = {}): NotificationItem => ({
  key: `subscriptions.expiring:${SUB}:2026-12-20`, kind: 'subscriptions.expiring', category: 'subscriptions', branchId: BRANCH,
  branchName: 'الخرطوم', at: '2026-12-19T22:00:00.000Z', memberId: 'member-1', memberName: 'أمنية كمال', planName: 'شهري', read: false, ...over,
});
const leads: NotificationItem = {
  key: `leads.follow_up_due:${BRANCH}:2026-12-17`, kind: 'leads.follow_up_due', category: 'messages', branchId: BRANCH, branchName: 'الخرطوم',
  at: new Date(NOW.getTime() - 2 * 3_600_000).toISOString(), count: 3, read: true,
};
const cash: NotificationItem = {
  key: `cash.session_left_open:${SUB}`, kind: 'cash.session_left_open', category: 'team', branchId: BRANCH, branchName: 'الخرطوم',
  at: new Date(NOW.getTime() - 20 * 3_600_000).toISOString(), staffName: 'أحمد', read: false,
};

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let state: { items: NotificationItem[]; unreadCount: number; truncated: boolean; receiving?: string[] };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  state = { items: [cash, leads, expiring()], unreadCount: 2, truncated: false };
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: { keys?: string[] } }) => {
    if (path === '/notifications' && !init) return state;
    if (path === '/notifications/read' && init?.method === 'POST') {
      const items = state.items.map((i) => (init.body?.keys?.includes(i.key) ? { ...i, read: true } : i));
      state = { ...state, items, unreadCount: items.filter((i) => !i.read).length };
      return state;
    }
    if (path === '/notifications/read-all' && init?.method === 'POST') {
      state = { ...state, items: state.items.map((i) => ({ ...i, read: true })), unreadCount: 0 };
      return state;
    }
    throw new Error(`unexpected ${path}`);
  });
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  vi.useRealTimers();
});

async function mount(onOpen = vi.fn()) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<NotificationBell isArabic onOpen={onOpen} />));
  // The panel opens on the page body, so tests look in the whole page.
  return { view: document.body, onOpen };
}

const bellOf = (view: HTMLElement) => view.querySelector('button[aria-haspopup="dialog"]') as HTMLButtonElement;
const buttonWith = (view: HTMLElement, text: string) => Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes(text)) as HTMLButtonElement;

describe('notification centre', () => {
  it('words each card in Arabic and English, with its time', () => {
    expect(notificationCopy(expiring(), true, NOW)).toEqual({
      title: 'أمنية كمال: الاشتراك على وشك الانتهاء',
      body: 'ينتهي اشتراك «شهري» في 2026-12-20 ولم يُجدَّد بعد. يرجى التواصل لتجديد الاشتراك.',
      time: 'ينتهي خلال 3 أيام',
    });
    expect(notificationCopy(cash, true, NOW).time).toBe('فُتح منذ 20 ساعة');
    expect(notificationCopy(expiring({ kind: 'subscriptions.ended', key: `subscriptions.ended:${SUB}:2026-12-16` }), false, NOW).time).toBe('Ended yesterday');
    expect(notificationCopy(leads, true, NOW)).toMatchObject({ title: 'متابعات متأخرة', body: 'يوجد 3 متابعات لعملاء محتملين موعدها اليوم أو فات في فرع الخرطوم.' });
    expect(notificationCopy(cash, false, NOW)).toEqual({ title: 'Cash drawer left open', body: 'The الخرطوم drawer opened by أحمد on an earlier day is still open.', time: 'Opened 20 hours ago' });
    expect(relativeTime(new Date(NOW.getTime() - 15 * 60_000).toISOString(), NOW, false)).toBe('15 minutes ago');
    expect(relativeTime('not-a-date', NOW, false)).toBe('Time unavailable');
    expect(relativeTime('not-a-date', NOW, true)).toBe('وقت غير متاح');
  });

  it('gives each card buttons that open the screen where the work is done', () => {
    expect(notificationActions(expiring(), true).map((a) => [a.label, a.route])).toEqual([['عرض ملف العميل', '#/members/member-1'], ['قائمة التجديد', '#/club/expiring']]);
    expect(notificationActions(leads, true).map((a) => a.route)).toEqual(['#/leads']);
    expect(notificationActions(cash, true).map((a) => a.route)).toEqual(['#/finance/cash']);
  });

  it('keeps the notification panel keyboard-dismissible and exposes labeled controls', async () => {
    const { view } = await mount();
    const bell = bellOf(view);
    bell.focus();
    expect(document.activeElement).toBe(bell);
    await act(async () => bell.click());
    const panel = view.querySelector('[role="dialog"]') as HTMLElement;
    expect(panel).not.toBeNull();
    const search = panel.querySelector('input[type="search"]') as HTMLInputElement;
    expect(search.getAttribute('aria-label')).toBe('البحث في الإشعارات');
    search.focus();
    expect(document.activeElement).toBe(search);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(view.querySelector('[role="dialog"]')).toBeNull();
  });

  it('shows the unread count, filters by category with counts, and marks one card read', async () => {
    const { view } = await mount();
    expect(bellOf(view).getAttribute('aria-label')).toBe('الإشعارات: 2 غير مقروء');
    await act(async () => bellOf(view).click());
    const panel = view.querySelector('[role="dialog"]') as HTMLElement;
    expect(panel.querySelectorAll('.notification-card')).toHaveLength(3);
    expect(buttonWith(panel, 'الكل').textContent).toContain('3');
    await act(async () => buttonWith(panel, 'الاشتراكات والتجديد').click());
    expect(Array.from(panel.querySelectorAll('.notification-card')).map((c) => c.getAttribute('data-kind'))).toEqual(['subscriptions.expiring']);

    await act(async () => (panel.querySelector('button[aria-label^="تعليم كمقروء"]') as HTMLButtonElement).click());
    expect(mocks.apiRequest).toHaveBeenCalledWith('/notifications/read', { method: 'POST', body: { keys: [expiring().key] } });
    expect(panel.querySelector('.notification-card')?.getAttribute('data-read')).toBe('true');
    expect(bellOf(view).getAttribute('aria-label')).toBe('الإشعارات: 1 غير مقروء');
  });

  it('filters unread/read state, searches localized content, and limits branch choices to returned alerts', async () => {
    const secondBranch = '00000000-0000-4000-8000-000000000002';
    const stockItem: NotificationItem = {
      key: `stock.low:${secondBranch}:2026-12-17`, kind: 'stock.low', category: 'store',
      branchId: secondBranch, branchName: 'عطبرة', at: new Date(NOW.getTime() - 30 * 60_000).toISOString(),
      count: 2, outCount: 1, read: false,
    };
    state = { items: [cash, leads, expiring(), stockItem], unreadCount: 3, truncated: false };
    const { view } = await mount();
    await act(async () => bellOf(view).click());
    const panel = view.querySelector('[role="dialog"]') as HTMLElement;
    const readStateButtons = () => Array.from(panel.querySelectorAll<HTMLButtonElement>('[aria-label="حالة القراءة"] button'));

    await act(async () => readStateButtons().find((button) => button.textContent?.trim() === 'غير المقروء')?.click());
    expect(panel.querySelectorAll('.notification-card')).toHaveLength(3);
    await act(async () => readStateButtons().find((button) => button.textContent?.trim() === 'المقروء')?.click());
    expect(panel.querySelectorAll('.notification-card')).toHaveLength(1);
    expect(panel.querySelector('.notification-card')?.getAttribute('data-kind')).toBe('leads.follow_up_due');
    await act(async () => readStateButtons().find((button) => button.textContent?.trim() === 'غير المقروء')?.click());
    expect(panel.querySelectorAll('.notification-card')).toHaveLength(3);
    await act(async () => {
      const input = panel.querySelector('input[type="search"]') as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, 'أمنية');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(panel.querySelectorAll('.notification-card')).toHaveLength(1);
    expect(panel.querySelector('.notification-card')?.getAttribute('data-kind')).toBe('subscriptions.expiring');

    await act(async () => {
      const input = panel.querySelector('input[type="search"]') as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, '');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const branch = panel.querySelector('select[aria-label="تصفية حسب الفرع"]') as HTMLSelectElement;
    expect(branch.options).toHaveLength(3);
    expect(Array.from(branch.options).map((option) => option.textContent)).toEqual(expect.arrayContaining(['كل الفروع', 'عطبرة', 'الخرطوم']));
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
      setter?.call(branch, secondBranch);
      branch.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(panel.querySelectorAll('.notification-card')).toHaveLength(1);
    expect(panel.querySelector('.notification-card')?.getAttribute('data-kind')).toBe('stock.low');
  });

  it('composes domain, read-state, branch and text filters without widening results', async () => {
    const otherBranch = '00000000-0000-4000-8000-000000000002';
    const otherCash: NotificationItem = {
      ...cash, key: 'cash.other-branch', branchId: otherBranch, branchName: 'عطبرة', staffName: 'سارة',
    };
    state = { items: [cash, leads, expiring(), otherCash], unreadCount: 3, truncated: false };
    const { view } = await mount();
    await act(async () => bellOf(view).click());
    const panel = view.querySelector('[role="dialog"]') as HTMLElement;

    await act(async () => buttonWith(panel, 'المالية والصندوق').click());
    await act(async () => buttonWith(panel, 'غير المقروء').click());
    const branch = panel.querySelector('select[aria-label="تصفية حسب الفرع"]') as HTMLSelectElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
      setter?.call(branch, BRANCH);
      branch.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      const input = panel.querySelector('input[type="search"]') as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, 'أحمد');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(panel.querySelectorAll('.notification-card')).toHaveLength(1);
    expect(panel.querySelector('.notification-card')?.getAttribute('data-kind')).toBe('cash.session_left_open');
    expect(panel.querySelector('.notification-card')?.textContent).toContain('أحمد');

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
      setter?.call(branch, otherBranch);
      branch.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(panel.querySelectorAll('.notification-card')).toHaveLength(0);
    expect(panel.textContent).toContain('لا توجد نتائج تطابق عوامل التصفية.');
  });

  it('ignores an older refresh response when a newer request has already completed', async () => {
    const { view } = await mount();
    await act(async () => bellOf(view).click());
    const panel = view.querySelector('[role="dialog"]') as HTMLElement;

    let resolveOlder!: (value: { items: NotificationItem[]; unreadCount: number; truncated: boolean }) => void;
    let resolveNewer!: (value: { items: NotificationItem[]; unreadCount: number; truncated: boolean }) => void;
    const olderResponse = new Promise<{ items: NotificationItem[]; unreadCount: number; truncated: boolean }>((resolve) => { resolveOlder = resolve; });
    const newerResponse = new Promise<{ items: NotificationItem[]; unreadCount: number; truncated: boolean }>((resolve) => { resolveNewer = resolve; });
    mocks.apiRequest
      .mockImplementationOnce(() => olderResponse)
      .mockImplementationOnce(() => newerResponse);

    const refresh = panel.querySelector('button[aria-label="تحديث الإشعارات"]') as HTMLButtonElement;
    await act(async () => refresh.click());
    // The refresh control is disabled while loading; a focus catch-up can still
    // start a newer request and exercises the real overlapping-request path.
    await act(async () => window.dispatchEvent(new Event('focus')));

    const newerItem = expiring({ key: 'newer-response', memberName: 'New response' });
    const olderItem = expiring({ key: 'older-response', memberName: 'Old response' });
    await act(async () => {
      resolveNewer({ items: [newerItem], unreadCount: 1, truncated: false });
      await newerResponse;
    });
    await act(async () => {
      resolveOlder({ items: [olderItem], unreadCount: 1, truncated: false });
      await olderResponse;
    });

    expect(panel.querySelector('.notification-card')?.textContent).toContain('New response');
    expect(panel.querySelector('.notification-card')?.textContent).not.toContain('Old response');
  });

  it('orders valid timestamps newest-first and keeps source order for invalid or equal timestamps', async () => {
    const older = expiring({ key: 'older', memberName: 'Older', at: '2026-12-16T10:00:00.000Z' });
    const newer = expiring({ key: 'newer', memberName: 'Newer', at: '2026-12-17T14:00:00.000Z' });
    const invalidFirst = expiring({ key: 'invalid-first', memberName: 'Invalid first', at: 'not-a-date' });
    const invalidSecond = expiring({ key: 'invalid-second', memberName: 'Invalid second', at: 'also-not-a-date' });
    const equalFirst = expiring({ key: 'equal-first', memberName: 'Equal first', at: '2026-12-17T12:00:00.000Z' });
    const equalSecond = expiring({ key: 'equal-second', memberName: 'Equal second', at: '2026-12-17T12:00:00.000Z' });
    state = {
      items: [older, invalidFirst, equalFirst, newer, invalidSecond, equalSecond],
      unreadCount: 6,
      truncated: false,
    };
    const { view } = await mount();
    await act(async () => root?.render(<NotificationBell isArabic={false} onOpen={vi.fn()} />));
    await act(async () => bellOf(view).click());
    expect(Array.from(view.querySelectorAll('.notification-card'))).toHaveLength(6);
    const titles = Array.from(view.querySelectorAll('.notification-card p')).filter((node) => node.className.includes('font-extrabold')).map((node) => node.textContent);
    expect(titles).toEqual([
      'Newer: subscription about to end',
      'Equal first: subscription about to end',
      'Equal second: subscription about to end',
      'Older: subscription about to end',
      'Invalid first: subscription about to end',
      'Invalid second: subscription about to end',
    ]);
  });

  it('marks only visible unread alerts and keeps cached alerts visible after refresh failure', async () => {
    const { view } = await mount();
    await act(async () => bellOf(view).click());
    const panel = view.querySelector('[role="dialog"]') as HTMLElement;
    await act(async () => buttonWith(panel, 'غير المقروء').click());
    await act(async () => buttonWith(panel, 'تعليم الظاهر كمقروء').click());
    expect(mocks.apiRequest).toHaveBeenCalledWith('/notifications/read', {
      method: 'POST', body: { keys: [expiring().key, cash.key] },
    });
    expect(bellOf(view).getAttribute('aria-label')).toBe('الإشعارات');
    const allReadStates = Array.from(panel.querySelectorAll<HTMLButtonElement>('[aria-label="حالة القراءة"] button'));
    const allStates = allReadStates.find((button) => button.textContent?.trim() === 'الكل');
    await act(async () => allStates?.click());

    mocks.apiRequest.mockRejectedValueOnce(new Error('offline'));
    await act(async () => (panel.querySelector('button[aria-label="تحديث الإشعارات"]') as HTMLButtonElement).click());
    expect(panel.querySelector('[role="alert"]')?.textContent).toContain('تعذر تحميل الإشعارات.');
    expect(panel.querySelectorAll('.notification-card')).toHaveLength(3);
    await act(async () => buttonWith(panel, 'إعادة المحاولة').click());
    expect(panel.querySelector('[role="alert"]')).toBeNull();
  });

  it('opens a screen from a card, marking it read and closing the panel', async () => {
    const { view, onOpen } = await mount();
    await act(async () => bellOf(view).click());
    await act(async () => buttonWith(view, 'عرض ملف العميل').click());
    expect(onOpen).toHaveBeenCalledWith('#/members/member-1');
    expect(view.querySelector('[role="dialog"]')).toBeNull();
    expect(mocks.apiRequest).toHaveBeenCalledWith('/notifications/read', { method: 'POST', body: { keys: [expiring().key] } });
  });

  it('marks everything read, and shows all cards when asked', async () => {
    const many = Array.from({ length: NOTIFICATION_PREVIEW_COUNT + 3 }, (_, i) =>
      expiring({ key: `subscriptions.expiring:00000000-0000-4000-8000-${String(i).padStart(12, '0')}:2026-12-20` }));
    state = { items: many, unreadCount: many.length, truncated: false };
    const { view } = await mount();
    await act(async () => bellOf(view).click());
    expect(view.querySelectorAll('.notification-card')).toHaveLength(NOTIFICATION_PREVIEW_COUNT);
    await act(async () => buttonWith(view, 'عرض جميع الإشعارات').click());
    expect(view.querySelectorAll('.notification-card')).toHaveLength(NOTIFICATION_PREVIEW_COUNT + 3);
    await act(async () => (view.querySelector('button[aria-label="تعليم الكل كمقروء"]') as HTMLButtonElement).click());
    expect(mocks.apiRequest).toHaveBeenCalledWith('/notifications/read-all', { method: 'POST', body: undefined });
    expect(view.querySelector('.notification-badge')).toBeNull();
  });

  it('says when there is nothing, and offers a retry when loading fails', async () => {
    state = { items: [], unreadCount: 0, truncated: false };
    const { view } = await mount();
    await act(async () => bellOf(view).click());
    expect(view.textContent).toContain('لا توجد إشعارات هنا الآن.');
    await act(async () => bellOf(view).click());
    mocks.apiRequest.mockRejectedValue(new Error('offline'));
    await act(async () => bellOf(view).click());
    expect(view.querySelector('[role="alert"]')?.textContent).toContain('تعذر تحميل الإشعارات.');
  });

  it('hides the bell when the role and the reader\'s exceptions switch every alert off', async () => {
    state = { items: [], unreadCount: 0, truncated: false, receiving: [] };
    const { view } = await mount();
    expect(bellOf(view)).toBeNull();
  });

  it('keeps the bell for a reader who receives some kind of alert, even with none right now', async () => {
    state = { items: [], unreadCount: 0, truncated: false, receiving: ['cash'] };
    const { view } = await mount();
    expect(bellOf(view)).not.toBeNull();
  });
});

describe('notification centre linked to the app', () => {
  const at = new Date(NOW.getTime() - 2 * 3_600_000).toISOString();
  const followUps: NotificationItem = { key: `members.follow_up_due:${BRANCH}:2026-12-17`, kind: 'members.follow_up_due', category: 'messages', branchId: BRANCH, branchName: 'الخرطوم', at, count: 2, read: false };
  const stock: NotificationItem = { key: `stock.low:${BRANCH}:2026-12-17`, kind: 'stock.low', category: 'store', branchId: BRANCH, branchName: 'الخرطوم', at, count: 3, outCount: 1, read: false };
  const failed: NotificationItem = { key: 'whatsapp.messages_failed:1765980000000', kind: 'whatsapp.messages_failed', category: 'messages', branchId: null, branchName: null, at, count: 1, read: false };

  it('words the new cards and opens the screens behind them', () => {
    expect(notificationCopy(followUps, true, NOW)).toMatchObject({ title: 'متابعات أعضاء مستحقة', body: 'يوجد 2 متابعات لأعضاء موعدها اليوم أو فات في فرع الخرطوم.' });
    // LEADS-02: how many of the late leads are the reader's own.
    expect(notificationCopy({ ...leads, mineCount: 2 }, true, NOW).body).toBe('يوجد 3 متابعات لعملاء محتملين موعدها اليوم أو فات في فرع الخرطوم، منها 2 لك.');
    expect(notificationCopy(leads, true, NOW).body).toBe('يوجد 3 متابعات لعملاء محتملين موعدها اليوم أو فات في فرع الخرطوم.');
    // CARE-01: how many and how many are urgent; the bell never carries the member's words.
    const cases: NotificationItem = { ...leads, key: 'feedback.new:b1:1', kind: 'feedback.new', count: 4, urgentCount: 1 };
    expect(notificationCopy(cases, true, NOW)).toMatchObject({ title: 'شكاوى ومقترحات جديدة', body: 'يوجد 4 لم تبدأ متابعتها في فرع الخرطوم، منها 1 عاجلة.' });
    expect(notificationCopy({ ...cases, kind: 'feedback.assigned', urgentCount: undefined }, false, NOW).body).toBe('4 at الخرطوم waiting for your answer.');
    expect(notificationActions(cases, true).map((a) => a.route)).toEqual(['#/feedback']);
    // TASKS-01: how many, how many are late and how many are urgent; the words of a task stay on its page.
    const tasks: NotificationItem = { ...leads, key: 'tasks.due:b1:2026-12-17', kind: 'tasks.due', count: 5, lateCount: 2 };
    expect(notificationCopy(tasks, true, NOW)).toMatchObject({ title: 'مهامك لليوم', body: 'لديك 5 من المهام موعدها اليوم أو قبله في فرع الخرطوم، منها 2 تأخرت.', time: 'اليوم' });
    // A branch whose own name starts with "فرع" does not get the word twice.
    expect(notificationCopy({ ...tasks, branchName: 'فرع الرياض' }, true, NOW).body).toBe('لديك 5 من المهام موعدها اليوم أو قبله في فرع الرياض، منها 2 تأخرت.');
    expect(notificationCopy({ ...tasks, kind: 'tasks.overdue', lateCount: undefined, urgentCount: 1 }, true, NOW).body).toBe('يوجد 5 مضى موعدها في فرع الخرطوم، منها 1 عاجلة.');
    expect(notificationCopy({ ...tasks, kind: 'tasks.assigned', lateCount: undefined }, false, NOW).body).toBe('5 at الخرطوم not done yet.');
    expect(notificationActions(tasks, true).map((a) => a.route)).toEqual(['#/hr/tasks']);
    // SHIFT-SWAP-01: how many wait, never who is away or why.
    const swaps: NotificationItem = { ...leads, key: 'shifts.asked:b1:1', kind: 'shifts.asked', count: 2 };
    expect(notificationCopy(swaps, true, NOW)).toMatchObject({ title: 'زملاء ينتظرون ردك', body: 'عدد طلبات تبديل الورديات الموجهة إليك في فرع الخرطوم: 2.' });
    expect(notificationCopy({ ...swaps, kind: 'shifts.permit_waiting' }, false, NOW).body).toBe('Permit requests at الخرطوم: 2.');
    expect(notificationActions({ ...swaps, kind: 'shifts.swap_waiting' }, true).map((a) => a.route)).toEqual(['#/hr/requests']);
    // TARGETS-01: a percentage and the days left, never an amount.
    const target: NotificationItem = { ...leads, key: 'targets.behind:t1', kind: 'targets.behind', count: undefined, percent: 62, daysLeft: 5 };
    expect(notificationCopy(target, true, NOW)).toEqual({ title: 'مبيعاتك أقل من المتوقع لهدف الشهر', body: 'تحقق 62% من هدفك في فرع الخرطوم.', time: 'بقي 5 أيام' });
    expect(notificationCopy({ ...target, daysLeft: 1 }, true, NOW).time).toBe('اليوم آخر يوم');
    expect(notificationCopy({ ...target, kind: 'targets.branch_reached', percent: 104 }, false, NOW).body).toBe("Sales are 104% of this month's target at الخرطوم.");
    expect(notificationCopy({ ...target, kind: 'targets.trainer_behind' }, true, NOW)).toMatchObject({ body: 'بلغت 62% من هدفك كمدرب في فرع الخرطوم.', time: 'بقي 5 أيام' });
    expect(notificationCopy({ ...target, kind: 'targets.trainers_behind', percent: undefined, count: 3 }, false, NOW).body).toBe('At الخرطوم: 3.');
    expect(notificationCopy({ ...target, kind: 'targets.not_set', branchName: 'فرع الرياض' }, true, NOW).body).toBe('كان لفرع الرياض أهداف في الشهر السابق، وليس له أهداف هذا الشهر بعد.');
    expect(notificationActions(target, true).map((a) => a.route)).toEqual(['#/targets']);
    // REVIEWS-01: that there is a review, never its score.
    const review: NotificationItem = { ...leads, key: 'reviews.shared:r1:1', kind: 'reviews.shared', count: undefined, month: '2026-11' };
    expect(notificationCopy(review, true, NOW)).toMatchObject({ title: 'تقييمك الشهري جاهز للقراءة', body: 'شاركت الإدارة معك تقييم نوفمبر 2026 في فرع الخرطوم.' });
    expect(notificationCopy({ ...review, kind: 'reviews.missing', count: 3 }, false, NOW).body).toBe('Employees at الخرطوم without a shared review for November 2026: 3.');
    expect(notificationCopy({ ...review, kind: 'reviews.replied', count: 2 }, true, NOW).body).toBe('عدد من كتبوا رداً على تقييمهم في فرع الخرطوم: 2.');
    expect(notificationActions(review, true).map((a) => a.route)).toEqual(['#/hr/reviews']);
    // POINTS-01: that there is a badge, never which.
    const badge: NotificationItem = { ...leads, key: 'points.given:a1', kind: 'points.given', count: 5, month: '2026-12' };
    expect(notificationCopy(badge, true, NOW)).toMatchObject({ title: 'مُنحت شارة جديدة', body: 'الشارة وسببها في صفحة نقاطك لشهر ديسمبر 2026 في فرع الخرطوم.' });
    expect(notificationCopy({ ...badge, kind: 'points.month' }, false, NOW).body).toBe('Your points and badges for December 2026 at الخرطوم are ready.');
    expect(notificationActions(badge, true).map((a) => a.route)).toEqual(['#/hr/points']);
    // WA-010: how many wait, never who they are.
    const inbox: NotificationItem = { ...leads, key: 'inbox.waiting:b1:1', kind: 'inbox.waiting', count: 3, mineCount: 1 };
    expect(notificationCopy(inbox, true, NOW)).toMatchObject({ title: 'رسائل واتساب تنتظر الرد', body: 'عدد المحادثات التي طال انتظارها في فرع الخرطوم: 3، منها 1 مسندة إليك.' });
    expect(notificationCopy({ ...inbox, branchId: null, branchName: null, mineCount: undefined }, false, NOW).body).toBe('Conversations waiting too long from contacts whose branch is not known yet: 3.');
    expect(notificationActions(inbox, true).map((a) => a.route)).toEqual(['#/marketing/whatsapp/inbox']);
    // ADV-01: whose salary it comes from, never how much.
    const advance: NotificationItem = { ...leads, key: 'advances.paid:s1:1', kind: 'advances.paid', count: undefined, month: '2026-11' };
    expect(notificationCopy(advance, true, NOW)).toMatchObject({ title: 'صُرفت سلفتك', body: 'تُخصم من راتب نوفمبر 2026 في فرع الخرطوم.' });
    expect(notificationCopy({ ...advance, kind: 'advances.rejected' }, false, NOW).body).toBe('The reason is on the advances page. It was for the salary of November 2026 at الخرطوم.');
    expect(notificationCopy({ ...advance, kind: 'advances.to_pay', month: undefined, count: 2 }, true, NOW)).toMatchObject({ title: 'سلف بانتظار الصرف', body: 'عددها في فرع الخرطوم: 2.' });
    expect(notificationActions({ ...advance, kind: 'advances.waiting' }, true).map((a) => a.route)).toEqual(['#/advances', '#/system/approvals']);
    // PAY-EXTRAS-01: how many days, never how much they are worth.
    const overtime: NotificationItem = { ...leads, key: 'overtime.waiting:b1:1', kind: 'overtime.waiting', count: 4 };
    expect(notificationCopy(overtime, true, NOW)).toMatchObject({ title: 'عمل إضافي ينتظر الموافقة', body: 'الأيام المنتظرة في فرع الخرطوم: 4. لا تدخل الراتب قبل الموافقة.' });
    expect(notificationCopy({ ...overtime, kind: 'overtime.decided' }, false, NOW).title).toBe('Your overtime was decided');
    expect(notificationActions(overtime, true).map((a) => a.route)).toEqual(['#/hr/pay-extras', '#/system/approvals']);
    expect(notificationActions({ ...overtime, kind: 'allowances.waiting' }, true).map((a) => a.route)).toEqual(['#/hr/pay-extras/allowances', '#/system/approvals']);
    // ACC-02: how many wait, never what they say or how much.
    const journals: NotificationItem = { ...leads, key: 'accounting.journal_waiting:b1:1', kind: 'accounting.journal_waiting', count: 2 };
    expect(notificationCopy(journals, true, NOW)).toMatchObject({ title: 'قيود تنتظر الموافقة', body: 'القيود اليدوية التي تنتظر الموافقة في فرع الخرطوم: 2. لا تدخل الحسابات قبلها.' });
    expect(notificationActions(journals, true).map((a) => a.route)).toContain('#/finance/accounting');
    // FIN-PAGES-01: which month and how many, never an amount.
    const waits: NotificationItem = { ...leads, key: 'accounting.depreciation_due:b1:2026-12', kind: 'accounting.depreciation_due', count: 2, month: '2026-12' };
    expect(notificationCopy(waits, true, NOW)).toMatchObject({ title: 'إهلاك الأصول ينتظر التسجيل', body: 'انتهى ديسمبر 2026 في فرع الخرطوم ولم يُسجَّل إهلاكه. الأشهر المنتظرة: 2.' });
    expect(notificationActions(waits, true).map((a) => a.route)).toEqual(['#/finance/assets']);
    const due: NotificationItem = { ...waits, kind: 'accounting.maintenance_due', month: undefined, count: 1 };
    expect(notificationCopy(due, false, NOW).body).toBe('1 asset is due at الخرطوم.');
    const reached: NotificationItem = { ...waits, kind: 'accounting.budget_reached', count: 3, outCount: 1 };
    expect(notificationCopy(reached, true, NOW)).toMatchObject({ title: 'ميزانيات تجاوزها الصرف', body: 'الفئات في فرع الخرطوم هذا الشهر: 3، منها 1 تجاوزت ميزانيتها.' });
    expect(notificationCopy({ ...reached, outCount: 0 }, false, NOW).title).toBe('Budgets nearly spent');
    expect(notificationActions(reached, true).map((a) => a.route)).toEqual(['#/finance/budgets']);
    expect(notificationCopy(stock, true, NOW)).toMatchObject({ title: 'مخزون منخفض', body: '3 منتجات في فرع الخرطوم نفد أو وصل إلى حد إعادة الطلب، منها 1 نفد تماماً.' });
    expect(notificationCopy(failed, false, NOW)).toMatchObject({ title: 'WhatsApp messages not sent' });
    expect(notificationActions(followUps, true).map((a) => a.route)).toEqual(['#/club/follow-ups']);
    expect(notificationActions(stock, true).map((a) => a.route)).toEqual(['#/store/products']);
    expect(notificationActions(failed, true).map((a) => a.route)).toEqual(['#/marketing/whatsapp/messages']);
  });

  it('groups the existing alert kinds into the main operating domains of a sports club', async () => {
    const attendance: NotificationItem = {
      key: 'attendance.late_today:00000000-0000-4000-8000-000000000001:2026-12-17',
      kind: 'attendance.late_today', category: 'team', branchId: BRANCH, branchName: 'الخرطوم', at, count: 2, read: false,
    };
    const booking: NotificationItem = {
      key: 'bookings.waiting_confirmation:00000000-0000-4000-8000-000000000001:1765980000000',
      kind: 'bookings.waiting_confirmation', category: 'subscriptions', branchId: BRANCH, branchName: 'الخرطوم', at, count: 1, read: false,
    };
    const payroll: NotificationItem = {
      key: 'payroll.review_pending:00000000-0000-4000-8000-000000000001:1765980000000',
      kind: 'payroll.review_pending', category: 'team', branchId: BRANCH, branchName: 'الخرطوم', at, read: false,
    };
    state = { items: [cash, leads, followUps, stock, failed, attendance, booking, payroll], unreadCount: 8, truncated: false };
    const { view } = await mount();
    await act(async () => bellOf(view).click());
    const panel = view.querySelector('[role="dialog"]') as HTMLElement;
    const cases: [string, string[]][] = [
      ['الأعضاء والمتابعات', ['leads.follow_up_due', 'members.follow_up_due']],
      ['المالية والصندوق', ['payroll.review_pending', 'cash.session_left_open']],
      ['الموظفون والموارد البشرية', ['attendance.late_today']],
      ['الرسائل والاتصال', ['whatsapp.messages_failed']],
      ['الخدمات والحجوزات', ['bookings.waiting_confirmation']],
      ['المتجر والمخزون', ['stock.low']],
    ];
    for (const [label, expected] of cases) {
      await act(async () => buttonWith(panel, label).click());
      expect(Array.from(panel.querySelectorAll('.notification-card')).map((card) => card.getAttribute('data-kind'))).toEqual(expected);
    }
  });

  it('shows a plain card for a kind of alert this screen does not know yet', () => {
    const future: NotificationItem = { key: 'leave.request_pending:x', kind: 'leave.request_pending', category: 'team', branchId: BRANCH, branchName: 'الخرطوم', at, read: false };
    expect(notificationCopy(future, true, NOW)).toMatchObject({ title: 'تنبيه جديد', body: 'تنبيه جديد في فرع الخرطوم.' });
    expect(notificationActions(future, true)).toEqual([]);
  });

  it('adds the store chip only when there are store alerts', async () => {
    state = { items: [cash, leads], unreadCount: 1, truncated: false, receiving: ['cash', 'leads'] };
    let mounted = await mount();
    await act(async () => bellOf(mounted.view).click());
    expect(buttonWith(mounted.view, 'المتجر والمخزون')).toBeUndefined();
    act(() => root?.unmount());
    container?.remove();
    root = undefined;
    state = { items: [cash, stock], unreadCount: 2, truncated: false, receiving: ['cash', 'stock'] };
    mounted = await mount();
    await act(async () => bellOf(mounted.view).click());
    expect(buttonWith(mounted.view, 'المتجر والمخزون')).toBeDefined();
  });
});

describe('notification centre on a phone', () => {
  const width = window.innerWidth;
  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  });

  it('places the panel as a sheet under the top bar on a phone, and over the whole screen for "show all"', () => {
    expect(panelStyle({ phone: true, top: 72 }, false)).toEqual({ top: 72, left: 8, right: 8, maxHeight: 'calc(100dvh - 80px)' });
    expect(panelStyle({ phone: true, top: 72 }, true)).toEqual({ top: 8, bottom: 8, left: 8, right: 8 });
    expect(panelStyle({ phone: false, top: 72, left: 120 }, false)).toMatchObject({ top: 72, left: 120, width: 'min(416px, calc(100vw - 16px))' });
    expect(panelStyle({ phone: false, top: 72, right: 20 }, true)).toEqual({ top: 24, bottom: 24, left: 24, right: 24 });
  });

  it('opens as a phone sheet on the page body when the screen is narrow', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: PHONE_MAX_WIDTH - 250 });
    const { view } = await mount();
    await act(async () => bellOf(view).click());
    const panel = document.body.querySelector('[role="dialog"]') as HTMLElement;
    expect(panel.parentElement).toBe(document.body);
    expect(panel.getAttribute('data-layout')).toBe('phone');
    expect(panel.style.left).toBe('8px');
    expect(panel.style.right).toBe('8px');
    expect(document.body.style.overflow).toBe('hidden');
    await act(async () => bellOf(view).click());
    expect(document.body.style.overflow).toBe('');
  });
});
