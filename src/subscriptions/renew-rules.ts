import { Prisma } from '@prisma/client';
import { daysBetween, fromDbDate } from '../common/dates';
import type { PrismaService } from '../prisma/prisma.service';

// SUB-RENEW-01: Subscription settings → 6. Renewals and returning customers (owner approved on 2026-12-24). Every rule
// starts off, so selling behaves as before this section: no sale is marked as a renewal, there is no returning-customer
// price, and the dashboard shows no renewals card. The renewal list keeps its 7 days.

type Db = Prisma.TransactionClient | PrismaService;

export interface RenewSettings {
  // A sale to a member who had a subscription of the same package type is marked as a renewal.
  autoTag: boolean;
  // A member whose last subscription ended at least this many days ago counts as returning; 0 = off.
  returningDays: number;
  // The dashboard card with the subscriptions due for renewal.
  dashboardCard: boolean;
  // Days ahead the renewal list (and the dashboard card) looks.
  windowDays: number;
}

export async function readRenewSettings(db: Db): Promise<RenewSettings> {
  const s = await db.subscriptionSettings.findUnique({
    where: { id: 1 },
    select: { renewAutoTag: true, returningDays: true, renewDashboardCard: true, expiringWindowDays: true },
  });
  return {
    autoTag: s?.renewAutoTag ?? false,
    returningDays: s?.returningDays ?? 0,
    dashboardCard: s?.renewDashboardCard ?? false,
    windowDays: s?.expiringWindowDays ?? 7,
  };
}

/** Whether a count of renewals says anything: the club marks them now, or marked one of these sales then. Without this
 *  a page shows "renewals: 0" for a trainer whose members did renew. */
export async function renewalsMarked(db: Db, sales: readonly { isRenewal: boolean }[]): Promise<boolean> {
  return sales.some((sale) => sale.isRenewal) || (await readRenewSettings(db)).autoTag;
}

// A subscription the member held before this sale. Cancelled ones are left out by the caller.
export interface PastSubscription {
  planId: string;
  typeId: string | null;
  endDate: string;
}

// The sale renews when the member had a subscription of the same package type, or of the same package when it has no type.
export function isRenewalSale(settings: Pick<RenewSettings, 'autoTag'>, plan: { id: string; typeId: string | null }, past: PastSubscription[]): boolean {
  if (!settings.autoTag) return false;
  return past.some((p) => (plan.typeId ? p.typeId === plan.typeId : p.planId === plan.id));
}

// Days since the member's last subscription ended; null when they never had one or one still runs today.
export function daysSinceLastEnd(past: PastSubscription[], today: string): number | null {
  if (past.length === 0) return null;
  const lastEnd = past.reduce((latest, p) => (p.endDate > latest ? p.endDate : latest), past[0].endDate);
  if (lastEnd >= today) return null;
  return daysBetween(lastEnd, today);
}

export function isReturningMember(settings: Pick<RenewSettings, 'returningDays'>, past: PastSubscription[], today: string): boolean {
  if (settings.returningDays <= 0) return false;
  const days = daysSinceLastEnd(past, today);
  return days !== null && days >= settings.returningDays;
}

// The package's returning-customer price when it is set, in the sale's currency and below the list price.
export function returningPriceFor(
  plan: { returningPrice: Prisma.Decimal | null; currency: string },
  list: { price: Prisma.Decimal; currency: string },
): Prisma.Decimal | null {
  if (plan.returningPrice === null || plan.currency !== list.currency) return null;
  return plan.returningPrice.lessThan(list.price) ? plan.returningPrice : null;
}

// The member's earlier subscriptions that count for renewals and returning, cancelled ones left out.
export async function pastSubscriptions(db: Db, memberId: string): Promise<PastSubscription[]> {
  const rows = await db.subscription.findMany({
    where: { memberId, status: { not: 'CANCELLED' } },
    select: { planId: true, endDate: true, plan: { select: { typeId: true } } },
  });
  return rows.map((r) => ({ planId: r.planId, typeId: r.plan.typeId, endDate: fromDbDate(r.endDate) }));
}
