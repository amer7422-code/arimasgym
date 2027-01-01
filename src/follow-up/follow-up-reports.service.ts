import { BadRequestException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { branchStaff } from "../auth/branch-staff";
import {
  assertBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import {
  addDays,
  isDateString,
  localMidnightUtc,
  todayIn,
} from "../common/dates";
import { pageWindow } from "../common/pagination";
import { PrismaService } from "../prisma/prisma.service";
import { assertWorksOnFollowUps } from "./follow-up-setup.service";
import type { ContactLogQueryDto, FollowUpPeriodDto } from "./follow-up.dto";
import type {
  ContactLogResponse,
  ContactLogRow,
  FollowUpPerson,
  OnTimeResponse,
  OnTimeRow,
  StageFunnelResponse,
} from "./follow-up.response";
import {
  addTo,
  countFunnel,
  emptyTally,
  isPeriod,
  NOT_REACHED,
  onTimePercent,
  punctuality,
  type ContactResult,
  type Punctuality,
} from "./follow-up.rules";

// FOLLOW-UP-01: every contact with a lead or a member in one list, whether the planned ones were made on time, and how the
// leads move from a stage to the next. The contacts stay where they were always kept, lead_follow_ups and
// member_follow_ups; nothing is copied or counted into a table of its own.

interface LogRow {
  kind: "LEAD" | "MEMBER";
  id: string;
  person_id: string;
  person_name: string;
  member_no: number | null;
  channel: string | null;
  result: string | null;
  note: string | null;
  staff_id: string | null;
  staff_name: string | null;
  at: Date;
  due_at: Date | null;
}
interface Period {
  timeZone: string;
  start: Date;
  // The first moment after the period.
  end: Date;
}

@Injectable()
export class FollowUpReportsService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------- The log ----------

  async contacts(
    actor: StaffContext,
    q: ContactLogQueryDto,
  ): Promise<ContactLogResponse> {
    assertWorksOnFollowUps(actor, q.branchId);
    const period = await this.period(actor, q);
    const seesAll = hasPermission(actor, "followup.log.view", q.branchId);
    const staffId = seesAll ? q.staffId : actor.userId;
    const { page, pageSize, skip, take } = pageWindow(q);
    const parts = this.contactParts(actor, q, period, staffId);
    if (parts.length === 0)
      return {
        items: [],
        total: 0,
        page,
        pageSize,
        summary: { withResult: 0, reached: 0, results: [] },
        staff: [],
      };
    const all = Prisma.join(parts, " UNION ALL ");
    const [items, counts, staff] = await Promise.all([
      this.prisma.$queryRaw<LogRow[]>`
        SELECT c.*, COALESCE(u."full_name", u."phone") AS "staff_name"
          FROM (${all}) c LEFT JOIN "users" u ON u."id" = c."staff_id"
         ORDER BY c."at" DESC, c."id" LIMIT ${take} OFFSET ${skip}`,
      this.prisma.$queryRaw<{ result: string | null; count: number }[]>`
        SELECT c."result", COUNT(*)::int AS "count" FROM (${all}) c GROUP BY c."result"`,
      seesAll ? this.workers(q.branchId) : Promise.resolve([]),
    ]);
    const results = counts.flatMap(({ result, count }) =>
      result ? [{ result: result as ContactResult, count }] : [],
    );
    const sum = (list: readonly { count: number }[]) =>
      list.reduce((total, one) => total + one.count, 0);
    return {
      items: items.map(contactView),
      total: sum(counts),
      page,
      pageSize,
      summary: {
        withResult: sum(results),
        reached: sum(
          results.filter((one) => !NOT_REACHED.includes(one.result)),
        ),
        results: results.sort((a, b) => b.count - a.count),
      },
      staff,
    };
  }

  /** The contacts with leads and the ones with members, each only for whoever works on them. */
  private contactParts(
    actor: StaffContext,
    q: ContactLogQueryDto,
    period: Period,
    staffId: string | undefined,
  ): Prisma.Sql[] {
    const parts: Prisma.Sql[] = [];
    if (
      q.kind !== "MEMBER" &&
      hasPermission(actor, "lead.manage", q.branchId)
    ) {
      parts.push(Prisma.sql`
        SELECT 'LEAD' AS "kind", f."id", l."id" AS "person_id", l."full_name" AS "person_name", NULL::int AS "member_no",
               f."channel"::text AS "channel", f."result"::text AS "result", f."note"::text AS "note",
               f."created_by_id" AS "staff_id", f."created_at" AS "at", f."due_at"
          FROM "lead_follow_ups" f JOIN "leads" l ON l."id" = f."lead_id"
         WHERE l."branch_id" = ${q.branchId}::uuid AND f."created_at" >= ${period.start} AND f."created_at" < ${period.end}
           ${q.channel ? Prisma.sql`AND f."channel" = ${q.channel}` : Prisma.empty}
           ${q.result ? Prisma.sql`AND f."result" = ${q.result}` : Prisma.empty}
           ${staffId ? Prisma.sql`AND f."created_by_id" = ${staffId}::uuid` : Prisma.empty}`);
    }
    if (
      q.kind !== "LEAD" &&
      hasPermission(actor, "member.followup.manage", q.branchId)
    ) {
      parts.push(Prisma.sql`
        SELECT 'MEMBER' AS "kind", f."id", m."id" AS "person_id", m."full_name" AS "person_name", m."member_no"::int AS "member_no",
               f."channel"::text AS "channel", f."result"::text AS "result", COALESCE(f."outcome", f."note")::text AS "note",
               f."done_by_id" AS "staff_id", f."done_at" AS "at", CASE WHEN f."planned" THEN f."due_at" END AS "due_at"
          FROM "member_follow_ups" f JOIN "members" m ON m."id" = f."member_id"
         WHERE f."branch_id" = ${q.branchId}::uuid AND f."status" = 'DONE'
           AND f."done_at" >= ${period.start} AND f."done_at" < ${period.end}
           ${q.channel ? Prisma.sql`AND f."channel" = ${q.channel}` : Prisma.empty}
           ${q.result ? Prisma.sql`AND f."result" = ${q.result}` : Prisma.empty}
           ${staffId ? Prisma.sql`AND f."done_by_id" = ${staffId}::uuid` : Prisma.empty}`);
    }
    return parts;
  }

  private async workers(branchId: string): Promise<FollowUpPerson[]> {
    return (await branchStaff(this.prisma, branchId))
      .filter(
        ({ context }) =>
          hasPermission(context, "lead.manage", branchId) ||
          hasPermission(context, "member.followup.manage", branchId),
      )
      .map(({ id, name }) => ({ id, name }));
  }

  // ---------- On time or not ----------

  /**
   * Of the contacts that were due in the period, how many were made by the end of their day. A contact that was made counts
   * for whoever it was given to, and for whoever made it when it was given to nobody. A lead's contact counts for whoever
   * made it, since the lead keeps no record of who had it then.
   */
  async onTime(
    actor: StaffContext,
    q: FollowUpPeriodDto,
    now = new Date(),
  ): Promise<OnTimeResponse> {
    const seesAll = hasPermission(actor, "followup.report.view", q.branchId);
    if (!seesAll) assertWorksOnFollowUps(actor, q.branchId);
    const { timeZone, start, end } = await this.period(actor, q);
    const today = todayIn(timeZone, now);
    const to = q.to < today ? q.to : today;
    // What is due after today is nobody's yet.
    const due = {
      gte: start,
      lt: new Date(
        Math.min(
          end.getTime(),
          localMidnightUtc(addDays(today, 1), timeZone).getTime(),
        ),
      ),
    };
    const [settings, members, leadsDone, leadsOpen] = await Promise.all([
      this.prisma.followUpSettings.findUnique({
        where: { branchId: q.branchId },
      }),
      this.prisma.memberFollowUp.findMany({
        where: {
          branchId: q.branchId,
          planned: true,
          status: { not: "CANCELLED" },
          dueAt: due,
        },
        select: {
          dueAt: true,
          doneAt: true,
          assignedToId: true,
          doneById: true,
        },
      }),
      this.prisma.leadFollowUp.findMany({
        where: { dueAt: due, lead: { branchId: q.branchId } },
        select: { dueAt: true, createdAt: true, createdById: true },
      }),
      this.prisma.lead.findMany({
        where: {
          branchId: q.branchId,
          status: { in: ["NEW", "CONTACTED", "TRIAL"] },
          nextFollowUpAt: due,
        },
        select: { nextFollowUpAt: true, assignedToId: true },
      }),
    ]);
    const graceDays = settings?.graceDays ?? 0;
    const people = new Map<
      string | null,
      Omit<OnTimeRow, "staff" | "percent">
    >();
    const total = emptyTally();
    const count = (
      staffId: string | null,
      kind: "leads" | "members",
      dueAt: Date,
      doneAt: Date | null,
    ) => {
      if (!seesAll && staffId !== actor.userId) return;
      const row = people.get(staffId) ?? {
        leads: emptyTally(),
        members: emptyTally(),
      };
      const outcome: Punctuality = punctuality(
        dueAt,
        doneAt,
        timeZone,
        graceDays,
        now,
      );
      addTo(row[kind], outcome);
      addTo(total, outcome);
      people.set(staffId, row);
    };
    for (const one of members)
      count(one.assignedToId ?? one.doneById, "members", one.dueAt, one.doneAt);
    for (const one of leadsDone)
      if (one.dueAt) count(one.createdById, "leads", one.dueAt, one.createdAt);
    for (const one of leadsOpen)
      if (one.nextFollowUpAt)
        count(one.assignedToId, "leads", one.nextFollowUpAt, null);

    const names = await this.names([...people.keys()]);
    const rows = [...people].map(([id, row]): OnTimeRow => ({
      staff: id ? { id, name: names.get(id) ?? "" } : null,
      ...row,
      percent: onTimePercent({
        onTime: row.leads.onTime + row.members.onTime,
        late: row.leads.late + row.members.late,
        missed: row.leads.missed + row.members.missed,
        waiting: 0,
      }),
    }));
    return {
      branchId: q.branchId,
      from: q.from,
      to,
      graceDays,
      goalPercent: settings?.goalPercent ?? null,
      total,
      percent: onTimePercent(total),
      rows: rows.sort(byPercent),
      ownOnly: !seesAll,
    };
  }

  private async names(
    ids: readonly (string | null)[],
  ): Promise<Map<string, string>> {
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids.filter((id): id is string => id !== null) } },
      select: { id: true, fullName: true, phone: true },
    });
    return new Map(users.map((user) => [user.id, user.fullName ?? user.phone]));
  }

  // ---------- The funnel ----------

  /** The leads recorded in the period, and how far each of them has come since. */
  async funnel(
    actor: StaffContext,
    q: FollowUpPeriodDto,
  ): Promise<StageFunnelResponse> {
    const { start, end } = await this.period(actor, q);
    const leads = await this.prisma.lead.findMany({
      where: { branchId: q.branchId, createdAt: { gte: start, lt: end } },
      select: {
        status: true,
        createdAt: true,
        contactedAt: true,
        trialAt: true,
        convertedAt: true,
      },
    });
    return {
      branchId: q.branchId,
      from: q.from,
      to: q.to,
      ...countFunnel(leads),
    };
  }

  private async period(
    actor: StaffContext,
    q: { branchId: string; from: string; to: string },
  ): Promise<Period> {
    assertBranch(actor, q.branchId);
    if (!isDateString(q.from) || !isDateString(q.to) || !isPeriod(q.from, q.to))
      throw new BadRequestException("The period is a year at most");
    const { timezone } = await this.prisma.branch.findUniqueOrThrow({
      where: { id: q.branchId },
      select: { timezone: true },
    });
    return {
      timeZone: timezone,
      start: localMidnightUtc(q.from, timezone),
      end: localMidnightUtc(addDays(q.to, 1), timezone),
    };
  }
}

function contactView(row: LogRow): ContactLogRow {
  return {
    id: row.id,
    kind: row.kind,
    person: {
      id: row.person_id,
      name: row.person_name,
      memberNo: row.member_no,
    },
    channel: row.channel as ContactLogRow["channel"],
    result: row.result as ContactLogRow["result"],
    note: row.note || null,
    staff: row.staff_id
      ? { id: row.staff_id, name: row.staff_name ?? "" }
      : null,
    at: row.at.toISOString(),
    dueAt: row.due_at?.toISOString() ?? null,
  };
}

/** The ones with something due first, the best at the top, and what nobody was given last. */
function byPercent(a: OnTimeRow, b: OnTimeRow): number {
  if ((a.staff === null) !== (b.staff === null)) return a.staff ? -1 : 1;
  return (
    (b.percent ?? -1) - (a.percent ?? -1) ||
    (a.staff?.name ?? "").localeCompare(b.staff?.name ?? "", "ar")
  );
}
