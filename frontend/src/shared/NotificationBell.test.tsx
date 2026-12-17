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

import NotificationBell, { notificationRoute, notificationText, type NotificationItem } from './NotificationBell';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item = (kind: NotificationItem['kind'], count: number, read = false, withinDays?: number): NotificationItem => ({
  key: `${kind}:00000000-0000-4000-8000-000000000001:2026-12-17`, kind, branchId: '00000000-0000-4000-8000-000000000001',
  branchName: 'الخرطوم', count, day: '2026-12-17', read, ...(withinDays ? { withinDays } : {}),
});

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let state: { items: NotificationItem[]; unreadCount: number };

beforeEach(() => {
  state = {
    items: [item('subscriptions.expiring', 4, false, 7), item('leads.follow_up_due', 1, true)],
    unreadCount: 1,
  };
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: { keys?: string[] } }) => {
    if (path === '/notifications' && !init) return state;
    if (path === '/notifications/read' && init?.method === 'POST') {
      state = { items: state.items.map((i) => (init.body?.keys?.includes(i.key) ? { ...i, read: true } : i)), unreadCount: 0 };
      return state;
    }
    if (path === '/notifications/read-all' && init?.method === 'POST') {
      state = { items: state.items.map((i) => ({ ...i, read: true })), unreadCount: 0 };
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
});

async function mount(onOpen = vi.fn()) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<NotificationBell isArabic onOpen={onOpen} />));
  return { view: container, onOpen };
}

describe('notification centre', () => {
  it('words each alert in Arabic and English and sends it to its screen', () => {
    expect(notificationText(item('subscriptions.expiring', 4, false, 7), true)).toBe('4 اشتراكات تنتهي خلال 7 أيام ولم تُجدَّد');
    expect(notificationText(item('subscriptions.ended', 1, false, 3), true)).toBe('اشتراك واحد انتهى في آخر 3 أيام ولم يُجدَّد');
    expect(notificationText(item('cash.session_left_open', 2), false)).toBe('2 cash drawers were left open from an earlier day');
    expect(notificationText(item('leads.follow_up_due', 1), false)).toBe('1 lead follow-up is due today or overdue');
    expect(notificationRoute({ kind: 'subscriptions.ended' })).toBe('#/club/expiring');
    expect(notificationRoute({ kind: 'leads.follow_up_due' })).toBe('#/leads');
    expect(notificationRoute({ kind: 'cash.session_left_open' })).toBe('#/finance/cash');
  });

  it('shows the unread count on the bell, and opening an alert marks it read and goes to its screen', async () => {
    const { view, onOpen } = await mount();
    const bell = view.querySelector('button[aria-haspopup="dialog"]') as HTMLButtonElement;
    expect(bell.getAttribute('aria-label')).toBe('الإشعارات: 1 غير مقروء');
    expect(view.querySelector('.notification-badge')?.textContent).toBe('1');

    await act(async () => bell.click());
    const panel = view.querySelector('[role="dialog"]') as HTMLElement;
    expect(panel.textContent).toContain('4 اشتراكات تنتهي خلال 7 أيام ولم تُجدَّد');
    expect(panel.querySelector('[data-kind="leads.follow_up_due"]')?.getAttribute('data-read')).toBe('true');

    await act(async () => (panel.querySelector('[data-kind="subscriptions.expiring"]') as HTMLButtonElement).click());
    expect(onOpen).toHaveBeenCalledWith('#/club/expiring');
    const read = mocks.apiRequest.mock.calls.find(([path]) => path === '/notifications/read');
    expect(read?.[1]).toEqual({ method: 'POST', body: { keys: [state.items[0]?.key] } });
    expect(view.querySelector('.notification-badge')).toBeNull();
  });

  it('marks everything read at once', async () => {
    const { view } = await mount();
    await act(async () => (view.querySelector('button[aria-haspopup="dialog"]') as HTMLButtonElement).click());
    const all = Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes('تعليم الكل كمقروء')) as HTMLButtonElement;
    await act(async () => all.click());
    expect(mocks.apiRequest).toHaveBeenCalledWith('/notifications/read-all', { method: 'POST', body: undefined });
    expect(view.querySelector('.notification-badge')).toBeNull();
  });

  it('says when there is nothing, and offers a retry when loading fails', async () => {
    state = { items: [], unreadCount: 0 };
    const { view } = await mount();
    await act(async () => (view.querySelector('button[aria-haspopup="dialog"]') as HTMLButtonElement).click());
    expect(view.textContent).toContain('لا توجد إشعارات الآن.');
    await act(async () => (view.querySelector('button[aria-haspopup="dialog"]') as HTMLButtonElement).click());

    mocks.apiRequest.mockRejectedValue(new Error('offline'));
    await act(async () => (view.querySelector('button[aria-haspopup="dialog"]') as HTMLButtonElement).click());
    expect(view.querySelector('[role="alert"]')?.textContent).toContain('تعذر تحميل الإشعارات.');
  });
});
