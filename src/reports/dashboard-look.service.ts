import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  assertBranch,
  hasPermission,
  type StaffContext,
} from '../auth/staff-scope';
import { addDays, localMidnightUtc, toDbDate, todayIn } from '../common/dates';
import { PrismaService } from '../prisma/prisma.service';
import { readRenewSettings } from '../subscriptions/renew-rules';
import {
  buildRevenueGlance,
  glancePeriods,
  type GlanceRow,
} from './dashboard-look.rules';
import type {
  DashboardCardsResponse,
  RevenueGlanceResponse,
} from './reports.response';

// DASH-LOOK-01: read-only figures for the dashboard's revenue card and stat cards. Nothing is written or stored.
@Injectable()
export class DashboardLookService {
  constructor(private readonly prisma: PrismaService) {}

  private async branch(staff: StaffContext, branchId: string) {
    assertBranch(staff, branchId);
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, currency: true, timezone: true },
    });
    if (!branch) throw new NotFoundException('Branch not found');
    return branch;
  }

  // The same posted ledger lines as the monthly report, by the branch's local day, from last month's start to today.
  async revenueGlance(
    staff: StaffContext,
    branchId: string,
  ): Promise<RevenueGlanceResponse> {
    const branch = await this.branch(staff, branchId);
    const today = todayIn(branch.timezone);
    const { previousStart } = glancePeriods(today);
    const rows = await this.prisma.$queryRaw<GlanceRow[]>`
      SELECT to_char(je."posted_at" AT TIME ZONE ${branch.timezone}::text, 'YYYY-MM-DD') AS "day",
             je."currency" AS "currency",
             la."type"::text AS "type",
             COALESCE(SUM(CASE WHEN la."type" = 'REVENUE' THEN jl."credit" - jl."debit"
                               ELSE jl."debit" - jl."credit" END), 0)::numeric AS "amount"
      FROM "journal_lines" jl
      INNER JOIN "journal_entries" je ON je."id" = jl."entry_id"
      INNER JOIN "ledger_accounts" la ON la."code" = jl."account_code"
      WHERE je."branch_id" = ${branch.id}::uuid
        AND je."posted_at" >= ${localMidnightUtc(previousStart, branch.timezone)}
        AND je."posted_at" < ${localMidnightUtc(addDays(today, 1), branch.timezone)}
        AND la."type" IN ('REVENUE', 'EXPENSE')
      GROUP BY 1, 2, 3
      ORDER BY 1, 2, 3
    `;
    return buildRevenueGlance(branch, today, rows);
  }

  // Each group of numbers needs the permission of the screen its card opens; without it the group is null.
  async cards(
    staff: StaffContext,
    branchId: string,
  ): Promise<DashboardCardsResponse> {
    const branch = await this.branch(staff, branchId);
    const today = todayIn(branch.timezone);
    const { monthStart, previousStart, previousEnd } = glancePeriods(today);
    const at = (date: string) => localMidnightUtc(date, branch.timezone);
    const thisMonth = { gte: at(monthStart), lt: at(addDays(today, 1)) };
    const lastMonth = {
      gte: at(previousStart),
      lt: at(addDays(previousEnd, 1)),
    };
    const may = {
      members: hasPermission(staff, 'member.read', branch.id),
      plans: hasPermission(staff, 'plan.manage', branch.id),
      leads: hasPermission(staff, 'lead.manage', branch.id),
      team: hasPermission(staff, 'staff.read', branch.id),
    };

    const [memberFigures, plans, leads, team] = await Promise.all([
      may.members
        ? this.memberFigures(branch.id, today, monthStart, thisMonth, lastMonth)
        : null,
      may.plans
        ? this.prisma.plan
            .count({
              where: {
                isActive: true,
                archivedAt: null,
                OR: [{ branchId: null }, { branchId: branch.id }],
              },
            })
            .then((active) => ({ active }))
        : null,
      may.leads ? this.leadFigures(branch.id, thisMonth.lt) : null,
      may.team ? this.teamFigures(branch.id) : null,
    ]);
    return {
      branchId: branch.id,
      members: memberFigures?.members ?? null,
      subscriptions: memberFigures?.subscriptions ?? null,
      ended: memberFigures?.ended ?? null,
      frozen: memberFigures?.frozen ?? null,
      plans,
      leads,
      team,
    };
  }

  // The states match the subscription register (registerStats), so a card and the page it opens show the same number.
  private async memberFigures(
    branchId: string,
    today: string,
    monthStart: string,
    thisMonth: Prisma.DateTimeFilter,
    lastMonth: Prisma.DateTimeFilter,
  ) {
    const members = (where: Prisma.MemberWhereInput) =>
      this.prisma.member.count({ where: { homeBranchId: branchId, ...where } });
    const subs = (where: Prisma.SubscriptionWhereInput) =>
      this.prisma.subscription.count({
        where: { member: { homeBranchId: branchId }, ...where },
      });
    const now = toDbDate(today);
    const { windowDays } = await readRenewSettings(this.prisma);
    const running: Prisma.SubscriptionWhereInput = {
      status: 'ACTIVE',
      startDate: { lte: now },
    };
    const [
      active,
      inactive,
      newThis,
      newLast,
      subsActive,
      soldThis,
      soldLast,
      endingSoon,
      ended,
      endedThis,
      frozen,
    ] = await Promise.all([
      members({ status: 'ACTIVE' }),
      members({ status: { not: 'ACTIVE' } }),
      members({ createdAt: thisMonth }),
      members({ createdAt: lastMonth }),
      subs({ ...running, endDate: { gte: now } }),
      subs({ status: { not: 'CANCELLED' }, createdAt: thisMonth }),
      subs({ status: { not: 'CANCELLED' }, createdAt: lastMonth }),
      subs({
        ...running,
        endDate: { gte: now, lte: toDbDate(addDays(today, windowDays)) },
      }),
      subs({ status: { not: 'CANCELLED' }, endDate: { lt: now } }),
      subs({
        status: { not: 'CANCELLED' },
        endDate: { gte: toDbDate(monthStart), lt: now },
      }),
      subs({ status: 'FROZEN', endDate: { gte: now } }),
    ]);
    return {
      members: {
        active,
        inactive,
        newThisMonth: newThis,
        newLastMonth: newLast,
      },
      subscriptions: {
        active: subsActive,
        soldThisMonth: soldThis,
        soldLastMonth: soldLast,
        endingSoon,
        endingSoonDays: windowDays,
      },
      ended: { total: ended, thisMonth: endedThis },
      frozen: { total: frozen },
    };
  }

  private async leadFigures(branchId: string, endOfToday: Date) {
    const open: Prisma.LeadWhereInput = {
      branchId,
      status: { in: ['NEW', 'CONTACTED', 'TRIAL'] },
    };
    const [total, followUpsDue] = await Promise.all([
      this.prisma.lead.count({ where: open }),
      this.prisma.lead.count({
        where: { ...open, nextFollowUpAt: { lt: endOfToday } },
      }),
    ]);
    return { open: total, followUpsDue };
  }

  // People, not assignments: someone with two roles counts once. Kiosk accounts are devices, so they are left out.
  private async teamFigures(branchId: string) {
    const here = { OR: [{ branchId }, { branchId: null }] };
    const people = (where: Prisma.StaffAssignmentWhereInput) =>
      this.prisma.user.count({
        where: {
          status: 'ACTIVE',
          staffAssignments: { some: { ...here, ...where } },
        },
      });
    const [staff, trainers] = await Promise.all([
      people({ role: { not: 'KIOSK' } }),
      people({ role: 'TRAINER' }),
    ]);
    return { staff, trainers };
  }
}
