import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type TrainerSessionDeductionMode } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import {
  assertBranch,
  canAccessBranch,
  hasPermission,
  type StaffContext,
} from '../auth/staff-scope';
import {
  addDays,
  fromDbDate,
  localMidnightUtc,
  todayIn,
  toDbDate,
} from '../common/dates';
import { PrismaService } from '../prisma/prisma.service';
import {
  subscriptionState,
  type SubscriptionState,
} from '../subscriptions/state';
import {
  evaluateTrainerSessionCompletion,
  type TrainerSessionDenial,
} from './trainer-session-policy';
import type {
  CompleteTrainerSessionDto,
  ReverseTrainerSessionDto,
} from './trainer-sessions.dto';

// TRN-SESS-01: a completed trainer session. A package set to "when training is completed" keeps its trainer sessions
// until somebody records that the session took place; the check-in never takes one (trainer-session-policy.ts).
//
// Who records it: the desk (service.booking.complete), or the subscription's own trainer (service.booking.own), the
// same two permissions that complete a booking. A manager takes a wrong one back once, with a reason (service.reverse).
// No money moves. Existing balances are not touched: a balance changes only when somebody records a session.
//
// trainer_session_consumptions is append-only here. A completion keeps the trainer in source_reference; taking it back
// adds a REVERSAL row that names it, and its idempotency key makes a second reversal impossible. Who recorded each
// step, and why it was taken back, is in the audit log.

const COMPLETED = 'TRAINING_COMPLETED';
const REVERSAL = 'REVERSAL';
const AUDIT_ENTITY = 'trainer_session';
const reversalKey = (id: string): string => `reverse:${id}`;

export interface TrainerSessionEntry {
  id: string;
  subscriptionId: string;
  planName: string;
  branchName: string;
  at: string;
  // CHECK_IN: the door took it, by the package's rule. TRAINING_COMPLETED: recorded by the desk or the trainer.
  source: string;
  trainerName: string | null;
  recordedByName: string | null;
  reversedAt: string | null;
  reversedByName: string | null;
  reversalReason: string | null;
}

export interface MemberTrainerSessionsResponse {
  memberId: string;
  branchId: string;
  canReverse: boolean;
  subscriptions: {
    subscriptionId: string;
    planName: string;
    state: SubscriptionState;
    startDate: string;
    endDate: string;
    trainerId: string | null;
    trainerName: string | null;
    mode: TrainerSessionDeductionMode;
    remaining: number;
    completedToday: number;
    // Whether the reader may record sessions of this subscription at this branch.
    canComplete: boolean;
    // Null when a session can be recorded here today; otherwise why not.
    blockedReason: TrainerSessionDenial | null;
  }[];
  entries: TrainerSessionEntry[];
}

export interface TrainerSessionResult {
  id: string;
  subscriptionId: string;
  remaining: number;
}

// REVIEWS-01: the sessions a trainer completed at a branch between two moments, without the ones taken back.
export async function trainerSessionsDone(
  prisma: Pick<PrismaService, 'trainerSessionConsumption'>,
  trainerId: string,
  branchId: string,
  from: Date,
  before: Date,
): Promise<number> {
  const rows = await prisma.trainerSessionConsumption.findMany({
    where: {
      branchId,
      sourceType: COMPLETED,
      sourceReference: trainerId,
      createdAt: { gte: from, lt: before },
    },
    select: { id: true },
  });
  if (rows.length === 0) return 0;
  const reversed = await prisma.trainerSessionConsumption.count({
    where: { idempotencyKey: { in: rows.map((row) => reversalKey(row.id)) } },
  });
  return rows.length - reversed;
}

@Injectable()
export class TrainerSessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private isOwnTrainer(
    actor: StaffContext,
    trainerId: string | null,
    branchId: string,
  ): boolean {
    return (
      trainerId === actor.userId &&
      hasPermission(actor, 'service.booking.own', branchId)
    );
  }

  private async lockMember(
    tx: Prisma.TransactionClient,
    memberId: string,
  ): Promise<void> {
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "members" WHERE "id" = CAST(${memberId} AS uuid) FOR UPDATE`,
    );
  }

  // Sessions recorded on the branch's calendar day and not taken back, per subscription.
  private async completedOn(
    db: Prisma.TransactionClient | PrismaService,
    subscriptionIds: string[],
    day: string,
    timezone: string,
  ): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (subscriptionIds.length === 0) return counts;
    const rows = await db.trainerSessionConsumption.findMany({
      where: {
        subscriptionId: { in: subscriptionIds },
        sourceType: COMPLETED,
        createdAt: {
          gte: localMidnightUtc(day, timezone),
          lt: localMidnightUtc(addDays(day, 1), timezone),
        },
      },
      select: { id: true, subscriptionId: true },
    });
    if (rows.length === 0) return counts;
    const reversals = await db.trainerSessionConsumption.findMany({
      where: { idempotencyKey: { in: rows.map((row) => reversalKey(row.id)) } },
      select: { idempotencyKey: true },
    });
    const reversed = new Set(reversals.map((row) => row.idempotencyKey));
    for (const row of rows) {
      if (!reversed.has(reversalKey(row.id)))
        counts.set(
          row.subscriptionId,
          (counts.get(row.subscriptionId) ?? 0) + 1,
        );
    }
    return counts;
  }

  // The member's current and coming subscriptions that carry trainer sessions, and the last sessions taken.
  async forMember(
    actor: StaffContext,
    memberId: string,
    branchId: string,
  ): Promise<MemberTrainerSessionsResponse> {
    assertBranch(actor, branchId);
    const [member, branch] = await Promise.all([
      this.prisma.member.findUnique({
        where: { id: memberId },
        select: { homeBranchId: true },
      }),
      this.prisma.branch.findUnique({
        where: { id: branchId },
        select: { timezone: true },
      }),
    ]);
    if (!member || !canAccessBranch(actor, member.homeBranchId))
      throw new NotFoundException('Member not found');
    if (!branch) throw new NotFoundException('Branch not found');
    const today = todayIn(branch.timezone);
    const [subs, rows] = await Promise.all([
      this.prisma.subscription.findMany({
        where: {
          memberId,
          status: { not: 'CANCELLED' },
          endDate: { gte: toDbDate(today) },
          remainingTrainerSessions: { not: null },
        },
        include: {
          plan: { select: { name: true } },
          trainer: { select: { fullName: true } },
        },
        orderBy: { startDate: 'asc' },
      }),
      this.prisma.trainerSessionConsumption.findMany({
        where: { subscription: { memberId }, sourceType: { not: REVERSAL } },
        include: {
          branch: { select: { name: true } },
          subscription: { select: { plan: { select: { name: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);
    const todayCounts = await this.completedOn(
      this.prisma,
      subs.map((s) => s.id),
      today,
      branch.timezone,
    );
    const desk = hasPermission(actor, 'service.booking.complete', branchId);
    return {
      memberId,
      branchId,
      canReverse: hasPermission(actor, 'service.reverse', branchId),
      subscriptions: subs.map((s) => ({
        subscriptionId: s.id,
        planName: s.plan.name,
        state: subscriptionState(s, today),
        startDate: fromDbDate(s.startDate),
        endDate: fromDbDate(s.endDate),
        trainerId: s.trainerId,
        trainerName: s.trainer?.fullName ?? null,
        mode: s.trainerSessionDeductionMode,
        remaining: s.remainingTrainerSessions ?? 0,
        completedToday: todayCounts.get(s.id) ?? 0,
        canComplete: desk || this.isOwnTrainer(actor, s.trainerId, branchId),
        blockedReason: evaluateTrainerSessionCompletion(s, { today, branchId }),
      })),
      entries: await this.entries(rows),
    };
  }

  private async entries(
    rows: Prisma.TrainerSessionConsumptionGetPayload<{
      include: {
        branch: { select: { name: true } };
        subscription: { select: { plan: { select: { name: true } } } };
      };
    }>[],
  ): Promise<TrainerSessionEntry[]> {
    if (rows.length === 0) return [];
    const trainerIds = rows.flatMap((row) =>
      row.sourceType === COMPLETED && row.sourceReference
        ? [row.sourceReference]
        : [],
    );
    const [reversals, steps, trainers] = await Promise.all([
      this.prisma.trainerSessionConsumption.findMany({
        where: {
          idempotencyKey: { in: rows.map((row) => reversalKey(row.id)) },
        },
        select: { idempotencyKey: true, createdAt: true },
      }),
      this.prisma.auditLog.findMany({
        where: {
          entity: AUDIT_ENTITY,
          entityId: { in: rows.map((row) => row.id) },
        },
        select: {
          action: true,
          entityId: true,
          data: true,
          actor: { select: { fullName: true } },
        },
      }),
      this.prisma.user.findMany({
        where: { id: { in: [...new Set(trainerIds)] } },
        select: { id: true, fullName: true },
      }),
    ]);
    const reversedAt = new Map(
      reversals.map((row) => [row.idempotencyKey, row.createdAt.toISOString()]),
    );
    const trainerNames = new Map(
      trainers.map((user) => [user.id, user.fullName]),
    );
    const step = (id: string, action: string) =>
      steps.find((item) => item.entityId === id && item.action === action);
    return rows.map((row) => {
      const undone = step(row.id, 'SUBSCRIPTION_TRAINER_SESSION_REVERSED');
      const reason =
        undone?.data &&
        typeof undone.data === 'object' &&
        !Array.isArray(undone.data)
          ? undone.data.reason
          : null;
      return {
        id: row.id,
        subscriptionId: row.subscriptionId,
        planName: row.subscription.plan.name,
        branchName: row.branch.name,
        at: row.createdAt.toISOString(),
        source: row.sourceType,
        trainerName:
          row.sourceType === COMPLETED && row.sourceReference
            ? (trainerNames.get(row.sourceReference) ?? null)
            : null,
        recordedByName:
          step(row.id, 'SUBSCRIPTION_TRAINER_SESSION_COMPLETED')?.actor
            ?.fullName ?? null,
        reversedAt: reversedAt.get(reversalKey(row.id)) ?? null,
        reversedByName: undone?.actor?.fullName ?? null,
        reversalReason: typeof reason === 'string' ? reason : null,
      };
    });
  }

  async complete(
    actor: StaffContext,
    subscriptionId: string,
    dto: CompleteTrainerSessionDto,
    // TRN-FILE-01: the planned session this one completes, when it was marked done in the schedule.
    appointmentId?: string,
  ): Promise<TrainerSessionResult> {
    assertBranch(actor, dto.branchId);
    const first = await this.prisma.subscription.findUnique({
      where: { id: subscriptionId },
      select: {
        memberId: true,
        trainerId: true,
        member: { select: { homeBranchId: true } },
      },
    });
    if (!first) throw new NotFoundException('Subscription not found');
    // The desk reaches members of its branches; a trainer reaches the subscriptions they are named on.
    const seesMember = canAccessBranch(actor, first.member.homeBranchId);
    const desk =
      seesMember &&
      hasPermission(actor, 'service.booking.complete', dto.branchId);
    if (!desk && !this.isOwnTrainer(actor, first.trainerId, dto.branchId)) {
      if (!seesMember) throw new NotFoundException('Subscription not found');
      throw new ForbiddenException('You may not record this trainer session');
    }
    return this.prisma.$transaction(async (tx) => {
      // The same lock as the door, a cancel and a freeze, so none of them can slip in between.
      await this.lockMember(tx, first.memberId);
      const [sub, branch] = await Promise.all([
        tx.subscription.findUnique({ where: { id: subscriptionId } }),
        tx.branch.findUnique({
          where: { id: dto.branchId },
          select: { timezone: true, isActive: true },
        }),
      ]);
      if (!sub) throw new NotFoundException('Subscription not found');
      if (!branch?.isActive)
        throw new ConflictException(
          'BRANCH_NOT_ALLOWED: unknown or inactive branch',
        );
      if (!desk && !this.isOwnTrainer(actor, sub.trainerId, dto.branchId))
        throw new ForbiddenException('You may not record this trainer session');
      const today = todayIn(branch.timezone);
      const denial = evaluateTrainerSessionCompletion(sub, {
        today,
        branchId: dto.branchId,
      });
      if (denial)
        throw new ConflictException(
          `${denial}: a trainer session cannot be recorded on this subscription now`,
        );
      // The desk and the trainer may both record the same session, so a second one on the same day is asked about.
      if (!dto.again) {
        const already =
          (
            await this.completedOn(tx, [subscriptionId], today, branch.timezone)
          ).get(subscriptionId) ?? 0;
        if (already > 0)
          throw new ConflictException(
            'ALREADY_TODAY: a trainer session was already recorded today',
          );
      }
      const taken = await tx.subscription.updateMany({
        where: { id: subscriptionId, remainingTrainerSessions: { gt: 0 } },
        data: { remainingTrainerSessions: { decrement: 1 } },
      });
      if (taken.count !== 1)
        throw new ConflictException(
          'NO_TRAINER_SESSIONS: no trainer sessions are left',
        );
      const id = randomUUID();
      await tx.trainerSessionConsumption.create({
        data: {
          id,
          subscriptionId,
          branchId: dto.branchId,
          idempotencyKey: `complete:${id}`,
          sourceType: COMPLETED,
          sourceReference: sub.trainerId,
        },
      });
      const plannedId = await this.closeAppointment(tx, {
        sessionId: id,
        subscriptionId,
        trainerId: sub.trainerId,
        branchId: dto.branchId,
        day: today,
        timezone: branch.timezone,
        actorId: actor.userId,
        appointmentId,
      });
      const remaining = (sub.remainingTrainerSessions ?? 1) - 1;
      await this.audit.record(
        {
          action: 'SUBSCRIPTION_TRAINER_SESSION_COMPLETED',
          entity: AUDIT_ENTITY,
          entityId: id,
          branchId: dto.branchId,
          data: {
            subscriptionId,
            memberId: sub.memberId,
            trainerId: sub.trainerId,
            remaining,
            appointmentId: plannedId,
          },
        },
        tx,
      );
      return { id, subscriptionId, remaining };
    });
  }

  // TRN-FILE-01: a recorded session marks its planned one done, so the schedule never asks for it again. Recorded from
  // the member's file or the trainer's page, it is the first session planned for this subscription on the same day.
  private async closeAppointment(
    tx: Prisma.TransactionClient,
    input: {
      sessionId: string;
      subscriptionId: string;
      trainerId: string | null;
      branchId: string;
      day: string;
      timezone: string;
      actorId: string;
      appointmentId?: string;
    },
  ): Promise<string | null> {
    const planned = input.appointmentId
      ? { id: input.appointmentId }
      : input.trainerId
        ? await tx.trainerAppointment.findFirst({
            where: {
              subscriptionId: input.subscriptionId,
              trainerId: input.trainerId,
              branchId: input.branchId,
              status: 'PLANNED',
              startsAt: {
                gte: localMidnightUtc(input.day, input.timezone),
                lt: localMidnightUtc(addDays(input.day, 1), input.timezone),
              },
            },
            select: { id: true },
            orderBy: { startsAt: 'asc' },
          })
        : null;
    if (!planned) return null;
    const closed = await tx.trainerAppointment.updateMany({
      where: {
        id: planned.id,
        subscriptionId: input.subscriptionId,
        status: 'PLANNED',
      },
      data: {
        status: 'DONE',
        sessionId: input.sessionId,
        decidedById: input.actorId,
        decidedAt: new Date(),
      },
    });
    if (closed.count === 1) return planned.id;
    // Somebody marked it in the meantime: nothing is recorded twice.
    if (input.appointmentId)
      throw new ConflictException(
        'ALREADY_DECIDED: this session was already changed',
      );
    return null;
  }

  async reverse(
    actor: StaffContext,
    id: string,
    dto: ReverseTrainerSessionDto,
  ): Promise<TrainerSessionResult> {
    const first = await this.prisma.trainerSessionConsumption.findUnique({
      where: { id },
      select: {
        branchId: true,
        subscriptionId: true,
        sourceType: true,
        subscription: { select: { memberId: true } },
      },
    });
    if (!first || first.sourceType === REVERSAL)
      throw new NotFoundException('Trainer session not found');
    // The branch where it was recorded decides, as with a used service.
    assertBranch(actor, first.branchId);
    if (first.sourceType !== COMPLETED)
      throw new ConflictException(
        'DEDUCTED_AT_CHECK_IN: the door took this session, so it cannot be taken back here',
      );
    return this.prisma.$transaction(async (tx) => {
      await this.lockMember(tx, first.subscription.memberId);
      const done = await tx.trainerSessionConsumption.findUnique({
        where: { idempotencyKey: reversalKey(id) },
        select: { id: true },
      });
      if (done)
        throw new ConflictException(
          'ALREADY_REVERSED: this trainer session was already taken back',
        );
      // A cancelled, transferred or changed subscription settled its balance when it closed.
      const given = await tx.subscription.updateMany({
        where: {
          id: first.subscriptionId,
          status: { not: 'CANCELLED' },
          remainingTrainerSessions: { not: null },
        },
        data: { remainingTrainerSessions: { increment: 1 } },
      });
      if (given.count !== 1)
        throw new ConflictException(
          'SUBSCRIPTION_CLOSED: this subscription is closed, so its balance cannot change',
        );
      await tx.trainerSessionConsumption.create({
        data: {
          subscriptionId: first.subscriptionId,
          branchId: first.branchId,
          idempotencyKey: reversalKey(id),
          sourceType: REVERSAL,
          sourceReference: id,
        },
      });
      // TRN-FILE-01: its planned session waits to be marked again.
      await tx.trainerAppointment.updateMany({
        where: { sessionId: id },
        data: {
          status: 'PLANNED',
          sessionId: null,
          decidedById: null,
          decidedAt: null,
        },
      });
      const after = await tx.subscription.findUniqueOrThrow({
        where: { id: first.subscriptionId },
        select: { remainingTrainerSessions: true },
      });
      const remaining = after.remainingTrainerSessions ?? 0;
      await this.audit.record(
        {
          action: 'SUBSCRIPTION_TRAINER_SESSION_REVERSED',
          entity: AUDIT_ENTITY,
          entityId: id,
          branchId: first.branchId,
          data: {
            subscriptionId: first.subscriptionId,
            memberId: first.subscription.memberId,
            reason: dto.reason,
            remaining,
          },
        },
        tx,
      );
      return { id, subscriptionId: first.subscriptionId, remaining };
    });
  }
}
