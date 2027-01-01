import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { TrainerSessionsService } from "../attendance/trainer-sessions.service";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  canAccessBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import {
  addDays,
  daysBetween,
  fromDbDate,
  isDateString,
  localMidnightUtc,
  toDbDate,
  todayIn,
} from "../common/dates";
import { PrismaService } from "../prisma/prisma.service";
import { localParts, localTimeUtc, weekdayOf } from "../services/booking-time";
import { trainerAtBranch } from "../subscriptions/sale-rules";
import { allowsBranch } from "../subscriptions/state";
import {
  TrainerAccessService,
  type TrainerBranch,
} from "./trainer-access.service";
import type {
  AppointmentDoneDto,
  AppointmentNoteDto,
  AppointmentReasonDto,
  MoveAppointmentDto,
  PlanAppointmentDto,
} from "./trainer-file.dto";
import type {
  AppointmentProblem,
  AppointmentResponse,
  MissedAppointmentsResponse,
  PlanAppointmentResponse,
  TrainerHoursResponse,
  TrainerScheduleResponse,
  TrainersTodayResponse,
} from "./trainer-file.response";
import {
  branchClock,
  busyHours,
  slotProblem,
  weeklyDates,
  type AppointmentStatus,
  type SlotDay,
} from "./trainer-rules";

// TRN-FILE-01: the trainers' schedule. A planned session is a time between a member and the trainer of their package. It
// takes no session from the package by being planned: only marking it done records one, through the same path as the
// button in the member's file (TrainerSessionsService), and only for packages that count a session when it is completed.
// Packages whose sessions the door takes keep that rule, so marking theirs done records nothing more.

const MAX_SCHEDULE_DAYS = 42;
const MAX_PERIOD_DAYS = 366;
const ROW_LIMIT = 2000;
const ENTITY = "trainer_appointment";
const ON_COMPLETION = "ON_TRAINING_COMPLETION";

const appointmentInclude = {
  trainer: { select: { fullName: true, phone: true } },
  member: { select: { id: true, memberNo: true, fullName: true } },
  subscription: {
    select: {
      trainerId: true,
      status: true,
      trainerSessionDeductionMode: true,
      remainingTrainerSessions: true,
      plan: { select: { name: true } },
    },
  },
  madeUpBy: { select: { id: true } },
} satisfies Prisma.TrainerAppointmentInclude;
type AppointmentRow = Prisma.TrainerAppointmentGetPayload<{
  include: typeof appointmentInclude;
}>;
type Tx = Prisma.TransactionClient;

function problemOf(row: AppointmentRow): AppointmentProblem | null {
  if (row.status !== "PLANNED") return null;
  if (
    row.subscription.status === "CANCELLED" ||
    row.subscription.status === "SUSPENDED"
  )
    return "SUBSCRIPTION_CLOSED";
  if (row.subscription.status === "FROZEN") return "SUBSCRIPTION_FROZEN";
  return row.subscription.trainerId === row.trainerId
    ? null
    : "TRAINER_CHANGED";
}

export function toAppointment(
  row: AppointmentRow,
  timezone: string,
): AppointmentResponse {
  const start = branchClock(row.startsAt, timezone);
  return {
    id: row.id,
    branchId: row.branchId,
    trainerId: row.trainerId,
    trainerName: row.trainer.fullName ?? row.trainer.phone,
    member: row.member,
    subscriptionId: row.subscriptionId,
    plan: row.subscription.plan.name,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    date: start.date,
    start: start.time,
    end: branchClock(row.endsAt, timezone).time,
    status: row.status as AppointmentStatus,
    note: row.note,
    reason: row.reason,
    takesSession:
      row.subscription.trainerSessionDeductionMode === ON_COMPLETION,
    sessionRecorded: row.sessionId !== null,
    makeUpForId: row.makeUpForId,
    madeUp: row.madeUpBy !== null,
    problem: problemOf(row),
  };
}

@Injectable()
export class TrainerScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: TrainerAccessService,
    private readonly sessions: TrainerSessionsService,
  ) {}

  private period(
    branch: TrainerBranch,
    from: string,
    to: string,
    most: number,
  ): { gte: Date; lt: Date } {
    if (!isDateString(from) || !isDateString(to) || from > to)
      throw new BadRequestException("from/to must be dates with from <= to");
    if (daysBetween(from, to) >= most)
      throw new BadRequestException(`The period can be at most ${most} days`);
    return {
      gte: localMidnightUtc(from, branch.timezone),
      lt: localMidnightUtc(addDays(to, 1), branch.timezone),
    };
  }

  private async awayBetween(ids: string[], from: string, to: string) {
    const rows = await this.prisma.leaveRequest.findMany({
      where: {
        status: "APPROVED",
        employeeProfile: { userId: { in: ids } },
        startsOn: { lte: toDbDate(to) },
        endsOn: { gte: toDbDate(from) },
      },
      select: {
        startsOn: true,
        endsOn: true,
        employeeProfile: { select: { userId: true } },
      },
      orderBy: { startsOn: "asc" },
    });
    return rows.map((row) => ({
      trainerId: row.employeeProfile.userId!,
      from: fromDbDate(row.startsOn),
      to: fromDbDate(row.endsOn),
    }));
  }

  async schedule(
    staff: StaffContext,
    branchId: string,
    from: string,
    to: string,
    trainerId?: string,
  ): Promise<TrainerScheduleResponse> {
    const branch = await this.access.branch(staff, branchId);
    const startsAt = this.period(branch, from, to, MAX_SCHEDULE_DAYS);
    const trainers = await this.access.visible(staff, branchId, trainerId);
    const ids = [...trainers.keys()];
    const [appointments, bookings, shifts, away] = await Promise.all([
      this.prisma.trainerAppointment.findMany({
        where: { branchId, trainerId: { in: ids }, startsAt },
        include: appointmentInclude,
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        take: ROW_LIMIT,
      }),
      this.prisma.serviceBooking.findMany({
        where: {
          branchId,
          specialistId: { in: ids },
          status: { not: "CANCELLED" },
          startsAt,
        },
        select: {
          id: true,
          specialistId: true,
          startsAt: true,
          endsAt: true,
          status: true,
          service: { select: { name: true } },
          member: { select: { fullName: true } },
          lead: { select: { fullName: true } },
        },
        orderBy: { startsAt: "asc" },
        take: ROW_LIMIT,
      }),
      this.prisma.employeeShift.findMany({
        where: {
          branchId,
          employeeProfile: { userId: { in: ids } },
          workDate: { gte: toDbDate(from), lte: toDbDate(to) },
        },
        select: {
          name: true,
          color: true,
          workDate: true,
          startsAt: true,
          endsAt: true,
          employeeProfile: { select: { userId: true } },
        },
        orderBy: { startsAt: "asc" },
        take: ROW_LIMIT,
      }),
      this.awayBetween(ids, from, to),
    ]);
    const time = (at: Date) => branchClock(at, branch.timezone).time;
    return {
      branchId,
      from,
      to,
      today: todayIn(branch.timezone),
      trainers: [...trainers]
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      appointments: appointments.map((row) =>
        toAppointment(row, branch.timezone),
      ),
      bookings: bookings.map((row) => ({
        id: row.id,
        trainerId: row.specialistId!,
        service: row.service.name,
        person: row.member?.fullName ?? row.lead?.fullName ?? "",
        date: branchClock(row.startsAt, branch.timezone).date,
        start: time(row.startsAt),
        end: time(row.endsAt),
        status: row.status,
      })),
      shifts: shifts.map((row) => ({
        trainerId: row.employeeProfile.userId!,
        name: row.name,
        color: row.color,
        date: fromDbDate(row.workDate),
        start: time(row.startsAt),
        end: time(row.endsAt),
      })),
      away,
      can: {
        planAll: hasPermission(staff, "trainer.schedule.manage", branchId),
        planOwn: hasPermission(staff, "trainer.schedule.own", branchId),
      },
    };
  }

  // ---------- planning ----------

  // The same lock as a service booking in this branch, so a booking and a session never take the same trainer's hour.
  // The trainer's own lock covers the other branches they work in.
  private async lock(
    tx: Tx,
    branchId: string,
    trainerId: string,
  ): Promise<void> {
    for (const key of [
      `service-booking:${branchId}`,
      `trainer-schedule:${trainerId}`,
    ])
      await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))) AS "schedule_lock"`;
  }

  private async lockMember(tx: Tx, memberId: string): Promise<void> {
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "members" WHERE "id" = CAST(${memberId} AS uuid) FOR UPDATE`,
    );
  }

  private async dayOf(
    tx: Tx,
    branch: TrainerBranch,
    date: string,
    who: { trainerId: string; memberId: string; ignore?: string },
  ): Promise<SlotDay> {
    const day = toDbDate(date);
    const around = {
      startsAt: { lt: localTimeUtc(date, 2 * 1440, branch.timezone) },
      endsAt: { gt: localTimeUtc(date, 0, branch.timezone) },
    };
    const people = (trainer: string): object => ({
      OR: [{ [trainer]: who.trainerId }, { memberId: who.memberId }],
    });
    const [hours, closures, away, appointments, bookings] = await Promise.all([
      tx.branchOpeningHours.findMany({
        where: { branchId: branch.id },
        select: { weekday: true, openMinute: true, closeMinute: true },
      }),
      tx.branchClosure.count({
        where: {
          branchId: branch.id,
          startsOn: { lte: day },
          endsOn: { gte: day },
        },
      }),
      tx.leaveRequest.count({
        where: {
          status: "APPROVED",
          employeeProfile: { userId: who.trainerId },
          startsOn: { lte: day },
          endsOn: { gte: day },
        },
      }),
      tx.trainerAppointment.findMany({
        where: {
          ...around,
          ...people("trainerId"),
          status: { in: ["PLANNED", "DONE"] },
          ...(who.ignore ? { id: { not: who.ignore } } : {}),
        },
        select: {
          trainerId: true,
          memberId: true,
          startsAt: true,
          endsAt: true,
        },
      }),
      tx.serviceBooking.findMany({
        where: {
          startsAt: around.startsAt,
          blockedUntil: around.endsAt,
          ...people("specialistId"),
          status: { not: "CANCELLED" },
        },
        select: {
          specialistId: true,
          memberId: true,
          startsAt: true,
          endsAt: true,
          blockedUntil: true,
        },
      }),
    ]);
    const weekday = weekdayOf(date);
    return {
      windows: hours.length
        ? hours.filter((row) => row.weekday === weekday)
        : null,
      closed: closures > 0,
      away: away > 0,
      trainer: [
        ...appointments.filter((row) => row.trainerId === who.trainerId),
        ...bookings
          .filter((row) => row.specialistId === who.trainerId)
          .map((row) => ({ startsAt: row.startsAt, endsAt: row.blockedUntil })),
      ],
      member: [
        ...appointments.filter((row) => row.memberId === who.memberId),
        ...bookings.filter((row) => row.memberId === who.memberId),
      ],
    };
  }

  private slot(
    branch: TrainerBranch,
    date: string,
    minute: number,
    duration: number,
  ) {
    return {
      startsAt: localTimeUtc(date, minute, branch.timezone),
      endsAt: localTimeUtc(date, minute + duration, branch.timezone),
      minute,
      duration,
    };
  }

  async plan(
    staff: StaffContext,
    dto: PlanAppointmentDto,
  ): Promise<PlanAppointmentResponse> {
    const branch = await this.access.branch(staff, dto.branchId);
    if (!isDateString(dto.date))
      throw new BadRequestException("date must be a date");
    const weeks = dto.weeks ?? 1;
    if (dto.makeUpForId && weeks > 1)
      throw new BadRequestException(
        "A session in place of a missed one is one session",
      );
    const first = await this.prisma.subscription.findUnique({
      where: { id: dto.subscriptionId },
      select: {
        memberId: true,
        trainerId: true,
        member: { select: { homeBranchId: true } },
      },
    });
    const own = first?.trainerId === staff.userId;
    if (!first || (!own && !canAccessBranch(staff, first.member.homeBranchId)))
      throw new NotFoundException("Subscription not found");
    if (!first.trainerId)
      throw new ConflictException(
        "NO_TRAINER: this subscription has no trainer yet",
      );
    const trainerId = first.trainerId;
    if (!this.access.mayPlan(staff, branch.id, trainerId))
      throw new ForbiddenException(
        "You may not plan sessions for this trainer",
      );

    const result = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, branch.id, trainerId);
      await this.lockMember(tx, first.memberId);
      const sub = await tx.subscription.findUniqueOrThrow({
        where: { id: dto.subscriptionId },
      });
      if (sub.trainerId !== trainerId)
        throw new ConflictException(
          "TRAINER_CHANGED: this subscription has another trainer now",
        );
      if (!(await trainerAtBranch(tx, trainerId, branch.id)))
        throw new ConflictException(
          "TRAINER_NOT_HERE: the trainer does not work at this branch",
        );
      if (sub.status === "CANCELLED" || sub.status === "SUSPENDED")
        throw new ConflictException(
          "SUBSCRIPTION_CLOSED: this subscription is not running",
        );
      if (sub.status === "FROZEN")
        throw new ConflictException(
          "SUBSCRIPTION_FROZEN: this subscription is frozen",
        );
      if (!allowsBranch(sub, branch.id))
        throw new ConflictException(
          "BRANCH_NOT_ALLOWED: this subscription does not enter this branch",
        );
      if (!sub.remainingTrainerSessions)
        throw new ConflictException(
          "NO_TRAINER_SESSIONS: no trainer sessions are left on this subscription",
        );
      if (dto.makeUpForId)
        await this.assertMakeUp(tx, dto.makeUpForId, first.memberId);
      const waiting = await tx.trainerAppointment.count({
        where: { subscriptionId: sub.id, status: "PLANNED" },
      });
      let left = sub.remainingTrainerSessions - waiting;
      const created: AppointmentRow[] = [];
      const skipped: PlanAppointmentResponse["skipped"] = [];
      const now = new Date();
      for (const date of weeklyDates(dto.date, weeks)) {
        if (
          date < fromDbDate(sub.startDate) ||
          date > fromDbDate(sub.endDate)
        ) {
          skipped.push({ date, problem: "OUTSIDE_SUBSCRIPTION" });
          continue;
        }
        if (left <= 0) {
          skipped.push({ date, problem: "NO_SESSIONS_LEFT" });
          continue;
        }
        const slot = this.slot(branch, date, dto.minute, dto.duration);
        const day = await this.dayOf(tx, branch, date, {
          trainerId,
          memberId: first.memberId,
        });
        const problem = slotProblem(slot, day, now);
        if (problem) {
          skipped.push({ date, problem });
          continue;
        }
        created.push(
          await tx.trainerAppointment.create({
            data: {
              branchId: branch.id,
              trainerId,
              memberId: first.memberId,
              subscriptionId: sub.id,
              startsAt: slot.startsAt,
              endsAt: slot.endsAt,
              note: dto.note ?? null,
              makeUpForId: dto.makeUpForId ?? null,
              createdById: staff.userId,
            },
            include: appointmentInclude,
          }),
        );
        left -= 1;
      }
      if (created.length === 0)
        throw new ConflictException(
          `${skipped[0].problem}: the session cannot be planned at this time`,
        );
      for (const row of created)
        await this.record(tx, "TRAINER_APPOINTMENT_PLANNED", row, {
          startsAt: row.startsAt.toISOString(),
          plannedTogether: created.length,
          makeUpForId: row.makeUpForId,
        });
      return { created, skipped };
    });
    return {
      created: result.created.map((row) => toAppointment(row, branch.timezone)),
      skipped: result.skipped,
    };
  }

  private async assertMakeUp(
    tx: Tx,
    id: string,
    memberId: string,
  ): Promise<void> {
    const missed = await tx.trainerAppointment.findUnique({
      where: { id },
      select: {
        memberId: true,
        status: true,
        madeUpBy: { select: { id: true } },
      },
    });
    if (!missed || missed.memberId !== memberId)
      throw new NotFoundException("The missed session was not found");
    if (missed.status !== "MISSED")
      throw new ConflictException("NOT_MISSED: that session was not missed");
    if (missed.madeUpBy)
      throw new ConflictException(
        "ALREADY_MADE_UP: that session already has another time",
      );
  }

  private record(
    tx: Tx,
    action: string,
    row: {
      id: string;
      branchId: string;
      trainerId: string;
      memberId: string;
      subscriptionId: string;
    },
    data: Prisma.InputJsonObject = {},
  ) {
    return this.audit.record(
      {
        action,
        entity: ENTITY,
        entityId: row.id,
        branchId: row.branchId,
        data: {
          trainerId: row.trainerId,
          memberId: row.memberId,
          subscriptionId: row.subscriptionId,
          ...data,
        },
      },
      tx,
    );
  }

  /** The session and its branch, for somebody who may change this trainer's schedule. */
  private async open(
    staff: StaffContext,
    id: string,
  ): Promise<{ row: AppointmentRow; branch: TrainerBranch }> {
    const row = await this.prisma.trainerAppointment.findUnique({
      where: { id },
      include: appointmentInclude,
    });
    if (!row || !canAccessBranch(staff, row.branchId))
      throw new NotFoundException("Session not found");
    if (!this.access.mayPlan(staff, row.branchId, row.trainerId))
      throw new ForbiddenException(
        "You may not change this trainer's sessions",
      );
    return { row, branch: await this.access.branch(staff, row.branchId) };
  }

  private async again(
    id: string,
    timezone: string,
  ): Promise<AppointmentResponse> {
    const row = await this.prisma.trainerAppointment.findUniqueOrThrow({
      where: { id },
      include: appointmentInclude,
    });
    return toAppointment(row, timezone);
  }

  // Two people pressing at once: the second finds it is no longer planned and is told so.
  private async decide(
    tx: Tx,
    id: string,
    from: string,
    data: Prisma.TrainerAppointmentUncheckedUpdateManyInput,
  ) {
    const changed = await tx.trainerAppointment.updateMany({
      where: { id, status: from },
      data,
    });
    if (changed.count !== 1)
      throw new ConflictException(
        "ALREADY_DECIDED: this session was already changed",
      );
  }

  async move(
    staff: StaffContext,
    id: string,
    dto: MoveAppointmentDto,
  ): Promise<AppointmentResponse> {
    const { row, branch } = await this.open(staff, id);
    if (!isDateString(dto.date))
      throw new BadRequestException("date must be a date");
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, branch.id, row.trainerId);
      await this.lockMember(tx, row.memberId);
      const sub = await tx.subscription.findUniqueOrThrow({
        where: { id: row.subscriptionId },
        select: { startDate: true, endDate: true },
      });
      if (
        dto.date < fromDbDate(sub.startDate) ||
        dto.date > fromDbDate(sub.endDate)
      )
        throw new ConflictException(
          "OUTSIDE_SUBSCRIPTION: the subscription does not run on that day",
        );
      const slot = this.slot(branch, dto.date, dto.minute, dto.duration);
      const day = await this.dayOf(tx, branch, dto.date, {
        trainerId: row.trainerId,
        memberId: row.memberId,
        ignore: id,
      });
      const problem = slotProblem(slot, day, new Date());
      if (problem)
        throw new ConflictException(
          `${problem}: the session cannot be planned at this time`,
        );
      await this.decide(tx, id, "PLANNED", {
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
      });
      await this.record(tx, "TRAINER_APPOINTMENT_MOVED", row, {
        startsAt: slot.startsAt.toISOString(),
        startsAtFrom: row.startsAt.toISOString(),
      });
    });
    return this.again(id, branch.timezone);
  }

  async cancel(
    staff: StaffContext,
    id: string,
    dto: AppointmentReasonDto,
  ): Promise<AppointmentResponse> {
    const { row, branch } = await this.open(staff, id);
    await this.prisma.$transaction(async (tx) => {
      // The missed session it stood in for waits for another time again.
      await this.decide(tx, id, "PLANNED", {
        status: "CANCELLED",
        reason: dto.reason,
        makeUpForId: null,
        decidedById: staff.userId,
        decidedAt: new Date(),
      });
      await this.record(tx, "TRAINER_APPOINTMENT_CANCELLED", row, {
        reason: dto.reason,
        startsAt: row.startsAt.toISOString(),
      });
    });
    return this.again(id, branch.timezone);
  }

  private assertStarted(row: AppointmentRow): void {
    if (row.startsAt.getTime() > Date.now())
      throw new ConflictException(
        "NOT_STARTED: this session has not started yet",
      );
  }

  // The member did not come. Nothing is taken from the package.
  async missed(
    staff: StaffContext,
    id: string,
    dto: AppointmentNoteDto,
  ): Promise<AppointmentResponse> {
    const { row, branch } = await this.open(staff, id);
    this.assertStarted(row);
    await this.prisma.$transaction(async (tx) => {
      await this.decide(tx, id, "PLANNED", {
        status: "MISSED",
        reason: dto.reason ?? null,
        decidedById: staff.userId,
        decidedAt: new Date(),
      });
      await this.record(tx, "TRAINER_APPOINTMENT_MISSED", row, {
        startsAt: row.startsAt.toISOString(),
      });
    });
    return this.again(id, branch.timezone);
  }

  async done(
    staff: StaffContext,
    id: string,
    dto: AppointmentDoneDto,
  ): Promise<AppointmentResponse> {
    const { row, branch } = await this.open(staff, id);
    this.assertStarted(row);
    if (row.status !== "PLANNED")
      throw new ConflictException(
        "ALREADY_DECIDED: this session was already changed",
      );
    if (row.subscription.trainerId !== row.trainerId)
      throw new ConflictException(
        "TRAINER_CHANGED: this subscription has another trainer now",
      );
    if (row.subscription.trainerSessionDeductionMode === ON_COMPLETION) {
      // It records the trainer session and marks this one done in the same transaction.
      await this.sessions.complete(
        staff,
        row.subscriptionId,
        { branchId: row.branchId, again: dto.again },
        id,
      );
    } else {
      await this.prisma.$transaction(async (tx) => {
        await this.decide(tx, id, "PLANNED", {
          status: "DONE",
          decidedById: staff.userId,
          decidedAt: new Date(),
        });
        await this.record(tx, "TRAINER_APPOINTMENT_DONE", row, {
          startsAt: row.startsAt.toISOString(),
        });
      });
    }
    return this.again(id, branch.timezone);
  }

  // A wrong mark taken back by a manager. A recorded trainer session is taken back from the member's file, with its
  // reason, and that puts the planned session back by itself.
  async reopen(staff: StaffContext, id: string): Promise<AppointmentResponse> {
    const { row, branch } = await this.open(staff, id);
    if (!hasPermission(staff, "trainer.schedule.manage", branch.id))
      throw new ForbiddenException("Only a manager puts a session back");
    if (row.sessionId)
      throw new ConflictException(
        "SESSION_RECORDED: take the trainer session back from the member's file",
      );
    if (row.madeUpBy)
      throw new ConflictException(
        "ALREADY_MADE_UP: that session already has another time",
      );
    if (row.status !== "MISSED" && row.status !== "DONE")
      throw new ConflictException(
        "NOT_DECIDED: only a session marked done or missed can be put back",
      );
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.trainerAppointment.updateMany({
        where: { id, status: row.status, sessionId: null, madeUpBy: null },
        data: {
          status: "PLANNED",
          reason: null,
          decidedById: null,
          decidedAt: null,
        },
      });
      if (changed.count !== 1)
        throw new ConflictException(
          "ALREADY_DECIDED: this session was already changed",
        );
      await this.record(tx, "TRAINER_APPOINTMENT_REOPENED", row, {
        from: row.status,
      });
    });
    return this.again(id, branch.timezone);
  }

  // ---------- the pages of the whole branch ----------

  async today(
    staff: StaffContext,
    branchId: string,
  ): Promise<TrainersTodayResponse> {
    const branch = await this.access.branch(staff, branchId);
    const trainers = await this.access.visible(staff, branchId);
    const ids = [...trainers.keys()];
    const date = todayIn(branch.timezone);
    const day = this.period(branch, date, date, 1);
    const [entries, appointments, away] = await Promise.all([
      this.prisma.accessDecision.findMany({
        where: {
          branchId,
          result: "ALLOWED",
          decidedAt: day,
          member: {
            subscriptions: {
              some: { trainerId: { in: ids }, status: { not: "CANCELLED" } },
            },
          },
        },
        select: { memberId: true, decidedAt: true },
        orderBy: { decidedAt: "asc" },
      }),
      this.prisma.trainerAppointment.findMany({
        where: {
          branchId,
          trainerId: { in: ids },
          startsAt: day,
          status: { not: "CANCELLED" },
        },
        include: appointmentInclude,
        orderBy: { startsAt: "asc" },
      }),
      this.awayBetween(ids, date, date),
    ]);
    const cameAt = new Map<string, Date>();
    for (const entry of entries)
      if (entry.memberId && !cameAt.has(entry.memberId))
        cameAt.set(entry.memberId, entry.decidedAt);
    const subs = await this.prisma.subscription.findMany({
      where: {
        OR: [
          {
            trainerId: { in: ids },
            memberId: { in: [...cameAt.keys()] },
            status: { not: "CANCELLED" },
            startDate: { lte: toDbDate(date) },
            endDate: { gte: toDbDate(date) },
          },
          { id: { in: appointments.map((row) => row.subscriptionId) } },
        ],
      },
      select: {
        id: true,
        trainerId: true,
        remainingTrainerSessions: true,
        plan: { select: { name: true } },
        member: { select: { id: true, memberNo: true, fullName: true } },
      },
    });
    const taken = await this.prisma.trainerSessionConsumption.findMany({
      where: {
        branchId,
        subscriptionId: { in: subs.map((sub) => sub.id) },
        sourceType: { not: "REVERSAL" },
        createdAt: day,
      },
      select: { id: true, subscriptionId: true },
    });
    const undone = await this.access.takenBack(
      this.prisma,
      taken.map((row) => row.id),
    );
    const rowsOf = (
      trainerId: string,
    ): TrainersTodayResponse["trainers"][number]["rows"] =>
      subs.flatMap((sub) => {
        const planned = appointments.filter(
          (row) => row.subscriptionId === sub.id && row.trainerId === trainerId,
        );
        if (sub.trainerId !== trainerId && planned.length === 0) return [];
        const came = cameAt.get(sub.member.id);
        return [
          {
            member: sub.member,
            subscriptionId: sub.id,
            plan: sub.plan.name,
            sessionsLeft: sub.remainingTrainerSessions,
            cameAt: came ? branchClock(came, branch.timezone).time : null,
            sessionsToday: taken.filter(
              (row) => row.subscriptionId === sub.id && !undone.has(row.id),
            ).length,
            appointments: planned.map((row) =>
              toAppointment(row, branch.timezone),
            ),
          },
        ];
      });
    return {
      branchId,
      date,
      trainers: [...trainers]
        .map(([id, name]) => ({
          id,
          name,
          away: away.some((row) => row.trainerId === id),
          // The next planned time first, then those who came without one.
          rows: rowsOf(id).sort(
            (a, b) =>
              (a.appointments[0]?.startsAt ?? "~").localeCompare(
                b.appointments[0]?.startsAt ?? "~",
              ) ||
              (a.cameAt ?? "~").localeCompare(b.cameAt ?? "~") ||
              a.member.fullName.localeCompare(b.member.fullName),
          ),
        }))
        .sort(
          (a, b) =>
            b.rows.length - a.rows.length || a.name.localeCompare(b.name),
        ),
    };
  }

  // Each session counts once: as it was planned, or when it was recorded if nobody planned it.
  async hours(
    staff: StaffContext,
    branchId: string,
    from: string,
    to: string,
    trainerId?: string,
  ): Promise<TrainerHoursResponse> {
    const branch = await this.access.branch(staff, branchId);
    const within = this.period(branch, from, to, MAX_PERIOD_DAYS);
    const ids = [
      ...(await this.access.visible(staff, branchId, trainerId)).keys(),
    ];
    const [appointments, bookings, recorded] = await Promise.all([
      this.prisma.trainerAppointment.findMany({
        where: {
          branchId,
          trainerId: { in: ids },
          status: { in: ["PLANNED", "DONE"] },
          startsAt: within,
        },
        select: { startsAt: true },
      }),
      this.prisma.serviceBooking.findMany({
        where: {
          branchId,
          specialistId: { in: ids },
          status: { in: ["PENDING", "CONFIRMED", "COMPLETED"] },
          startsAt: within,
        },
        select: { startsAt: true },
      }),
      this.prisma.trainerSessionConsumption.findMany({
        where: {
          branchId,
          sourceType: "TRAINING_COMPLETED",
          sourceReference: { in: ids },
          createdAt: within,
          appointment: null,
        },
        select: { id: true, createdAt: true },
      }),
    ]);
    const undone = await this.access.takenBack(
      this.prisma,
      recorded.map((row) => row.id),
    );
    const starts = [
      ...appointments.map((row) => row.startsAt),
      ...bookings.map((row) => row.startsAt),
      ...recorded
        .filter((row) => !undone.has(row.id))
        .map((row) => row.createdAt),
    ];
    return {
      branchId,
      from,
      to,
      total: starts.length,
      cells: busyHours(starts, branch.timezone),
    };
  }

  async missedList(
    staff: StaffContext,
    branchId: string,
    from: string,
    to: string,
    trainerId?: string,
  ): Promise<MissedAppointmentsResponse> {
    const branch = await this.access.branch(staff, branchId);
    const startsAt = this.period(branch, from, to, MAX_PERIOD_DAYS);
    const ids = [
      ...(await this.access.visible(staff, branchId, trainerId)).keys(),
    ];
    const rows = await this.prisma.trainerAppointment.findMany({
      where: { branchId, trainerId: { in: ids }, status: "MISSED", startsAt },
      include: appointmentInclude,
      orderBy: [{ startsAt: "desc" }, { id: "asc" }],
      take: ROW_LIMIT,
    });
    return {
      from,
      to,
      rows: rows.map((row) => toAppointment(row, branch.timezone)),
      waiting: rows.filter((row) => !row.madeUpBy).length,
    };
  }

  /** The member's sessions still to come, and those waiting to be marked, for their file. */
  async forMember(
    staff: StaffContext,
    memberId: string,
    branchId: string,
  ): Promise<AppointmentResponse[]> {
    assertBranch(staff, branchId);
    const branch = await this.access.branch(staff, branchId);
    const member = await this.prisma.member.findUnique({
      where: { id: memberId },
      select: { homeBranchId: true },
    });
    if (!member || !canAccessBranch(staff, member.homeBranchId))
      throw new NotFoundException("Member not found");
    const rows = await this.prisma.trainerAppointment.findMany({
      where: {
        memberId,
        OR: [
          { status: "PLANNED" },
          {
            status: "MISSED",
            madeUpBy: null,
            startsAt: { gte: this.recently(branch) },
          },
        ],
      },
      include: appointmentInclude,
      orderBy: { startsAt: "asc" },
      take: 50,
    });
    return rows.map((row) => toAppointment(row, branch.timezone));
  }

  // A missed session older than a month no longer asks for another time in the member's file.
  private recently(branch: TrainerBranch): Date {
    return localMidnightUtc(
      addDays(localParts(new Date(), branch.timezone).date, -30),
      branch.timezone,
    );
  }
}
