import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AuditService } from "../../audit/audit.service";
import {
  canAccessBranch,
  hasPermission,
  type StaffContext,
} from "../../auth/staff-scope";
import { addDays, fromDbDate, toDbDate, todayIn } from "../../common/dates";
import { names, openBranch } from "../../feedback/feedback.common";
import { PrismaService } from "../../prisma/prisma.service";
import { loadScreenLayout } from "../../screen-layouts/screen-layouts";
import { approvedLeaveDays } from "../leave-days";
import type { PermitKind } from "../permits";
import { SHIFT_SELECT, ShiftsService } from "../shifts.service";
import {
  minutesOf,
  monthOf,
  PERMIT_AHEAD_DAYS,
  PERMIT_BACK_DAYS,
  permitWindow,
} from "./shift-request-rules";
import {
  lockProfiles,
  PERMIT,
  reasonFrom,
  toPermit,
  type PermitRow,
  type Tx,
} from "./shift-requests.common";
import type { CreatePermitDto } from "./shift-requests.dto";
import type { PermitResponse } from "./shift-requests.response";

// SHIFT-SWAP-01: permits to arrive late, leave early or go out during a planned shift. One's own waits for a manager;
// one that a manager writes for somebody else is approved at once. Nobody decides their own. An approved permit moves the
// times that lateness and early leave are counted from (dueTimes in shift-math.ts); it changes no pay.

const NOT_FOUND = "Permit not found";
const BUTTONS: Record<PermitKind, string> = {
  LATE: "permitLate",
  EARLY: "permitEarly",
  OUT: "permitOut",
};

@Injectable()
export class TimePermitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly shifts: ShiftsService,
  ) {}

  async create(
    actor: StaffContext,
    dto: CreatePermitDto,
    now = new Date(),
  ): Promise<PermitResponse> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.employeeShift.findUnique({
        where: { id: dto.shiftId },
        select: { employeeProfileId: true },
      });
      if (!found) throw new NotFoundException("Shift not found");
      await lockProfiles(tx, [found.employeeProfileId]);
      const shift = await tx.employeeShift.findUnique({
        where: { id: dto.shiftId },
        select: {
          ...SHIFT_SELECT,
          employeeProfile: { select: { userId: true } },
        },
      });
      // Between the two reads the shift may have been removed or swapped.
      if (!shift || shift.employeeProfileId !== found.employeeProfileId)
        throw new NotFoundException("Shift not found");
      const own = shift.employeeProfile.userId === actor.userId;
      const allowed = hasPermission(
        actor,
        own ? "hr.requests.create" : "hr.permits.approve",
        shift.branchId,
      );
      // Whoever may not see the shift is not told that it exists.
      if (!allowed) throw new NotFoundException("Shift not found");

      const layout = await loadScreenLayout(tx, "shiftRequests");
      if (own && layout.buttons[BUTTONS[dto.kind]] === "HIDDEN")
        throw new ForbiddenException("This kind of request is switched off");
      const reason = reasonFrom(layout, dto.reason);

      const { timezone } = await openBranch(tx, shift.branchId, true);
      const today = todayIn(timezone, now);
      const day = fromDbDate(shift.workDate);
      if (day < addDays(today, -PERMIT_BACK_DAYS))
        throw new BadRequestException(
          `A permit is written at most ${PERMIT_BACK_DAYS} days after the shift`,
        );
      if (day > addDays(today, PERMIT_AHEAD_DAYS))
        throw new BadRequestException(
          `A permit is written at most ${PERMIT_AHEAD_DAYS} days ahead`,
        );
      const window = permitWindow(dto.kind, shift, {
        fromAt: dto.fromAt ? new Date(dto.fromAt) : undefined,
        toAt: dto.toAt ? new Date(dto.toAt) : undefined,
      });
      if (!window)
        throw new BadRequestException(
          "The permit must be inside the shift and shorter than it",
        );
      if (own)
        await this.assertLimits(
          tx,
          shift.branchId,
          shift.employeeProfileId,
          day,
          minutesOf(window),
        );
      const leave = await approvedLeaveDays(
        tx,
        [shift.employeeProfileId],
        day,
        day,
      );
      if (leave.length > 0)
        throw new ConflictException("That day is already an approved leave");
      const other = await tx.timePermit.findFirst({
        where: {
          employeeProfileId: shift.employeeProfileId,
          status: { in: ["PENDING", "APPROVED"] },
          fromAt: { lt: window.toAt },
          toAt: { gt: window.fromAt },
        },
        select: { id: true },
      });
      if (other)
        throw new ConflictException("Another permit covers part of this time");

      const row = await tx.timePermit.create({
        data: {
          branchId: shift.branchId,
          employeeProfileId: shift.employeeProfileId,
          kind: dto.kind,
          workDate: shift.workDate,
          shiftName: shift.name,
          shiftStartsAt: shift.startsAt,
          shiftEndsAt: shift.endsAt,
          ...window,
          reason,
          requestedById: actor.userId,
          createdAt: now,
          ...(own
            ? {}
            : {
                status: "APPROVED",
                decidedById: actor.userId,
                decidedAt: now,
              }),
        },
        include: PERMIT,
      });
      await this.record(tx, "HR_TIME_PERMIT_REQUESTED", row);
      if (!own) await this.record(tx, "HR_TIME_PERMIT_APPROVED", row);
      return this.view(tx, actor, row);
    });
  }

  async approve(
    actor: StaffContext,
    id: string,
    note: string | null,
    now = new Date(),
  ): Promise<PermitResponse> {
    return this.decide(actor, id, "APPROVED", note, now);
  }

  async reject(
    actor: StaffContext,
    id: string,
    note: string,
    now = new Date(),
  ): Promise<PermitResponse> {
    return this.decide(actor, id, "REJECTED", note, now);
  }

  /** One's own while it waits; an approved one of somebody else by whoever may approve permits. */
  async cancel(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<PermitResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.locked(tx, id);
      const own = row.employeeProfile.userId === actor.userId;
      if (!own && !hasPermission(actor, "hr.permits.approve", row.branchId))
        throw new NotFoundException(NOT_FOUND);
      if (own && row.status === "APPROVED")
        throw new ForbiddenException(
          "An approved permit of your own is cancelled by your manager",
        );
      if (row.status !== (own ? "PENDING" : "APPROVED"))
        throw new BadRequestException(
          own
            ? "The permit was already decided"
            : "Only an approved permit can be cancelled",
        );
      const cancelled = await tx.timePermit.update({
        where: { id },
        data: {
          status: "CANCELLED",
          cancelledById: actor.userId,
          cancelledAt: now,
        },
        include: PERMIT,
      });
      await this.record(tx, "HR_TIME_PERMIT_CANCELLED", cancelled);
      return this.view(tx, actor, cancelled);
    });
  }

  private async decide(
    actor: StaffContext,
    id: string,
    status: "APPROVED" | "REJECTED",
    note: string | null,
    now: Date,
  ): Promise<PermitResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.locked(tx, id);
      if (!canAccessBranch(actor, row.branchId))
        throw new NotFoundException(NOT_FOUND);
      if (row.employeeProfile.userId === actor.userId)
        throw new ForbiddenException("Nobody decides their own permit");
      if (row.status !== "PENDING")
        throw new BadRequestException("The permit was already decided");
      if (status === "APPROVED") {
        const shift = await tx.employeeShift.findFirst({
          where: {
            employeeProfileId: row.employeeProfileId,
            branchId: row.branchId,
            startsAt: { lte: row.fromAt },
            endsAt: { gte: row.toAt },
          },
          select: { id: true },
        });
        if (!shift)
          throw new ConflictException(
            "The person has no shift at that time any more",
          );
      }
      const decided = await tx.timePermit.update({
        where: { id },
        data: {
          status,
          decidedById: actor.userId,
          decidedAt: now,
          decisionNote: note,
        },
        include: PERMIT,
      });
      await this.record(tx, `HR_TIME_PERMIT_${status}`, decided);
      return this.view(tx, actor, decided);
    });
  }

  // The branch's limits, on what staff ask for themselves. A manager may still write one above them.
  private async assertLimits(
    tx: Tx,
    branchId: string,
    employeeProfileId: string,
    day: string,
    minutes: number,
  ): Promise<void> {
    const { permitMaxMinutes, permitsPerMonth } = await this.shifts.settingsOf(
      tx,
      branchId,
    );
    if (permitMaxMinutes !== null && minutes > permitMaxMinutes)
      throw new BadRequestException(
        `A permit is at most ${permitMaxMinutes} minutes`,
      );
    if (permitsPerMonth === null) return;
    const month = monthOf(day);
    const taken = await tx.timePermit.count({
      where: {
        employeeProfileId,
        branchId,
        status: { in: ["PENDING", "APPROVED"] },
        workDate: { gte: toDbDate(month.from), lt: toDbDate(month.until) },
      },
    });
    if (taken >= permitsPerMonth)
      throw new BadRequestException(
        `No permits left this month: ${permitsPerMonth} a month`,
      );
  }

  private async locked(tx: Tx, id: string): Promise<PermitRow> {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "time_permits" WHERE id = ${id}::uuid FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundException(NOT_FOUND);
    return tx.timePermit.findUniqueOrThrow({ where: { id }, include: PERMIT });
  }

  private record(tx: Tx, action: string, row: PermitRow): Promise<void> {
    return this.audit.record(
      {
        action,
        entity: "time_permit",
        entityId: row.id,
        branchId: row.branchId,
        data: {
          kind: row.kind,
          employeeProfileId: row.employeeProfileId,
          workDate: fromDbDate(row.workDate),
          minutes: minutesOf(row),
        },
      },
      tx,
    );
  }

  private async view(
    tx: Tx,
    actor: StaffContext,
    row: PermitRow,
  ): Promise<PermitResponse> {
    return toPermit(
      actor,
      row,
      await names(tx, [row.requestedById, row.decidedById, row.cancelledById]),
    );
  }
}
