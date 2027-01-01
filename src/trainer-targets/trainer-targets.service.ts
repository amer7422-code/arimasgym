import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { todayIn } from "../common/dates";
import { fmt, toMoney, ZERO } from "../common/money";
import { PrismaService } from "../prisma/prisma.service";
import { loadScreenLayout } from "../screen-layouts/screen-layouts";
import { trainersAtBranch } from "../subscriptions/sale-rules";
import {
  daysLeftIn,
  MONTHS_AHEAD,
  monthSpan,
  shiftMonth,
} from "../targets/targets.rules";
import {
  doneByMonth,
  goalOf,
  monthDate,
  monthOf,
  type DoneBy,
} from "./trainer-month";
import type {
  CopyTrainerTargetsDto,
  SetTrainerTargetsDto,
  TrainerTargetHistoryQueryDto,
  TrainerTargetsQueryDto,
} from "./trainer-targets.dto";
import type {
  CopyTrainerTargetsResponse,
  TrainerBonusState,
  TrainerTargetHistoryResponse,
  TrainerTargetRow,
  TrainerTargetsResponse,
} from "./trainer-targets.response";
import {
  ranked,
  renewalShareOf,
  trainerProgress,
  type TrainerDone,
} from "./trainer-targets.rules";

// TRN-TARGETS-01: a monthly target for each trainer of a branch: sessions, and optionally how many of the subscriptions that
// end should be renewed, with a bonus that payroll pays. What was done is counted from the same rows as the trainer's
// monthly report. Nothing here writes to the ledger or to a payslip: trainer-bonus-payroll.ts does, when payroll asks.
//
// Who may: trainer.target.own reads one's own target and bonus. trainer.target.read reads every trainer's, without the
// bonuses, since those are pay. trainer.target.manage writes them and reads everything, and nobody writes their own.

type Branch = { id: string; name: string; timezone: string; currency: string };
const WITH_PAYMENT = {
  trainer: { select: { fullName: true, phone: true } },
  paid: {
    select: {
      sessions: true,
      ended: true,
      renewed: true,
      slip: {
        select: {
          period: { select: { status: true } },
          lines: {
            where: { kind: "BONUS", auto: true },
            select: { waived: true },
          },
        },
      },
    },
  },
} satisfies Prisma.TrainerTargetInclude;
type Saved = Prisma.TrainerTargetGetPayload<{ include: typeof WITH_PAYMENT }>;
type Sees = { all: boolean; bonuses: boolean; manage: boolean };

@Injectable()
export class TrainerTargetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------- Reading ----------

  async month(
    actor: StaffContext,
    q: TrainerTargetsQueryDto,
    now = new Date(),
  ): Promise<TrainerTargetsResponse> {
    const branch = await this.branch(actor, q.branchId);
    const today = todayIn(branch.timezone, now);
    const month = q.month ?? today.slice(0, 7);
    const before = shiftMonth(month, -1);
    const sees = this.sees(actor, branch.id);
    const { columns } = await loadScreenLayout(this.prisma, "trainerTargets");
    const showsRanking = sees.all || columns.rankingForTrainers === "SHOWN";
    const [saved, here] = await Promise.all([
      this.prisma.trainerTarget.findMany({
        where: {
          branchId: branch.id,
          month: { in: [monthDate(before), monthDate(month)] },
          // Without the others' figures, their targets are not even read.
          ...(showsRanking ? {} : { trainerId: actor.userId }),
        },
        include: WITH_PAYMENT,
      }),
      trainersAtBranch(this.prisma, branch.id),
    ]);
    const current = saved.filter((one) => monthOf(one.month) === month);
    const last = saved.filter((one) => monthOf(one.month) === before);

    // The trainers of the branch, and whoever has a target here in the month.
    const names = new Map<string, string | null>(
      showsRanking ? here : [...here].filter(([id]) => id === actor.userId),
    );
    for (const one of current)
      if (!names.has(one.trainerId))
        names.set(one.trainerId, one.trainer.fullName ?? one.trainer.phone);

    const [doneBy, files] = await Promise.all([
      doneByMonth(this.prisma, branch, [...names.keys()], before, month, today),
      this.withEmployeeFile(current),
    ]);
    const rows = [...names].map(([id, name]) =>
      this.row({ id, name }, month, today, {
        target: current.find((one) => one.trainerId === id) ?? null,
        previous: last.find((one) => one.trainerId === id) ?? null,
        doneBy,
        trains: here.has(id),
        hasFile: files.has(id),
        showsBonus: sees.bonuses || id === actor.userId,
      }),
    );
    const open = month >= today.slice(0, 7) && inReach(month, today);
    const manage = sees.manage && open;
    return {
      branchId: branch.id,
      branchName: branch.name,
      currency: branch.currency,
      month,
      today,
      daysInMonth: monthSpan(month).days,
      daysLeft: daysLeftIn(month, today),
      mine: rows.find((one) => one.trainer.id === actor.userId) ?? null,
      trainers: sees.all ? rows.sort(byProgress) : [],
      ranking: showsRanking ? rankingOf(rows) : [],
      can: {
        manage,
        copy:
          manage &&
          last.some(
            (one) =>
              one.trainerId !== actor.userId &&
              here.has(one.trainerId) &&
              !current.some((written) => written.trainerId === one.trainerId),
          ),
        seeAll: sees.all,
        seeBonuses: sees.bonuses,
      },
    };
  }

  /** One trainer's target and work, month by month. */
  async history(
    actor: StaffContext,
    q: TrainerTargetHistoryQueryDto,
    now = new Date(),
  ): Promise<TrainerTargetHistoryResponse> {
    const branch = await this.branch(actor, q.branchId);
    const trainerId = q.trainerId ?? actor.userId;
    if (trainerId !== actor.userId && !this.sees(actor, branch.id).all)
      throw new ForbiddenException("You can see your own target only");
    const today = todayIn(branch.timezone, now);
    const thisMonth = today.slice(0, 7);
    const count = q.months ?? 6;
    const months = Array.from({ length: count }, (_, index) =>
      shiftMonth(thisMonth, index - count + 1),
    );
    const first = months[0] ?? thisMonth;
    const [saved, doneBy] = await Promise.all([
      this.prisma.trainerTarget.findMany({
        where: {
          branchId: branch.id,
          trainerId,
          month: { gte: monthDate(first), lte: monthDate(thisMonth) },
        },
        include: WITH_PAYMENT,
      }),
      doneByMonth(this.prisma, branch, [trainerId], first, thisMonth, today),
    ]);
    return {
      branchId: branch.id,
      trainerId,
      months: months.map((month) => {
        const target = saved.find((one) => monthOf(one.month) === month);
        const done = doneFor(target ?? null, doneBy(trainerId, month));
        const progress =
          target && trainerProgress(goalOf(target), done, month, today);
        return {
          month,
          target: target?.sessions ?? null,
          renewalPercent: target?.renewalPercent ?? null,
          sessions: done.sessions,
          renewalShare: renewalShareOf(done),
          percent: progress?.percent ?? null,
          status: progress?.status ?? null,
        };
      }),
    };
  }

  // ---------- Writing ----------

  async set(
    actor: StaffContext,
    dto: SetTrainerTargetsDto,
    now = new Date(),
  ): Promise<TrainerTargetsResponse> {
    const branch = await this.branch(actor, dto.branchId);
    this.assertOpen(branch, dto.month, now);
    if (dto.targets.some((entry) => entry.trainerId === actor.userId))
      throw new ForbiddenException("Nobody writes their own target");
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, branch.id, dto.month);
      const [{ fields }, people, saved] = await Promise.all([
        loadScreenLayout(tx, "trainerTargets"),
        trainersAtBranch(tx, branch.id),
        tx.trainerTarget.findMany({
          where: { branchId: branch.id, month: monthDate(dto.month) },
        }),
      ]);
      for (const entry of dto.targets) {
        const old = saved.find((one) => one.trainerId === entry.trainerId);
        if (entry.sessions === null) {
          if (!old) continue;
          await tx.trainerTarget.delete({ where: { id: old.id } });
          await this.audit.record(
            {
              action: "TRAINER_TARGET_REMOVED",
              entity: "trainer_target",
              entityId: old.id,
              actorUserId: actor.userId,
              branchId: branch.id,
              data: {
                month: dto.month,
                trainerId: entry.trainerId,
                sessions: old.sessions,
                renewalPercent: old.renewalPercent,
                bonus: old.bonus ? fmt(old.bonus) : null,
                currency: old.currency,
              },
            },
            tx,
          );
          continue;
        }
        if (!people.has(entry.trainerId))
          throw new BadRequestException(
            "A target can only be given to a trainer of this branch",
          );
        // A field that is hidden in the settings keeps what was there.
        const kept = <T>(
          key: "renewal" | "bonus" | "note",
          sent: T | undefined,
          before: T,
        ): T =>
          fields[key] === "HIDDEN" || sent === undefined ? before : sent;
        const written =
          typeof entry.bonus === "string" ? toMoney(entry.bonus) : entry.bonus;
        if (written && !written.greaterThan(ZERO))
          throw new BadRequestException("A bonus is more than zero");
        const values = {
          sessions: entry.sessions,
          renewalPercent: kept(
            "renewal",
            entry.renewalPercent,
            old?.renewalPercent ?? null,
          ),
          bonus: kept("bonus", written, old?.bonus ?? null),
          note: kept("note", entry.note, old?.note ?? null),
          currency: branch.currency,
        };
        if (
          old &&
          old.sessions === values.sessions &&
          old.renewalPercent === values.renewalPercent &&
          sameMoney(old.bonus, values.bonus) &&
          old.note === values.note &&
          old.currency === values.currency
        )
          continue;
        const row = old
          ? await tx.trainerTarget.update({
              where: { id: old.id },
              data: { ...values, updatedById: actor.userId },
            })
          : await tx.trainerTarget.create({
              data: {
                ...values,
                branchId: branch.id,
                trainerId: entry.trainerId,
                month: monthDate(dto.month),
                createdById: actor.userId,
                updatedById: actor.userId,
              },
            });
        await this.audit.record(
          {
            action: "TRAINER_TARGET_SET",
            entity: "trainer_target",
            entityId: row.id,
            actorUserId: actor.userId,
            branchId: branch.id,
            data: {
              month: dto.month,
              trainerId: entry.trainerId,
              sessions: values.sessions,
              renewalPercent: values.renewalPercent,
              bonus: values.bonus ? fmt(values.bonus) : null,
              currency: branch.currency,
              previous: old
                ? {
                    sessions: old.sessions,
                    renewalPercent: old.renewalPercent,
                    bonus: old.bonus ? fmt(old.bonus) : null,
                  }
                : null,
            },
          },
          tx,
        );
      }
    });
    return this.month(actor, { branchId: branch.id, month: dto.month }, now);
  }

  /** Last month's targets, bonuses included, for whoever has none yet. What is written already stays. */
  async copy(
    actor: StaffContext,
    dto: CopyTrainerTargetsDto,
    now = new Date(),
  ): Promise<CopyTrainerTargetsResponse> {
    const branch = await this.branch(actor, dto.branchId);
    this.assertOpen(branch, dto.month, now);
    const from = shiftMonth(dto.month, -1);
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, branch.id, dto.month);
      const [people, last, current] = await Promise.all([
        trainersAtBranch(tx, branch.id),
        tx.trainerTarget.findMany({
          where: { branchId: branch.id, month: monthDate(from) },
        }),
        tx.trainerTarget.findMany({
          where: { branchId: branch.id, month: monthDate(dto.month) },
          select: { trainerId: true },
        }),
      ]);
      if (last.length === 0)
        throw new BadRequestException("The month before has no targets");
      const fresh = last.filter(
        (one) =>
          one.trainerId !== actor.userId &&
          people.has(one.trainerId) &&
          !current.some((written) => written.trainerId === one.trainerId),
      );
      if (fresh.length > 0) {
        await tx.trainerTarget.createMany({
          data: fresh.map((one) => ({
            branchId: branch.id,
            trainerId: one.trainerId,
            month: monthDate(dto.month),
            sessions: one.sessions,
            renewalPercent: one.renewalPercent,
            // An amount in a currency the branch no longer uses is not carried over.
            bonus: one.currency === branch.currency ? one.bonus : null,
            currency: branch.currency,
            note: one.note,
            createdById: actor.userId,
            updatedById: actor.userId,
          })),
        });
        await this.audit.record(
          {
            action: "TRAINER_TARGETS_COPIED",
            entity: "trainer_target",
            entityId: null,
            actorUserId: actor.userId,
            branchId: branch.id,
            data: { from, month: dto.month, copied: fresh.length },
          },
          tx,
        );
      }
      return { copied: fresh.length, skipped: last.length - fresh.length };
    });
  }

  // ---------- Shared ----------

  private async branch(actor: StaffContext, branchId: string): Promise<Branch> {
    assertBranch(actor, branchId);
    if (
      !(
        [
          "trainer.target.own",
          "trainer.target.read",
          "trainer.target.manage",
        ] as const
      ).some((code) => hasPermission(actor, code, branchId))
    )
      throw new ForbiddenException("You cannot open the trainers' targets");
    return this.prisma.branch.findUniqueOrThrow({
      where: { id: branchId },
      select: { id: true, name: true, timezone: true, currency: true },
    });
  }

  private sees(actor: StaffContext, branchId: string): Sees {
    const manage = hasPermission(actor, "trainer.target.manage", branchId);
    return {
      manage,
      bonuses: manage,
      all: manage || hasPermission(actor, "trainer.target.read", branchId),
    };
  }

  private assertOpen(branch: Branch, month: string, now: Date): void {
    const today = todayIn(branch.timezone, now);
    if (month < today.slice(0, 7))
      throw new BadRequestException("The month is over, so its targets stay");
    if (!inReach(month, today))
      throw new BadRequestException(
        `Targets can be written at most ${MONTHS_AHEAD} months ahead`,
      );
  }

  /** Two people writing the same month wait for each other, so nobody gets two targets. */
  private async lock(
    tx: Prisma.TransactionClient,
    branchId: string,
    month: string,
  ): Promise<void> {
    await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`trainer-targets:${branchId}:${month}`}, 0))) AS "targets_lock"`;
  }

  /** The trainers with a bonus who have an employee file, without which payroll cannot pay them. */
  private async withEmployeeFile(
    targets: readonly Saved[],
  ): Promise<Set<string>> {
    const ids = targets
      .filter((one) => one.bonus !== null)
      .map((one) => one.trainerId);
    if (ids.length === 0) return new Set();
    const rows = await this.prisma.employeeProfile.findMany({
      where: { userId: { in: ids } },
      select: { userId: true },
    });
    return new Set(rows.flatMap((row) => (row.userId ? [row.userId] : [])));
  }

  private row(
    trainer: { id: string; name: string | null },
    month: string,
    today: string,
    found: {
      target: Saved | null;
      previous: Saved | null;
      doneBy: DoneBy;
      trains: boolean;
      hasFile: boolean;
      showsBonus: boolean;
    },
  ): TrainerTargetRow {
    const { target, previous, trains } = found;
    const done = doneFor(target, found.doneBy(trainer.id, month));
    const before = doneFor(
      previous,
      found.doneBy(trainer.id, shiftMonth(month, -1)),
    );
    const progress = target
      ? trainerProgress(goalOf(target), done, month, today)
      : null;
    const bonus = found.showsBonus && target?.bonus ? target.bonus : null;
    const state =
      target && bonus
        ? bonusState(
            target,
            month < today.slice(0, 7),
            progress?.status === "REACHED",
          )
        : null;
    return {
      trainer,
      trains,
      target: target
        ? {
            id: target.id,
            sessions: target.sessions,
            renewalPercent: target.renewalPercent,
            bonus: bonus ? fmt(bonus) : null,
            currency: target.currency,
            note: target.note,
            updatedAt: target.updatedAt.toISOString(),
          }
        : null,
      done: {
        sessions: done.sessions,
        ended: done.ended,
        renewed: done.renewed,
        renewalShare: renewalShareOf(done),
      },
      progress: progress
        ? {
            status: progress.status,
            percent: progress.percent,
            sessionsPercent: progress.sessionsPercent,
            renewalShare: progress.renewalShare,
            renewalReached: progress.renewalReached,
            remaining: progress.remaining,
            expected: progress.expected,
            perDay: progress.perDay,
          }
        : null,
      bonus: state
        ? { state, noEmployeeFile: state === "WAITING" && !found.hasFile }
        : null,
      previous: {
        sessions: before.sessions,
        renewalShare: renewalShareOf(before),
        target: previous?.sessions ?? null,
      },
    };
  }
}

const inReach = (month: string, today: string): boolean =>
  month <= shiftMonth(today.slice(0, 7), MONTHS_AHEAD);

const sameMoney = (
  a: Prisma.Decimal | null,
  b: Prisma.Decimal | null,
): boolean => (a && b ? a.equals(b) : a === b);

const isFinal = (target: Saved): boolean => {
  const status = target.paid?.slip.period.status;
  return status === "APPROVED" || status === "CLOSED";
};

/** An approved month keeps the figures its bonus was paid on, whatever is recorded or taken back later. */
const doneFor = (target: Saved | null, counted: TrainerDone): TrainerDone =>
  target?.paid && isFinal(target)
    ? {
        sessions: target.paid.sessions,
        ended: target.paid.ended,
        renewed: target.paid.renewed,
      }
    : counted;

function bonusState(
  target: Saved,
  over: boolean,
  reached: boolean,
): TrainerBonusState {
  if (target.paid) {
    if (target.paid.slip.lines.some((line) => line.waived)) return "LEFT_OUT";
    return isFinal(target) ? "APPROVED" : "DRAFT";
  }
  if (!over) return "RUNNING";
  return reached ? "WAITING" : "MISSED";
}

const nameOf = (row: TrainerTargetRow): string => row.trainer.name ?? "";

/** Whoever has a target first, the nearest to it at the top; then the rest by their sessions. */
function byProgress(a: TrainerTargetRow, b: TrainerTargetRow): number {
  if ((a.progress === null) !== (b.progress === null))
    return a.progress === null ? 1 : -1;
  return (
    (b.progress?.percent ?? 0) - (a.progress?.percent ?? 0) ||
    b.done.sessions - a.done.sessions ||
    nameOf(a).localeCompare(nameOf(b), "ar")
  );
}

function rankingOf(
  rows: readonly TrainerTargetRow[],
): TrainerTargetsResponse["ranking"] {
  return ranked(
    rows.filter((row) => row.progress !== null),
    (row) => ({
      percent: row.progress?.percent ?? 0,
      sessions: row.done.sessions,
      name: nameOf(row),
    }),
  ).map(({ rank, row }) => ({
    rank,
    trainer: row.trainer,
    percent: row.progress?.percent ?? 0,
    sessions: row.done.sessions,
    reached: row.progress?.status === "REACHED",
  }));
}
