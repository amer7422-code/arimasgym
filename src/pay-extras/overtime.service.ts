import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  canAccessBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { fromDbDate, toDbDate } from "../common/dates";
import { fmt } from "../common/money";
import { PayrollService } from "../hr/payroll.service";
import { PrismaService } from "../prisma/prisma.service";
import { monthSpan, shiftMonth } from "../targets/targets.rules";
import {
  isDecided,
  overtimeDays,
  payExtraRules,
  waitingOvertime,
  type OvertimeDay,
} from "./overtime-days";
import {
  branchFacts,
  monthAt,
  namer,
  type BranchFacts,
  type Db,
  type Tx,
} from "./pay-extras.common";
import type {
  ApproveOvertimeDto,
  UpdatePayExtraSettingsDto,
} from "./pay-extras.dto";
import type {
  MyPayExtrasResponse,
  OvertimeMonthResponse,
  OvertimeResponse,
  PayExtraSettingsResponse,
} from "./pay-extras.response";
import {
  coversMonth,
  DEFAULT_PAY_EXTRA_RULES,
  splitMinutes,
  type OvertimeState,
  type PayExtraRules,
} from "./pay-extras.rules";

// PAY-EXTRAS-01 (owner's rule, 2027-01-01, "ابنِ الإضافي بموافقة"): overtime is paid only after a manager approves it.
//   * The minutes come from the attendance: from the end of a shift that allows overtime to the last clock-out. Nobody
//     types them in; a wrong clock-out is corrected in the attendance.
//   * A holder of overtime.approve approves all of them or fewer, or rejects them with a reason, never for themselves. The
//     decision keeps the percentages of that day, so a later change of the settings leaves it alone.
//   * Payroll puts a month's approved overtime on the payslip as one line (pay-extras-payroll.ts). What is approved after
//     its month goes on the next payslip.
//   * A decision can be taken back until its month is reviewed.

const APPROVAL_INCLUDE = {
  branch: { select: { name: true, timezone: true } },
  employeeProfile: { select: { id: true, fullName: true, userId: true } },
  slip: {
    select: { period: { select: { year: true, month: true, status: true } } },
  },
} satisfies Prisma.OvertimeApprovalInclude;
type ApprovalRow = Prisma.OvertimeApprovalGetPayload<{
  include: typeof APPROVAL_INCLUDE;
}>;

const OFF =
  "Overtime is switched off for this branch (allowances and overtime settings)";

@Injectable()
export class OvertimeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly payroll: PayrollService,
  ) {}

  // ---------- Settings ----------

  async settings(
    actor: StaffContext,
    branchId: string,
  ): Promise<PayExtraSettingsResponse> {
    assertBranch(actor, branchId);
    return this.settingsView(
      this.prisma,
      await branchFacts(this.prisma, branchId),
    );
  }

  async updateSettings(
    actor: StaffContext,
    dto: UpdatePayExtraSettingsDto,
  ): Promise<PayExtraSettingsResponse> {
    assertBranch(actor, dto.branchId);
    const percent = (value: string | undefined, name: string) => {
      if (value === undefined) return undefined;
      const read = new Prisma.Decimal(value);
      if (read.greaterThan(300))
        throw new BadRequestException(`${name} is between 0 and 300`);
      return read;
    };
    const hoursPerDay =
      dto.hoursPerDay === undefined
        ? undefined
        : new Prisma.Decimal(dto.hoursPerDay);
    if (hoursPerDay && (hoursPerDay.lessThan(1) || hoursPerDay.greaterThan(24)))
      throw new BadRequestException("hoursPerDay is between 1 and 24");
    // Prisma leaves a field out of the change when its value is undefined.
    const data = {
      overtimeEnabled: dto.overtimeEnabled,
      dayPercent: percent(dto.dayPercent, "dayPercent"),
      nightPercent: percent(dto.nightPercent, "nightPercent"),
      nightFromMinute: dto.nightFromMinute,
      nightUntilMinute: dto.nightUntilMinute,
      minMinutes: dto.minMinutes,
      hoursPerDay,
      withAllowances: dto.withAllowances,
      allowancesEnabled: dto.allowancesEnabled,
      updatedById: actor.userId,
    };
    return this.prisma.$transaction(async (tx) => {
      const branch = await branchFacts(tx, dto.branchId);
      const before = await this.settingsView(tx, branch);
      await tx.payExtraSettings.upsert({
        where: { branchId: branch.id },
        create: { branchId: branch.id, ...data },
        update: data,
      });
      const after = await this.settingsView(tx, branch);
      await this.audit.record(
        {
          action: "PAY_EXTRA_SETTINGS_UPDATED",
          entity: "pay_extra_settings",
          entityId: branch.id,
          branchId: branch.id,
          data: { before: { ...before }, after: { ...after } },
        },
        tx,
      );
      return after;
    });
  }

  private async settingsView(
    db: Db,
    branch: BranchFacts,
  ): Promise<PayExtraSettingsResponse> {
    const [rules, templatesWithOvertime] = await Promise.all([
      payExtraRules(db, branch.id),
      this.templatesWithOvertime(db, branch.id),
    ]);
    return {
      branchId: branch.id,
      currency: branch.currency,
      overtimeEnabled: rules.overtimeEnabled,
      dayPercent: rules.dayPercent.toString(),
      nightPercent: rules.nightPercent.toString(),
      nightFromMinute: rules.nightFromMinute,
      nightUntilMinute: rules.nightUntilMinute,
      minMinutes: rules.minMinutes,
      hoursPerDay: rules.hoursPerDay.toString(),
      withAllowances: rules.withAllowances,
      allowancesEnabled: rules.allowancesEnabled,
      templatesWithOvertime,
    };
  }

  private templatesWithOvertime(db: Db, branchId: string): Promise<number> {
    return db.shiftTemplate.count({
      where: { branchId, overtimeAllowed: true, archivedAt: null },
    });
  }

  // ---------- Reading ----------

  async month(
    actor: StaffContext,
    branchId: string,
    asked?: string,
    now = new Date(),
  ): Promise<OvertimeMonthResponse> {
    assertBranch(actor, branchId);
    const branch = await branchFacts(this.prisma, branchId);
    const month = asked ?? monthAt(branch, now);
    const before = monthSpan(shiftMonth(month, -1));
    const [rules, templatesWithOvertime, items, waitingBefore] =
      await Promise.all([
        payExtraRules(this.prisma, branch.id),
        this.templatesWithOvertime(this.prisma, branch.id),
        this.items(actor, branch, month, null, now),
        waitingOvertime(this.prisma, branch, before, now),
      ]);
    const of = (state: OvertimeState) =>
      items.filter((item) => item.state === state);
    const waiting = of("WAITING");
    const approved = of("APPROVED");
    return {
      month,
      currency: branch.currency,
      enabled: rules.overtimeEnabled,
      templatesWithOvertime,
      items,
      waiting: { count: waiting.length, minutes: total(waiting, "minutes") },
      approved: {
        count: approved.length,
        minutes: total(approved, "approvedMinutes"),
      },
      rejected: { count: of("REJECTED").length },
      waitingBefore: waitingBefore.length,
    };
  }

  // The reader's own, at every branch they worked at, with the allowances their salary carries.
  async mine(
    actor: StaffContext,
    asked?: string,
    now = new Date(),
  ): Promise<MyPayExtrasResponse> {
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId: actor.userId },
      select: { id: true },
    });
    const branchId = profile
      ? await this.payroll.payingBranch(this.prisma, profile.id, now)
      : null;
    const branch = branchId ? await branchFacts(this.prisma, branchId) : null;
    const thisMonth = branch
      ? monthAt(branch, now)
      : now.toISOString().slice(0, 7);
    const month = asked ?? thisMonth;
    const rules = branch
      ? await payExtraRules(this.prisma, branch.id)
      : DEFAULT_PAY_EXTRA_RULES;
    const overtime: OvertimeResponse[] = [];
    if (profile) {
      const days = monthSpan(month);
      const worked = await this.prisma.employeeShift.findMany({
        where: {
          employeeProfileId: profile.id,
          overtimeAllowed: true,
          workDate: { gte: toDbDate(days.from), lte: toDbDate(days.to) },
        },
        select: { branchId: true },
        distinct: ["branchId"],
      });
      const decided = await this.prisma.overtimeApproval.findMany({
        where: {
          employeeProfileId: profile.id,
          workDate: { gte: toDbDate(days.from), lte: toDbDate(days.to) },
        },
        select: { branchId: true },
        distinct: ["branchId"],
      });
      const branches = new Set(
        [...worked, ...decided].map((one) => one.branchId),
      );
      for (const id of branches)
        overtime.push(
          ...(await this.items(
            actor,
            await branchFacts(this.prisma, id),
            month,
            profile.id,
            now,
          )),
        );
      overtime.sort((a, b) => b.from.localeCompare(a.from));
    }
    const allowances = profile
      ? await this.prisma.employeeAllowance.findMany({
          where: { employeeProfileId: profile.id, status: "APPROVED" },
          orderBy: [{ startsMonth: "asc" }, { id: "asc" }],
        })
      : [];
    return {
      month,
      branch: branch && {
        id: branch.id,
        name: branch.name,
        currency: branch.currency,
      },
      overtimeEnabled: rules.overtimeEnabled,
      allowancesEnabled: rules.allowancesEnabled,
      overtime,
      waitingMinutes: total(
        overtime.filter((one) => one.state === "WAITING"),
        "minutes",
      ),
      approvedMinutes: total(overtime, "approvedMinutes"),
      allowances: allowances
        .map((one) => ({
          id: one.id,
          name: one.name,
          amount: fmt(one.amount),
          currency: one.currency,
          startsMonth: fromDbDate(one.startsMonth).slice(0, 7),
          endsMonth: one.endsMonth && fromDbDate(one.endsMonth).slice(0, 7),
        }))
        .filter(
          (one) => one.startsMonth > thisMonth || coversMonth(one, thisMonth),
        ),
    };
  }

  // ---------- Deciding ----------

  async approve(
    actor: StaffContext,
    shiftId: string,
    dto: ApproveOvertimeDto,
    now = new Date(),
  ): Promise<OvertimeResponse> {
    return this.decide(actor, shiftId, now, (day) => {
      const minutes = dto.minutes ?? day.minutes;
      if (minutes > day.minutes)
        throw new BadRequestException(
          "More minutes than the attendance counted; correct the clock-out in the attendance first",
        );
      return { minutes, note: dto.note || null };
    });
  }

  async reject(
    actor: StaffContext,
    shiftId: string,
    note: string,
    now = new Date(),
  ): Promise<OvertimeResponse> {
    return this.decide(actor, shiftId, now, () => ({ minutes: 0, note }));
  }

  private async decide(
    actor: StaffContext,
    shiftId: string,
    now: Date,
    choose: (day: OvertimeDay) => { minutes: number; note: string | null },
  ): Promise<OvertimeResponse> {
    return this.prisma.$transaction(async (tx) => {
      const shift = await tx.employeeShift.findUnique({
        where: { id: shiftId },
        select: { branchId: true, employeeProfileId: true, workDate: true },
      });
      if (!shift || !this.mayDecide(actor, shift.branchId))
        throw new NotFoundException("Overtime not found");
      // One decision at a time for each person.
      await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`overtime:${shift.employeeProfileId}`}, 0))) AS "overtime_lock"`;
      const branch = await branchFacts(tx, shift.branchId);
      const rules = await payExtraRules(tx, branch.id);
      if (!rules.overtimeEnabled) throw new ConflictException(OFF);
      const date = fromDbDate(shift.workDate);
      const day = (
        await overtimeDays(tx, branch, { from: date, to: date, shiftId }, now)
      )[0];
      if (!day || day.minutes < rules.minMinutes)
        throw new ConflictException(
          "The attendance no longer counts overtime for this shift",
        );
      if (day.employeeUserId === actor.userId)
        throw new ForbiddenException("Nobody decides their own overtime");
      const near = await tx.overtimeApproval.findMany({
        where: {
          employeeProfileId: day.employeeProfileId,
          fromAt: { lt: day.to },
          toAt: { gt: day.from },
        },
        select: { employeeProfileId: true, fromAt: true, toAt: true },
      });
      if (isDecided(day, near))
        throw new ConflictException("This overtime was already decided");
      const { minutes, note } = choose(day);
      const split = splitMinutes(day.from, minutes, rules, branch.timezone);
      const id = randomUUID();
      await tx.overtimeApproval.create({
        data: {
          id,
          branchId: branch.id,
          employeeProfileId: day.employeeProfileId,
          shiftId,
          shiftName: day.shiftName,
          workDate: shift.workDate,
          fromAt: day.from,
          toAt: day.to,
          countedMinutes: day.minutes,
          status: minutes > 0 ? "APPROVED" : "REJECTED",
          dayMinutes: split.day,
          nightMinutes: split.night,
          dayPercent: rules.dayPercent,
          nightPercent: rules.nightPercent,
          hoursPerDay: rules.hoursPerDay,
          withAllowances: rules.withAllowances,
          note,
          decidedById: actor.userId,
          decidedAt: now,
        },
      });
      await this.log(
        tx,
        minutes > 0 ? "OVERTIME_APPROVED" : "OVERTIME_REJECTED",
        id,
        branch.id,
        {
          employeeProfileId: day.employeeProfileId,
          workDate: date,
          countedMinutes: day.minutes,
          dayMinutes: split.day,
          nightMinutes: split.night,
        },
      );
      return this.one(tx, actor, id, now);
    });
  }

  // The day waits again, so it can be decided another way.
  async undo(actor: StaffContext, id: string): Promise<{ undone: true }> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "overtime_approvals" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const row = await tx.overtimeApproval.findUnique({
        where: { id },
        include: APPROVAL_INCLUDE,
      });
      if (!row || !this.mayDecide(actor, row.branchId))
        throw new NotFoundException("Overtime not found");
      if (row.employeeProfile.userId === actor.userId)
        throw new ForbiddenException("Nobody decides their own overtime");
      if (row.slip && row.slip.period.status !== "CALCULATED")
        throw new ConflictException(
          isApproved(row.slip.period.status)
            ? "This overtime was already paid with the salary"
            : "The payroll that pays this overtime is reviewed; return it to calculation first",
        );
      await tx.overtimeApproval.delete({ where: { id } });
      await this.log(tx, "OVERTIME_DECISION_UNDONE", id, row.branchId, {
        employeeProfileId: row.employeeProfileId,
        workDate: fromDbDate(row.workDate),
        status: row.status,
        dayMinutes: row.dayMinutes,
        nightMinutes: row.nightMinutes,
      });
      return { undone: true };
    });
  }

  // ---------- Parts ----------

  private mayDecide(actor: StaffContext, branchId: string): boolean {
    return (
      canAccessBranch(actor, branchId) &&
      hasPermission(actor, "overtime.approve", branchId)
    );
  }

  // A month at a branch: what was decided, and what the attendance counted and nobody decided.
  private async items(
    actor: StaffContext,
    branch: BranchFacts,
    month: string,
    employeeProfileId: string | null,
    now: Date,
  ): Promise<OvertimeResponse[]> {
    const days = monthSpan(month);
    const [rules, counted, rows] = await Promise.all([
      payExtraRules(this.prisma, branch.id),
      overtimeDays(
        this.prisma,
        branch,
        {
          from: days.from,
          to: days.to,
          ...(employeeProfileId ? { employeeProfileId } : {}),
        },
        now,
      ),
      this.prisma.overtimeApproval.findMany({
        where: {
          branchId: branch.id,
          workDate: { gte: toDbDate(days.from), lte: toDbDate(days.to) },
          ...(employeeProfileId ? { employeeProfileId } : {}),
        },
        include: APPROVAL_INCLUDE,
      }),
    ]);
    const decides = this.mayDecide(actor, branch.id);
    const waiting = rules.overtimeEnabled
      ? counted
          .filter(
            (day) =>
              day.minutes >= rules.minMinutes &&
              !isDecided(day, rows),
          )
          .map((day): OvertimeResponse => {
            const split = splitMinutes(
              day.from,
              day.minutes,
              rules,
              branch.timezone,
            );
            return {
              id: null,
              shiftId: day.shiftId,
              branchId: branch.id,
              branchName: branch.name,
              timeZone: branch.timezone,
              employee: { id: day.employeeProfileId, name: day.employeeName },
              workDate: day.workDate,
              shiftName: day.shiftName,
              from: day.from.toISOString(),
              to: day.to.toISOString(),
              state: "WAITING",
              minutes: day.minutes,
              approvedMinutes: 0,
              dayMinutes: split.day,
              nightMinutes: split.night,
              ...percents(rules),
              decidedBy: null,
              decidedAt: null,
              note: null,
              changed: false,
              payslip: null,
              amount: null,
              actions: {
                decide: decides && day.employeeUserId !== actor.userId,
                undo: false,
              },
            };
          })
      : [];
    return [
      ...waiting,
      ...(await this.views(this.prisma, actor, rows, counted)),
    ].sort(
      (a, b) =>
        b.workDate.localeCompare(a.workDate) ||
        a.employee.name.localeCompare(b.employee.name, "ar"),
    );
  }

  private async one(
    db: Db,
    actor: StaffContext,
    id: string,
    now: Date,
  ): Promise<OvertimeResponse> {
    const row = await db.overtimeApproval.findUniqueOrThrow({
      where: { id },
      include: APPROVAL_INCLUDE,
    });
    const date = fromDbDate(row.workDate);
    const counted = await overtimeDays(
      db,
      { id: row.branchId, timezone: row.branch.timezone },
      { from: date, to: date, employeeProfileId: row.employeeProfileId },
      now,
    );
    return (await this.views(db, actor, [row], counted))[0];
  }

  private async views(
    db: Db,
    actor: StaffContext,
    rows: readonly ApprovalRow[],
    counted: readonly OvertimeDay[],
  ): Promise<OvertimeResponse[]> {
    const person = await namer(
      db,
      rows.map((row) => row.decidedById),
    );
    return rows.map((row): OvertimeResponse => {
      const now = counted.find(
        (day) =>
          day.employeeProfileId === row.employeeProfileId &&
          day.from.getTime() === row.fromAt.getTime(),
      );
      const own = row.employeeProfile.userId === actor.userId;
      const status = row.slip?.period.status;
      return {
        id: row.id,
        shiftId: row.shiftId,
        branchId: row.branchId,
        branchName: row.branch.name,
        timeZone: row.branch.timezone,
        employee: {
          id: row.employeeProfile.id,
          name: row.employeeProfile.fullName,
        },
        workDate: fromDbDate(row.workDate),
        shiftName: row.shiftName,
        from: row.fromAt.toISOString(),
        to: row.toAt.toISOString(),
        state: row.status as OvertimeState,
        minutes: row.countedMinutes,
        approvedMinutes: row.dayMinutes + row.nightMinutes,
        dayMinutes: row.dayMinutes,
        nightMinutes: row.nightMinutes,
        ...percents(row),
        decidedBy: person(row.decidedById),
        decidedAt: row.decidedAt.toISOString(),
        note: row.note,
        changed: now?.minutes !== row.countedMinutes,
        payslip: row.slip && {
          month: `${row.slip.period.year}-${String(row.slip.period.month).padStart(2, "0")}`,
          approved: isApproved(row.slip.period.status),
        },
        amount:
          row.amount && hasPermission(actor, "hr.payroll.read", row.branchId)
            ? fmt(row.amount)
            : null,
        actions: {
          decide: false,
          undo:
            !own &&
            this.mayDecide(actor, row.branchId) &&
            (status === undefined || status === "CALCULATED"),
        },
      };
    });
  }

  private async log(
    tx: Tx,
    action: string,
    id: string,
    branchId: string,
    data: Prisma.InputJsonObject,
  ): Promise<void> {
    await this.audit.record(
      { action, entity: "overtime_approval", entityId: id, branchId, data },
      tx,
    );
  }
}

const isApproved = (status: string): boolean =>
  status === "APPROVED" || status === "CLOSED";

const percents = (
  rules: Pick<PayExtraRules, "dayPercent" | "nightPercent">,
) => ({
  dayPercent: rules.dayPercent.toString(),
  nightPercent: rules.nightPercent.toString(),
});

const total = (
  items: readonly OvertimeResponse[],
  key: "minutes" | "approvedMinutes",
): number => items.reduce((sum, item) => sum + item[key], 0);
