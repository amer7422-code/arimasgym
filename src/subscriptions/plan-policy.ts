import type { Prisma } from '@prisma/client';

// SUB-PLANS-01: Subscription settings → 9. Package policy (the owner's reference "سياسة الباقات", Dec 24).
// overlapByType off keeps the old rule: no two subscriptions of a member overlap, whatever their packages. On, only
// subscriptions of the same package type may not overlap: a member may hold a gym subscription and a personal
// training one at once, and a new one of the same type starts the day after the current one of that type ends.

type Db = Pick<Prisma.TransactionClient, 'subscriptionSettings'>;

export interface PlanPolicy {
  overlapByType: boolean;
}

export async function readPlanPolicy(db: Db): Promise<PlanPolicy> {
  const s = await db.subscriptionSettings.findUnique({ where: { id: 1 }, select: { overlapByType: true } });
  return { overlapByType: s?.overlapByType ?? false };
}

// The other subscriptions a subscription of this package type must not overlap (and queues after).
export function sameTypeWhere(policy: PlanPolicy, typeId: string | null): Prisma.SubscriptionWhereInput {
  return policy.overlapByType ? { plan: { typeId } } : {};
}
