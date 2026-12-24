import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Banknote,
  Bell,
  CheckCircle2,
  Clock3,
  Crown,
} from '../../shared/ui/solidGlyphs';
import IconFrame from '../../shared/ui/IconFrame';
import {
  notificationActions,
  notificationCopy,
  notificationIcon,
  type NotificationItem,
} from '../../shared/NotificationBell';
import { formatNumber } from '../../shared/formatters';

export type AlertsTab = 'all' | 'pending' | 'renewals' | 'instalments';

const TABS: { id: AlertsTab; ar: string; en: string; icon: LucideIcon }[] = [
  { id: 'all', ar: 'التنبيهات', en: 'Alerts', icon: Bell },
  { id: 'pending', ar: 'معلّق', en: 'Pending', icon: Clock3 },
  { id: 'renewals', ar: 'التجديدات', en: 'Renewals', icon: Crown },
  { id: 'instalments', ar: 'الأقساط', en: 'Instalments', icon: Banknote },
];
const SHOWN = 6;

export function inAlertsTab(
  item: Pick<NotificationItem, 'kind'>,
  tab: AlertsTab,
): boolean {
  switch (tab) {
    case 'all':
      return true;
    // Work that waits for somebody's decision.
    case 'pending':
      return (
        item.kind.endsWith('_pending') ||
        item.kind === 'bookings.waiting_confirmation'
      );
    case 'renewals':
      return (
        item.kind === 'subscriptions.expiring' ||
        item.kind === 'subscriptions.ended'
      );
    case 'instalments':
      return item.kind.startsWith('subscriptions.instalment_');
  }
}

/** The alerts of the branch on screen, and those that belong to no branch. */
export const branchAlerts = (
  items: readonly NotificationItem[],
  branchId: string | null,
) =>
  items.filter((item) => item.branchId === null || item.branchId === branchId);

type Props = {
  isArabic: boolean;
  items: readonly NotificationItem[];
  tab: AlertsTab;
  onTab: (tab: AlertsTab) => void;
  /** The club's own logo from the brand settings, if it has one. */
  logo: string | null;
  onOpen: (route: string) => void;
  dragHandle?: ReactNode;
};

/**
 * DASH-LOOK-01: the notifications panel beside the cards. It shows the bell's own alerts for this branch, so the same
 * permissions and club settings decide what is here, and each card opens the screen where the work is done.
 */
export default function DashboardAlertsPanel({
  isArabic,
  items,
  tab,
  onTab,
  logo,
  onOpen,
  dragHandle,
}: Props) {
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const inTab = items.filter((item) => inAlertsTab(item, tab));
  const rest = inTab.length - SHOWN;

  return (
    <div className="dash-alerts">
      <header className="dash-alerts-head">
        <span className="min-w-0 flex-1">
          <h2 className="text-xl font-black">
            {isArabic ? 'الإشعارات والتنبيهات' : 'Notifications and alerts'}
          </h2>
          <span className="mt-1 block text-sm">
            {isArabic
              ? 'ما يحتاج متابعتك في هذا الفرع'
              : 'What needs you at this branch'}
          </span>
        </span>
        <span aria-hidden="true" className="dash-alerts-mark">
          {logo ? <img alt="" src={logo} /> : <Bell className="h-7 w-7" />}
        </span>
        {dragHandle}
      </header>

      <div
        aria-label={isArabic ? 'نوع التنبيهات' : 'Kind of alerts'}
        className="dash-alerts-tabs"
        role="group"
      >
        {TABS.map(({ id, ar, en, icon: Icon }) => {
          const count = items.filter((item) => inAlertsTab(item, id)).length;
          return (
            <button
              aria-pressed={tab === id}
              className="dash-alerts-tab"
              key={id}
              onClick={() => onTab(id)}
              type="button"
            >
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
              {isArabic ? ar : en}
              <span className="dash-alerts-count tabular-nums">
                {formatNumber(count, locale)}
              </span>
            </button>
          );
        })}
      </div>

      {inTab.length ? (
        <ul className="dash-alerts-list">
          {inTab.slice(0, SHOWN).map((item) => {
            const copy = notificationCopy(item, isArabic);
            const action = notificationActions(item, isArabic)[0];
            return (
              <li data-unread={!item.read || undefined} key={item.key}>
                <IconFrame
                  className="shrink-0"
                  icon={notificationIcon(item)}
                  name={item.kind}
                  size="sm"
                  variant="white-surface"
                />
                <span className="min-w-0 flex-1">
                  <strong className="block text-sm font-bold text-slate-900">
                    {copy.title}
                  </strong>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {copy.time}
                  </span>
                  {action && (
                    <button
                      className="dash-alerts-open"
                      onClick={() => onOpen(action.route)}
                      type="button"
                    >
                      {action.label}
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="grid justify-items-center gap-2 px-5 py-10 text-center">
          <span aria-hidden="true" className="dash-alerts-empty">
            <CheckCircle2 className="h-7 w-7" />
          </span>
          <p className="font-black text-slate-950">
            {isArabic ? 'لا توجد تنبيهات هنا' : 'No alerts here'}
          </p>
          <p className="text-sm text-slate-500">
            {isArabic
              ? 'لا شيء يحتاج متابعة الآن.'
              : 'Nothing needs following up now.'}
          </p>
        </div>
      )}
      {rest > 0 && (
        <p className="border-t border-slate-100 px-4 py-3 text-xs font-semibold text-slate-500">
          {isArabic
            ? `و${formatNumber(rest, locale)} أخرى في جرس التنبيهات أعلى الصفحة.`
            : `And ${formatNumber(rest, locale)} more under the bell at the top.`}
        </p>
      )}
    </div>
  );
}
