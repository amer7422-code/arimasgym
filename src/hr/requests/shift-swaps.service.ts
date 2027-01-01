import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AuditService } from "../../audit/audit.service";
import { branchStaff } from "../../auth/branch-staff";
import {
  assertBranch,
  canAccessBranch,
  hasPermission,
  type StaffContext,
} from "../../auth/staff-scope";
import { fromDbDate } from "../../common/dates";
import { names } from "../../feedback/feedback.common";
import { PrismaService } from "../../prisma/prisma.service";
import { loadScreenLayout } from "../../screen-layouts/screen-layouts";
import { SHIFT_SELECT, ShiftsService } from "../shifts.service";
import {
  exchangeObstacle,
  OPEN_SWAPS,
  swapProblem,
  type Obstacle,
  type PersonTime,
  type Slot,
} from "./shift-request-rules";
import {
  lockProfiles,
  ownProfile,
  peopleTime,
  reasonFrom,
  SWAP,
  toSlot,
  toSwap,
  type SwapRow,
  type Tx,
} from "./shift-requests.common";
import type { AnswerSwapDto, CreateSwapDto } from "./shift-requests.dto";
import type { SwapResponse } from "./shift-requests.response";

// SHIFT-SWAP-01: a staff member asks a colleague of the same branch to exchange shifts or to cover one. The colleague
// answers, then a manager who is neither of the two decides. Approving moves the planned shifts to their new owners after
// every rule of the planner is checked again: both work at the branch that day, nobody is on leave and no shift overlaps.
//
// Locks are taken in one order everywhere: people, then their shifts, then the request. The planner does the same.

const NOT_FOUND = "Swap request not found";
const GONE = "The request can no longer be decided: ";

const WORDS: Record<Obstacle, string> = {
  NOT_PLACED: "does not work at this branch that day",
  ON_LEAVE: "is on leave that day",
  BUSY: "already has another shift at that time",
};

function assertPossible(
  mine: { person: PersonTime; shift: Slot },
  theirs: { person: PersonTime; shift: Slot | null },
): void {
  const found = exchangeObstacle(mine, theirs);
  if (!found) return;
  const who = found.whose === "COLLEAGUE" ? "The colleague" : "The requester";
  throw new ConflictException(`${who} ${WORDS[found.obstacle]}`);
}

@Injectable()
export class ShiftSwapsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly shifts: ShiftsService,
  ) {}

  async create(
    actor: StaffContext,
    dto: CreateSwapDto,
    now = new Date(),
  ): Promise<SwapResponse> {
    const kind = dto.colleagueShiftId ? "SWAP" : "COVER";
    return this.prisma.$transaction(async (tx) => {
      const me = await ownProfile(tx, actor);
      if (dto.colleagueId === me.id)
        throw new BadRequestException("Choose a colleague, not yourself");
      await lockProfiles(tx, [me.id, dto.colleagueId]);
      const shift = await tx.employeeShift.findUnique({
        where: { id: dto.shiftId },
        select: SHIFT_SELECT,
      });
      if (!shift || shift.employeeProfileId !== me.id)
        throw new NotFoundException("Shift not found");
      assertBranch(actor, shift.branchId);
      const layout = await loadScreenLayout(tx, "shiftRequests");
      if (layout.buttons[kind === "SWAP" ? "swap" : "cover"] === "HIDDEN")
        throw new ForbiddenException("This kind of request is switched off");
      const reason = reasonFrom(layout, dto.reason);

      const colleague = await tx.employeeProfile.findUnique({
        where: { id: dto.colleagueId },
        select: { id: true, userId: true },
      });
      const canAnswer =
        colleague?.userId &&
        (await branchStaff(tx, shift.branchId)).some(
          (one) =>
            one.id === colleague.userId &&
            hasPermission(one.context, "hr.requests.create", shift.branchId),
        );
      if (!colleague || !canAnswer)
        throw new BadRequestException(
          "The colleague has no account at this branch that can answer",
        );

      const theirs = dto.colleagueShiftId
        ? await tx.employeeShift.findUnique({
            where: { id: dto.colleagueShiftId },
            select: SHIFT_SELECT,
          })
        : null;
      if (
        dto.colleagueShiftId &&
        (!theirs ||
          theirs.employeeProfileId !== colleague.id ||
          theirs.branchId !== shift.branchId)
      )
        throw new NotFoundException("The colleague's shift was not found");
      if (
        theirs &&
        theirs.startsAt.getTime() === shift.startsAt.getTime() &&
        theirs.endsAt.getTime() === shift.endsAt.getTime()
      )
        throw new BadRequestException("The two shifts are at the same time");

      const expiresAt =
        theirs && theirs.startsAt < shift.startsAt
          ? theirs.startsAt
          : shift.startsAt;
      if (expiresAt <= now)
        throw new BadRequestException("A shift that started cannot be swapped");
      const { swapNoticeHours } = await this.shifts.settingsOf(
        tx,
        shift.branchId,
      );
      if (expiresAt.getTime() - now.getTime() < swapNoticeHours * 3_600_000)
        throw new BadRequestException(
          `A swap is asked for at least ${swapNoticeHours} hours before the shift`,
        );

      const ids = [shift.id, ...(theirs ? [theirs.id] : [])];
      const open = await tx.shiftSwapRequest.findFirst({
        where: {
          status: { in: OPEN_SWAPS },
          expiresAt: { gt: now },
          OR: [{ shiftId: { in: ids } }, { colleagueShiftId: { in: ids } }],
        },
        select: { id: true },
      });
      if (open)
        throw new ConflictException("One of the shifts is in another request");
      await this.assertFits(tx, shift.branchId, me.id, colleague.id, {
        mine: toSlot(shift),
        theirs: theirs ? toSlot(theirs) : null,
      });

      const row = await tx.shiftSwapRequest.create({
        data: {
          branchId: shift.branchId,
          kind,
          requesterId: me.id,
          colleagueId: colleague.id,
          shiftId: shift.id,
          shiftName: shift.name,
          shiftOn: shift.workDate,
          shiftStartsAt: shift.startsAt,
          shiftEndsAt: shift.endsAt,
          ...(theirs
            ? {
                colleagueShiftId: theirs.id,
                colleagueShiftName: theirs.name,
                colleagueShiftOn: theirs.workDate,
                colleagueShiftStartsAt: theirs.startsAt,
                colleagueShiftEndsAt: theirs.endsAt,
              }
            : {}),
          expiresAt,
          reason,
          requestedById: actor.userId,
          createdAt: now,
        },
        include: SWAP,
      });
      await this.record(tx, "HR_SHIFT_SWAP_REQUESTED", row);
      return this.view(tx, actor, row, now);
    });
  }

  /** The colleague says yes or no. After a yes they may still step back until the manager decides. */
  async answer(
    actor: StaffContext,
    id: string,
    dto: AnswerSwapDto,
    now = new Date(),
  ): Promise<SwapResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.locked(tx, id);
      if (row.colleague.userId !== actor.userId)
        throw new NotFoundException(NOT_FOUND);
      const waits =
        row.status === "WAITING_COLLEAGUE" ||
        (!dto.accept && row.status === "WAITING_MANAGER");
      if (!waits)
        throw new BadRequestException("The request was already answered");
      this.assertCurrent(row, now);
      const answered = await tx.shiftSwapRequest.update({
        where: { id },
        data: {
          status: dto.accept ? "WAITING_MANAGER" : "DECLINED",
          answeredAt: now,
          answerNote: dto.note ?? null,
        },
        include: SWAP,
      });
      await this.record(
        tx,
        dto.accept ? "HR_SHIFT_SWAP_ACCEPTED" : "HR_SHIFT_SWAP_DECLINED",
        answered,
      );
      return this.view(tx, actor, answered, now);
    });
  }

  async approve(
    actor: StaffContext,
    id: string,
    note: string | null,
    now = new Date(),
  ): Promise<SwapResponse> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.shiftSwapRequest.findUnique({
        where: { id },
        select: {
          requesterId: true,
          colleagueId: true,
          shiftId: true,
          colleagueShiftId: true,
        },
      });
      if (!found) throw new NotFoundException(NOT_FOUND);
      await lockProfiles(tx, [found.requesterId, found.colleagueId]);
      const ids = [found.shiftId, found.colleagueShiftId].filter(
        (one): one is string => one !== null,
      );
      await tx.$queryRaw`SELECT id FROM "employee_shifts" WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
      const row = await this.toDecide(tx, actor, id);
      this.assertCurrent(row, now);

      const planned = await tx.employeeShift.findMany({
        where: { id: { in: ids } },
        select: SHIFT_SELECT,
      });
      const mine = planned.find((s) => s.id === row.shiftId);
      const theirs = planned.find((s) => s.id === row.colleagueShiftId) ?? null;
      if (!mine || (row.kind === "SWAP" && !theirs))
        throw new ConflictException(`${GONE}the plan changed`);
      await this.assertFits(
        tx,
        row.branchId,
        row.requesterId,
        row.colleagueId,
        { mine: toSlot(mine), theirs: theirs ? toSlot(theirs) : null },
      );

      await tx.employeeShift.update({
        where: { id: mine.id },
        data: { employeeProfileId: row.colleagueId },
      });
      if (theirs)
        await tx.employeeShift.update({
          where: { id: theirs.id },
          data: { employeeProfileId: row.requesterId },
        });
      const approved = await tx.shiftSwapRequest.update({
        where: { id },
        data: {
          status: "APPROVED",
          decidedById: actor.userId,
          decidedAt: now,
          decisionNote: note,
        },
        include: SWAP,
      });
      await this.record(tx, "HR_SHIFT_SWAP_APPROVED", approved);
      return this.view(tx, actor, approved, now);
    });
  }

  async reject(
    actor: StaffContext,
    id: string,
    note: string,
    now = new Date(),
  ): Promise<SwapResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.toDecide(tx, actor, id);
      const row = await tx.shiftSwapRequest.update({
        where: { id },
        data: {
          status: "REJECTED",
          decidedById: actor.userId,
          decidedAt: now,
          decisionNote: note,
        },
        include: SWAP,
      });
      await this.record(tx, "HR_SHIFT_SWAP_REJECTED", row);
      return this.view(tx, actor, row, now);
    });
  }

  /** The one who asked takes it back while it waits. An approved swap is changed in the planner. */
  async cancel(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<SwapResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.locked(tx, id);
      if (row.requester.userId !== actor.userId)
        throw new NotFoundException(NOT_FOUND);
      if (!OPEN_SWAPS.some((status) => status === row.status))
        throw new BadRequestException("The request was already decided");
      const cancelled = await tx.shiftSwapRequest.update({
        where: { id },
        data: { status: "CANCELLED", cancelledAt: now },
        include: SWAP,
      });
      await this.record(tx, "HR_SHIFT_SWAP_CANCELLED", cancelled);
      return this.view(tx, actor, cancelled, now);
    });
  }

  private async assertFits(
    tx: Tx,
    branchId: string,
    requesterId: string,
    colleagueId: string,
    slots: { mine: Slot; theirs: Slot | null },
  ): Promise<void> {
    const days = [slots.mine, slots.theirs]
      .filter((s): s is Slot => s !== null)
      .map((s) => s.workDate)
      .sort();
    const people = await peopleTime(
      tx,
      branchId,
      [requesterId, colleagueId],
      days[0] as string,
      days[days.length - 1] as string,
    );
    assertPossible(
      { person: people.get(requesterId) as PersonTime, shift: slots.mine },
      { person: people.get(colleagueId) as PersonTime, shift: slots.theirs },
    );
  }

  private assertCurrent(row: SwapRow, now: Date): void {
    const problem = swapProblem(row, now);
    if (problem === "EXPIRED")
      throw new ConflictException(`${GONE}the shift started`);
    if (problem === "CHANGED")
      throw new ConflictException(`${GONE}the plan changed`);
  }

  private async locked(tx: Tx, id: string): Promise<SwapRow> {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "shift_swap_requests" WHERE id = ${id}::uuid FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundException(NOT_FOUND);
    return tx.shiftSwapRequest.findUniqueOrThrow({
      where: { id },
      include: SWAP,
    });
  }

  private async toDecide(
    tx: Tx,
    actor: StaffContext,
    id: string,
  ): Promise<SwapRow> {
    const row = await this.locked(tx, id);
    if (!canAccessBranch(actor, row.branchId))
      throw new NotFoundException(NOT_FOUND);
    if (
      row.requester.userId === actor.userId ||
      row.colleague.userId === actor.userId
    )
      throw new ForbiddenException("Nobody decides their own swap");
    if (row.status !== "WAITING_MANAGER")
      throw new BadRequestException(
        row.status === "WAITING_COLLEAGUE"
          ? "The colleague has not answered yet"
          : "The request was already decided",
      );
    return row;
  }

  private record(tx: Tx, action: string, row: SwapRow): Promise<void> {
    return this.audit.record(
      {
        action,
        entity: "shift_swap_request",
        entityId: row.id,
        branchId: row.branchId,
        data: {
          kind: row.kind,
          requesterId: row.requesterId,
          colleagueId: row.colleagueId,
          shiftOn: fromDbDate(row.shiftOn),
          ...(row.colleagueShiftOn
            ? { colleagueShiftOn: fromDbDate(row.colleagueShiftOn) }
            : {}),
        },
      },
      tx,
    );
  }

  private async view(
    tx: Tx,
    actor: StaffContext,
    row: SwapRow,
    now: Date,
  ): Promise<SwapResponse> {
    return toSwap(actor, row, await names(tx, [row.decidedById]), now);
  }
}
