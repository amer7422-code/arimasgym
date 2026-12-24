import { Prisma } from '@prisma/client';
import { addDays, daysBetween, fromDbDate, isDateString, todayIn, toDbDate } from '../common/dates';
import type { PrismaService } from '../prisma/prisma.service';

// SUB-INST-01: Subscription settings → 7. Instalments and debt, phase 1 (owner approved on 2026-12-24). Everything
// starts off, so a sale behaves as before this section: a partial payment leaves the rest as debt with no schedule.
// Turned on, staff with subscription.instalment.sell sell a package with a first payment now and the rest in dated
// instalments. The invoice still carries the full price; the schedule only splits the debt in time, and the
// payments on the subscription's invoice settle the instalments oldest first.

type Db = Prisma.TransactionClient | PrismaService;
const ZERO = new Prisma.Decimal(0);
// The database allows at most this many instalments in one schedule, whatever the settings say.
export const MAX_INSTALMENTS = 24;
// An instalment schedule runs at most this many days from its first instalment.
export const MAX_SCHEDULE_DAYS = 730;

export type MinFirstType = 'FIXED' | 'PERCENT';

export interface InstalmentSettings {
  enabled: boolean;
  // The most instalments in one schedule, first payment included, and the days between two instalments.
  maxCount: number;
  intervalDays: number;
  // The smallest first payment: a fixed amount or a percent of the price; 0 = none.
  minFirstType: MinFirstType;
  minFirstValue: Prisma.Decimal;
  // Off, a payment settles only what is due by today; the rest is refused or stays as the member's credit.
  earlyPay: boolean;
  // Bell alerts this many days before an instalment is due, and for overdue instalments.
  bell: boolean;
  remindDays: number;
  // The warning bar above the dashboard search while instalments are overdue.
  overdueBanner: boolean;
  // SUB-INST-02: days after its due day before an instalment counts as late, then the steps for a late instalment:
  // each runs once the instalment is late by its days (counted after the grace days).
  graceDays: number;
  followUp: boolean;
  followUpDays: number;
  bookingBlock: boolean;
  bookingBlockDays: number;
  entryStop: boolean;
  entryStopDays: number;
}

export const INSTALMENT_SETTINGS_SELECT = {
  instalmentsEnabled: true, instalmentMaxCount: true, instalmentIntervalDays: true, instalmentMinFirstType: true,
  instalmentMinFirstValue: true, instalmentEarlyPay: true, instalmentBell: true, instalmentRemindDays: true,
  instalmentOverdueBanner: true, instalmentGraceDays: true, instalmentFollowUp: true, instalmentFollowUpDays: true,
  instalmentBookingBlock: true, instalmentBookingBlockDays: true, instalmentEntryStop: true, instalmentEntryStopDays: true,
} as const;

type SettingsRow = Prisma.SubscriptionSettingsGetPayload<{ select: typeof INSTALMENT_SETTINGS_SELECT }>;

export function instalmentSettingsOf(s: SettingsRow | null): InstalmentSettings {
  return {
    enabled: s?.instalmentsEnabled ?? false,
    maxCount: s?.instalmentMaxCount ?? 3,
    intervalDays: s?.instalmentIntervalDays ?? 30,
    minFirstType: s?.instalmentMinFirstType === 'PERCENT' ? 'PERCENT' : 'FIXED',
    minFirstValue: s?.instalmentMinFirstValue ?? ZERO,
    earlyPay: s?.instalmentEarlyPay ?? true,
    bell: s?.instalmentBell ?? false,
    remindDays: s?.instalmentRemindDays ?? 3,
    overdueBanner: s?.instalmentOverdueBanner ?? false,
    graceDays: s?.instalmentGraceDays ?? 3,
    followUp: s?.instalmentFollowUp ?? false,
    followUpDays: s?.instalmentFollowUpDays ?? 1,
    bookingBlock: s?.instalmentBookingBlock ?? false,
    bookingBlockDays: s?.instalmentBookingBlockDays ?? 7,
    entryStop: s?.instalmentEntryStop ?? false,
    entryStopDays: s?.instalmentEntryStopDays ?? 14,
  };
}

export async function readInstalmentSettings(db: Db): Promise<InstalmentSettings> {
  return instalmentSettingsOf(await db.subscriptionSettings.findUnique({ where: { id: 1 }, select: INSTALMENT_SETTINGS_SELECT }));
}

export interface PlanMinFirst {
  instalmentMinFirstType: string | null;
  instalmentMinFirstValue: Prisma.Decimal | null;
}

// The package's own minimum when it sets one, else the settings' minimum. Never more than the price itself.
export function minFirstPayment(settings: InstalmentSettings, plan: PlanMinFirst, price: Prisma.Decimal): Prisma.Decimal {
  const own = plan.instalmentMinFirstType !== null && plan.instalmentMinFirstValue !== null;
  const type = own ? plan.instalmentMinFirstType : settings.minFirstType;
  const value = own ? plan.instalmentMinFirstValue! : settings.minFirstValue;
  const amount = type === 'PERCENT' ? price.times(value).dividedBy(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP) : value;
  return Prisma.Decimal.min(amount, price);
}

export interface ScheduleRow {
  dueDate: string;
  amount: Prisma.Decimal;
}

// Equal instalments every intervalDays from firstDay. With a first payment, the rest is split over the other
// instalments; the last one takes the cents left over.
export function evenSchedule(
  price: Prisma.Decimal, count: number, firstDay: string, intervalDays: number, firstAmount: Prisma.Decimal | null = null,
): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  const split = (total: Prisma.Decimal, parts: number, from: number) => {
    const each = total.dividedBy(parts).toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
    for (let i = 0; i < parts; i += 1) {
      const amount = i === parts - 1 ? total.minus(each.times(parts - 1)) : each;
      rows.push({ dueDate: addDays(firstDay, (from + i) * intervalDays), amount });
    }
  };
  if (firstAmount) {
    rows.push({ dueDate: firstDay, amount: firstAmount });
    split(price.minus(firstAmount), count - 1, 1);
  } else {
    split(price, count, 0);
  }
  return rows;
}

function datesProblem(rows: ScheduleRow[], from: string): string | null {
  for (const [i, row] of rows.entries()) {
    if (!isDateString(row.dueDate)) return 'Each instalment needs a valid due date';
    if (i > 0 && row.dueDate <= rows[i - 1]!.dueDate) return 'Each instalment must fall due after the one before it';
  }
  const last = rows[rows.length - 1];
  if (last && daysBetween(from, last.dueDate) > MAX_SCHEDULE_DAYS) return `The instalments must end within ${MAX_SCHEDULE_DAYS} days`;
  return null;
}

function amountsProblem(rows: ScheduleRow[], total: Prisma.Decimal): string | null {
  if (rows.some((row) => !row.amount.greaterThan(0) || row.amount.decimalPlaces() > 2)) return 'Each instalment must be more than zero, in two decimals at most';
  const sum = rows.reduce((acc, row) => acc.plus(row.amount), ZERO);
  if (!sum.equals(total)) return `The instalments must add up to ${total.toFixed(2)}`;
  return null;
}

// What is wrong with a new schedule, or null. The first instalment is paid on the sale day, so it falls due today.
export function scheduleProblem(
  rows: ScheduleRow[], price: Prisma.Decimal, settings: InstalmentSettings, minFirst: Prisma.Decimal, today: string,
): string | null {
  if (rows.length < 2) return 'A sale on instalments needs at least two instalments';
  if (rows.length > Math.min(settings.maxCount, MAX_INSTALMENTS)) return `At most ${Math.min(settings.maxCount, MAX_INSTALMENTS)} instalments are allowed`;
  if (rows[0]!.dueDate !== today) return 'The first instalment falls due on the sale day';
  const amounts = amountsProblem(rows, price);
  if (amounts) return amounts;
  if (rows[0]!.amount.lessThan(minFirst)) return `The first payment must be at least ${minFirst.toFixed(2)}`;
  return datesProblem(rows, today);
}

export type InstalmentState = 'PAID' | 'PARTIAL' | 'DUE' | 'OVERDUE' | 'UPCOMING';

export interface StoredInstalment {
  seq: number;
  dueDate: string;
  amount: Prisma.Decimal;
}

export interface InstalmentStatus extends StoredInstalment {
  paid: Prisma.Decimal;
  remaining: Prisma.Decimal;
  state: InstalmentState;
}

// What the payments so far settle, oldest instalment first.
export function instalmentStates(rows: readonly StoredInstalment[], paid: Prisma.Decimal, today: string): InstalmentStatus[] {
  let left = Prisma.Decimal.max(paid, ZERO);
  return [...rows].sort((a, b) => a.seq - b.seq).map((row) => {
    const covered = Prisma.Decimal.min(left, row.amount);
    left = left.minus(covered);
    const remaining = row.amount.minus(covered);
    let state: InstalmentState;
    if (remaining.isZero()) state = 'PAID';
    else if (row.dueDate < today) state = 'OVERDUE';
    else if (row.dueDate === today) state = 'DUE';
    else if (covered.greaterThan(0)) state = 'PARTIAL';
    else state = 'UPCOMING';
    return { ...row, paid: covered, remaining, state };
  });
}

// What is still unpaid of the instalments due by today. With early payment off, a payment settles no more.
export function dueNowRemaining(rows: readonly StoredInstalment[], paid: Prisma.Decimal, today: string): Prisma.Decimal {
  const due = rows.filter((row) => row.dueDate <= today).reduce((sum, row) => sum.plus(row.amount), ZERO);
  return Prisma.Decimal.max(ZERO, due.minus(paid));
}

// What is wrong with a reschedule, or null. Paid instalments stay as they are; the new instalments replace the
// rest, add up to what is still owed, and fall due from today on, after the last paid one.
export function rescheduleProblem(states: readonly InstalmentStatus[], rows: ScheduleRow[], today: string): string | null {
  const locked = states.filter((row) => row.state === 'PAID');
  if (rows.length === 0) return 'Enter at least one instalment';
  if (locked.length + rows.length > MAX_INSTALMENTS) return `At most ${MAX_INSTALMENTS} instalments are allowed`;
  const owed = states.filter((row) => row.state !== 'PAID').reduce((sum, row) => sum.plus(row.amount), ZERO);
  if (owed.isZero()) return 'Every instalment is paid';
  const amounts = amountsProblem(rows, owed);
  if (amounts) return amounts;
  if (rows[0]!.dueDate < today) return 'A rescheduled instalment cannot fall due before today';
  const lastLocked = locked[locked.length - 1];
  if (lastLocked && rows[0]!.dueDate < lastLocked.dueDate) return 'A rescheduled instalment cannot fall due before a paid one';
  return datesProblem(rows, today);
}

// The payments settling a subscription: every allocation still in force on an invoice that carries it.
export async function paidOnSubscription(db: Db, subscriptionId: string): Promise<Prisma.Decimal> {
  const sum = await db.paymentAllocation.aggregate({
    where: { reversedAt: null, invoice: { lines: { some: { subscriptionId } } } },
    _sum: { amount: true },
  });
  return sum._sum.amount ?? ZERO;
}

export async function storedInstalments(db: Db, subscriptionId: string): Promise<StoredInstalment[]> {
  const rows = await db.subscriptionInstalment.findMany({ where: { subscriptionId }, orderBy: { seq: 'asc' }, select: { seq: true, dueDate: true, amount: true } });
  return rows.map((row) => ({ seq: row.seq, dueDate: fromDbDate(row.dueDate), amount: row.amount }));
}

// With early payment off, the most an allocation may settle on this invoice now: what is due by today on the
// instalment sale it carries, less what is already paid. Null when no limit applies.
export async function earlyPayCap(db: Db, invoiceId: string): Promise<Prisma.Decimal | null> {
  const settings = await readInstalmentSettings(db);
  if (!settings.enabled || settings.earlyPay) return null;
  const invoice = await db.invoice.findUnique({
    where: { id: invoiceId },
    select: { branch: { select: { timezone: true } }, lines: { where: { subscriptionId: { not: null } }, select: { subscriptionId: true } } },
  });
  for (const line of invoice?.lines ?? []) {
    const rows = await storedInstalments(db, line.subscriptionId!);
    if (rows.length === 0) continue;
    const paid = await paidOnSubscription(db, line.subscriptionId!);
    return dueNowRemaining(rows, paid, todayIn(invoice!.branch.timezone));
  }
  return null;
}

// What the payments settle of each of these subscriptions, in one query. An allocation counts once per invoice.
export async function paidBySubscription(db: Db, subscriptionIds: readonly string[]): Promise<Map<string, Prisma.Decimal>> {
  const paid = new Map<string, Prisma.Decimal>();
  if (subscriptionIds.length === 0) return paid;
  const rows = await db.$queryRaw<{ sid: string; paid: Prisma.Decimal | null }[]>(Prisma.sql`
    SELECT x.sid::text AS sid, COALESCE(SUM(pa.amount), 0) AS paid
    FROM (SELECT DISTINCT invoice_id, subscription_id AS sid FROM invoice_lines WHERE subscription_id = ANY(${[...subscriptionIds]}::uuid[])) x
    JOIN payment_allocations pa ON pa.invoice_id = x.invoice_id AND pa.reversed_at IS NULL
    GROUP BY x.sid`);
  for (const row of rows) paid.set(row.sid, new Prisma.Decimal(row.paid ?? 0));
  return paid;
}

export interface OpenInstalment {
  subscriptionId: string;
  memberId: string;
  memberName: string;
  planName: string;
  homeBranchId: string;
  seq: number;
  dueDate: string;
  remaining: Prisma.Decimal;
  currency: string;
  state: InstalmentState;
}

// The unpaid instalments falling due between dueFrom and dueTo (both included) of the subscriptions not cancelled,
// for members of these branches. truncated is set when the scan reached its limit.
export async function openInstalments(
  db: Db,
  input: { branchIds: readonly string[]; dueFrom?: string; dueTo: string; today: (branchId: string) => string; limit?: number },
): Promise<{ rows: OpenInstalment[]; truncated: boolean }> {
  const limit = input.limit ?? 2000;
  if (input.branchIds.length === 0) return { rows: [], truncated: false };
  const dueRange = { lte: toDbDate(input.dueTo), ...(input.dueFrom ? { gte: toDbDate(input.dueFrom) } : {}) };
  const subs = await db.subscription.findMany({
    where: { status: { not: 'CANCELLED' }, member: { homeBranchId: { in: [...input.branchIds] } }, instalments: { some: { dueDate: dueRange } } },
    select: {
      id: true, memberId: true, currency: true, member: { select: { fullName: true, homeBranchId: true } }, plan: { select: { name: true } },
      instalments: { select: { seq: true, dueDate: true, amount: true }, orderBy: { seq: 'asc' } },
    },
    orderBy: { id: 'asc' },
    take: limit,
  });
  const paid = await paidBySubscription(db, subs.map((s) => s.id));
  const rows: OpenInstalment[] = [];
  for (const sub of subs) {
    const stored = sub.instalments.map((r) => ({ seq: r.seq, dueDate: fromDbDate(r.dueDate), amount: r.amount }));
    for (const row of instalmentStates(stored, paid.get(sub.id) ?? ZERO, input.today(sub.member.homeBranchId))) {
      if (row.state === 'PAID' || row.dueDate > input.dueTo || (input.dueFrom && row.dueDate < input.dueFrom)) continue;
      rows.push({
        subscriptionId: sub.id, memberId: sub.memberId, memberName: sub.member.fullName, planName: sub.plan.name,
        homeBranchId: sub.member.homeBranchId, seq: row.seq, dueDate: row.dueDate, remaining: row.remaining, currency: sub.currency, state: row.state,
      });
    }
  }
  return { rows, truncated: subs.length === limit };
}

// SUB-INST-02: how late an instalment is: the days past its due day, less the grace days; 0 while it is not late.
export function daysLate(dueDate: string, today: string, graceDays: number): number {
  return Math.max(0, daysBetween(dueDate, today) - graceDays);
}

export interface InstalmentStanding {
  // What is still unpaid of the instalments not yet due, per currency. The invoice carries the full price, so the
  // member's balance counts these too; the door and bookings take them off.
  notYetDue: Map<string, Prisma.Decimal>;
  // How many days the most overdue of the member's unpaid instalments is late (after the grace days); 0 when none is.
  mostDaysLate: number;
}

export function standingOf(sales: readonly { currency: string; states: readonly InstalmentStatus[] }[], today: string, graceDays: number): InstalmentStanding {
  const notYetDue = new Map<string, Prisma.Decimal>();
  let mostDaysLate = 0;
  for (const sale of sales) {
    for (const row of sale.states) {
      if (row.state === 'PAID') continue;
      if (row.dueDate > today) notYetDue.set(sale.currency, (notYetDue.get(sale.currency) ?? ZERO).plus(row.remaining));
      else mostDaysLate = Math.max(mostDaysLate, daysLate(row.dueDate, today, graceDays));
    }
  }
  return { notYetDue, mostDaysLate };
}

// The member's instalment sales on subscriptions not cancelled, judged on the given day.
export async function memberInstalmentStanding(db: Db, memberId: string, today: string, graceDays: number): Promise<InstalmentStanding> {
  const subs = await db.subscription.findMany({
    where: { memberId, status: { not: 'CANCELLED' }, instalments: { some: {} } },
    select: { id: true, currency: true, instalments: { select: { seq: true, dueDate: true, amount: true }, orderBy: { seq: 'asc' } } },
  });
  if (subs.length === 0) return { notYetDue: new Map(), mostDaysLate: 0 };
  const paid = await paidBySubscription(db, subs.map((s) => s.id));
  return standingOf(subs.map((sub) => ({
    currency: sub.currency,
    states: instalmentStates(sub.instalments.map((r) => ({ seq: r.seq, dueDate: fromDbDate(r.dueDate), amount: r.amount })), paid.get(sub.id) ?? ZERO, today),
  })), today, graceDays);
}

// Why a new booking for this member waits, or null: with the booking block on, an instalment late by the block's
// days pauses new bookings until it is paid. Staff with subscription.instalment.override may still book.
export async function bookingBlockProblem(db: Db, memberId: string, today: string): Promise<string | null> {
  const settings = await readInstalmentSettings(db);
  if (!settings.bookingBlock) return null;
  const standing = await memberInstalmentStanding(db, memberId, today, settings.graceDays);
  if (standing.mostDaysLate < settings.bookingBlockDays) return null;
  return `INSTALMENT_LATE: an instalment is ${standing.mostDaysLate} days late, so new bookings wait until it is paid`;
}
