import type { Prisma } from "@prisma/client";
import { addDays, fromDbDate, toDbDate, todayIn } from "../common/dates";
import {
  buildDayRows,
  MATCH_AFTER_MS,
  MATCH_BEFORE_MS,
} from "../hr/shift-math";
import type { PrismaService } from "../prisma/prisma.service";
import {
  DEFAULT_PAY_EXTRA_RULES,
  type PayExtraRules,
} from "./pay-extras.rules";

// PAY-EXTRAS-01: the overtime the attendance already counts (HR-SHIFTS-03), one entry for each shift that allows it and
// ended with a later clock-out. The page, a decision, the approvals center and the bell all read it here, so a corrected
// clock-out changes all of them at once.

type Db = Prisma.TransactionClient | PrismaService;

export interface OvertimeDay {
  shiftId: string;
  branchId: string;
  employeeProfileId: string;
  employeeName: string;
  employeeUserId: string | null;
  workDate: string;
  shiftName: string;
  shiftStartsAt: Date;
  firstIn: Date | null;
  /** The end of the shift. */
  from: Date;
  /** The last clock-out. */
  to: Date;
  minutes: number;
}

export async function payExtraRules(
  db: Db,
  branchId: string,
): Promise<PayExtraRules> {
  return (
    (await db.payExtraSettings.findUnique({ where: { branchId } })) ??
    DEFAULT_PAY_EXTRA_RULES
  );
}

/** Every counted overtime of the branch between two work dates, however short. Lateness plays no part here. */
export async function overtimeDays(
  db: Db,
  branch: { id: string; timezone: string },
  filter: {
    from: string;
    to: string;
    employeeProfileId?: string;
    shiftId?: string;
  },
  now: Date,
): Promise<OvertimeDay[]> {
  const allowed = await db.employeeShift.findMany({
    where: {
      branchId: branch.id,
      overtimeAllowed: true,
      workDate: { gte: toDbDate(filter.from), lte: toDbDate(filter.to) },
      endsAt: { lt: now },
      ...(filter.shiftId ? { id: filter.shiftId } : {}),
      ...(filter.employeeProfileId
        ? { employeeProfileId: filter.employeeProfileId }
        : {}),
    },
    select: { id: true, employeeProfileId: true },
  });
  if (allowed.length === 0) return [];
  const people = [...new Set(allowed.map((shift) => shift.employeeProfileId))];
  // A clock-out belongs to the closest shift, so the neighbouring days are read too.
  const shifts = await db.employeeShift.findMany({
    where: {
      branchId: branch.id,
      employeeProfileId: { in: people },
      workDate: {
        gte: toDbDate(addDays(filter.from, -2)),
        lte: toDbDate(addDays(filter.to, 2)),
      },
    },
    select: {
      id: true,
      employeeProfileId: true,
      workDate: true,
      name: true,
      color: true,
      startsAt: true,
      endsAt: true,
      breakMinutes: true,
      kind: true,
      overtimeAllowed: true,
      employeeProfile: { select: { fullName: true, userId: true } },
    },
  });
  const starts = Math.min(...shifts.map((shift) => shift.startsAt.getTime()));
  const ends = Math.max(...shifts.map((shift) => shift.endsAt.getTime()));
  const events = await db.employeeAttendanceEvent.findMany({
    where: {
      branchId: branch.id,
      employeeProfileId: { in: people },
      voidedAt: null,
      occurredAt: {
        gte: new Date(starts - MATCH_BEFORE_MS),
        lte: new Date(ends + MATCH_AFTER_MS),
      },
    },
    select: { id: true, type: true, occurredAt: true, employeeProfileId: true },
    orderBy: { occurredAt: "asc" },
  });
  const wanted = new Set(allowed.map((shift) => shift.id));
  const days: OvertimeDay[] = [];
  for (const employeeProfileId of people) {
    const own = shifts.filter(
      (shift) => shift.employeeProfileId === employeeProfileId,
    );
    const rows = buildDayRows(
      own.map((shift) => ({ ...shift, workDate: fromDbDate(shift.workDate) })),
      events.filter((event) => event.employeeProfileId === employeeProfileId),
      { lateMinutes: 0, earlyLeaveMinutes: 0 },
      now,
      (instant) => todayIn(branch.timezone, instant),
    );
    for (const row of rows) {
      const shift = row.shift && own.find((one) => one.id === row.shift?.id);
      if (
        !shift ||
        !wanted.has(shift.id) ||
        !row.lastOut ||
        row.overtimeMinutes < 1
      )
        continue;
      days.push({
        shiftId: shift.id,
        branchId: branch.id,
        employeeProfileId,
        employeeName: shift.employeeProfile.fullName,
        employeeUserId: shift.employeeProfile.userId,
        workDate: row.workDate,
        shiftName: shift.name,
        shiftStartsAt: shift.startsAt,
        firstIn: row.firstIn,
        from: shift.endsAt,
        to: row.lastOut,
        minutes: row.overtimeMinutes,
      });
    }
  }
  return days.sort((a, b) => b.from.getTime() - a.from.getTime());
}

interface Decided {
  employeeProfileId: string;
  fromAt: Date;
  toAt: Date;
}

/** Whether any part of these minutes was decided already, even when the plan's shift was replaced since. */
export function isDecided(
  day: Pick<OvertimeDay, "employeeProfileId" | "from" | "to">,
  decisions: readonly Decided[],
): boolean {
  return decisions.some(
    (one) =>
      one.employeeProfileId === day.employeeProfileId &&
      one.fromAt < day.to &&
      one.toAt > day.from,
  );
}

/**
 * What still waits for a manager at a branch: long enough to count and not decided. Nothing while overtime is switched
 * off there.
 */
export async function waitingOvertime(
  db: Db,
  branch: { id: string; timezone: string },
  filter: { from: string; to: string },
  now: Date,
): Promise<OvertimeDay[]> {
  const rules = await payExtraRules(db, branch.id);
  if (!rules.overtimeEnabled) return [];
  const days = (await overtimeDays(db, branch, filter, now)).filter(
    (day) => day.minutes >= rules.minMinutes,
  );
  if (days.length === 0) return [];
  const decisions = await db.overtimeApproval.findMany({
    where: {
      employeeProfileId: { in: days.map((day) => day.employeeProfileId) },
      workDate: {
        gte: toDbDate(addDays(filter.from, -2)),
        lte: toDbDate(addDays(filter.to, 2)),
      },
    },
    select: { employeeProfileId: true, fromAt: true, toAt: true },
  });
  return days.filter((day) => !isDecided(day, decisions));
}
