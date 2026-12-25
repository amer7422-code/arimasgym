import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import { assertBranch, type StaffContext } from "../auth/staff-scope";
import {
  addDays,
  fromDbDate,
  isDateString,
  localMidnightUtc,
  toDbDate,
  todayIn,
} from "../common/dates";
import { PrismaService } from "../prisma/prisma.service";
import { trainerAtBranch } from "./sale-rules";
import type { MoveTrainerMembersDto } from "./trainers-desk.dto";
import type {
  TrainerCompareResponse,
  TrainerCompareRow,
  TrainerLoadResponse,
  TrainerMembersResponse,
  TrainerMoveResponse,
  TrainerSessionLogResponse,
} from "./trainers-desk.response";

// TRN-TEAM-01: the trainers of one branch, seen together: how many members each one has, the sessions recorded, the
// trainers compared, and moving members from one trainer to another (or to a trainer when they have none).
//
// It reads the subscriptions and the trainer sessions the club already keeps. Moving changes only who the trainer is:
// no balance, date or price. It is the same change as the trainer field of one subscription (subscription.edit), and
// each subscription keeps its own line in the audit log.

const ROW_LIMIT = 1000;
const MAX_DAYS = 366;
const ENDING_SOON_DAYS = 7;
const COMPLETED = "TRAINING_COMPLETED";
const REVERSAL = "REVERSAL";
const reversalKey = (id: string): string => `reverse:${id}`;

type Branch = { id: string; timezone: string };
export type ComparedSession = {
  trainerId: string | null;
  memberId: string;
  reversed: boolean;
};
export type ComparedSale = { trainerId: string | null; isRenewal: boolean };

/** One row per trainer: sessions that stand, those taken back, the members they served, and subscriptions sold. */
export function compareTrainers(
  sessions: readonly ComparedSession[],
  sales: readonly ComparedSale[],
  nameOf: (id: string) => string | null,
): TrainerCompareRow[] {
  const rows = new Map<
    string | null,
    { row: TrainerCompareRow; members: Set<string> }
  >();
  const rowFor = (trainerId: string | null) => {
    const found = rows.get(trainerId);
    if (found) return found;
    const made = {
      row: {
        trainerId,
        trainerName: trainerId ? nameOf(trainerId) : null,
        sessions: 0,
        takenBack: 0,
        members: 0,
        newSubscriptions: 0,
        renewals: 0,
      },
      members: new Set<string>(),
    };
    rows.set(trainerId, made);
    return made;
  };
  for (const session of sessions) {
    const { row, members } = rowFor(session.trainerId);
    if (session.reversed) {
      row.takenBack += 1;
      continue;
    }
    row.sessions += 1;
    members.add(session.memberId);
    row.members = members.size;
  }
  for (const sale of sales) {
    // A sale without a trainer is nobody's.
    if (!sale.trainerId) continue;
    const { row } = rowFor(sale.trainerId);
    if (sale.isRenewal) row.renewals += 1;
    else row.newSubscriptions += 1;
  }
  return [...rows.values()]
    .map(({ row }) => row)
    .sort(
      (a, b) =>
        b.sessions - a.sessions ||
        b.members - a.members ||
        (a.trainerName ?? "\uffff").localeCompare(b.trainerName ?? "\uffff"),
    );
}

@Injectable()
export class TrainersDeskService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async branch(staff: StaffContext, branchId: string): Promise<Branch> {
    assertBranch(staff, branchId);
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, timezone: true },
    });
    if (!branch) throw new NotFoundException("Branch not found");
    return branch;
  }

  private async capacity(
    db: Prisma.TransactionClient | PrismaService,
  ): Promise<number> {
    const settings = await db.subscriptionSettings.findUnique({
      where: { id: 1 },
      select: { trainerCapacity: true },
    });
    return settings?.trainerCapacity ?? 40;
  }

  // The same people as the trainer picker of a sale: the trainer role here, or classified as a trainer.
  private async trainersHere(branchId: string): Promise<Map<string, string>> {
    const rows = await this.prisma.staffAssignment.findMany({
      where: {
        role: { not: "KIOSK" },
        user: { status: "ACTIVE" },
        AND: [
          { OR: [{ branchId: null }, { branchId }] },
          {
            OR: [
              { role: "TRAINER" },
              { user: { staffClassifications: { has: "TRAINER" } } },
            ],
          },
        ],
      },
      select: { user: { select: { id: true, fullName: true, phone: true } } },
    });
    return new Map(
      rows.map(({ user }) => [user.id, user.fullName ?? user.phone]),
    );
  }

  private async names(
    ids: Iterable<string | null>,
  ): Promise<Map<string, string>> {
    const wanted = [
      ...new Set([...ids].filter((id): id is string => id !== null)),
    ];
    if (wanted.length === 0) return new Map();
    const users = await this.prisma.user.findMany({
      where: { id: { in: wanted } },
      select: { id: true, fullName: true, phone: true },
    });
    return new Map(users.map((user) => [user.id, user.fullName ?? user.phone]));
  }

  // The branch's members' subscriptions that still run or are coming. A member belongs to their home branch.
  private running(
    branchId: string,
    today: string,
  ): Prisma.SubscriptionWhereInput {
    return {
      member: { homeBranchId: branchId },
      status: { not: "CANCELLED" },
      endDate: { gte: toDbDate(today) },
    };
  }

  /** A trainer's active subscriptions in every branch, as the trainer picker counts them. */
  private async activeLoad(
    db: Prisma.TransactionClient | PrismaService,
    trainerIds: string[],
    today: string,
  ): Promise<Map<string, number>> {
    if (trainerIds.length === 0) return new Map();
    const rows = await db.subscription.groupBy({
      by: ["trainerId"],
      where: {
        trainerId: { in: trainerIds },
        status: "ACTIVE",
        endDate: { gte: toDbDate(today) },
      },
      _count: { _all: true },
    });
    return new Map(rows.map((row) => [row.trainerId!, row._count._all]));
  }

  async load(
    staff: StaffContext,
    branchId: string,
  ): Promise<TrainerLoadResponse> {
    const branch = await this.branch(staff, branchId);
    const today = todayIn(branch.timezone);
    const soon = addDays(today, ENDING_SOON_DAYS);
    const [capacity, here, subs, unassigned] = await Promise.all([
      this.capacity(this.prisma),
      this.trainersHere(branchId),
      this.prisma.subscription.findMany({
        where: { ...this.running(branchId, today), trainerId: { not: null } },
        select: {
          trainerId: true,
          status: true,
          endDate: true,
          remainingTrainerSessions: true,
        },
      }),
      this.prisma.subscription.count({
        where: {
          ...this.running(branchId, today),
          trainerId: null,
          remainingTrainerSessions: { gt: 0 },
        },
      }),
    ]);
    // Someone who is no longer a trainer here may still have members: they show until those members are moved.
    const ids = new Set([...here.keys(), ...subs.map((sub) => sub.trainerId!)]);
    const [loads, names] = await Promise.all([
      this.activeLoad(this.prisma, [...ids], today),
      this.names([...ids].filter((id) => !here.has(id))),
    ]);
    const trainers = [...ids].map((id) => {
      const own = subs.filter((sub) => sub.trainerId === id);
      return {
        id,
        name: here.get(id) ?? names.get(id) ?? "",
        available: here.has(id),
        activeMembers: loads.get(id) ?? 0,
        branchMembers: own.length,
        frozen: own.filter((sub) => sub.status === "FROZEN").length,
        sessionsLeft: own.reduce(
          (sum, sub) => sum + (sub.remainingTrainerSessions ?? 0),
          0,
        ),
        endingSoon: own.filter((sub) => fromDbDate(sub.endDate) <= soon).length,
      };
    });
    trainers.sort(
      (a, b) =>
        Number(a.available) - Number(b.available) ||
        b.activeMembers - a.activeMembers ||
        a.name.localeCompare(b.name),
    );
    return { branchId, capacity, trainers, unassigned };
  }

  // One trainer's members in this branch; without a trainer, the members who have trainer sessions and no trainer.
  async members(
    staff: StaffContext,
    branchId: string,
    trainerId?: string,
  ): Promise<TrainerMembersResponse> {
    const branch = await this.branch(staff, branchId);
    const today = todayIn(branch.timezone);
    const where: Prisma.SubscriptionWhereInput = {
      ...this.running(branchId, today),
      ...(trainerId
        ? { trainerId }
        : { trainerId: null, remainingTrainerSessions: { gt: 0 } }),
    };
    const [rows, count, settings] = await Promise.all([
      this.prisma.subscription.findMany({
        where,
        select: {
          id: true,
          status: true,
          startDate: true,
          endDate: true,
          remainingTrainerSessions: true,
          preferredTime: true,
          changeCount: true,
          plan: { select: { name: true } },
          member: { select: { id: true, memberNo: true, fullName: true } },
        },
        orderBy: [{ endDate: "asc" }, { id: "asc" }],
        take: ROW_LIMIT,
      }),
      this.prisma.subscription.count({ where }),
      this.prisma.subscriptionSettings.findUnique({
        where: { id: 1 },
        select: { changeLockEdit: true },
      }),
    ]);
    return {
      rows: rows.map((sub) => ({
        subscriptionId: sub.id,
        member: sub.member,
        plan: sub.plan.name,
        status: sub.status,
        startDate: fromDbDate(sub.startDate),
        endDate: fromDbDate(sub.endDate),
        sessionsLeft: sub.remainingTrainerSessions,
        preferredTime: sub.preferredTime,
        locked: sub.changeCount > 0 && Boolean(settings?.changeLockEdit),
      })),
      count,
      truncated: count > rows.length,
    };
  }

  async move(
    staff: StaffContext,
    dto: MoveTrainerMembersDto,
  ): Promise<TrainerMoveResponse> {
    const branch = await this.branch(staff, dto.branchId);
    const from = dto.fromTrainerId ?? null;
    if (from === dto.toTrainerId)
      throw new BadRequestException("Choose another trainer");
    const wanted = [...new Set(dto.subscriptionIds)];
    return this.prisma.$transaction(async (tx) => {
      const today = todayIn(branch.timezone);
      if (!(await trainerAtBranch(tx, dto.toTrainerId, branch.id)))
        throw new BadRequestException(
          "The trainer is not an active trainer at this branch",
        );
      // The same lock as the door, a cancel and an edit. One statement in one order, so two moves cannot deadlock.
      await tx.$queryRaw(Prisma.sql`
        SELECT m."id" FROM "members" m
        WHERE m."id" IN (
          SELECT s."member_id" FROM "subscriptions" s WHERE s."id" IN (${Prisma.join(wanted.map((id) => Prisma.sql`${id}::uuid`))})
        )
        ORDER BY m."id" FOR UPDATE`);
      const lock = await tx.subscriptionSettings.findUnique({
        where: { id: 1 },
        select: { changeLockEdit: true },
      });
      // Only those still with the trainer they were picked from: a second press, or a change made meanwhile, moves none.
      const rows = await tx.subscription.findMany({
        where: {
          ...this.running(branch.id, today),
          id: { in: wanted },
          trainerId: from,
          ...(lock?.changeLockEdit ? { changeCount: 0 } : {}),
        },
        select: { id: true, soldAtBranchId: true, status: true },
      });
      if (rows.length > 0 && !dto.overCapacity) {
        const [capacity, load] = await Promise.all([
          this.capacity(tx),
          this.activeLoad(tx, [dto.toTrainerId], today),
        ]);
        const after =
          (load.get(dto.toTrainerId) ?? 0) +
          rows.filter((row) => row.status === "ACTIVE").length;
        if (after > capacity)
          throw new ConflictException(
            `OVER_CAPACITY: the trainer would have ${after} members and the most is ${capacity}`,
          );
      }
      const ids = rows.map((row) => row.id);
      if (ids.length > 0)
        await tx.subscription.updateMany({
          where: { id: { in: ids } },
          data: { trainerId: dto.toTrainerId },
        });
      for (const row of rows)
        await this.audit.record(
          {
            action: "SUBSCRIPTION_EDITED",
            entity: "subscription",
            entityId: row.id,
            branchId: row.soldAtBranchId,
            data: {
              trainerId: dto.toTrainerId,
              trainerIdFrom: from,
              movedTogether: rows.length,
              reason: dto.reason ?? null,
            },
          },
          tx,
        );
      return { moved: ids.length, skipped: wanted.length - ids.length };
    });
  }

  private period(
    branch: Branch,
    from: string,
    to: string,
  ): { gte: Date; lt: Date } {
    if (!isDateString(from) || !isDateString(to) || from > to)
      throw new BadRequestException("from/to must be dates with from <= to");
    if (addDays(from, MAX_DAYS) <= to)
      throw new BadRequestException(
        `The period can be at most ${MAX_DAYS} days`,
      );
    return {
      gte: localMidnightUtc(from, branch.timezone),
      lt: localMidnightUtc(addDays(to, 1), branch.timezone),
    };
  }

  private async reversedIds(ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.prisma.trainerSessionConsumption.findMany({
      where: { sourceType: REVERSAL, sourceReference: { in: ids } },
      select: { sourceReference: true },
    });
    return new Set(rows.map((row) => row.sourceReference!));
  }

  // Every trainer session taken in this branch in the period, by the door or recorded as completed. A completed one
  // keeps its trainer; one the door took is shown under the subscription's trainer of today.
  async sessions(
    staff: StaffContext,
    branchId: string,
    from: string,
    to: string,
  ): Promise<TrainerSessionLogResponse> {
    const branch = await this.branch(staff, branchId);
    const where: Prisma.TrainerSessionConsumptionWhereInput = {
      branchId,
      sourceType: { not: REVERSAL },
      createdAt: this.period(branch, from, to),
    };
    const [rows, count] = await Promise.all([
      this.prisma.trainerSessionConsumption.findMany({
        where,
        select: {
          id: true,
          createdAt: true,
          sourceType: true,
          sourceReference: true,
          subscription: {
            select: {
              id: true,
              trainerId: true,
              plan: { select: { name: true } },
              member: { select: { id: true, memberNo: true, fullName: true } },
            },
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: ROW_LIMIT,
      }),
      this.prisma.trainerSessionConsumption.count({ where }),
    ]);
    const trainerOf = (row: (typeof rows)[number]): string | null =>
      row.sourceType === COMPLETED
        ? row.sourceReference
        : row.subscription.trainerId;
    const [reversed, names, steps] = await Promise.all([
      this.reversedIds(rows.map((row) => row.id)),
      this.names(rows.map(trainerOf)),
      this.prisma.auditLog.findMany({
        where: {
          entity: "trainer_session",
          action: "SUBSCRIPTION_TRAINER_SESSION_COMPLETED",
          entityId: { in: rows.map((row) => row.id) },
        },
        select: { entityId: true, actor: { select: { fullName: true } } },
      }),
    ]);
    const recordedBy = new Map(
      steps.map((step) => [step.entityId, step.actor?.fullName ?? null]),
    );
    return {
      from,
      to,
      rows: rows.map((row) => {
        const trainerId = trainerOf(row);
        return {
          id: row.id,
          at: row.createdAt.toISOString(),
          date: todayIn(branch.timezone, row.createdAt),
          member: row.subscription.member,
          plan: row.subscription.plan.name,
          source: row.sourceType,
          trainerId,
          trainerName: trainerId ? (names.get(trainerId) ?? null) : null,
          recordedByName: recordedBy.get(row.id) ?? null,
          reversed: reversed.has(row.id),
        };
      }),
      count,
      truncated: count > rows.length,
    };
  }

  // Sessions count for the branch they took place in; a sale for the branch that made it, under its trainer of today.
  async compare(
    staff: StaffContext,
    branchId: string,
    from: string,
    to: string,
  ): Promise<TrainerCompareResponse> {
    const branch = await this.branch(staff, branchId);
    const createdAt = this.period(branch, from, to);
    const [sessions, sales] = await Promise.all([
      this.prisma.trainerSessionConsumption.findMany({
        where: { branchId, sourceType: { not: REVERSAL }, createdAt },
        select: {
          id: true,
          sourceType: true,
          sourceReference: true,
          subscription: { select: { memberId: true, trainerId: true } },
        },
      }),
      this.prisma.subscription.findMany({
        where: {
          soldAtBranchId: branchId,
          status: { not: "CANCELLED" },
          trainerId: { not: null },
          createdAt,
        },
        select: { trainerId: true, isRenewal: true },
      }),
    ]);
    // Their undo may be later than the period, so it is looked up by its key and not by its date.
    const undone = await this.prisma.trainerSessionConsumption.findMany({
      where: {
        branchId,
        sourceType: REVERSAL,
        createdAt: { gte: createdAt.gte },
      },
      select: { idempotencyKey: true },
    });
    const keys = new Set(undone.map((row) => row.idempotencyKey));
    const compared = sessions.map((row) => ({
      trainerId:
        row.sourceType === COMPLETED
          ? row.sourceReference
          : row.subscription.trainerId,
      memberId: row.subscription.memberId,
      reversed: keys.has(reversalKey(row.id)),
    }));
    const names = await this.names([
      ...compared.map((row) => row.trainerId),
      ...sales.map((row) => row.trainerId),
    ]);
    return {
      from,
      to,
      rows: compareTrainers(compared, sales, (id) => names.get(id) ?? null),
    };
  }
}
