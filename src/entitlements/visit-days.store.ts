import type { Prisma } from '@prisma/client';
import { fromDbDate } from '../common/dates';
import { visitDaysUsage, type VisitDaysPeriod, type VisitDaysUsage } from './visit-days';

// PKG-DAYS-01: reads the attendance days used on subscriptions that carry a limit. The door, the member's file and the
// member app all read them here, so they cannot show different numbers.

type Db = Pick<Prisma.TransactionClient, '$queryRaw' | 'subscriptionSettings'>;

export interface VisitDaysRow {
  id: string;
  startDate: Date;
  endDate: Date;
  visitDaysLimit: number | null;
  visitDaysPeriod: string | null;
}

// Subscriptions without a limit are left out, and nothing is read when none has one. An entry counts on the day it was
// in the branch it happened at. A repeat scan (DUPLICATE_RECENT) names no subscription and is not counted.
export async function readVisitDays(db: Db, rows: readonly VisitDaysRow[], today: string): Promise<Map<string, VisitDaysUsage>> {
  const limited = rows.filter((row) => typeof row.visitDaysLimit === 'number' && typeof row.visitDaysPeriod === 'string');
  if (limited.length === 0) return new Map();
  const ids = limited.map((row) => row.id);
  const entries = await db.$queryRaw<{ subscription_id: string; day: string }[]>`
    SELECT d."subscription_id"::text AS "subscription_id",
           to_char(d."decided_at" AT TIME ZONE b."timezone", 'YYYY-MM-DD') AS "day"
      FROM "access_decisions" d
      JOIN "branches" b ON b."id" = d."branch_id"
     WHERE d."subscription_id" = ANY(${ids}::uuid[])
       AND d."result" = 'ALLOWED' AND d."reason" = 'OK'
     GROUP BY 1, 2`;
  const days = new Map<string, string[]>();
  for (const entry of entries) days.set(entry.subscription_id, [...(days.get(entry.subscription_id) ?? []), entry.day]);
  return new Map(limited.map((row) => [row.id, visitDaysUsage(
    { id: row.id, startDate: fromDbDate(row.startDate), endDate: fromDbDate(row.endDate), limit: row.visitDaysLimit!, period: row.visitDaysPeriod as VisitDaysPeriod },
    days.get(row.id) ?? [],
    today,
  )]));
}

// The same, while the package policy keeps the limit on (Subscription settings, 9. Package policy). Off, nobody is
// counted or stopped, and the limits stay stored for when it is turned on again.
export async function readActiveVisitDays(db: Db, rows: readonly VisitDaysRow[], today: string): Promise<Map<string, VisitDaysUsage>> {
  if (!rows.some((row) => typeof row.visitDaysLimit === 'number')) return new Map();
  const settings = await db.subscriptionSettings.findUnique({ where: { id: 1 }, select: { visitDaysEnabled: true } });
  return settings?.visitDaysEnabled === false ? new Map() : readVisitDays(db, rows, today);
}
