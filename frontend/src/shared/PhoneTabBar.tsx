import { alertCountText } from "./sectionAlerts";
import type { PhonePage } from "./phonePreference";
import AppIcon from "./ui/AppIcon";
import { LayoutGrid } from "./ui/solidGlyphs";

/** Names short enough for one line under an icon. Any page not listed here uses its own name, cut to fit. */
const SHORT_NAMES: Readonly<Record<string, { ar: string; en: string }>> = {
  home: { ar: "الرئيسية", en: "Home" },
  followUps: { ar: "المتابعات", en: "Follow-ups" },
  expiring: { ar: "التجديد", en: "Renewals" },
  subscriptions: { ar: "الاشتراكات", en: "Subscriptions" },
  leads: { ar: "المحتملون", en: "Leads" },
  import: { ar: "الاستيراد", en: "Import" },
  plans: { ar: "الباقات", en: "Packages" },
  pos: { ar: "البيع", en: "Sales" },
  cash: { ar: "الصندوق", en: "Cash" },
  attendanceAnalytics: { ar: "التحليلات", en: "Analytics" },
  staffUsers: { ar: "المستخدمون", en: "Users" },
  staffAttendance: { ar: "الحضور", en: "Attendance" },
  shiftPlanner: { ar: "المخطط", en: "Planner" },
  approvals: { ar: "الموافقات", en: "Approvals" },
  administration: { ar: "الإعدادات", en: "Settings" },
  roles: { ar: "الأدوار", en: "Roles" },
};

export function phoneTabName(page: PhonePage, isArabic: boolean): string {
  const short = SHORT_NAMES[page.id];
  if (!short) return page.label;
  return isArabic ? short.ar : short.en;
}

export type PhoneTabBarProps = {
  isArabic: boolean;
  tabs: readonly PhonePage[];
  activeId: string;
  /** Unread alerts for each page (sectionAlerts.ts). Empty when the counts are off. */
  counts: Readonly<Record<string, number>>;
  onOpen: (id: string) => void;
  onMore: () => void;
};

/**
 * APPLE-08: the floating bar at the bottom of a phone, Apple's own place for the pages a person moves between. It only
 * moves between pages and never does anything else. "More" opens the menu, which still holds every page.
 */
export function PhoneTabBar({
  isArabic,
  tabs,
  activeId,
  counts,
  onOpen,
  onMore,
}: PhoneTabBarProps) {
  const elsewhere = !tabs.some((tab) => tab.id === activeId);
  return (
    <nav
      aria-label={isArabic ? "الصفحات الرئيسية" : "Main pages"}
      className="phone-tabs"
    >
      {tabs.map((tab) => {
        const count = counts[tab.id] ?? 0;
        return (
          <button
            aria-current={tab.id === activeId ? "page" : undefined}
            className="phone-tab"
            key={tab.id}
            onClick={() => onOpen(tab.id)}
            type="button"
          >
            <span className="phone-tab-symbol">
              <AppIcon className="phone-tab-glyph" name={tab.icon} />
              {count > 0 && (
                <span aria-hidden="true" className="alert-count">
                  {alertCountText(count)}
                </span>
              )}
            </span>
            <span className="phone-tab-name">
              {phoneTabName(tab, isArabic)}
            </span>
          </button>
        );
      })}
      <button

        className="phone-tab"
        data-elsewhere={elsewhere ? "true" : undefined}
        onClick={onMore}
        type="button"
      >
        <span className="phone-tab-symbol">
          <LayoutGrid aria-hidden="true" className="phone-tab-glyph" />
        </span>
        <span className="phone-tab-name">{isArabic ? "المزيد" : "More"}</span>
      </button>
    </nav>
  );
}

export default PhoneTabBar;
