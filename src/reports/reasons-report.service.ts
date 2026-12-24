import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hasPermission, scopedBranchIds, type StaffContext } from '../auth/staff-scope';
import { addDays, isDateString, localMidnightUtc } from '../common/dates';
import { fmt, ZERO } from '../common/money';
import { ACCOUNTS } from '../finance/ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import type { FeeKind, FeeReportRow, ReasonKind, ReasonReportRow, ReasonsReportBranch, ReasonsReportResponse } from './reports.response';

/** The order the report lists its groups in. */
export const REASON_KINDS: readonly ReasonKind[] = ['DISCOUNT', 'REFUND', 'CANCEL', 'FREEZE', 'TRANSFER', 'CHANGE', 'POS_CANCEL', 'SELLER_CHANGE', 'RESCHEDULE'];
export const FEE_KINDS: readonly FeeKind[] = ['TRANSFER', 'CHANGE', 'CANCEL'];
const FEE_SOURCE: Record<string, FeeKind> = {
  SUBSCRIPTION_TRANSFER_FEE: 'TRANSFER',
  SUBSCRIPTION_CHANGE_FEE: 'CHANGE',
  SUBSCRIPTION_CANCEL_FEE: 'CANCEL',
};
/** A longer period than a year makes the report slow and is not what it is for. */
const MAX_DAYS = 366;

type RawRow = { reason: string | null; currency: string | null; count: number; amount: Prisma.Decimal | null };

/** An empty or spaces-only reason counts as no reason. */
export function cleanReason(reason: string | null | undefined): string | null {
  const text = reason?.trim();
  return text ? text : null;
}

/** Rows of one kind, with blank reasons joined to "no reason" and the biggest groups first. */
export function reasonRows(kind: ReasonKind, rows: RawRow[]): ReasonReportRow[] {
  const merged = new Map<string, ReasonReportRow & { sum: Prisma.Decimal | null }>();
  for (const row of rows) {
    const reason = cleanReason(row.reason);
    const key = `${reason ?? ''}\u0000${row.currency ?? ''}`;
    const current = merged.get(key) ?? { kind, reason, count: 0, currency: row.currency, amount: null, sum: row.amount === null ? null : ZERO };
    current.count += Number(row.count);
    if (row.amount !== null) current.sum = (current.sum ?? ZERO).plus(row.amount);
    merged.set(key, current);
  }
  return [...merged.values()]
    .map(({ sum, ...row }) => ({ ...row, amount: sum === null ? null : fmt(sum) }))
    .sort((a, b) => b.count - a.count || (a.reason ?? '\uffff').localeCompare(b.reason ?? '\uffff'));
}

/** Every branch's rows added up, by kind, reason and currency. */
export function addUp(branches: Array<{ reasons: ReasonReportRow[]; fees: FeeReportRow[] }>): { reasons: ReasonReportRow[]; fees: FeeReportRow[] } {
  const reasons = REASON_KINDS.flatMap((kind) => reasonRows(kind, branches.flatMap((b) => b.reasons.filter((r) => r.kind === kind)).map((r) => ({
    reason: r.reason, currency: r.currency, count: r.count, amount: r.amount === null ? null : new Prisma.Decimal(r.amount),
  }))));
  const fees = new Map<string, { kind: FeeKind; currency: string; count: number; sum: Prisma.Decimal }>();
  for (const fee of branches.flatMap((b) => b.fees)) {
    const key = `${fee.kind}\u0000${fee.currency}`;
    const current = fees.get(key) ?? { kind: fee.kind, currency: fee.currency, count: 0, sum: ZERO };
    current.count += fee.count;
    current.sum = current.sum.plus(fee.amount);
    fees.set(key, current);
  }
  return {
    reasons,
    fees: [...fees.values()]
      .sort((a, b) => FEE_KINDS.indexOf(a.kind) - FEE_KINDS.indexOf(b.kind) || a.currency.localeCompare(b.currency))
      .map(({ sum, ...fee }) => ({ ...fee, amount: fmt(sum) })),
  };
}

// SUB-REASONS-02: why money and subscriptions changed in a period, and the fees charged for it. It only reads.
@Injectable()
export class ReasonsReportService {
  constructor(private readonly prisma: PrismaService) {}

  async report(staff: StaffContext, from: string, to: string, branchId?: string): Promise<ReasonsReportResponse> {
    if (!isDateString(from) || !isDateString(to) || from > to) throw new BadRequestException('from/to must be dates with from <= to');
    if (addDays(from, MAX_DAYS) <= to) throw new BadRequestException(`The period can be at most ${MAX_DAYS} days`);
    const ids = scopedBranchIds(staff, branchId);
    const all = await this.prisma.branch.findMany({
      where: ids === 'all' ? {} : { id: { in: ids } },
      select: { id: true, code: true, name: true, currency: true, timezone: true },
      orderBy: { code: 'asc' },
    });
    const branches = all.filter((b) => hasPermission(staff, 'report.reasons.view', b.id));
    const rows: ReasonsReportBranch[] = [];
    for (const b of branches) {
      const start = localMidnightUtc(from, b.timezone);
      const end = localMidnightUtc(addDays(to, 1), b.timezone);
      rows.push({ branch: { id: b.id, code: b.code, name: b.name, currency: b.currency }, ...(await this.branchRows(b.id, start, end)) });
    }
    return { from, to, branches: rows, total: addUp(rows) };
  }

  private async branchRows(branchId: string, start: Date, end: Date): Promise<{ reasons: ReasonReportRow[]; fees: FeeReportRow[] }> {
    const [discount, refund, cancel, freeze, transfer, change, posCancel, sellerChange, reschedule, fees] = await Promise.all([
      // The staff discount of each sale. Sales made before the discount was kept use the list price less the price
      // and points, leaving out returning customers, package changes and imports (no invoice), whose lower price is
      // not a discount.
      this.prisma.$queryRaw<RawRow[]>`
        SELECT s."discount_reason" AS "reason", s."currency" AS "currency", COUNT(*)::int AS "count",
               COALESCE(SUM(COALESCE(s."discount_amount", s."list_price" - s."price" - s."points_discount")), 0)::numeric AS "amount"
        FROM "subscriptions" s
        WHERE s."sold_at_branch_id" = ${branchId}::uuid
          AND s."created_at" >= ${start} AND s."created_at" < ${end}
          AND (s."discount_amount" > 0
               OR (s."discount_amount" IS NULL AND NOT s."is_returning"
                   AND s."list_price" - s."price" - s."points_discount" > 0
                   AND NOT EXISTS (SELECT 1 FROM "subscription_changes" c WHERE c."to_subscription_id" = s."id")
                   AND EXISTS (SELECT 1 FROM "invoice_lines" il WHERE il."subscription_id" = s."id")))
        GROUP BY s."discount_reason", s."currency"
      `,
      // Money given back. A cancelled shop sale's refund is counted with the cancelled shop sales.
      this.prisma.$queryRaw<RawRow[]>`
        SELECT p."note" AS "reason", p."currency" AS "currency", COUNT(*)::int AS "count",
               COALESCE(SUM(p."amount"), 0)::numeric AS "amount"
        FROM "payments" p
        WHERE p."branch_id" = ${branchId}::uuid AND p."kind" = 'REFUND' AND p."pos_sale_id" IS NULL
          AND p."paid_at" >= ${start} AND p."paid_at" < ${end}
        GROUP BY p."note", p."currency"
      `,
      // Cancelled subscriptions, with the credit the member got back.
      this.prisma.$queryRaw<RawRow[]>`
        SELECT a."data"->>'reason' AS "reason", s."currency" AS "currency", COUNT(*)::int AS "count",
               COALESCE(SUM(COALESCE((a."data"->>'credit')::numeric, 0)), 0)::numeric AS "amount"
        FROM "audit_logs" a
        INNER JOIN "subscriptions" s ON s."id"::text = a."entity_id"
        WHERE a."action" = 'SUBSCRIPTION_CANCELLED' AND a."branch_id" = ${branchId}::uuid
          AND a."created_at" >= ${start} AND a."created_at" < ${end}
        GROUP BY a."data"->>'reason', s."currency"
      `,
      this.prisma.$queryRaw<RawRow[]>`
        SELECT f."reason" AS "reason", NULL::text AS "currency", COUNT(*)::int AS "count", NULL::numeric AS "amount"
        FROM "subscription_freezes" f
        INNER JOIN "subscriptions" s ON s."id" = f."subscription_id"
        WHERE s."sold_at_branch_id" = ${branchId}::uuid
          AND f."created_at" >= ${start} AND f."created_at" < ${end}
        GROUP BY f."reason"
      `,
      this.prisma.$queryRaw<RawRow[]>`
        SELECT t."reason" AS "reason", NULL::text AS "currency", COUNT(*)::int AS "count", NULL::numeric AS "amount"
        FROM "subscription_transfers" t
        WHERE t."branch_id" = ${branchId}::uuid AND t."created_at" >= ${start} AND t."created_at" < ${end}
        GROUP BY t."reason"
      `,
      this.prisma.$queryRaw<RawRow[]>`
        SELECT c."reason" AS "reason", NULL::text AS "currency", COUNT(*)::int AS "count", NULL::numeric AS "amount"
        FROM "subscription_changes" c
        WHERE c."branch_id" = ${branchId}::uuid AND c."created_at" >= ${start} AND c."created_at" < ${end}
        GROUP BY c."reason"
      `,
      this.prisma.$queryRaw<RawRow[]>`
        SELECT ps."cancel_reason" AS "reason", i."currency" AS "currency", COUNT(*)::int AS "count",
               COALESCE(SUM(i."total"), 0)::numeric AS "amount"
        FROM "pos_sales" ps
        INNER JOIN "invoices" i ON i."pos_sale_id" = ps."id"
        WHERE ps."branch_id" = ${branchId}::uuid AND ps."status" = 'CANCELLED'
          AND ps."cancelled_at" >= ${start} AND ps."cancelled_at" < ${end}
        GROUP BY ps."cancel_reason", i."currency"
      `,
      this.auditReasons(branchId, 'SUBSCRIPTION_SELLER_CHANGED', start, end),
      this.auditReasons(branchId, 'SUBSCRIPTION_INSTALMENTS_RESCHEDULED', start, end),
      // Fees as posted to the books, leaving out any entry that was reversed.
      this.prisma.$queryRaw<Array<{ sourceType: string; currency: string; count: number; amount: Prisma.Decimal }>>`
        SELECT je."source_type" AS "sourceType", je."currency" AS "currency", COUNT(DISTINCT je."id")::int AS "count",
               COALESCE(SUM(jl."credit" - jl."debit"), 0)::numeric AS "amount"
        FROM "journal_entries" je
        INNER JOIN "journal_lines" jl ON jl."entry_id" = je."id" AND jl."account_code" = ${ACCOUNTS.MEMBERSHIP_REVENUE}
        WHERE je."branch_id" = ${branchId}::uuid
          AND je."source_type" IN ('SUBSCRIPTION_TRANSFER_FEE', 'SUBSCRIPTION_CHANGE_FEE', 'SUBSCRIPTION_CANCEL_FEE')
          AND je."posted_at" >= ${start} AND je."posted_at" < ${end}
          AND NOT EXISTS (SELECT 1 FROM "journal_entries" r WHERE r."reversal_of_id" = je."id")
        GROUP BY je."source_type", je."currency"
      `,
    ]);
    const byKind: Record<ReasonKind, RawRow[]> = {
      DISCOUNT: discount, REFUND: refund, CANCEL: cancel, FREEZE: freeze, TRANSFER: transfer, CHANGE: change,
      POS_CANCEL: posCancel, SELLER_CHANGE: sellerChange, RESCHEDULE: reschedule,
    };
    return {
      reasons: REASON_KINDS.flatMap((kind) => reasonRows(kind, byKind[kind])),
      fees: fees
        .filter((row) => FEE_SOURCE[row.sourceType])
        .map((row) => ({ kind: FEE_SOURCE[row.sourceType]!, currency: row.currency, count: Number(row.count), amount: fmt(row.amount) }))
        .sort((a, b) => FEE_KINDS.indexOf(a.kind) - FEE_KINDS.indexOf(b.kind) || a.currency.localeCompare(b.currency)),
    };
  }

  private auditReasons(branchId: string, action: string, start: Date, end: Date) {
    return this.prisma.$queryRaw<RawRow[]>`
      SELECT a."data"->>'reason' AS "reason", NULL::text AS "currency", COUNT(*)::int AS "count", NULL::numeric AS "amount"
      FROM "audit_logs" a
      WHERE a."action" = ${action} AND a."branch_id" = ${branchId}::uuid
        AND a."created_at" >= ${start} AND a."created_at" < ${end}
      GROUP BY a."data"->>'reason'
    `;
  }
}
