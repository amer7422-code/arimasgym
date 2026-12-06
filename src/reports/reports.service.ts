import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { scopedBranchIds, type StaffContext } from '../auth/staff-scope';
import { addDays, fromDbDate, isDateString, localMidnightUtc, todayIn, toDbDate } from '../common/dates';
import { fmt, ZERO } from '../common/money';
import { ACCOUNTS } from '../finance/ledger.service';
import { PrismaService } from '../prisma/prisma.service';


// Branch reports and the whole-gym report come from the same queries over the
// same tables, so the sum of the branch reports always equals the total.
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private async branches(staff: StaffContext, branchId?: string) {
    const ids = scopedBranchIds(staff, branchId);
    return this.prisma.branch.findMany({
      where: ids === 'all' ? {} : { id: { in: ids } },
      select: { id: true, code: true, name: true, currency: true, timezone: true },
      orderBy: { code: 'asc' },
    });
  }

  // from/to are inclusive calendar dates; timestamps are compared in UTC
  // with a margin and then the branch-local day is applied per branch.
  async summary(staff: StaffContext, from: string, to: string, branchId?: string) {
    if (!isDateString(from) || !isDateString(to) || from > to) throw new BadRequestException('from/to must be dates with from <= to');
    const branches = await this.branches(staff, branchId);
    const rows = [];
    for (const b of branches) {
      const offsetStart = localMidnightUtc(from, b.timezone);
      const offsetEnd = localMidnightUtc(addDays(to, 1), b.timezone);
      const range = { gte: offsetStart, lt: offsetEnd };

      const [revenue, collections, decisions, newMembers, newSubs] = await Promise.all([
        this.prisma.journalLine.aggregate({
          where: { accountCode: ACCOUNTS.MEMBERSHIP_REVENUE, entry: { branchId: b.id, postedAt: range } },
          _sum: { debit: true, credit: true },
        }),
        this.prisma.payment.groupBy({ by: ['kind', 'method'], where: { branchId: b.id, paidAt: range }, _sum: { amount: true } }),
        this.prisma.accessDecision.groupBy({ by: ['result'], where: { branchId: b.id, decidedAt: range }, _count: { _all: true } }),
        this.prisma.member.count({ where: { homeBranchId: b.id, createdAt: range } }),
        this.prisma.subscription.count({ where: { soldAtBranchId: b.id, createdAt: range } }),
      ]);
      const byMethod: Record<string, string> = {};
      let net = ZERO;
      for (const c of collections) {
        const amount = c._sum.amount ?? ZERO;
        const signed = c.kind === 'REFUND' ? amount.negated() : amount;
        byMethod[c.method] = fmt(new Prisma.Decimal(byMethod[c.method] ?? 0).plus(signed));
        net = net.plus(signed);
      }
      rows.push({
        branch: { id: b.id, code: b.code, name: b.name, currency: b.currency },
        revenue: fmt((revenue._sum.credit ?? ZERO).minus(revenue._sum.debit ?? ZERO)),
        collectionsNet: fmt(net),
        collectionsByMethod: byMethod,
        checkInsAllowed: decisions.find((d) => d.result === 'ALLOWED')?._count._all ?? 0,
        checkInsDenied: decisions.find((d) => d.result === 'DENIED')?._count._all ?? 0,
        newMembers,
        newSubscriptions: newSubs,
      });
    }
    const currencies = [...new Set(rows.map((r) => r.branch.currency))];
    const total =
      currencies.length === 1
        ? {
            currency: currencies[0],
            revenue: fmt(rows.reduce((s, r) => s.plus(r.revenue), ZERO)),
            collectionsNet: fmt(rows.reduce((s, r) => s.plus(r.collectionsNet), ZERO)),
            checkInsAllowed: rows.reduce((s, r) => s + r.checkInsAllowed, 0),
            checkInsDenied: rows.reduce((s, r) => s + r.checkInsDenied, 0),
            newMembers: rows.reduce((s, r) => s + r.newMembers, 0),
            newSubscriptions: rows.reduce((s, r) => s + r.newSubscriptions, 0),
          }
        : null; // totals across currencies are not added up
    return { from, to, branches: rows, total };
  }

  async expiring(staff: StaffContext, days: number, branchId?: string) {
    const branches = await this.branches(staff, branchId);
    const result = [];
    for (const b of branches) {
      const today = todayIn(b.timezone);
      const subs = await this.prisma.subscription.findMany({
        where: {
          member: { homeBranchId: b.id },
          status: { not: 'CANCELLED' },
          endDate: { gte: toDbDate(today), lte: toDbDate(addDays(today, days)) },
        },
        include: { member: { select: { id: true, memberNo: true, fullName: true, phone: true } }, plan: { select: { name: true } } },
        orderBy: { endDate: 'asc' },
      });
      for (const s of subs) {
        result.push({ branch: b.code, member: s.member, plan: s.plan.name, endDate: fromDbDate(s.endDate), remainingSessions: s.remainingSessions });
      }
    }
    return result;
  }

  // Members of the branches in scope whose receivable balance is above zero.
  async debtors(staff: StaffContext, branchId?: string) {
    const branches = await this.branches(staff, branchId);
    if (branches.length === 0) return [];
    const rows = await this.prisma.$queryRaw<{ member_id: string; currency: string; balance: Prisma.Decimal }[]>`
      SELECT l."member_id", e."currency", SUM(l."debit" - l."credit") AS balance
      FROM "journal_lines" l
      JOIN "journal_entries" e ON e."id" = l."entry_id"
      JOIN "members" m ON m."id" = l."member_id"
      WHERE l."account_code" = ${ACCOUNTS.RECEIVABLES}
        AND m."home_branch_id" IN (${Prisma.join(branches.map((b) => Prisma.sql`${b.id}::uuid`))})
        AND e."branch_id" IN (${Prisma.join(branches.map((b) => Prisma.sql`${b.id}::uuid`))})
      GROUP BY l."member_id", e."currency"
      HAVING SUM(l."debit" - l."credit") > 0
      ORDER BY balance DESC LIMIT 500`;
    const members = await this.prisma.member.findMany({
      where: { id: { in: rows.map((r) => r.member_id) } },
      select: { id: true, memberNo: true, fullName: true, phone: true, homeBranch: { select: { code: true } } },
    });
    const byId = new Map(members.map((m) => [m.id, m]));
    return rows.map((r) => ({ member: byId.get(r.member_id), currency: r.currency, balance: fmt(new Prisma.Decimal(r.balance)) }));
  }

  // Trial balance per branch: total debits and credits per account. Must net to zero.
  async trialBalance(staff: StaffContext, branchId?: string) {
    const branches = await this.branches(staff, branchId);
    const out: {
      branch: string;
      currency: string;
      lines: { account: string; debit: string; credit: string }[];
      totalDebit: string;
      totalCredit: string;
      balanced: boolean;
    }[] = [];
    for (const b of branches) {
      // Currency belongs to the journal entry, not the branch. Never aggregate
      // amounts across currencies, even when the branch has a single home currency.
      const sums = await this.prisma.$queryRaw<Array<{
        accountCode: string;
        currency: string;
        debit: Prisma.Decimal;
        credit: Prisma.Decimal;
      }>>`
        SELECT jl."account_code" AS "accountCode",
               je."currency" AS "currency",
               COALESCE(SUM(jl."debit"), 0)::numeric AS "debit",
               COALESCE(SUM(jl."credit"), 0)::numeric AS "credit"
        FROM "journal_lines" jl
        INNER JOIN "journal_entries" je ON je."id" = jl."entry_id"
        WHERE je."branch_id" = ${b.id}::uuid
        GROUP BY jl."account_code", je."currency"
        ORDER BY je."currency", jl."account_code"
      `;
      const currencies = [...new Set([b.currency, ...sums.map((row) => row.currency)])].sort();
      for (const currency of currencies) {
        const currencySums = sums.filter((row) => row.currency === currency);
        const lines = currencySums.map((row) => ({
          account: row.accountCode,
          debit: fmt(row.debit),
          credit: fmt(row.credit),
        }));
        const debit = currencySums.reduce((total, row) => total.plus(row.debit), ZERO);
        const credit = currencySums.reduce((total, row) => total.plus(row.credit), ZERO);
        out.push({
          branch: b.code,
          currency,
          lines,
          totalDebit: fmt(debit),
          totalCredit: fmt(credit),
          balanced: debit.equals(credit),
        });
      }
    }
    return out;
  }

}
