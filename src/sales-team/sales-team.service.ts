import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  assertBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { addDays, localMidnightUtc, toDbDate, todayIn } from "../common/dates";
import { fmt } from "../common/money";
import type { Permission } from "../common/permissions";
import { FollowUpReportsService } from "../follow-up/follow-up-reports.service";
import { NOT_REACHED } from "../follow-up/follow-up.rules";
import { averageOf } from "../hr/reviews/reviews.rules";
import { StaffAttendanceService } from "../hr/staff-attendance.service";
import { summarizeAttendance } from "../hr/staff-screens.service";
import { PrismaService } from "../prisma/prisma.service";
import { branchSales } from "../reports/seller-sales";
import { loadScreenLayout } from "../screen-layouts/screen-layouts";
import { sellersAt } from "../targets/sellers";
import {
  daysLeftIn,
  monthSpan,
  progressOf,
  soldOf,
  type TargetCounts,
} from "../targets/targets.rules";
import { OPEN_STATUSES } from "../team-tasks/tasks.rules";
import type { SalesCardQueryDto, SalesTeamQueryDto } from "./sales-team.dto";
import type {
  SalesCardResponse,
  SalesTeamResponse,
  SalesTeamRow,
  SalesTeamSees,
} from "./sales-team.response";
import { placesBy } from "./sales-team.rules";

// SALES-TEAM-01: how each seller's month goes, in one place: the target, the calls, the leads, the tasks and the review.
// Nothing of it is stored here. Each figure is counted from the rows of the feature that owns it, by that feature's own
// rules, so this page never says another number than that feature's page. Where somebody is, or what device they use, is
// neither read nor kept.
//
// Who may: sales.team.read reads everybody's, and target.own reads one's own. A figure of somebody else shows only to
// whoever may open the page it comes from. How far a target is shows in percent to whoever reads the team; the amounts
// need target.read.

type Branch = { id: string; name: string; timezone: string };
/** One month of the branch, with its first moment and the first one after it by the branch's own clock. */
type Month = {
  month: string;
  today: string;
  from: string;
  to: string;
  start: Date;
  end: Date;
};

const READERS: Record<keyof SalesTeamSees, readonly Permission[]> = {
  sales: ["target.read", "target.manage"],
  contacts: ["followup.log.view"],
  onTime: ["followup.report.view"],
  leads: ["lead.manage"],
  tasks: ["task.read", "task.manage"],
  review: ["hr.reviews.read", "hr.reviews.write"],
  attendance: ["hr.attendance.read"],
};

@Injectable()
export class SalesTeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly followUps: FollowUpReportsService,
    private readonly attendance: StaffAttendanceService,
  ) {}

  /** Everybody's month for a manager, and one's own for a seller. */
  async team(
    actor: StaffContext,
    q: SalesTeamQueryDto,
    now = new Date(),
  ): Promise<SalesTeamResponse> {
    const { branch, period, team } = await this.open(actor, q, now);
    const rows = await this.rows(actor, branch, period, now);
    const sees = seesOf(actor, branch.id);
    const mine = rows.find((row) => row.person.id === actor.userId);
    return {
      branchId: branch.id,
      branchName: branch.name,
      month: period.month,
      today: period.today,
      daysLeft: daysLeftIn(period.month, period.today),
      rows: team ? rows.map((row) => shown(row, sees)).sort(byTarget) : [],
      mine: mine ? shown(mine, ownSees(actor, branch.id)) : null,
      ranking: (await this.ranks(actor, branch.id, team))
        ? rankingOf(rows).map(({ rank, row }) => ({
            rank,
            person: row.person,
            percent: row.target?.percent ?? 0,
            reached: row.target?.status === "REACHED",
          }))
        : [],
      sees,
      can: {
        team,
        handover: hasPermission(actor, "sales.team.handover", branch.id),
      },
    };
  }

  /** One seller's month on one card, with their attendance. */
  async card(
    actor: StaffContext,
    q: SalesCardQueryDto,
    now = new Date(),
  ): Promise<SalesCardResponse> {
    const { branch, period, team } = await this.open(actor, q, now);
    const userId = q.userId ?? actor.userId;
    const own = userId === actor.userId;
    if (!own && !team)
      throw new ForbiddenException("You can see your own card only");
    const sees = own ? ownSees(actor, branch.id) : seesOf(actor, branch.id);
    const [rows, ranks, attendance] = await Promise.all([
      this.rows(actor, branch, period, now),
      this.ranks(actor, branch.id, team),
      sees.attendance ? this.attended(branch.id, userId, period, now) : null,
    ]);
    const row = rows.find((one) => one.person.id === userId);
    if (!row)
      throw new NotFoundException("This person does not sell at this branch");
    const places = ranks ? rankingOf(rows) : [];
    const place = places.find((one) => one.row === row);
    return {
      branchId: branch.id,
      month: period.month,
      today: period.today,
      daysLeft: daysLeftIn(period.month, period.today),
      own,
      row: shown(row, sees),
      place: place ? { rank: place.rank, of: places.length } : null,
      attendance,
      sees,
    };
  }

  // ---------- Who and when ----------

  private async open(
    actor: StaffContext,
    q: SalesTeamQueryDto,
    now: Date,
  ): Promise<{ branch: Branch; period: Month; team: boolean }> {
    assertBranch(actor, q.branchId);
    const team = hasPermission(actor, "sales.team.read", q.branchId);
    if (
      !team &&
      !hasPermission(actor, "target.own", q.branchId) &&
      !hasPermission(actor, "sales.team.handover", q.branchId)
    )
      throw new ForbiddenException("You cannot open the sales team");
    const branch = await this.prisma.branch.findUniqueOrThrow({
      where: { id: q.branchId },
      select: { id: true, name: true, timezone: true },
    });
    const today = todayIn(branch.timezone, now);
    const month = q.month ?? today.slice(0, 7);
    if (month > today.slice(0, 7))
      throw new BadRequestException("This month has not started yet");
    const { from, to } = monthSpan(month);
    return {
      branch,
      team,
      period: {
        month,
        today,
        from,
        to,
        start: localMidnightUtc(from, branch.timezone),
        end: localMidnightUtc(addDays(to, 1), branch.timezone),
      },
    };
  }

  /** Sellers see where each of them stands only once the settings show it to them. */
  private async ranks(
    actor: StaffContext,
    branchId: string,
    team: boolean,
  ): Promise<boolean> {
    if (team) return true;
    // Handing customers over alone does not make somebody a seller.
    if (!hasPermission(actor, "target.own", branchId)) return false;
    const { columns } = await loadScreenLayout(this.prisma, "salesTeam");
    return columns.rankingForSellers === "SHOWN";
  }

  // ---------- The figures ----------

  /** Everybody who can sell here, and whoever has a target or a sale in the month, with every figure. */
  private async rows(
    actor: StaffContext,
    branch: Branch,
    period: Month,
    now: Date,
  ): Promise<SalesTeamRow[]> {
    const { month, today, from, to } = period;
    const [sellers, targets, sales, contacts, onTime, leads, tasks, reviews] =
      await Promise.all([
        sellersAt(this.prisma, branch.id),
        this.prisma.salesTarget.findMany({
          where: {
            branchId: branch.id,
            sellerId: { not: null },
            month: toDbDate(from),
          },
          include: { seller: { select: { fullName: true, phone: true } } },
        }),
        branchSales(this.prisma, branch.id, from, to),
        this.contacts(branch.id, period),
        this.onTime(actor, branch.id, period, now),
        this.leads(branch.id, period),
        this.tasks(branch.id, period),
        this.reviews(branch.id, from),
      ]);
    const people = new Map<string, { name: string | null; sells: boolean }>(
      sellers.map(({ id, name }) => [id, { name, sells: true }]),
    );
    const add = (id: string | null, name: string | null | undefined) => {
      if (id && !people.has(id))
        people.set(id, { name: name ?? null, sells: false });
    };
    for (const one of targets)
      add(one.sellerId, one.seller?.fullName ?? one.seller?.phone);
    for (const one of sales) add(one.sellerId, one.sellerName);

    return [...people].map(([id, { name, sells }]): SalesTeamRow => {
      const target = targets.find((one) => one.sellerId === id);
      const currency =
        target?.currency ?? sales.find((one) => one.sellerId === id)?.currency;
      const sold = currency
        ? soldOf(
            sales,
            month,
            currency,
            (target?.counts ?? "ALL") as TargetCounts,
            id,
          ).counted
        : null;
      const progress =
        target && sold ? progressOf(target.amount, sold, month, today) : null;
      return {
        person: { id, name },
        sells,
        target: progress
          ? { status: progress.status, percent: progress.percent }
          : null,
        sales:
          sold && currency
            ? {
                sold: fmt(sold),
                target: target ? fmt(target.amount) : null,
                currency,
              }
            : null,
        contacts: contacts.get(id) ?? { total: 0, reached: 0 },
        onTime: onTime.get(id) ?? { percent: null, late: 0, missed: 0 },
        leads: {
          open: leads.open.get(id) ?? 0,
          converted: leads.converted.get(id) ?? 0,
        },
        tasks: {
          done: tasks.done.get(id) ?? 0,
          overdue: tasks.overdue.get(id) ?? 0,
        },
        review: reviews.get(id) ?? null,
      };
    });
  }

  /** The same contacts as the contact log: with leads by who wrote them, with members by who made them. */
  private async contacts(
    branchId: string,
    { start, end }: Month,
  ): Promise<Map<string, { total: number; reached: number }>> {
    const rows = await this.prisma.$queryRaw<
      { userId: string; total: number; reached: number }[]
    >`
      SELECT c."user_id"::text AS "userId", COUNT(*)::int AS "total",
             (COUNT(*) FILTER (WHERE c."result" IS NOT NULL AND c."result" NOT IN (${Prisma.join([...NOT_REACHED])})))::int AS "reached"
        FROM (
          SELECT f."created_by_id" AS "user_id", f."result"
            FROM "lead_follow_ups" f JOIN "leads" l ON l."id" = f."lead_id"
           WHERE l."branch_id" = ${branchId}::uuid AND f."created_at" >= ${start} AND f."created_at" < ${end}
          UNION ALL
          SELECT f."done_by_id", f."result"
            FROM "member_follow_ups" f
           WHERE f."branch_id" = ${branchId}::uuid AND f."status" = 'DONE' AND f."done_at" >= ${start} AND f."done_at" < ${end}
        ) c
       WHERE c."user_id" IS NOT NULL
       GROUP BY c."user_id"`;
    return new Map(
      rows.map(({ userId, total, reached }) => [userId, { total, reached }]),
    );
  }

  /** From the on-time report, which gives somebody without followup.report.view their own row only. */
  private async onTime(
    actor: StaffContext,
    branchId: string,
    { from, to }: Month,
    now: Date,
  ): Promise<Map<string, NonNullable<SalesTeamRow["onTime"]>>> {
    const opens = (
      ["followup.report.view", "lead.manage", "member.followup.manage"] as const
    ).some((code) => hasPermission(actor, code, branchId));
    if (!opens) return new Map();
    const report = await this.followUps.onTime(
      actor,
      { branchId, from, to },
      now,
    );
    return new Map(
      report.rows.flatMap<
        [string, NonNullable<SalesTeamRow["onTime"]>]
      >(({ staff, percent, leads, members }) =>
        staff
          ? [
              [
                staff.id,
                {
                  percent,
                  late: leads.late + members.late,
                  missed: leads.missed + members.missed,
                },
              ],
            ]
          : [],
      ),
    );
  }

  private async leads(
    branchId: string,
    { start, end }: Month,
  ): Promise<Record<"open" | "converted", Map<string, number>>> {
    const given = { branchId, assignedToId: { not: null } };
    const [open, converted] = await Promise.all([
      this.prisma.lead.groupBy({
        by: ["assignedToId"],
        where: { ...given, status: { in: ["NEW", "CONTACTED", "TRIAL"] } },
        _count: { _all: true },
      }),
      this.prisma.lead.groupBy({
        by: ["assignedToId"],
        where: { ...given, convertedAt: { gte: start, lt: end } },
        _count: { _all: true },
      }),
    ]);
    return { open: countsOf(open), converted: countsOf(converted) };
  }

  /** Counted as a review counts them: finished in the month, and open past a day of it. */
  private async tasks(
    branchId: string,
    { start, end, from, to, today }: Month,
  ): Promise<Record<"done" | "overdue", Map<string, number>>> {
    const given = { branchId, assignedToId: { not: null } };
    const [done, overdue] = await Promise.all([
      this.prisma.staffTask.groupBy({
        by: ["assignedToId"],
        where: { ...given, status: "DONE", closedAt: { gte: start, lt: end } },
        _count: { _all: true },
      }),
      this.prisma.staffTask.groupBy({
        by: ["assignedToId"],
        where: {
          ...given,
          status: { in: OPEN_STATUSES },
          dueOn: {
            gte: toDbDate(from),
            lte: toDbDate(to),
            lt: toDbDate(today),
          },
        },
        _count: { _all: true },
      }),
    ]);
    return { done: countsOf(done), overdue: countsOf(overdue) };
  }

  private async reviews(
    branchId: string,
    from: string,
  ): Promise<Map<string, number | null>> {
    const rows = await this.prisma.staffReview.findMany({
      where: { branchId, month: toDbDate(from), status: "SHARED" },
      select: {
        employeeProfile: { select: { userId: true } },
        scores: { select: { score: true } },
      },
    });
    return new Map(
      rows.flatMap<[string, number | null]>(({ employeeProfile, scores }) =>
        employeeProfile.userId
          ? [
              [
                employeeProfile.userId,
                averageOf(scores.map((one) => one.score)),
              ],
            ]
          : [],
      ),
    );
  }

  private async attended(
    branchId: string,
    userId: string,
    { from, to, today }: Month,
    now: Date,
  ): Promise<SalesCardResponse["attendance"]> {
    const profile = await this.prisma.employeeProfile.findFirst({
      where: { userId },
      select: { id: true },
    });
    if (!profile) return null;
    const days = await this.attendance.rowsFor(
      profile.id,
      from,
      to < today ? to : today,
      [branchId],
      now,
    );
    const s = summarizeAttendance(days);
    return s.days === 0
      ? null
      : {
          days: s.days,
          present: s.present,
          absent: s.absent,
          onLeave: s.onLeave,
          lateDays: s.lateDays,
          lateMinutes: s.lateMinutes,
        };
  }
}

const countsOf = (
  rows: readonly { assignedToId: string | null; _count: { _all: number } }[],
): Map<string, number> =>
  new Map(
    rows.flatMap<[string, number]>((row) =>
      row.assignedToId ? [[row.assignedToId, row._count._all]] : [],
    ),
  );

const may = (
  actor: StaffContext,
  branchId: string,
  figure: keyof SalesTeamSees,
): boolean => {
  const holds = (codes: readonly Permission[]) =>
    codes.some((code) => hasPermission(actor, code, branchId));
  // The contact log opens only to whoever works with leads or with members.
  return (
    holds(READERS[figure]) &&
    (figure !== "contacts" || holds(["lead.manage", "member.followup.manage"]))
  );
};

const seesOf = (actor: StaffContext, branchId: string): SalesTeamSees => ({
  sales: may(actor, branchId, "sales"),
  contacts: may(actor, branchId, "contacts"),
  onTime: may(actor, branchId, "onTime"),
  leads: may(actor, branchId, "leads"),
  tasks: may(actor, branchId, "tasks"),
  review: may(actor, branchId, "review"),
  attendance: may(actor, branchId, "attendance"),
});

/** Everybody sees all of their own, and their review where they may open it. */
const ownSees = (actor: StaffContext, branchId: string): SalesTeamSees => ({
  sales: true,
  contacts: true,
  onTime: true,
  leads: true,
  tasks: true,
  review:
    hasPermission(actor, "hr.reviews.own", branchId) ||
    may(actor, branchId, "review"),
  attendance: true,
});

const shown = (row: SalesTeamRow, sees: SalesTeamSees): SalesTeamRow => ({
  person: row.person,
  sells: row.sells,
  target: row.target,
  sales: sees.sales ? row.sales : null,
  contacts: sees.contacts ? row.contacts : null,
  onTime: sees.onTime ? row.onTime : null,
  leads: sees.leads ? row.leads : null,
  tasks: sees.tasks ? row.tasks : null,
  review: sees.review ? row.review : null,
});

const rankingOf = (rows: readonly SalesTeamRow[]) =>
  placesBy(
    rows.filter((row) => row.target !== null),
    (row) => ({
      percent: row.target?.percent ?? 0,
      name: row.person.name ?? "",
    }),
  );

/** Whoever has a target first, the nearest to it at the top; then the rest by name. */
const byTarget = (a: SalesTeamRow, b: SalesTeamRow): number =>
  (b.target?.percent ?? -1) - (a.target?.percent ?? -1) ||
  (a.person.name ?? "").localeCompare(b.person.name ?? "", "ar");
