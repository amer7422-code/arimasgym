import { BadRequestException, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { hasPermission, type StaffContext } from "../../auth/staff-scope";
import { addDays, fromDbDate, toDbDate } from "../../common/dates";
import type { PrismaService } from "../../prisma/prisma.service";
import type { ScreenLayout } from "../../screen-layouts/screen-layouts";
import { approvedLeaveDays } from "../leave-days";
import type { PermitKind } from "../permits";
import type { ShiftRow } from "../shifts.service";
import {
  minutesOf,
  OPEN_SWAPS,
  permitRights,
  swapProblem,
  swapRights,
  type PermitStatus,
  type PersonTime,
  type Slot,
  type SwapKind,
  type SwapStatus,
} from "./shift-request-rules";
import type { PermitResponse, SwapResponse } from "./shift-requests.response";

export type Tx = Prisma.TransactionClient;
export type Db = Tx | PrismaService;
export type Name = (id: string) => { id: string; name: string | null };

const PERSON = { select: { id: true, fullName: true, userId: true } } as const;
const BRANCH = { select: { name: true, timezone: true } } as const;
const OWNER = { select: { employeeProfileId: true } } as const;

export const SWAP = {
  branch: BRANCH,
  requester: PERSON,
  colleague: PERSON,
  shift: OWNER,
  colleagueShift: OWNER,
} as const satisfies Prisma.ShiftSwapRequestInclude;
export type SwapRow = Prisma.ShiftSwapRequestGetPayload<{
  include: typeof SWAP;
}>;

export const PERMIT = {
  branch: BRANCH,
  employeeProfile: PERSON,
} as const satisfies Prisma.TimePermitInclude;
export type PermitRow = Prisma.TimePermitGetPayload<{
  include: typeof PERMIT;
}>;

const person = (p: {
  id: string;
  fullName: string;
  userId: string | null;
}) => ({
  employeeProfileId: p.id,
  fullName: p.fullName,
  userId: p.userId,
});
const iso = (value: Date | null) => value?.toISOString() ?? null;

export function toSwap(
  actor: StaffContext,
  r: SwapRow,
  name: Name,
  now: Date,
): SwapResponse {
  const problem = swapProblem(r, now);
  return {
    id: r.id,
    branchId: r.branchId,
    branchName: r.branch.name,
    timeZone: r.branch.timezone,
    kind: r.kind as SwapKind,
    status: r.status as SwapStatus,
    problem,
    requester: person(r.requester),
    colleague: person(r.colleague),
    shift: {
      name: r.shiftName,
      workDate: fromDbDate(r.shiftOn),
      startsAt: r.shiftStartsAt.toISOString(),
      endsAt: r.shiftEndsAt.toISOString(),
    },
    colleagueShift:
      r.colleagueShiftName &&
      r.colleagueShiftOn &&
      r.colleagueShiftStartsAt &&
      r.colleagueShiftEndsAt
        ? {
            name: r.colleagueShiftName,
            workDate: fromDbDate(r.colleagueShiftOn),
            startsAt: r.colleagueShiftStartsAt.toISOString(),
            endsAt: r.colleagueShiftEndsAt.toISOString(),
          }
        : null,
    reason: r.reason,
    answeredAt: iso(r.answeredAt),
    answerNote: r.answerNote,
    decidedByName: r.decidedById ? name(r.decidedById).name : null,
    decidedAt: iso(r.decidedAt),
    decisionNote: r.decisionNote,
    cancelledAt: iso(r.cancelledAt),
    createdAt: r.createdAt.toISOString(),
    can: swapRights(r.status, problem, {
      isRequester: r.requester.userId === actor.userId,
      isColleague: r.colleague.userId === actor.userId,
      approves: hasPermission(actor, "hr.swaps.approve", r.branchId),
    }),
  };
}

export function toPermit(
  actor: StaffContext,
  r: PermitRow,
  name: Name,
): PermitResponse {
  return {
    id: r.id,
    branchId: r.branchId,
    branchName: r.branch.name,
    timeZone: r.branch.timezone,
    kind: r.kind as PermitKind,
    status: r.status as PermitStatus,
    employee: person(r.employeeProfile),
    shift: {
      name: r.shiftName,
      workDate: fromDbDate(r.workDate),
      startsAt: r.shiftStartsAt.toISOString(),
      endsAt: r.shiftEndsAt.toISOString(),
    },
    fromAt: r.fromAt.toISOString(),
    toAt: r.toAt.toISOString(),
    minutes: minutesOf(r),
    reason: r.reason,
    requestedByName: name(r.requestedById).name,
    decidedByName: r.decidedById ? name(r.decidedById).name : null,
    decidedAt: iso(r.decidedAt),
    decisionNote: r.decisionNote,
    cancelledByName: r.cancelledById ? name(r.cancelledById).name : null,
    cancelledAt: iso(r.cancelledAt),
    createdAt: r.createdAt.toISOString(),
    can: permitRights(r.status, {
      own: r.employeeProfile.userId === actor.userId,
      approves: hasPermission(actor, "hr.permits.approve", r.branchId),
    }),
  };
}

/** Open requests that can still go on: no shift started and none was removed from the plan. */
export function liveSwaps(now: Date): Prisma.ShiftSwapRequestWhereInput {
  return {
    status: { in: OPEN_SWAPS },
    expiresAt: { gt: now },
    shiftId: { not: null },
    OR: [{ kind: "COVER" }, { colleagueShiftId: { not: null } }],
  };
}

/** The caller's employee file. */
export async function ownProfile(
  db: Db,
  actor: StaffContext,
): Promise<{ id: string; fullName: string }> {
  const profile = await db.employeeProfile.findUnique({
    where: { userId: actor.userId },
    select: { id: true, fullName: true },
  });
  if (!profile)
    throw new NotFoundException(
      "Your account has no employee file yet; ask your manager to add one",
    );
  return profile;
}

/** One writer at a time per person, in the same order as the planner, so two writers never wait for each other. */
export async function lockProfiles(tx: Tx, ids: string[]): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "employee_profiles" WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
}

export function toSlot(s: ShiftRow): Slot {
  return {
    id: s.id,
    workDate: fromDbDate(s.workDate),
    startsAt: s.startsAt,
    endsAt: s.endsAt,
  };
}

/** Each person's shifts at every branch, days at this branch and approved leave, from one day to another. */
export async function peopleTime(
  db: Db,
  branchId: string,
  ids: string[],
  from: string,
  to: string,
): Promise<Map<string, PersonTime>> {
  const [shifts, placements, leaves] = await Promise.all([
    db.employeeShift.findMany({
      where: {
        employeeProfileId: { in: ids },
        // A night shift of the day before may reach into the first day.
        workDate: {
          gte: toDbDate(addDays(from, -1)),
          lte: toDbDate(addDays(to, 1)),
        },
      },
      select: {
        id: true,
        employeeProfileId: true,
        workDate: true,
        startsAt: true,
        endsAt: true,
      },
    }),
    db.employmentPlacement.findMany({
      where: {
        branchId,
        employeeProfileId: { in: ids },
        startsOn: { lte: toDbDate(to) },
        OR: [{ endsOn: null }, { endsOn: { gte: toDbDate(from) } }],
      },
      select: { employeeProfileId: true, startsOn: true, endsOn: true },
    }),
    approvedLeaveDays(db, ids, from, to),
  ]);
  return new Map(
    ids.map((id) => [
      id,
      {
        shifts: shifts
          .filter((s) => s.employeeProfileId === id)
          .map((s) => ({
            id: s.id,
            workDate: fromDbDate(s.workDate),
            startsAt: s.startsAt,
            endsAt: s.endsAt,
          })),
        placements: placements
          .filter((p) => p.employeeProfileId === id)
          .map((p) => ({
            startsOn: fromDbDate(p.startsOn),
            endsOn: p.endsOn ? fromDbDate(p.endsOn) : null,
          })),
        leaveDates: new Set(
          leaves.filter((l) => l.employeeProfileId === id).map((l) => l.date),
        ),
      },
    ]),
  );
}

/** What Settings > Customise the page says about the reason. */
export function reasonFrom(
  layout: ScreenLayout,
  reason: string | null | undefined,
): string | null {
  if (layout.fields.reason === "HIDDEN") return null;
  if (layout.fields.reason === "REQUIRED" && !reason)
    throw new BadRequestException("Write the reason of the request");
  return reason ?? null;
}
