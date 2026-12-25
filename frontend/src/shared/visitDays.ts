// PKG-DAYS-01: a package may limit how many days the member attends, each day counted once. Weeks and months run from
// the subscription's own start date. These words are shared by the package pages, the member's file and reception.

export type VisitDaysPeriod = 'WEEK' | 'MONTH' | 'SUBSCRIPTION';

export type VisitDays = {
  limit: number;
  period: VisitDaysPeriod;
  used: number;
  left: number;
  countedToday: boolean;
  /** The day the next week or month starts; null when no other one starts within the subscription. */
  renewsOn: string | null;
};

const PERIOD_NAMES: Record<VisitDaysPeriod, { ar: string; en: string }> = {
  WEEK: { ar: 'في الأسبوع', en: 'per week' },
  MONTH: { ar: 'في الشهر', en: 'per month' },
  SUBSCRIPTION: { ar: 'طوال الاشتراك', en: 'over the subscription' },
};

const CURRENT_PERIOD: Record<VisitDaysPeriod, { ar: string; en: string }> = {
  WEEK: { ar: 'هذا الأسبوع', en: 'this week' },
  MONTH: { ar: 'هذا الشهر', en: 'this month' },
  SUBSCRIPTION: { ar: 'طوال الاشتراك', en: 'over the subscription' },
};

/** The most days that still mean something for the period; the server checks the same. */
export const mostVisitDays = (period: VisitDaysPeriod, durationDays: number) => (period === 'WEEK' ? 7 : period === 'MONTH' ? 31 : durationDays);

export const visitDaysPeriodName = (period: VisitDaysPeriod, isArabic: boolean) => PERIOD_NAMES[period][isArabic ? 'ar' : 'en'];

/** A package's limit: "أيام الحضور في الأسبوع: 3". */
export function visitDaysLimitText(limit: number, period: VisitDaysPeriod, isArabic: boolean): string {
  const count = limit.toLocaleString(isArabic ? 'ar-EG' : 'en-GB');
  return isArabic ? `أيام الحضور ${visitDaysPeriodName(period, true)}: ${count}` : `Attendance days ${visitDaysPeriodName(period, false)}: ${count}`;
}

/** What a member has used: "أيام الحضور هذا الأسبوع: 2 من 3 · تتجدد 2026-01-27". */
export function visitDaysUsedText(days: VisitDays, isArabic: boolean, showDate: (day: string) => string = (day) => day): string {
  const number = (value: number) => value.toLocaleString(isArabic ? 'ar-EG' : 'en-GB');
  const period = CURRENT_PERIOD[days.period][isArabic ? 'ar' : 'en'];
  const used = isArabic
    ? `أيام الحضور ${period}: ${number(days.used)} من ${number(days.limit)}`
    : `Attendance days ${period}: ${number(days.used)} of ${number(days.limit)}`;
  if (days.renewsOn === null) return used;
  return `${used} · ${isArabic ? 'تتجدد' : 'renews'} ${showDate(days.renewsOn)}`;
}
