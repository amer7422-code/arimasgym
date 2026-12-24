import { Prisma } from '@prisma/client';
import { addDays, toDbDate } from '../common/dates';

// SUB-POINTS-01: Subscription settings → 12. Rewards and points (owner, 24 Dec: «ابنِها بالاقتراحات»). A paid sale
// earns the package's points and an allowed visit earns the visit points (once a local day). Points buy free days on
// the member's current subscription, last the settings' days from the day they are earned, and the unspent points of a
// sale go back when that subscription is cancelled. The balance never goes below 0. Everything is off until the owner
// turns it on, and every package starts at 0 points.

export interface PointsSettings {
  enabled: boolean;
  perVisit: number;
  perFreeDay: number;
  /** 0 = points never expire. */
  expiryDays: number;
}

export type EarnKind = 'SALE' | 'VISIT' | 'ADJUST';
export type SpendKind = 'REDEEM' | 'EXPIRE' | 'REVERSE' | 'ADJUST';

type Db = Pick<Prisma.TransactionClient, 'subscriptionSettings'>;

export async function readPointsSettings(db: Db): Promise<PointsSettings> {
  const s = await db.subscriptionSettings.findUnique({
    where: { id: 1 },
    select: { pointsEnabled: true, pointsPerVisit: true, pointsPerFreeDay: true, pointsExpiryDays: true },
  });
  return {
    enabled: s?.pointsEnabled ?? false,
    perVisit: s?.pointsPerVisit ?? 0,
    perFreeDay: s?.pointsPerFreeDay ?? 100,
    expiryDays: s?.pointsExpiryDays ?? 365,
  };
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

/** A paid sale of a package with points earns them, when points are on. Not for a package change. */
export async function awardSalePoints(
  tx: Prisma.TransactionClient,
  sale: { memberId: string; branchId: string; subscriptionId: string; planPoints: number; price: Prisma.Decimal; today: string; createdById: string },
): Promise<number> {
  if (sale.planPoints <= 0 || !sale.price.greaterThan(0)) return 0;
  const settings = await readPointsSettings(tx);
  if (!settings.enabled) return 0;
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
