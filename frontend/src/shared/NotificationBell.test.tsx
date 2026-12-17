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
  });

  it('gives each card buttons that open the screen where the work is done', () => {
    expect(notificationActions(expiring(), true).map((a) => [a.label, a.route])).toEqual([['عرض ملف العميل', '#/members/member-1'], ['قائمة التجديد', '#/club/expiring']]);
    expect(notificationActions(leads, true).map((a) => a.route)).toEqual(['#/leads']);
    expect(notificationActions(cash, true).map((a) => a.route)).toEqual(['#/finance/cash']);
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
    expect(notificationCopy(stock, true, NOW)).toMatchObject({ title: 'مخزون منخفض', body: '3 منتجات في فرع الخرطوم نفد أو وصل إلى حد إعادة الطلب، منها 1 نفد تماماً.' });
    expect(notificationCopy(failed, false, NOW)).toMatchObject({ title: 'WhatsApp messages not sent' });
    expect(notificationActions(followUps, true).map((a) => a.route)).toEqual(['#/club/follow-ups']);
    expect(notificationActions(stock, true).map((a) => a.route)).toEqual(['#/store/products']);
    expect(notificationActions(failed, true).map((a) => a.route)).toEqual(['#/marketing/whatsapp/messages']);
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
