import type { Prisma } from '@prisma/client';

// SRV-01: when a subscription is sold, the services its package includes are copied onto it as balances, so later
// edits to the package never change what was sold (PKG-02 §4.4). Only active services are copied; an inactive one
// cannot be in a package anyway. Called by SubscriptionsService.sell inside the sale's transaction; this module owns
// the table it writes.
export async function copyServiceBalances(tx: Prisma.TransactionClient, planId: string, subscriptionId: string): Promise<number> {
  const inclusions = await tx.planServiceInclusion.findMany({
    where: { planId, service: { isActive: true } },
    select: { serviceId: true, quantity: true },
  });
  if (inclusions.length === 0) return 0;
  await tx.subscriptionServiceBalance.createMany({
    data: inclusions.map((i) => ({ subscriptionId, serviceId: i.serviceId, total: i.quantity, used: 0 })),
  });
  return inclusions.length;
}
