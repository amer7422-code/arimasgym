import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  canAccessBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { daysBetween, fromDbDate, toDbDate, todayIn } from "../common/dates";
import { fmt, ZERO } from "../common/money";
import { OutboxService } from "../events/outbox.service";
import { ACCOUNTS } from "../finance/ledger.service";
import { stopRuns } from "../follow-up/follow-up-runs";
import { PrismaService } from "../prisma/prisma.service";
import { readPlanPolicy } from "../subscriptions/plan-policy";
import type {
  DismissDuplicateDto,
  ExportMembersQueryDto,
  MergeMembersDto,
  MemberPairDto,
} from "./member-merge.dto";
import type {
  DuplicateMember,
  DuplicatesResponse,
  MemberExportRow,
  MembersExportResponse,
  MergeMoves,
  MergePreviewResponse,
  MergeResponse,
  OverlapsResponse,
} from "./member-merge.response";
import {
  duplicatePairs,
  pairKey,
  pairOf,
  runningOverlap,
  type MergeBlocker,
  type RunningSubscription,
} from "./member-merge.rules";

// SMALL-01: one person entered twice. Payments, invoices, shop sales, door decisions and journal lines never change, so
// they stay on the file they were written on. The rest moves to the member who stays: subscriptions, points, bookings,
// follow-ups, workout plans, feedback and tasks. The duplicate then stays as a closed file that leads to the kept one: its
// number still opens the door for them, and a later refund or credit of an old payment is still made on it.
//
// A file that owes or has money with the club is not merged: settle it first, so that no balance is left on a closed file.
// A merge is not undone, so the screen shows the preview first and asks for a reason.

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;

const TX = { timeout: 30_000, maxWait: 10_000 } as const;
const PAIR_LIMIT = 200;
const OVERLAP_LIMIT = 500;
const EXPORT_LIMIT = 20_000;
const PENDING = ["PENDING_FIRST", "PENDING_FINAL"];

const FILE_SELECT = {
  id: true,
  memberNo: true,
  fullName: true,
  phone: true,
  status: true,
  birthDate: true,
  createdAt: true,
  homeBranchId: true,
  homeBranch: { select: { name: true, timezone: true } },
  _count: { select: { subscriptions: true } },
  subscriptions: {
    select: { endDate: true },
    orderBy: { endDate: "desc" },
    take: 1,
  },
} satisfies Prisma.MemberSelect;
type FileRow = Prisma.MemberGetPayload<{ select: typeof FILE_SELECT }>;

function fileView(row: FileRow): DuplicateMember {
  return {
    id: row.id,
    memberNo: row.memberNo,
    fullName: row.fullName,
    phone: row.phone,
    status: row.status,
    birthDate: row.birthDate ? fromDbDate(row.birthDate) : null,
    homeBranchId: row.homeBranchId,
    homeBranchName: row.homeBranch.name,
    createdAt: row.createdAt.toISOString(),
    subscriptions: row._count.subscriptions,
    lastEndDate: row.subscriptions[0]
      ? fromDbDate(row.subscriptions[0].endDate)
      : null,
  };
}

// The one proposed to stay: active before closed, then the one that ends last, then the older number.
function staysBefore(x: DuplicateMember, y: DuplicateMember): number {
  const active = (m: DuplicateMember) => (m.status === "ACTIVE" ? 0 : 1);
  return (
    active(x) - active(y) ||
    (y.lastEndDate ?? "").localeCompare(x.lastEndDate ?? "") ||
    x.memberNo - y.memberNo
  );
}

@Injectable()
export class MemberMergeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  // ---------- Who looks like a duplicate ----------

  async duplicates(
    staff: StaffContext,
    branchId?: string,
  ): Promise<DuplicatesResponse> {
    const scope = this.scope(staff, branchId);
    const [members, dismissed] = await Promise.all([
      this.prisma.member.findMany({
        where: { ...scope, mergedIntoId: null },
        select: {
          id: true,
          fullName: true,
          phone: true,
          email: true,
          identityNumber: true,
          birthDate: true,
        },
      }),
      this.prisma.memberDuplicateDismissal.findMany({
        select: { memberAId: true, memberBId: true },
      }),
    ]);
    const pairs = duplicatePairs(
      members.map((m) => ({
        ...m,
        birthDate: m.birthDate ? fromDbDate(m.birthDate) : null,
      })),
      new Set(dismissed.map((d) => pairKey(d.memberAId, d.memberBId))),
    );
    const shown = pairs.slice(0, PAIR_LIMIT);
    const files = new Map(
      (
        await this.prisma.member.findMany({
          where: { id: { in: shown.flatMap((p) => [p.aId, p.bId]) } },
          select: FILE_SELECT,
        })
      ).map((row) => [row.id, fileView(row)]),
    );
    return {
      total: pairs.length,
      cut: pairs.length > shown.length,
      pairs: shown.flatMap((pair) => {
        const both = [files.get(pair.aId), files.get(pair.bId)].filter(
          (one): one is DuplicateMember => one !== undefined,
        );
        if (both.length < 2) return [];
        const [first, second] = both.sort(staysBefore);
        const merge = both.every((m) =>
          hasPermission(staff, "member.merge", m.homeBranchId),
        );
        return [
          {
            reasons: pair.reasons,
            first,
            second,
            actions: { merge, dismiss: merge },
          },
        ];
      }),
    };
  }

  async dismiss(
    staff: StaffContext,
    dto: DismissDuplicateDto,
  ): Promise<{ dismissed: boolean }> {
    if (dto.firstId === dto.secondId)
      throw new BadRequestException("Choose two different members");
    const { aId, bId } = pairOf(dto.firstId, dto.secondId);
    await this.prisma.$transaction(async (tx) => {
      const [first] = await this.filesOf(tx, staff, aId, bId);
      await tx.memberDuplicateDismissal.upsert({
        where: { memberAId_memberBId: { memberAId: aId, memberBId: bId } },
        create: { memberAId: aId, memberBId: bId, createdById: staff.userId },
        update: {},
      });
      await this.audit.record(
        {
          action: "MEMBER_DUPLICATE_DISMISSED",
          entity: "member",
          entityId: aId,
          branchId: first.homeBranchId,
          data: { otherMemberId: bId },
        },
        tx,
      );
    });
    return { dismissed: true };
  }

  // ---------- The merge ----------

  async preview(
    staff: StaffContext,
    dto: MemberPairDto,
  ): Promise<MergePreviewResponse> {
    this.twoDifferent(dto);
    const [keep, duplicate] = await this.filesOf(
      this.prisma,
      staff,
      dto.keepId,
      dto.duplicateId,
    );
    const [check, moves, payments, invoices, visits, fills] = await Promise.all(
      [
        this.check(this.prisma, dto),
        this.countMoves(this.prisma, duplicate.id),
        this.prisma.payment.count({ where: { memberId: duplicate.id } }),
        this.prisma.invoice.count({ where: { memberId: duplicate.id } }),
        this.prisma.accessDecision.count({
          where: { memberId: duplicate.id, result: "ALLOWED", reason: "OK" },
        }),
        this.blanks(this.prisma, dto),
      ],
    );
    return {
      keep: fileView(keep),
      duplicate: fileView(duplicate),
      moves,
      stays: { payments, invoices, visits },
      fills: fills.names,
      blockers: check.blockers,
      balances: check.balances.map((b) => ({
        currency: b.currency,
        amount: fmt(b.amount),
      })),
    };
  }

  async merge(
    staff: StaffContext,
    dto: MergeMembersDto,
  ): Promise<MergeResponse> {
    this.twoDifferent(dto);
    const { keepId, duplicateId } = dto;
    return this.prisma.$transaction(async (tx) => {
      // The same lock every subscription write takes, always in the order of the ids, so two merges cannot wait on each other.
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "members" WHERE "id" IN (CAST(${keepId} AS uuid), CAST(${duplicateId} AS uuid)) ORDER BY "id" FOR UPDATE`,
      );
      const [keep, duplicate] = await this.filesOf(
        tx,
        staff,
        keepId,
        duplicateId,
      );
      const { blockers } = await this.check(tx, dto);
      if (blockers.length > 0)
        throw new ConflictException(
          `These members cannot be merged: ${blockers.join(", ")}`,
        );

      const moves = await this.countMoves(tx, duplicateId);
      const now = new Date();
      await this.moveSubscriptions(tx, keep, duplicateId);
      const points = await this.movePoints(tx, keepId, duplicateId);
      await this.moveWork(tx, staff.userId, keepId, duplicateId, now);
      const fills = await this.fillBlanks(tx, dto, staff.userId);

      // Files closed into the duplicate earlier now lead to the one that stays.
      await tx.member.updateMany({
        where: { mergedIntoId: duplicateId },
        data: { mergedIntoId: keepId },
      });
      await tx.memberDuplicateDismissal.deleteMany({
        where: {
          OR: [{ memberAId: duplicateId }, { memberBId: duplicateId }],
        },
      });
      await tx.member.update({
        where: { id: duplicateId },
        data: {
          status: "INACTIVE",
          mergedIntoId: keepId,
          mergedAt: now,
          mergedById: staff.userId,
          mergeReason: dto.reason,
        },
      });

      const done = { ...moves, points };
      const data = {
        keptMemberId: keepId,
        keptMemberNo: keep.memberNo,
        closedMemberId: duplicateId,
        closedMemberNo: duplicate.memberNo,
        reason: dto.reason,
        moves: { ...done },
        fills,
      };
      // On both files, so each one's history says what happened.
      for (const [entityId, branchId] of [
        [keepId, keep.homeBranchId],
        [duplicateId, duplicate.homeBranchId],
      ])
        await this.audit.record(
          {
            action: "MEMBER_MERGED",
            entity: "member",
            entityId,
            branchId,
            data,
          },
          tx,
        );
      await this.outbox.append(tx, {
        eventType: "member.merged",
        aggregateType: "member",
        aggregateId: keepId,
        branchId: keep.homeBranchId,
        payload: {
          memberId: keepId,
          closedMemberId: duplicateId,
          branchId: keep.homeBranchId,
        },
      });
      return {
        keptId: keepId,
        closedId: duplicateId,
        closedMemberNo: duplicate.memberNo,
        moves: done,
      };
    }, TX);
  }

  private twoDifferent(dto: MemberPairDto): void {
    if (dto.keepId === dto.duplicateId)
      throw new BadRequestException("Choose two different members");
  }

  // Both in the caller's branches, in the order asked for. Outside scope looks the same as not found.
  private async filesOf(
    db: Db,
    staff: StaffContext,
    firstId: string,
    secondId: string,
  ): Promise<[FileRow, FileRow]> {
    const rows = await db.member.findMany({
      where: { id: { in: [firstId, secondId] } },
      select: FILE_SELECT,
    });
    const first = rows.find((row) => row.id === firstId);
    const second = rows.find((row) => row.id === secondId);
    if (
      !first ||
      !second ||
      !canAccessBranch(staff, first.homeBranchId) ||
      !canAccessBranch(staff, second.homeBranchId)
    )
      throw new NotFoundException("Member not found");
    return [first, second];
  }

  private async check(
    db: Db,
    { keepId, duplicateId }: MemberPairDto,
  ): Promise<{
    blockers: MergeBlocker[];
    balances: { currency: string; amount: Prisma.Decimal }[];
  }> {
    const pair = { in: [keepId, duplicateId] };
    const waiting = { status: { in: PENDING } };
    const [members, balances, transfers, cancels, policy] = await Promise.all([
      db.member.findMany({
        where: { id: pair },
        select: {
          id: true,
          status: true,
          mergedIntoId: true,
          homeBranch: { select: { timezone: true } },
        },
      }),
      this.openBalances(db, duplicateId),
      db.subscriptionTransferRequest.count({
        where: {
          ...waiting,
          OR: [{ fromMemberId: pair }, { toMemberId: pair }],
        },
      }),
      db.subscriptionCancelRequest.count({
        where: { ...waiting, memberId: pair },
      }),
      readPlanPolicy(db),
    ]);
    const keep = members.find((m) => m.id === keepId)!;
    const duplicate = members.find((m) => m.id === duplicateId)!;
    const today = todayIn(keep.homeBranch.timezone);
    const running = await db.subscription.findMany({
      where: {
        memberId: pair,
        status: { not: "CANCELLED" },
        endDate: { gte: toDbDate(today) },
      },
      select: {
        id: true,
        memberId: true,
        startDate: true,
        endDate: true,
        plan: { select: { typeId: true } },
      },
    });
    const of = (id: string): RunningSubscription[] =>
      running
        .filter((s) => s.memberId === id)
        .map((s) => ({
          id: s.id,
          typeId: s.plan.typeId,
          startDate: fromDbDate(s.startDate),
          endDate: fromDbDate(s.endDate),
        }));

    const blockers: MergeBlocker[] = [];
    if (members.some((m) => m.mergedIntoId)) blockers.push("ALREADY_MERGED");
    else if (keep.status !== "ACTIVE") blockers.push("KEEP_NOT_ACTIVE");
    if (duplicate.status === "BLOCKED") blockers.push("DUPLICATE_BLOCKED");
    if (balances.length > 0) blockers.push("BALANCE_NOT_ZERO");
    if (transfers + cancels > 0) blockers.push("PENDING_REQUEST");
    if (runningOverlap(of(keepId), of(duplicateId), policy.overlapByType))
      blockers.push("SUBSCRIPTIONS_OVERLAP");
    return { blockers, balances };
  }

  // Every currency the member was ever charged in, not only their branch's.
  private async openBalances(db: Db, memberId: string) {
    return db.$queryRaw<{ currency: string; amount: Prisma.Decimal }[]>`
      SELECT e."currency" AS "currency", SUM(l."debit" - l."credit") AS "amount"
        FROM "journal_lines" l JOIN "journal_entries" e ON e."id" = l."entry_id"
       WHERE l."member_id" = ${memberId}::uuid AND l."account_code" = ${ACCOUNTS.RECEIVABLES}
       GROUP BY e."currency" HAVING SUM(l."debit" - l."credit") <> 0
       ORDER BY e."currency"`;
  }

  private async countMoves(db: Db, memberId: string): Promise<MergeMoves> {
    const where = { memberId };
    const [
      subscriptions,
      member,
      bookings,
      followUps,
      fitnessPlans,
      feedback,
      tasks,
    ] = await Promise.all([
      db.subscription.count({ where }),
      db.member.findUniqueOrThrow({
        where: { id: memberId },
        select: { pointsBalance: true },
      }),
      db.serviceBooking.count({ where }),
      db.memberFollowUp.count({ where }),
      db.memberFitnessPlan.count({ where }),
      db.memberFeedback.count({ where }),
      db.staffTask.count({ where }),
    ]);
    return {
      subscriptions,
      points: member.pointsBalance,
      bookings,
      followUps,
      fitnessPlans,
      feedback,
      tasks,
    };
  }

  // A "home branch only" subscription follows the member's home branch, as when a member moves (BR-LINK-01).
  private async moveSubscriptions(tx: Tx, keep: FileRow, fromId: string) {
    await tx.subscription.updateMany({
      where: {
        memberId: fromId,
        access: "HOME_BRANCH",
        NOT: { allowedBranchIds: { has: keep.homeBranchId } },
      },
      data: { allowedBranchIds: { set: [keep.homeBranchId] } },
    });
    const move = { where: { memberId: fromId }, data: { memberId: keep.id } };
    await tx.subscription.updateMany(move);
    await tx.subscriptionChange.updateMany(move);
    await tx.serviceSale.updateMany(move);
  }

  // Points of a visit are earned once a day for one person. A day both files earned keeps the second one on the closed file,
  // with its points, so the two balances still add up to what was earned.
  private async movePoints(
    tx: Tx,
    keepId: string,
    fromId: string,
  ): Promise<number> {
    const before = await tx.member.findUniqueOrThrow({
      where: { id: fromId },
      select: { pointsBalance: true },
    });
    const sameDays = await tx.memberPointEntry.findMany({
      where: { memberId: keepId, kind: "VISIT" },
      select: { earnedOn: true },
    });
    const twice = {
      memberId: fromId,
      kind: "VISIT",
      earnedOn: { in: sameDays.map((entry) => entry.earnedOn) },
    };
    const left = await tx.memberPointEntry.aggregate({
      where: twice,
      _sum: { remaining: true },
    });
    const staying = left._sum.remaining ?? 0;
    const moved = before.pointsBalance - staying;
    await tx.memberPointEntry.updateMany({
      where: { memberId: fromId, NOT: twice },
      data: { memberId: keepId },
    });
    await tx.member.update({
      where: { id: fromId },
      data: { pointsBalance: staying },
    });
    await tx.member.update({
      where: { id: keepId },
      data: { pointsBalance: { increment: moved } },
    });
    return moved;
  }

  private async moveWork(
    tx: Tx,
    userId: string,
    keepId: string,
    fromId: string,
    now: Date,
  ): Promise<void> {
    // One running plan of each kind: the kept member's goes on, the duplicate's ends and stays in their history.
    const active = await tx.memberFitnessPlan.findMany({
      where: { memberId: keepId, status: "ACTIVE" },
      select: { kind: true },
    });
    await tx.memberFitnessPlan.updateMany({
      where: {
        memberId: fromId,
        status: "ACTIVE",
        kind: { in: active.map((plan) => plan.kind) },
      },
      data: { status: "ENDED", endedAt: now, endedById: userId },
    });
    const move = { where: { memberId: fromId }, data: { memberId: keepId } };
    await tx.memberFitnessPlan.updateMany(move);
    await tx.serviceBooking.updateMany(move);
    await tx.trainerAppointment.updateMany(move);
    // FOLLOW-UP-01: the kept member may be going through steps of their own, and nobody goes through two.
    await stopRuns(tx, this.audit, { memberId: fromId }, "MERGED", userId, now);
    await tx.followUpRun.updateMany(move);
    await tx.memberFollowUp.updateMany(move);
    await tx.memberFeedback.updateMany(move);
    await tx.staffTask.updateMany(move);
    await tx.whatsappConsent.updateMany(move);
    await tx.lead.updateMany({
      where: { referredByMemberId: fromId },
      data: { referredByMemberId: keepId },
    });
    await tx.inviteOverrideRequest.updateMany({
      where: { referredByMemberId: fromId },
      data: { referredByMemberId: keepId },
    });
    // A member comes from one lead at most.
    const fromLead = await tx.lead.count({
      where: { convertedMemberId: keepId },
    });
    if (fromLead === 0)
      await tx.lead.updateMany({
        where: { convertedMemberId: fromId },
        data: { convertedMemberId: keepId },
      });
    await tx.$executeRaw`
      UPDATE "member_notifications" n SET "member_id" = ${keepId}::uuid
       WHERE n."member_id" = ${fromId}::uuid
         AND NOT EXISTS (
           SELECT 1 FROM "member_notifications" k
            WHERE k."member_id" = ${keepId}::uuid AND k."source_event_id" = n."source_event_id" AND k."category" = n."category")`;
  }

  // The details the kept file lacks. What it has is never overwritten.
  private async blanks(db: Db, { keepId, duplicateId }: MemberPairDto) {
    const select = {
      id: true,
      userId: true,
      phone: true,
      email: true,
      gender: true,
      birthDate: true,
      notes: true,
      identityType: true,
      identityNumber: true,
      emergencyContactName: true,
      emergencyContactPhone: true,
      guardianName: true,
      guardianPhone: true,
      guardianRelation: true,
      photo: { select: { memberId: true } },
      healthProfile: { select: { memberId: true } },
    } satisfies Prisma.MemberSelect;
    const rows = await db.member.findMany({
      where: { id: { in: [keepId, duplicateId] } },
      select,
    });
    const keep = rows.find((row) => row.id === keepId)!;
    const from = rows.find((row) => row.id === duplicateId)!;
    const data: Prisma.MemberUncheckedUpdateInput = {};
    // Unique ones leave the closed file before the kept one takes them.
    const clear: Prisma.MemberUncheckedUpdateInput = {};
    const names: string[] = [];
    if (!keep.userId && from.userId) {
      data.userId = from.userId;
      clear.userId = null;
      names.push("APP_ACCOUNT");
    }
    if (!keep.phone && from.phone) {
      data.phone = from.phone;
      clear.phone = null;
      names.push("PHONE");
    }
    if (!keep.identityNumber && from.identityNumber) {
      data.identityType = from.identityType;
      data.identityNumber = from.identityNumber;
      clear.identityType = null;
      clear.identityNumber = null;
      names.push("IDENTITY");
    }
    if (!keep.email && from.email) {
      data.email = from.email;
      names.push("EMAIL");
    }
    if (!keep.gender && from.gender) {
      data.gender = from.gender;
      names.push("GENDER");
    }
    if (!keep.birthDate && from.birthDate) {
      data.birthDate = from.birthDate;
      names.push("BIRTH_DATE");
    }
    if (!keep.notes && from.notes) {
      data.notes = from.notes;
      names.push("NOTES");
    }
    if (!keep.emergencyContactPhone && from.emergencyContactPhone) {
      data.emergencyContactName = from.emergencyContactName;
      data.emergencyContactPhone = from.emergencyContactPhone;
      names.push("EMERGENCY_CONTACT");
    }
    if (!keep.guardianPhone && from.guardianPhone) {
      data.guardianName = from.guardianName;
      data.guardianPhone = from.guardianPhone;
      data.guardianRelation = from.guardianRelation;
      names.push("GUARDIAN");
    }
    const photo = !keep.photo && from.photo !== null;
    const health = !keep.healthProfile && from.healthProfile !== null;
    if (photo) names.push("PHOTO");
    if (health) names.push("HEALTH_PROFILE");
    return { data, clear, names, photo, health };
  }

  private async fillBlanks(
    tx: Tx,
    dto: MemberPairDto,
    userId: string,
  ): Promise<string[]> {
    const { keepId, duplicateId } = dto;
    const blank = await this.blanks(tx, dto);
    if (Object.keys(blank.clear).length > 0)
      await tx.member.update({
        where: { id: duplicateId },
        data: blank.clear,
      });
    if (Object.keys(blank.data).length > 0)
      await tx.member.update({ where: { id: keepId }, data: blank.data });
    const move = {
      where: { memberId: duplicateId },
      data: { memberId: keepId },
    };
    if (blank.photo)
      await tx.memberPhoto.updateMany({
        ...move,
        data: { ...move.data, updatedById: userId },
      });
    if (blank.health) await tx.memberHealthProfile.updateMany(move);
    return blank.names;
  }

  // ---------- Two subscriptions on the same days ----------

  async overlaps(
    staff: StaffContext,
    branchId?: string,
  ): Promise<OverlapsResponse> {
    if (branchId) assertBranch(staff, branchId);
    const branches = branchId
      ? [branchId]
      : staff.branchScope.kind === "all"
        ? null
        : staff.branchScope.branchIds;
    const inScope = branches
      ? Prisma.sql`AND m."home_branch_id" = ANY(${branches}::uuid[])`
      : Prisma.empty;
    const policy = await readPlanPolicy(this.prisma);
    type Row = {
      member_id: string;
      member_no: number;
      full_name: string;
      branch_id: string;
      branch_name: string;
      a_id: string;
      a_plan: string;
      a_type: string | null;
      a_start: Date;
      a_end: Date;
      a_status: string;
      b_id: string;
      b_plan: string;
      b_type: string | null;
      b_start: Date;
      b_end: Date;
      b_status: string;
      same_type: boolean;
      total: bigint;
    };
    const rows = await this.prisma.$queryRaw<Row[]>(Prisma.sql`
      SELECT m."id" AS "member_id", m."member_no", m."full_name", br."id" AS "branch_id", br."name" AS "branch_name",
             a."id" AS "a_id", pa."name" AS "a_plan", ta."name" AS "a_type", a."start_date" AS "a_start", a."end_date" AS "a_end", a."status"::text AS "a_status",
             b."id" AS "b_id", pb."name" AS "b_plan", tb."name" AS "b_type", b."start_date" AS "b_start", b."end_date" AS "b_end", b."status"::text AS "b_status",
             (pa."type_id" IS NOT DISTINCT FROM pb."type_id") AS "same_type",
             COUNT(*) OVER () AS "total"
        FROM "subscriptions" a
        JOIN "subscriptions" b ON b."member_id" = a."member_id"
             AND (b."start_date", b."id") > (a."start_date", a."id")
             AND b."start_date" <= a."end_date" AND a."start_date" <= b."end_date"
        JOIN "members" m ON m."id" = a."member_id"
        JOIN "branches" br ON br."id" = m."home_branch_id"
        JOIN "plans" pa ON pa."id" = a."plan_id"
        JOIN "plans" pb ON pb."id" = b."plan_id"
        LEFT JOIN "plan_types" ta ON ta."id" = pa."type_id"
        LEFT JOIN "plan_types" tb ON tb."id" = pb."type_id"
       WHERE a."status" <> 'CANCELLED' AND b."status" <> 'CANCELLED'
         AND LEAST(a."end_date", b."end_date") >= (now() AT TIME ZONE br."timezone")::date
         ${inScope}
       ORDER BY "same_type" DESC, LEAST(a."end_date", b."end_date"), m."member_no"
       LIMIT ${OVERLAP_LIMIT}`);
    const total = Number(rows[0]?.total ?? 0);
    return {
      total,
      cut: total > rows.length,
      overlapByType: policy.overlapByType,
      rows: rows.map((row) => {
        const a = { from: fromDbDate(row.a_start), to: fromDbDate(row.a_end) };
        const b = { from: fromDbDate(row.b_start), to: fromDbDate(row.b_end) };
        const from = a.from > b.from ? a.from : b.from;
        const to = a.to < b.to ? a.to : b.to;
        return {
          memberId: row.member_id,
          memberNo: row.member_no,
          fullName: row.full_name,
          homeBranchId: row.branch_id,
          homeBranchName: row.branch_name,
          first: {
            id: row.a_id,
            planName: row.a_plan,
            typeName: row.a_type,
            startDate: a.from,
            endDate: a.to,
            frozen: row.a_status === "FROZEN",
          },
          second: {
            id: row.b_id,
            planName: row.b_plan,
            typeName: row.b_type,
            startDate: b.from,
            endDate: b.to,
            frozen: row.b_status === "FROZEN",
          },
          sameType: row.same_type,
          from,
          to,
          days: daysBetween(from, to) + 1,
        };
      }),
    };
  }

  // ---------- The members as a file ----------

  // The rows behind the members list, for a file the screen builds. Each export is written in the activity log. Contact
  // details and balances follow their own permissions, as in the member's file.
  async export(
    staff: StaffContext,
    dto: ExportMembersQueryDto,
  ): Promise<MembersExportResponse> {
    const q = dto.q?.trim();
    const where: Prisma.MemberWhereInput = {
      ...this.scope(staff, dto.branchId),
      mergedIntoId: null,
      ...(dto.status ? { status: dto.status } : {}),
      ...(q
        ? {
            OR: [
              { fullName: { contains: q, mode: "insensitive" } },
              { phone: { contains: q.replace(/[\s\-()]/g, "") } },
              ...(/^\d{1,9}$/.test(q) ? [{ memberNo: Number(q) }] : []),
            ],
          }
        : {}),
    };
    const [total, members] = await Promise.all([
      this.prisma.member.count({ where }),
      this.prisma.member.findMany({
        where,
        orderBy: { memberNo: "asc" },
        take: EXPORT_LIMIT,
        select: {
          id: true,
          memberNo: true,
          fullName: true,
          phone: true,
          email: true,
          status: true,
          gender: true,
          birthDate: true,
          createdAt: true,
          pointsBalance: true,
          homeBranchId: true,
          homeBranch: {
            select: { name: true, currency: true, timezone: true },
          },
          subscriptions: {
            where: { status: { not: "CANCELLED" } },
            orderBy: { endDate: "desc" },
            take: 1,
            select: {
              startDate: true,
              endDate: true,
              plan: { select: { name: true } },
            },
          },
        },
      }),
    ]);
    const branchIds = [...new Set(members.map((m) => m.homeBranchId))];
    const withMoney = new Set(
      branchIds.filter((id) => hasPermission(staff, "member.finance.read", id)),
    );
    const withContacts = new Set(
      branchIds.filter((id) => hasPermission(staff, "member.contact.read", id)),
    );
    const balances = await this.balancesOf([...withMoney]);
    const rows = members.map((m): MemberExportRow => {
      const last = m.subscriptions[0];
      const currency = m.homeBranch.currency;
      return {
        memberNo: m.memberNo,
        fullName: m.fullName,
        phone: m.phone,
        status: m.status,
        gender: m.gender,
        birthDate: m.birthDate ? fromDbDate(m.birthDate) : null,
        branch: m.homeBranch.name,
        joinedOn: todayIn(m.homeBranch.timezone, m.createdAt),
        planName: last?.plan.name ?? null,
        startDate: last ? fromDbDate(last.startDate) : null,
        endDate: last ? fromDbDate(last.endDate) : null,
        points: m.pointsBalance,
        ...(withContacts.has(m.homeBranchId) ? { email: m.email } : {}),
        ...(withMoney.has(m.homeBranchId)
          ? {
              balance: fmt(balances.get(`${m.id}:${currency}`) ?? ZERO),
              currency,
            }
          : {}),
      };
    });
    await this.audit.record({
      action: "MEMBERS_EXPORTED",
      entity: "member",
      branchId: dto.branchId ?? null,
      data: {
        rows: rows.length,
        status: dto.status ?? null,
        searched: Boolean(q),
      },
    });
    return { total, cut: total > rows.length, rows };
  }

  private async balancesOf(
    branchIds: string[],
  ): Promise<Map<string, Prisma.Decimal>> {
    if (branchIds.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<
      { member_id: string; currency: string; amount: Prisma.Decimal }[]
    >`
      SELECT l."member_id"::text AS "member_id", e."currency" AS "currency", SUM(l."debit" - l."credit") AS "amount"
        FROM "journal_lines" l
        JOIN "journal_entries" e ON e."id" = l."entry_id"
        JOIN "members" m ON m."id" = l."member_id"
       WHERE l."account_code" = ${ACCOUNTS.RECEIVABLES} AND m."home_branch_id" = ANY(${branchIds}::uuid[])
       GROUP BY l."member_id", e."currency"`;
    return new Map(
      rows.map((row) => [`${row.member_id}:${row.currency}`, row.amount]),
    );
  }

  private scope(
    staff: StaffContext,
    branchId?: string,
  ): Prisma.MemberWhereInput {
    if (branchId) {
      assertBranch(staff, branchId);
      return { homeBranchId: branchId };
    }
    return staff.branchScope.kind === "all"
      ? {}
      : { homeBranchId: { in: staff.branchScope.branchIds } };
  }
}
