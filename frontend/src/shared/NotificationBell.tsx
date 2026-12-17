import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellRing, CheckCheck, Hourglass, RefreshCw, UserRoundCheck, Wallet, type LucideIcon } from 'lucide-react';
import { apiRequest } from '../api/client';

export type NotificationKind = 'subscriptions.expiring' | 'subscriptions.ended' | 'leads.follow_up_due' | 'cash.session_left_open';

export type NotificationItem = {
  key: string;
  kind: NotificationKind;
  branchId: string;
  branchName: string;
  count: number;
  day: string;
  withinDays?: number;
  read: boolean;
};

type NotificationsResponse = { items: NotificationItem[]; unreadCount: number };

/** The permissions behind the alerts. Staff who hold none of them see no bell. */
export const NOTIFICATION_PERMISSIONS = ['subscription.expiring.manage', 'lead.manage', 'cash.session'] as const;

/** How often the bell looks again while the page is open. */
export const NOTIFICATION_REFRESH_MS = 5 * 60_000;

const ROUTES: Record<NotificationKind, string> = {
  'subscriptions.expiring': '#/club/expiring',
  'subscriptions.ended': '#/club/expiring',
  'leads.follow_up_due': '#/leads',
  'cash.session_left_open': '#/finance/cash',
};

const ICONS: Record<NotificationKind, LucideIcon> = {
  'subscriptions.expiring': Hourglass,
  'subscriptions.ended': Hourglass,
  'leads.follow_up_due': UserRoundCheck,
  'cash.session_left_open': Wallet,
};

export function notificationRoute(item: Pick<NotificationItem, 'kind'>): string {
  return ROUTES[item.kind];
}

/** The alert's sentence. The server sends counts only, so the words live here in both languages. */
export function notificationText(item: NotificationItem, isArabic: boolean): string {
  const n = item.count;
  const days = item.withinDays ?? 0;
  if (isArabic) {
    switch (item.kind) {
      case 'subscriptions.expiring':
        return n === 1 ? `اشتراك واحد ينتهي خلال ${days} أيام ولم يُجدَّد` : `${n} اشتراكات تنتهي خلال ${days} أيام ولم تُجدَّد`;
      case 'subscriptions.ended':
        return n === 1 ? `اشتراك واحد انتهى في آخر ${days} أيام ولم يُجدَّد` : `${n} اشتراكات انتهت في آخر ${days} أيام ولم تُجدَّد`;
      case 'leads.follow_up_due':
        return n === 1 ? 'متابعة عميل محتمل واحد موعدها اليوم أو فات' : `${n} متابعات لعملاء محتملين موعدها اليوم أو فات`;
      case 'cash.session_left_open':
        return n === 1 ? 'صندوق مفتوح منذ يوم سابق ولم يُغلق' : `${n} صناديق مفتوحة منذ يوم سابق ولم تُغلق`;
    }
  }
  switch (item.kind) {
    case 'subscriptions.expiring':
      return `${n} ${n === 1 ? 'subscription ends' : 'subscriptions end'} within ${days} days and ${n === 1 ? 'is' : 'are'} not renewed`;
    case 'subscriptions.ended':
      return `${n} ${n === 1 ? 'subscription' : 'subscriptions'} ended in the last ${days} days and ${n === 1 ? 'is' : 'are'} not renewed`;
    case 'leads.follow_up_due':
      return `${n} lead ${n === 1 ? 'follow-up is' : 'follow-ups are'} due today or overdue`;
    case 'cash.session_left_open':
      return `${n} cash ${n === 1 ? 'drawer was' : 'drawers were'} left open from an earlier day`;
  }
}

type BellProps = { isArabic: boolean; onOpen: (route: string) => void };

export default function NotificationBell({ isArabic, onOpen }: BellProps) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<NotificationsResponse | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await apiRequest<NotificationsResponse>('/notifications');
      if (request !== requestRef.current) return;
      setData(result);
      setStatus('ready');
    } catch {
      if (request !== requestRef.current) return;
      setStatus('failed');
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = globalThis.setInterval(() => { void load(); }, NOTIFICATION_REFRESH_MS);
    function onFocus() { void load(); }
    window.addEventListener('focus', onFocus);
    return () => {
      globalThis.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    function closeOnOutside(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node | null)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    window.addEventListener('pointerdown', closeOnOutside);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutside);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  async function mark(path: string, body?: unknown) {
    setBusy(true);
    const request = ++requestRef.current;
    try {
      const result = await apiRequest<NotificationsResponse>(path, { method: 'POST', body });
      if (request === requestRef.current) {
        setData(result);
        setStatus('ready');
      }
    } catch {
      // The alert stays unread; the next look shows the server's state.
    } finally {
      setBusy(false);
    }
  }

  function choose(item: NotificationItem) {
    setOpen(false);
    if (!item.read) void mark('/notifications/read', { keys: [item.key] });
    onOpen(notificationRoute(item));
  }

  const unread = data?.unreadCount ?? 0;
  const items = data?.items ?? [];
  const badge = unread > 99 ? '99+' : String(unread);
  const label = isArabic
    ? (unread > 0 ? `الإشعارات: ${unread} غير مقروء` : 'الإشعارات')
    : (unread > 0 ? `Notifications: ${unread} unread` : 'Notifications');
  const Icon = unread > 0 ? BellRing : Bell;

  return (
    <div className="relative" ref={rootRef}>
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={label}
        className="icon-button relative"
        onClick={() => {
          setOpen((value) => !value);
          if (!open) void load();
        }}
        type="button"
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
        {unread > 0 && <span aria-hidden="true" className="notification-badge">{badge}</span>}
      </button>

      {open && (
        <div aria-label={isArabic ? 'مركز الإشعارات' : 'Notification centre'} className="notification-panel absolute end-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl" role="dialog">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <p className="font-extrabold text-slate-900">{isArabic ? 'الإشعارات' : 'Notifications'}</p>
            {unread > 0 && (
              <button className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50" disabled={busy} onClick={() => void mark('/notifications/read-all')} type="button">
                <CheckCheck className="h-4 w-4" aria-hidden="true" />
                {isArabic ? 'تعليم الكل كمقروء' : 'Mark all read'}
              </button>
            )}
          </div>

          <div className="max-h-[60vh] overflow-y-auto p-2">
            {status === 'loading' && !data && <p className="px-3 py-6 text-center text-sm text-slate-500" role="status">{isArabic ? 'جارٍ تحميل الإشعارات…' : 'Loading notifications…'}</p>}
            {status === 'failed' && (
              <div className="px-3 py-6 text-center text-sm text-slate-600" role="alert">
                <p>{isArabic ? 'تعذر تحميل الإشعارات.' : 'Notifications could not be loaded.'}</p>
                <button className="mt-3 inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 font-bold hover:bg-slate-50" onClick={() => { setStatus('loading'); void load(); }} type="button">
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  {isArabic ? 'إعادة المحاولة' : 'Try again'}
                </button>
              </div>
            )}
            {status === 'ready' && items.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-slate-500">{isArabic ? 'لا توجد إشعارات الآن.' : 'No notifications right now.'}</p>
            )}
            {status !== 'failed' && items.length > 0 && (
              <ul className="space-y-1">
                {items.map((item) => {
                  const ItemIcon = ICONS[item.kind];
                  return (
                    <li key={item.key}>
                      <button className={`notification-item flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-start hover:bg-slate-50 ${item.read ? 'opacity-70' : ''}`} data-kind={item.kind} data-read={item.read ? 'true' : 'false'} onClick={() => choose(item)} type="button">
                        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600"><ItemIcon className="h-4 w-4" aria-hidden="true" /></span>
                        <span className="min-w-0 flex-1">
                          <span className={`block text-sm ${item.read ? 'font-semibold text-slate-600' : 'font-extrabold text-slate-900'}`}>{notificationText(item, isArabic)}</span>
                          <span className="mt-0.5 block truncate text-xs text-slate-500" dir="auto">{item.branchName}</span>
                        </span>
                        {!item.read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-sky-500"><span className="sr-only">{isArabic ? 'غير مقروء' : 'Unread'}</span></span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
