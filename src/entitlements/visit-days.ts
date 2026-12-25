import { addDays, daysBetween } from '../common/dates';

// PKG-DAYS-01: a package may limit how many days the member attends: per week, per month, or over the whole
// subscription. A day counts once, however many times the member enters on it, so this is not the entry-session
// balance (Plan.sessions), and it is not the weekday schedule (attendanceDays) either.
//
// Weeks and months run from the subscription's own start date, not from the calendar: a member who starts on the
// 20th gets the same days as one who starts on the 1st.

export const VISIT_DAYS_PERIODS = ['WEEK', 'MONTH', 'SUBSCRIPTION'] as const;
export type VisitDaysPeriod = (typeof VISIT_DAYS_PERIODS)[number];

export interface VisitDaysTerms {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  limit: number;
  period: VisitDaysPeriod;
}

export interface VisitDaysUsage {
  limit: number;
  period: VisitDaysPeriod;
  used: number;
  left: number;
  // The member already entered today, so another entry today uses no new day.
  countedToday: boolean;
  // The day the next week or month starts; null when no other one starts within the subscription.
  renewsOn: string | null;
}

// The day `months` months after `start`, kept inside the month: 31 January plus one month is 28 February.
export function addMonthsWithin(start: string, months: number): string {
  const [year, month, day] = start.split('-').map(Number);
  const first = new Date(Date.UTC(year!, month! - 1 + months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(day!, lastDay));
  return first.toISOString().slice(0, 10);
}

// The week or month of the subscription that `today` is in: its first day, and the first day of the next one.
export function visitDaysWindow(period: VisitDaysPeriod, startDate: string, today: string): { from: string; next: string | null } {
  if (period === 'SUBSCRIPTION') return { from: startDate, next: null };
  if (today < startDate) return { from: startDate, next: period === 'WEEK' ? addDays(startDate, 7) : addMonthsWithin(startDate, 1) };
  if (period === 'WEEK') {
    const from = addDays(startDate, Math.floor(daysBetween(startDate, today) / 7) * 7);
    return { from, next: addDays(from, 7) };
  }
  const [startYear, startMonth] = startDate.split('-').map(Number);
  const [year, month] = today.split('-').map(Number);
  let index = (year! - startYear!) * 12 + (month! - startMonth!);
  if (addMonthsWithin(startDate, index) > today) index -= 1;
  return { from: addMonthsWithin(startDate, index), next: addMonthsWithin(startDate, index + 1) };
}

// `days` are the local days the member entered on this subscription, each once.
export function visitDaysUsage(terms: VisitDaysTerms, days: readonly string[], today: string): VisitDaysUsage {
  const window = visitDaysWindow(terms.period, terms.startDate, today);
  const counted = terms.period === 'SUBSCRIPTION' ? days : days.filter((day) => day >= window.from && (window.next === null || day < window.next));
  const used = counted.length;
  return {
    limit: terms.limit,
    period: terms.period,
    used,
    left: Math.max(0, terms.limit - used),
    countedToday: counted.includes(today),
    renewsOn: window.next !== null && window.next <= terms.endDate ? window.next : null,
  };
}

// The largest limit that still means something for the period; null when the limit is fine.
export function visitDaysProblem(limit: number | null, period: VisitDaysPeriod | null, durationDays: number): string | null {
  if (limit === null && period === null) return null;
  if (limit === null || period === null) return 'Set the number of attendance days together with its period';
  const most = period === 'WEEK' ? 7 : period === 'MONTH' ? 31 : durationDays;
  if (!Number.isInteger(limit) || limit < 1 || limit > most) return `Attendance days must be between 1 and ${most} for this period`;
  return null;
}
