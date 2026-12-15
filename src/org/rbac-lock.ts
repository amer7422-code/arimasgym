import type { Prisma } from '@prisma/client';

// SEC-RBAC-01 §6.6: one transaction-level advisory lock for every role-permission edit, custom-role change and
// staff action, taken before anything is read. These are rare admin actions, so one lock is enough.
export const RBAC_LOCK_NAME = 'sec-rbac-01';
export const RBAC_TRANSACTION_TIMEOUT_MS = 15_000;

export async function lockRbac(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${RBAC_LOCK_NAME}, 0))) AS "rbac_lock"`;
}
