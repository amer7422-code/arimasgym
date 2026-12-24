import type { Prisma } from '@prisma/client';
import { addDays, daysBetween } from '../common/dates';
import type { PrismaService } from '../prisma/prisma.service';

// SUB-START-01: Subscription settings → 8. Start and first attendance (owner asked on 2026-12-24 to finish every
// section, and sent the reference "سياسة بدء الاشتراك بأول حضور"). The defaults keep selling as it was: no limit
// ahead, 31 days back, no package starts on the first attendance and no no-show follow-up.

type Db = Prisma.TransactionClient | PrismaService;

// What happens to a subscription whose member did not come by the last allowed day.
export const FIRST_VISIT_LAPSES = ['KEEP_ORIGINAL', 'START_LAST_DAY'] as const;
export type FirstVisitLapse = (typeof FIRST_VISIT_LAPSES)[number];
// A package follows the settings' default, or starts on the first attendance, or never does.
export const FIRST_VISIT_POLICIES = ['INHERIT', 'ON', 'OFF'] as const;
export type FirstVisitPolicy = (typeof FIRST_VISIT_POLICIES)[number];

export interface StartSettings {
  // A chosen start may be at most this many days ahead; null = no limit.
  futureMaxDays: number | null;
  // A start may be at most this many days back (0-31).
  pastMaxDays: number;
  // Subscriptions start on the first attendance by default (packages that follow the settings).
  firstVisit: boolean;
  // The most days to wait for the first attendance after the planned start; the last of them still counts.
  waitDays: number;
  lapse: FirstVisitLapse;
  // Personal-training package types, which keep their scheduled start unless their package says otherwise.
  ptTypeIds: string[];
  // A call follow-up for the seller when the member has not come noShowDays after the start.
  noShow: boolean;
  noShowDays: number;
}

// Freezing, transferring or changing a subscription that has not started yet would act on its widest dates.
export const WAITING_FOR_FIRST_VISIT = 'The subscription waits for the first attendance of the member; it can be cancelled, not frozen, transferred or changed';

export const DEFAULT_START_SETTINGS: StartSettings = {
  futureMaxDays: null,
  pastMaxDays: 31,
  firstVisit: false,
  waitDays: 7,
  lapse: 'KEEP_ORIGINAL',
  ptTypeIds: [],
  noShow: false,
  noShowDays: 3,
};

export async function readStartSettings(db: Db): Promise<StartSettings> {
  const s = await db.subscriptionSettings.findUnique({
    where: { id: 1 },
    select: {
      startFutureMaxDays: true, startPastMaxDays: true, firstVisitStart: true, firstVisitWaitDays: true,
      firstVisitLapse: true, ptPlanTypeIds: true, noShowFollowUp: true, noShowDays: true,
    },
  });
  if (!s) return DEFAULT_START_SETTINGS;
  return {
    futureMaxDays: s.startFutureMaxDays,
    pastMaxDays: s.startPastMaxDays,
    firstVisit: s.firstVisitStart,
    waitDays: s.firstVisitWaitDays,
    lapse: s.firstVisitLapse === 'START_LAST_DAY' ? 'START_LAST_DAY' : 'KEEP_ORIGINAL',
    ptTypeIds: s.ptPlanTypeIds,
    noShow: s.noShowFollowUp,
    noShowDays: s.noShowDays,
  };
}

// Why a start day breaks the limits, or null. A start the sale picked by itself (a renewal queued after the
// current subscription) is never too far ahead; only one staff chose.
export function startDateProblem(settings: Pick<StartSettings, 'futureMaxDays' | 'pastMaxDays'>, startDate: string, today: string, chosen: boolean): string | null {
  if (startDate < addDays(today, -settings.pastMaxDays)) {
    return settings.pastMaxDays === 0
      ? 'The subscription cannot start in the past'
      : `The subscription can start at most ${settings.pastMaxDays} days back`;
  }
  if (chosen && settings.futureMaxDays !== null && startDate > addDays(today, settings.futureMaxDays)) {
    return settings.futureMaxDays === 0
      ? 'The subscription cannot start in the future'
      : `The subscription can start at most ${settings.futureMaxDays} days ahead`;
  }
  return null;
}

// Whether a sale of this package starts on the first attendance unless the seller says otherwise.
export function startsOnFirstVisitByDefault(
  settings: Pick<StartSettings, 'firstVisit' | 'ptTypeIds'>,
  plan: { firstVisitPolicy: string; typeId: string | null },
): boolean {
  if (plan.firstVisitPolicy === 'ON') return true;
  if (plan.firstVisitPolicy === 'OFF') return false;
  return settings.firstVisit && !(plan.typeId !== null && settings.ptTypeIds.includes(plan.typeId));
}

// While it waits, a subscription spans from its planned start to the last day it could run: the member may come
// for the first time up to firstVisitBy, and then it runs runDays.
export function waitingWindow(plannedStart: string, runDays: number, waitDays: number): { startDate: string; endDate: string; firstVisitBy: string } {
  const firstVisitBy = addDays(plannedStart, waitDays);
  return { startDate: plannedStart, endDate: addDays(firstVisitBy, runDays - 1), firstVisitBy };
}

// The real dates once it starts on a day: the first attendance.
export function startedDates(day: string, runDays: number): { startDate: string; endDate: string } {
  return { startDate: day, endDate: addDays(day, runDays - 1) };
}

// The real dates when the member did not come by the last allowed day, by the policy the sale kept.
export function lapsedDates(plannedStart: string, lastDay: string, runDays: number, lapse: string | null): { startDate: string; endDate: string } {
  return startedDates(lapse === 'START_LAST_DAY' ? lastDay : plannedStart, runDays);
}

// A subscription that started noShowDays ago or more, and no longer ago than the look-back, with no entry since.
// The look-back keeps a newly turned-on rule from opening follow-ups for old subscriptions.
export const NO_SHOW_LOOKBACK_DAYS = 14;

export function isNoShowCandidate(startDate: string, today: string, noShowDays: number): boolean {
  const since = daysBetween(startDate, today);
  return since >= noShowDays && since <= noShowDays + NO_SHOW_LOOKBACK_DAYS;
}
