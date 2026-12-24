import { Prisma } from '@prisma/client';
import { addDays, toDbDate, todayIn } from '../common/dates';

// SUB-POINTS-01: Subscription settings → 12. Rewards and points (owner, 24 Dec: «ابنِها بالاقتراحات»). A paid sale
// earns the package's points and an allowed visit earns the visit points (once a local day). Points buy free days on
// the member's current subscription, last the settings' days from the day they are earned, and the unspent points of a
// sale go back when that subscription is cancelled. The balance never goes below 0. Everything is off until the owner
// turns it on, and every package starts at 0 points.
// Matched to the owner's reference picture («طابق الصورة»): a renewal earns only with its switch and within the days
// before the current subscription ends, an inviter earns points when the friend first pays, and points can come off a
// sale's price at the active rate of its currency. All off at release.

export interface PointsSettings {
  enabled: boolean;
  perVisit: number;
  perFreeDay: number;
  /** 0 = points never expire. */
  expiryDays: number;
  renewalEnabled: boolean;
  /** A renewal earns only this many days or fewer before the current subscription ends; 0 = any time. */
  renewalDays: number;
  reminderEnabled: boolean;
  inviteEnabled: boolean;
  perInvite: number;
}

export type EarnKind = 'SALE' | 'VISIT' | 'ADJUST' | 'INVITE' | 'RETURN';
export type SpendKind = 'REDEEM' | 'DISCOUNT' | 'EXPIRE' | 'REVERSE' | 'ADJUST';

type Db = Pick<Prisma.TransactionClient, 'subscriptionSettings'>;

export async function readPointsSettings(db: Db): Promise<PointsSettings> {
  const s = await db.subscriptionSettings.findUnique({
    where: { id: 1 },
    select: {
      pointsEnabled: true, pointsPerVisit: true, pointsPerFreeDay: true, pointsExpiryDays: true, pointsRenewalEnabled: true,
      pointsRenewalDays: true, pointsReminderEnabled: true, pointsInviteEnabled: true, pointsPerInvite: true,
    },
  });
  return {
    enabled: s?.pointsEnabled ?? false,
    perVisit: s?.pointsPerVisit ?? 0,
    perFreeDay: s?.pointsPerFreeDay ?? 100,
    expiryDays: s?.pointsExpiryDays ?? 365,
    renewalEnabled: s?.pointsRenewalEnabled ?? false,
    renewalDays: s?.pointsRenewalDays ?? 7,
    reminderEnabled: s?.pointsReminderEnabled ?? false,
    inviteEnabled: s?.pointsInviteEnabled ?? false,
    perInvite: s?.pointsPerInvite ?? 100,
  };
}

/** Whether a sale earns its package points: a first sale always, a renewal only with its switch and in time. */
export function saleEarns(settings: Pick<PointsSettings, 'renewalEnabled' | 'renewalDays'>, renewalDaysLeft: number | null): boolean {
  if (renewalDaysLeft === null) return true;
  if (!settings.renewalEnabled) return false;
  return settings.renewalDays === 0 || renewalDaysLeft <= settings.renewalDays;
}

/** What points are worth at a rate of `amount` for `ratePoints` points, rounded down to the cent. */
export function pointsValue(points: number, rate: { amount: Prisma.Decimal; points: number }): Prisma.Decimal {
  return rate.amount.mul(points).div(rate.points).toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
}

/** The active "points = amount" rate of a currency, if the owner set one. */
export async function activeRate(db: Pick<Prisma.TransactionClient, 'pointDiscountRate'>, currency: string) {
  return db.pointDiscountRate.findFirst({ where: { currency, isActive: true }, select: { id: true, amount: true, points: true, currency: true } });
}

/** Earned on day D and kept N days, the points can be used up to D + N - 1 and are gone on D + N. */
export function pointsExpireOn(earnedOn: string, expiryDays: number): string | null {
  return expiryDays > 0 ? addDays(earnedOn, expiryDays) : null;
}

/** How many free days a balance buys. */
export function daysFor(balance: number, perFreeDay: number): number {
  return perFreeDay > 0 ? Math.floor(Math.max(0, balance) / perFreeDay) : 0;
}

/** Locks the member's row, so two spends of the same points cannot both pass the balance check. */
export async function lockMemberPoints(tx: Prisma.TransactionClient, memberId: string): Promise<number> {
  const rows = await tx.$queryRaw<{ points_balance: number }[]>(
    Prisma.sql`SELECT "points_balance" FROM "members" WHERE "id" = CAST(${memberId} AS uuid) FOR UPDATE`,
  );
  return rows[0]?.points_balance ?? 0;
}

export interface EarnInput {
  memberId: string;
  branchId: string;
  kind: EarnKind;
  points: number;
  earnedOn: string;
  expiryDays: number;
  subscriptionId?: string | null;
  reason?: string | null;
  createdById?: string | null;
}

/** Adds points. A VISIT line is kept once a member and local day; returns false when that day already earned. */
export async function earnPoints(tx: Prisma.TransactionClient, input: EarnInput): Promise<boolean> {
  if (!Number.isInteger(input.points) || input.points <= 0) return false;
  const expiresOn = pointsExpireOn(input.earnedOn, input.expiryDays);
  const data = {
    memberId: input.memberId,
    branchId: input.branchId,
    kind: input.kind,
    points: input.points,
    remaining: input.points,
    earnedOn: toDbDate(input.earnedOn),
    expiresOn: expiresOn ? toDbDate(expiresOn) : null,
    subscriptionId: input.subscriptionId ?? null,
    reason: input.reason ?? null,
    createdById: input.createdById ?? null,
  };
  if (input.kind === 'VISIT') {
    const made = await tx.memberPointEntry.createMany({ data: [data], skipDuplicates: true });
    if (made.count !== 1) return false;
  } else {
    await tx.memberPointEntry.create({ data });
  }
  await tx.member.update({ where: { id: input.memberId }, data: { pointsBalance: { increment: input.points } } });
  return true;
}

export interface SpendInput {
  memberId: string;
  branchId: string;
  kind: SpendKind;
  /** How many points to take, a positive whole number no larger than the balance. */
  points: number;
  today: string;
  subscriptionId?: string | null;
  reason?: string | null;
  createdById?: string | null;
}

/**
 * Takes points, the ones that expire first first (points that never expire last), and writes one negative line.
 * The caller holds the member's lock (lockMemberPoints) and has checked the balance.
 */
export async function spendPoints(tx: Prisma.TransactionClient, input: SpendInput): Promise<void> {
  if (!Number.isInteger(input.points) || input.points <= 0) return;
  const open = await tx.memberPointEntry.findMany({
    where: { memberId: input.memberId, remaining: { gt: 0 } },
    orderBy: [{ expiresOn: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, remaining: true },
  });
  let left = input.points;
  for (const entry of open) {
    if (left === 0) break;
    const take = Math.min(left, entry.remaining);
    await tx.memberPointEntry.update({ where: { id: entry.id }, data: { remaining: { decrement: take } } });
    left -= take;
  }
  const taken = input.points - left;
  if (taken === 0) return;
  await tx.memberPointEntry.create({
    data: {
      memberId: input.memberId,
      branchId: input.branchId,
      kind: input.kind,
      points: -taken,
      earnedOn: toDbDate(input.today),
      subscriptionId: input.subscriptionId ?? null,
      reason: input.reason ?? null,
      createdById: input.createdById ?? null,
    },
  });
  await tx.member.update({ where: { id: input.memberId }, data: { pointsBalance: { decrement: taken } } });
}

/** Ends the member's points whose last day has passed (one EXPIRE line). The caller holds the member's lock. */
export async function expireMemberPoints(tx: Prisma.TransactionClient, memberId: string, branchId: string, today: string): Promise<number> {
  const due = await tx.memberPointEntry.findMany({
    where: { memberId, remaining: { gt: 0 }, expiresOn: { lte: toDbDate(today) } },
    select: { id: true, remaining: true },
  });
  const total = due.reduce((sum, entry) => sum + entry.remaining, 0);
  if (total === 0) return 0;
  await tx.memberPointEntry.updateMany({ where: { id: { in: due.map((entry) => entry.id) } }, data: { remaining: 0 } });
  await tx.memberPointEntry.create({
    data: { memberId, branchId, kind: 'EXPIRE', points: -total, earnedOn: toDbDate(today) },
  });
  await tx.member.update({ where: { id: memberId }, data: { pointsBalance: { decrement: total } } });
  return total;
}

/**
 * The inviter earns the invite points when the friend they brought buys a first paid subscription (the same moment as
 * the free-day reward of «دعوة صديق»). Once a friend: a second paid subscription of the friend earns nothing.
 */
export async function awardInvitePoints(
  tx: Prisma.TransactionClient,
  sale: { memberId: string; subscriptionId: string; price: Prisma.Decimal; createdById: string },
): Promise<{ inviterId: string; points: number } | null> {
  if (!sale.price.greaterThan(0)) return null;
  const settings = await readPointsSettings(tx);
  if (!settings.enabled || !settings.inviteEnabled || settings.perInvite <= 0) return null;
  const lead = await tx.lead.findFirst({
    where: { convertedMemberId: sale.memberId, referredByMemberId: { not: null } },
    select: { referredByMemberId: true },
  });
  if (!lead?.referredByMemberId || lead.referredByMemberId === sale.memberId) return null;
  const earlierPaid = await tx.subscription.count({
    where: { memberId: sale.memberId, id: { not: sale.subscriptionId }, status: { not: 'CANCELLED' }, price: { gt: 0 } },
  });
  if (earlierPaid > 0) return null;
  const inviterId = lead.referredByMemberId;
  await lockMemberPoints(tx, inviterId);
  const inviter = await tx.member.findUnique({ where: { id: inviterId }, select: { homeBranchId: true, homeBranch: { select: { timezone: true } } } });
  if (!inviter) return null;
  // The line names the friend, so a friend who cancels and buys again earns the inviter nothing more.
  const friend = `friend:${sale.memberId}`;
  const already = await tx.memberPointEntry.count({ where: { memberId: inviterId, kind: 'INVITE', reason: friend } });
  if (already > 0) return null;
  await earnPoints(tx, {
    memberId: inviterId, branchId: inviter.homeBranchId, kind: 'INVITE', points: settings.perInvite,
    earnedOn: todayIn(inviter.homeBranch.timezone), expiryDays: settings.expiryDays, subscriptionId: sale.subscriptionId,
    reason: friend, createdById: sale.createdById,
  });
  return { inviterId, points: settings.perInvite };
}

/** A cancelled sale gives back the points that were taken off its price (one RETURN line, kept from today). */
export async function returnDiscountPoints(
  tx: Prisma.TransactionClient,
  cancel: { memberId: string; branchId: string; subscriptionId: string; pointsUsed: number; today: string; createdById: string },
): Promise<number> {
  if (cancel.pointsUsed <= 0) return 0;
  await lockMemberPoints(tx, cancel.memberId);
  const settings = await readPointsSettings(tx);
  await earnPoints(tx, {
    memberId: cancel.memberId, branchId: cancel.branchId, kind: 'RETURN', points: cancel.pointsUsed, earnedOn: cancel.today,
    expiryDays: settings.expiryDays, subscriptionId: cancel.subscriptionId, createdById: cancel.createdById,
  });
  return cancel.pointsUsed;
}

/** A paid sale of a package with points earns them, when points are on. Not for a package change. */
export async function awardSalePoints(
  tx: Prisma.TransactionClient,
  sale: {
    memberId: string; branchId: string; subscriptionId: string; planPoints: number; price: Prisma.Decimal; today: string; createdById: string;
    /** Days left on the member's running or coming subscription when this one was sold; null for a first sale. */
    renewalDaysLeft: number | null;
  },
): Promise<number> {
  if (sale.planPoints <= 0 || !sale.price.greaterThan(0)) return 0;
  const settings = await readPointsSettings(tx);
  if (!settings.enabled || !saleEarns(settings, sale.renewalDaysLeft)) return 0;
  const earned = await earnPoints(tx, {
    memberId: sale.memberId, branchId: sale.branchId, kind: 'SALE', points: sale.planPoints, earnedOn: sale.today,
    expiryDays: settings.expiryDays, subscriptionId: sale.subscriptionId, createdById: sale.createdById,
  });
  return earned ? sale.planPoints : 0;
}

/** An allowed visit earns the visit points, once a local day, when points are on. */
export async function awardVisitPoints(
  tx: Prisma.TransactionClient,
  visit: { memberId: string; branchId: string; subscriptionId: string | null; today: string },
): Promise<number> {
  const settings = await readPointsSettings(tx);
  if (!settings.enabled || settings.perVisit <= 0) return 0;
  const earned = await earnPoints(tx, {
    memberId: visit.memberId, branchId: visit.branchId, kind: 'VISIT', points: settings.perVisit, earnedOn: visit.today,
    expiryDays: settings.expiryDays, subscriptionId: visit.subscriptionId,
  });
  return earned ? settings.perVisit : 0;
}

/**
 * A cancelled subscription gives back the points its sale earned that are not spent yet (whatever the switch says
 * now, so the balance never keeps points of a sale that no longer stands). Returns how many went back.
 */
export async function reverseSalePoints(
  tx: Prisma.TransactionClient,
  cancel: { memberId: string; branchId: string; subscriptionId: string; today: string; createdById: string },
): Promise<number> {
  await lockMemberPoints(tx, cancel.memberId);
  const open = await tx.memberPointEntry.findMany({
    where: { subscriptionId: cancel.subscriptionId, kind: 'SALE', remaining: { gt: 0 } },
    select: { id: true, remaining: true },
  });
  const total = open.reduce((sum, entry) => sum + entry.remaining, 0);
  if (total === 0) return 0;
  await tx.memberPointEntry.updateMany({ where: { id: { in: open.map((entry) => entry.id) } }, data: { remaining: 0 } });
  await tx.memberPointEntry.create({
    data: {
      memberId: cancel.memberId, branchId: cancel.branchId, kind: 'REVERSE', points: -total, earnedOn: toDbDate(cancel.today),
      subscriptionId: cancel.subscriptionId, createdById: cancel.createdById,
    },
  });
  await tx.member.update({ where: { id: cancel.memberId }, data: { pointsBalance: { decrement: total } } });
  return total;
}
