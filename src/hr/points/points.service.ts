import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, type StaffPointAward } from "@prisma/client";
import { AuditService } from "../../audit/audit.service";
import {
  assertBranch,
  hasPermission,
  holdsAtOrganizationLevel,
  type StaffContext,
} from "../../auth/staff-scope";
import { fromDbDate, toDbDate, todayIn } from "../../common/dates";
import { PrismaService } from "../../prisma/prisma.service";
import { loadScreenLayout } from "../../screen-layouts/screen-layouts";
import { monthSpan, shiftMonth } from "../../targets/targets.rules";
import { ownProfileId, staffNames } from "../people/people.common";
import type { PersonName } from "../people/people.response";
import { employeesAt } from "../shifts.service";
import { PointsWorkService } from "./points-work.service";
import type {
  GiveAwardDto,
  PointsHistoryQueryDto,
  PointsMonthQueryDto,
  SavePointRulesDto,
} from "./points.dto";
import type {
  PointAward,
  PointRulesResponse,
  PointsHistoryResponse,
  PointsMonthResponse,
  PointsOfMonth,
  PointsRow,
} from "./points.response";
import {
  earnedBadges,
  FIRST_VALUES,
  NO_WORK,
  partsOf,
  placesOf,
  POINT_MONTHS_BACK,
  sumOf,
  type Badge,
  type GivenBadge,
  type PointValues,
  type Work,
} from "./points.rules";

// POINTS-01: points and badges for the staff. What somebody did is counted from attendance, team tasks, targets and shared
// reviews each time it is read, and a manager can give a badge with a few points and the reason. Points are never money:
// nothing here writes to a payslip or to the ledger.
//
// Who may: hr.points.own reads one's own. hr.points.read reads everybody's at the branch, the points of their reviews
// included. hr.points.give gives a badge and takes one back in the same month, never to oneself. hr.points.rules, at the
// organization level, starts and stops the points and says what each thing is worth.

type Branch = { id: string; name: string; timezone: string };

const monthDate = (month: string) => toDbDate(`${month}-01`);
const NO_VALUES: PointValues = { onTimeDay: 0, task: 0, target: 0, review: 0 };

@Injectable()
export class PointsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly work: PointsWorkService,
  ) {}

  // ---------- Reading ----------

  async month(
    actor: StaffContext,
    q: PointsMonthQueryDto,
    now = new Date(),
  ): Promise<PointsMonthResponse> {
    const branch = await this.branch(actor, q.branchId);
    const today = todayIn(branch.timezone, now);
    const month = this.reachable(q.month ?? today.slice(0, 7), today);
    const seeAll = hasPermission(actor, "hr.points.read", branch.id);
    const mayGive = hasPermission(actor, "hr.points.give", branch.id);
    const [values, own, { columns }] = await Promise.all([
      this.valuesIn(month),
      ownProfileId(this.prisma, actor),
      loadScreenLayout(this.prisma, "staffPoints"),
    ]);
    const showsPlaces = !seeAll && columns.rankForStaff === "SHOWN";
    const { from, to } = monthSpan(month);
    const here = values ? await employeesAt(this.prisma, branch.id, from, to) : [];
    const people =
      seeAll || showsPlaces
        ? here
        : here.filter((one) => one.employeeProfileId === own);
    const ids = people.map((one) => one.employeeProfileId);
    const [work, awards] = await Promise.all([
      this.work.of(actor, branch, people, month, now),
      this.awardsOf(branch.id, ids, [month]),
    ]);
    const nameOf = await staffNames(
      this.prisma,
      awards.map((one) => one.givenById),
    );
    const open = month === today.slice(0, 7);
    const all = people.map((employee) => ({
      employee,
      own: employee.employeeProfileId === own,
      ...this.count(
        work.get(employee.employeeProfileId) ?? NO_WORK,
        values,
        awards.filter(
          (one) => one.employeeProfileId === employee.employeeProfileId,
        ),
        month,
        today,
        nameOf,
        mayGive && open && employee.employeeProfileId !== own,
      ),
    }));
    const rows: PointsRow[] = placesOf(all, (row) => ({
      total: row.total,
      name: row.employee.fullName,
    })).map(({ rank, row }) => ({ ...row, rank }));
    return {
      branchId: branch.id,
      branchName: branch.name,
      month,
      today,
      over: month < today.slice(0, 7),
      values,
      mine: rows.find((row) => row.own) ?? null,
      people: seeAll ? rows : [],
      places: showsPlaces
        ? rows.map((row) => ({
            rank: row.rank,
            employeeProfileId: row.employee.employeeProfileId,
            fullName: row.employee.fullName,
            total: row.total,
            badges: row.badges,
          }))
        : [],
      can: {
        seeAll,
        give: mayGive && seeAll && open && values !== null,
        rules: holdsAtOrganizationLevel(actor, "hr.points.rules"),
      },
    };
  }

  /** One person, month by month. */
  async history(
    actor: StaffContext,
    q: PointsHistoryQueryDto,
    now = new Date(),
  ): Promise<PointsHistoryResponse> {
    const branch = await this.branch(actor, q.branchId);
    const own = await ownProfileId(this.prisma, actor);
    const id = q.employeeProfileId ?? own;
    if (!id) throw new NotFoundException("This account has no employee file");
    if (id !== own && !hasPermission(actor, "hr.points.read", branch.id))
      throw new ForbiddenException("You can see your own points only");
    const today = todayIn(branch.timezone, now);
    const count = q.months ?? 6;
    const months = Array.from({ length: count }, (_, index) =>
      shiftMonth(today.slice(0, 7), index - count + 1),
    );
    const first = months[0] ?? today.slice(0, 7);
    const here = await employeesAt(
      this.prisma,
      branch.id,
      monthSpan(first).from,
      monthSpan(today.slice(0, 7)).to,
    );
    const person = here.find((one) => one.employeeProfileId === id);
    if (!person)
      throw new NotFoundException("The employee does not work at this branch");
    const awards = await this.awardsOf(branch.id, [id], months);
    const nameOf = await staffNames(
      this.prisma,
      awards.map((one) => one.givenById),
    );
    const list: PointsHistoryResponse["months"] = [];
    for (const month of months) {
      const values = await this.valuesIn(month);
      const work = values
        ? await this.work.of(actor, branch, [person], month, now)
        : null;
      list.push({
        month,
        active: values !== null,
        ...this.count(
          work?.get(id) ?? NO_WORK,
          values,
          awards.filter((one) => fromDbDate(one.month).startsWith(month)),
          month,
          today,
          nameOf,
          false,
        ),
      });
    }
    return {
      branchId: branch.id,
      employeeProfileId: id,
      fullName: person.fullName,
      months: list,
    };
  }

  async rules(now = new Date()): Promise<PointRulesResponse> {
    const [row, thisMonth] = await Promise.all([
      this.prisma.staffPointRules.findFirst({ orderBy: { month: "desc" } }),
      this.clubMonth(now),
    ]);
    return {
      from: row ? fromDbDate(row.month).slice(0, 7) : null,
      isActive: row?.isActive ?? false,
      values: row ? valuesOf(row) : FIRST_VALUES,
      thisMonth,
    };
  }

  // ---------- Writing ----------

  /** From the first day of this month on. A month that is over keeps what it was counted with. */
  async saveRules(
    actor: StaffContext,
    dto: SavePointRulesDto,
    now = new Date(),
  ): Promise<PointRulesResponse> {
    const { isActive, onTimeDay, task, target, review } = dto;
    if (isActive && onTimeDay + task + target + review === 0)
      throw new BadRequestException("At least one thing must be worth points");
    const month = await this.clubMonth(now);
    const data = {
      isActive,
      onTimeDay,
      task,
      target,
      review,
      updatedById: actor.userId,
    };
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.staffPointRules.findFirst({
        orderBy: { month: "desc" },
      });
      const row = await tx.staffPointRules.upsert({
        where: { month: monthDate(month) },
        create: { ...data, month: monthDate(month) },
        update: data,
      });
      await this.audit.record(
        {
          action: "POINT_RULES_SAVED",
          entity: "staff_point_rules",
          entityId: row.id,
          actorUserId: actor.userId,
          branchId: null,
          data: {
            month,
            isActive,
            ...valuesOf(row),
            previous: before
              ? { isActive: before.isActive, ...valuesOf(before) }
              : null,
          },
        },
        tx,
      );
    });
    return this.rules(now);
  }

  async give(
    actor: StaffContext,
    dto: GiveAwardDto,
    now = new Date(),
  ): Promise<PointsMonthResponse> {
    const branch = await this.branch(actor, dto.branchId);
    const today = todayIn(branch.timezone, now);
    const month = today.slice(0, 7);
    if (!(await this.valuesIn(month)))
      throw new ConflictException("The points are switched off");
    if (dto.employeeProfileId === (await ownProfileId(this.prisma, actor)))
      throw new ForbiddenException("Nobody gives a badge to themselves");
    const here = await employeesAt(this.prisma, branch.id, today, today);
    if (!here.some((one) => one.employeeProfileId === dto.employeeProfileId))
      throw new BadRequestException(
        "The employee does not work at this branch",
      );
    try {
      await this.prisma.$transaction(async (tx) => {
        const row = await tx.staffPointAward.create({
          data: {
            branchId: branch.id,
            employeeProfileId: dto.employeeProfileId,
            month: monthDate(month),
            badge: dto.badge,
            points: dto.points,
            reason: dto.reason,
            givenById: actor.userId,
          },
        });
        await this.audit.record(
          {
            action: "POINT_AWARD_GIVEN",
            entity: "staff_point_award",
            entityId: row.id,
            actorUserId: actor.userId,
            branchId: branch.id,
            data: {
              employeeProfileId: dto.employeeProfileId,
              month,
              badge: dto.badge,
              points: dto.points,
            },
          },
          tx,
        );
      });
    } catch (error) {
      // One badge of a kind in a month: what stops a second press from giving it twice.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new ConflictException("They already have this badge this month");
      throw error;
    }
    return this.month(actor, { branchId: branch.id }, now);
  }

  async cancel(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<PointsMonthResponse> {
    const award = await this.prisma.staffPointAward.findUnique({
      where: { id },
    });
    if (!award || !hasPermission(actor, "hr.points.give", award.branchId))
      throw new NotFoundException("There is no such badge");
    const branch = await this.branch(actor, award.branchId);
    const month = todayIn(branch.timezone, now).slice(0, 7);
    if (award.employeeProfileId === (await ownProfileId(this.prisma, actor)))
      throw new ForbiddenException("Nobody takes back their own badge");
    if (fromDbDate(award.month).slice(0, 7) !== month)
      throw new ConflictException("The month is over, so its badges stay");
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.staffPointAward.updateMany({
        where: { id, cancelledAt: null },
        data: { cancelledAt: now, cancelledById: actor.userId },
      });
      if (count === 0)
        throw new ConflictException("This badge was taken back already");
      await this.audit.record(
        {
          action: "POINT_AWARD_CANCELLED",
          entity: "staff_point_award",
          entityId: id,
          actorUserId: actor.userId,
          branchId: branch.id,
          data: {
            employeeProfileId: award.employeeProfileId,
            month,
            badge: award.badge,
            points: award.points,
          },
        },
        tx,
      );
    });
    return this.month(actor, { branchId: branch.id }, now);
  }

  // ---------- Shared ----------

  private async branch(actor: StaffContext, branchId: string): Promise<Branch> {
    assertBranch(actor, branchId);
    if (
      !(["hr.points.own", "hr.points.read"] as const).some((code) =>
        hasPermission(actor, code, branchId),
      )
    )
      throw new ForbiddenException("You cannot open the points of the staff");
    return this.prisma.branch.findUniqueOrThrow({
      where: { id: branchId },
      select: { id: true, name: true, timezone: true },
    });
  }

  private reachable(month: string, today: string): string {
    const now = today.slice(0, 7);
    if (month > now || month < shiftMonth(now, -POINT_MONTHS_BACK))
      throw new BadRequestException("There are no points for this month");
    return month;
  }

  /** What the month is counted with: the last rules saved for it or before it. Null while the points were off. */
  private async valuesIn(month: string): Promise<PointValues | null> {
    const row = await this.prisma.staffPointRules.findFirst({
      where: { month: { lte: monthDate(month) } },
      orderBy: { month: "desc" },
    });
    return row?.isActive ? valuesOf(row) : null;
  }

  /** The rules are one for the club, so its first branch says which month it is. */
  private async clubMonth(now: Date): Promise<string> {
    const branch = await this.prisma.branch.findFirst({
      where: { isActive: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { timezone: true },
    });
    return todayIn(branch?.timezone ?? "UTC", now).slice(0, 7);
  }

  private awardsOf(
    branchId: string,
    employeeProfileIds: string[],
    months: string[],
  ): Promise<StaffPointAward[]> {
    return this.prisma.staffPointAward.findMany({
      where: {
        branchId,
        employeeProfileId: { in: employeeProfileIds },
        month: { in: months.map(monthDate) },
        cancelledAt: null,
      },
      orderBy: [{ givenAt: "desc" }, { id: "asc" }],
    });
  }

  private count(
    work: Work,
    values: PointValues | null,
    awards: readonly StaffPointAward[],
    month: string,
    today: string,
    nameOf: (id: string) => PersonName,
    mayCancel: boolean,
  ): PointsOfMonth {
    const parts = partsOf(work, values ?? NO_VALUES);
    const given = awards.reduce((sum, one) => sum + one.points, 0);
    const badges: Badge[] = [
      ...(values ? earnedBadges(work, month, today) : []),
      ...new Set(awards.map((one) => one.badge as GivenBadge)),
    ];
    return {
      work: {
        onTimeDays: work.onTimeDays,
        attended: work.attended,
        tasks: work.tasks,
        missedTasks: work.missedTasks,
        targets: work.targets,
        reviewed: work.review !== null,
      },
      parts,
      given,
      total: sumOf(parts, given),
      badges,
      awards: awards.map(
        (one): PointAward => ({
          id: one.id,
          badge: one.badge as GivenBadge,
          points: one.points,
          reason: one.reason,
          givenAt: one.givenAt.toISOString(),
          givenBy: nameOf(one.givenById),
          canCancel: mayCancel,
        }),
      ),
    };
  }
}

const valuesOf = (row: PointValues): PointValues => ({
  onTimeDay: row.onTimeDay,
  task: row.task,
  target: row.target,
  review: row.review,
});
