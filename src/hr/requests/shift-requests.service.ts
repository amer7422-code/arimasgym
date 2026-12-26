import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { branchStaff } from "../../auth/branch-staff";
import {
  assertBranch,
  branchFilter,
  canAccessBranch,
  hasPermission,
  type StaffContext,
} from "../../auth/staff-scope";
import { addDays, fromDbDate, toDbDate, todayIn } from "../../common/dates";
import { names } from "../../feedback/feedback.common";
import { PrismaService } from "../../prisma/prisma.service";
import { approvedLeaveDays } from "../leave-days";
import type { PermitKind } from "../permits";
import {
  employeesAt,
  SHIFT_SELECT,
  ShiftsService,
  toShiftResponse,
} from "../shifts.service";
import {
  AHEAD_DAYS,
  exchangeObstacle,
  monthOf,
  obstacleFor,
  OPEN_SWAPS,
  PERMIT_BACK_DAYS,
  type PersonTime,
} from "./shift-request-rules";
import {
  liveSwaps,
  ownProfile,
  peopleTime,
  PERMIT,
  SWAP,
  toPermit,
  toSlot,
  toSwap,
  type PermitRow,
  type SwapRow,
} from "./shift-requests.common";
import type { ShiftRequestsQueryDto } from "./shift-requests.dto";
import type {
  MyShift,
  MyShiftRequestsResponse,
  PermitResponse,
  ShiftRequestsResponse,
  SwapColleague,
  SwapColleaguesResponse,
  SwapResponse,
} from "./shift-requests.response";

// SHIFT-SWAP-01: what each person sees. Staff see their own shifts and requests and what a colleague asked of them;
// whoever approves swaps or permits sees the branch's requests of that kind. A staff app can use the routes as they are.

const HISTORY_DAYS = 90;
const LIMIT = 200;

@Injectable()
export class ShiftRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shifts: ShiftsService,
  ) {}

  async mine(
    actor: StaffContext,
    now = new Date(),
  ): Promise<MyShiftRequestsResponse> {
    const me = await ownProfile(this.prisma, actor);
    const today = todayIn("UTC", now);
    // A day more on both sides, because the branch may be in another day than UTC; cut per branch below.
    const from = addDays(today, -PERMIT_BACK_DAYS - 1);
    const to = addDays(today, AHEAD_DAYS + 1);
    const since = new Date(now.getTime() - HISTORY_DAYS * 86_400_000);
    const inScope = branchFilter(actor);
    const [shiftRows, placements, asked, swaps, permits] = await Promise.all([
      this.prisma.employeeShift.findMany({
        where: {
          employeeProfileId: me.id,
          ...inScope,
          workDate: { gte: toDbDate(from), lte: toDbDate(to) },
        },
        select: SHIFT_SELECT,
        orderBy: { startsAt: "asc" },
      }),
      this.prisma.employmentPlacement.findMany({
        where: {
          employeeProfileId: me.id,
          ...inScope,
          startsOn: { lte: toDbDate(today) },
          OR: [{ endsOn: null }, { endsOn: { gte: toDbDate(today) } }],
        },
        select: { branchId: true },
      }),
      this.prisma.shiftSwapRequest.findMany({
        where: { colleagueId: me.id, ...inScope, ...liveSwaps(now) },
        include: SWAP,
        orderBy: { expiresAt: "asc" },
      }),
      this.prisma.shiftSwapRequest.findMany({
        where: { requesterId: me.id, createdAt: { gte: since } },
        include: SWAP,
        orderBy: { createdAt: "desc" },
        take: LIMIT,
      }),
      this.prisma.timePermit.findMany({
        where: {
          employeeProfileId: me.id,
          OR: [
            { createdAt: { gte: since } },
            { workDate: { gte: toDbDate(from) } },
          ],
        },
        include: PERMIT,
        orderBy: { createdAt: "desc" },
        take: LIMIT,
      }),
    ]);
    const branchIds = [
      ...new Set([...shiftRows, ...placements].map((one) => one.branchId)),
    ];
    const branchRows = await this.prisma.branch.findMany({
      where: { id: { in: branchIds }, isActive: true },
      select: { id: true, name: true, timezone: true },
      orderBy: { name: "asc" },
    });
    const leaves = await approvedLeaveDays(this.prisma, [me.id], from, to);
    const branches = await Promise.all(
      branchRows.map(async (branch) => {
        const settings = await this.shifts.settingsOf(this.prisma, branch.id);
        const month = monthOf(todayIn(branch.timezone, now));
        return {
          id: branch.id,
          name: branch.name,
          timeZone: branch.timezone,
          permitMaxMinutes: settings.permitMaxMinutes,
          permitsPerMonth: settings.permitsPerMonth,
          permitsThisMonth: await this.prisma.timePermit.count({
            where: {
              employeeProfileId: me.id,
              branchId: branch.id,
              status: { in: ["PENDING", "APPROVED"] },
              workDate: {
                gte: toDbDate(month.from),
                lt: toDbDate(month.until),
              },
            },
          }),
          swapNoticeHours: settings.swapNoticeHours,
        };
      }),
    );
    const open = [...asked, ...swaps];
    const shifts = shiftRows.flatMap((row): MyShift[] => {
      const branch = branches.find((b) => b.id === row.branchId);
      if (!branch) return [];
      const day = fromDbDate(row.workDate);
      const here = todayIn(branch.timeZone, now);
      if (
        day < addDays(here, -PERMIT_BACK_DAYS) ||
        day > addDays(here, AHEAD_DAYS)
      )
        return [];
      return [
        {
          ...toShiftResponse(row),
          onLeave: leaves.some((l) => l.date === day),
          openSwapId:
            open.find(
              (one) =>
                OPEN_SWAPS.some((status) => status === one.status) &&
                one.expiresAt > now &&
                (one.shiftId === row.id || one.colleagueShiftId === row.id),
            )?.id ?? null,
          permits: permits
            .filter(
              (p) =>
                (p.status === "PENDING" || p.status === "APPROVED") &&
                p.branchId === row.branchId &&
                p.fromAt < row.endsAt &&
                p.toAt > row.startsAt,
            )
            .map((p) => ({
              id: p.id,
              kind: p.kind as PermitKind,
              status: p.status as "PENDING" | "APPROVED",
              fromAt: p.fromAt.toISOString(),
              toAt: p.toAt.toISOString(),
            })),
        },
      ];
    });
    return {
      employeeProfileId: me.id,
      fullName: me.fullName,
      branches,
      shifts,
      asked: await this.swapViews(actor, asked, now),
      swaps: await this.swapViews(actor, swaps, now),
      permits: await this.permitViews(actor, permits),
    };
  }

  /** Whom the caller can ask about one of their shifts, and which of their shifts could be exchanged for it. */
  async colleagues(
    actor: StaffContext,
    shiftId: string,
    now = new Date(),
  ): Promise<SwapColleaguesResponse> {
    const me = await ownProfile(this.prisma, actor);
    const row = await this.prisma.employeeShift.findUnique({
      where: { id: shiftId },
      select: { ...SHIFT_SELECT, branch: { select: { timezone: true } } },
    });
    if (
      !row ||
      row.employeeProfileId !== me.id ||
      !canAccessBranch(actor, row.branchId)
    )
      throw new NotFoundException("Shift not found");
    if (row.startsAt <= now) return { shiftId, colleagues: [] };
    const day = fromDbDate(row.workDate);
    const today = todayIn(row.branch.timezone, now);
    const ahead = addDays(today, AHEAD_DAYS);
    const until = day > ahead ? day : ahead;
    const [staff, employees, settings] = await Promise.all([
      branchStaff(this.prisma, row.branchId),
      employeesAt(this.prisma, row.branchId, day, day),
      this.shifts.settingsOf(this.prisma, row.branchId),
    ]);
    const answers = new Set(
      staff
        .filter((one) =>
          hasPermission(one.context, "hr.requests.create", row.branchId),
        )
        .map((one) => one.id),
    );
    const others = employees.filter(
      (e) =>
        e.employeeProfileId !== me.id &&
        e.userId !== null &&
        answers.has(e.userId),
    );
    if (others.length === 0) return { shiftId, colleagues: [] };
    const ids = others.map((e) => e.employeeProfileId);
    const earliest = new Date(
      now.getTime() + settings.swapNoticeHours * 3_600_000,
    );
    const [people, theirRows, open] = await Promise.all([
      peopleTime(this.prisma, row.branchId, [me.id, ...ids], today, until),
      this.prisma.employeeShift.findMany({
        where: {
          branchId: row.branchId,
          employeeProfileId: { in: ids },
          startsAt: { gt: earliest },
          workDate: { lte: toDbDate(ahead) },
        },
        select: SHIFT_SELECT,
        orderBy: { startsAt: "asc" },
      }),
      this.prisma.shiftSwapRequest.findMany({
        where: { branchId: row.branchId, ...liveSwaps(now) },
        select: { shiftId: true, colleagueShiftId: true },
      }),
    ]);
    const taken = new Set(open.flatMap((o) => [o.shiftId, o.colleagueShiftId]));
    const mine = {
      person: people.get(me.id) as PersonTime,
      shift: toSlot(row),
    };
    return {
      shiftId,
      colleagues: others.map((employee): SwapColleague => {
        const person = people.get(employee.employeeProfileId) as PersonTime;
        return {
          employeeProfileId: employee.employeeProfileId,
          fullName: employee.fullName,
          title: employee.title,
          obstacle: obstacleFor(person, mine.shift, []),
          shifts: theirRows
            .filter(
              (s) =>
                s.employeeProfileId === employee.employeeProfileId &&
                !taken.has(s.id) &&
                !(
                  s.startsAt.getTime() === row.startsAt.getTime() &&
                  s.endsAt.getTime() === row.endsAt.getTime()
                ) &&
                exchangeObstacle(mine, { person, shift: toSlot(s) }) === null,
            )
            .map(toShiftResponse),
        };
      }),
    };
  }

  /** The branch's requests, for whoever decides them. */
  async list(
    actor: StaffContext,
    q: ShiftRequestsQueryDto,
    now = new Date(),
  ): Promise<ShiftRequestsResponse> {
    assertBranch(actor, q.branchId);
    const approvesSwaps = hasPermission(actor, "hr.swaps.approve", q.branchId);
    const approvesPermits = hasPermission(
      actor,
      "hr.permits.approve",
      q.branchId,
    );
    if (!approvesSwaps && !approvesPermits)
      throw new ForbiddenException(
        "The branch's requests are for whoever approves swaps or permits",
      );
    const closed = q.view === "closed";
    const since = {
      createdAt: { gte: new Date(now.getTime() - HISTORY_DAYS * 86_400_000) },
    };
    const [swaps, permits] = await Promise.all([
      approvesSwaps
        ? this.prisma.shiftSwapRequest.findMany({
            where: {
              branchId: q.branchId,
              ...(closed ? { ...since, NOT: liveSwaps(now) } : liveSwaps(now)),
            },
            include: SWAP,
            orderBy: closed ? { createdAt: "desc" } : { expiresAt: "asc" },
            take: LIMIT,
          })
        : [],
      approvesPermits
        ? this.prisma.timePermit.findMany({
            where: {
              branchId: q.branchId,
              ...(closed
                ? { ...since, status: { not: "PENDING" } }
                : { status: "PENDING" }),
            },
            include: PERMIT,
            orderBy: closed ? { createdAt: "desc" } : { fromAt: "asc" },
            take: LIMIT,
          })
        : [],
    ]);
    return {
      branchId: q.branchId,
      approvesSwaps,
      approvesPermits,
      swaps: await this.swapViews(actor, swaps, now),
      permits: await this.permitViews(actor, permits),
    };
  }

  private async swapViews(
    actor: StaffContext,
    rows: SwapRow[],
    now: Date,
  ): Promise<SwapResponse[]> {
    const name = await names(
      this.prisma,
      rows.map((r) => r.decidedById),
    );
    return rows.map((r) => toSwap(actor, r, name, now));
  }

  private async permitViews(
    actor: StaffContext,
    rows: PermitRow[],
  ): Promise<PermitResponse[]> {
    const name = await names(
      this.prisma,
      rows.flatMap((r) => [r.requestedById, r.decidedById, r.cancelledById]),
    );
    return rows.map((r) => toPermit(actor, r, name));
  }
}
