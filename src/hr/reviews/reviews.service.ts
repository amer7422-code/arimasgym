import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AuditService } from "../../audit/audit.service";
import {
  assertBranch,
  hasPermission,
  holdsAtOrganizationLevel,
  type StaffContext,
} from "../../auth/staff-scope";
import type { Permission } from "../../common/permissions";
import { fromDbDate, toDbDate, todayIn } from "../../common/dates";
import { PrismaService } from "../../prisma/prisma.service";
import {
  loadScreenLayout,
  type ScreenLayout,
} from "../../screen-layouts/screen-layouts";
import { monthSpan, shiftMonth } from "../../targets/targets.rules";
import { ownProfileId, staffNames, type Tx } from "../people/people.common";
import { employeesAt } from "../shifts.service";
import { activeCriteria } from "./review-criteria";
import { ReviewFactsService } from "./review-facts.service";
import type {
  AcknowledgeReviewDto,
  ReviewHistoryQueryDto,
  ReviewMonthQueryDto,
  ReviewQueryDto,
  SaveReviewDto,
} from "./reviews.dto";
import type {
  MyReviewsResponse,
  ReviewContent,
  ReviewDetail,
  ReviewHistoryResponse,
  ReviewMonthResponse,
  ReviewMonthRow,
} from "./reviews.response";
import {
  averageOf,
  keepFacts,
  monthInReach,
  MONTHS_BACK,
  rightsOn,
  stateOf,
  toldState,
  type FactPart,
  type ReviewFacts,
  type ReviewReader,
} from "./reviews.rules";

// REVIEWS-01: a monthly review of each staff member: a score for each item of the club's list, what they do well, what to
// work on, and beside it what the app already knows about their month. A review changes no pay.
//
// Who may: hr.reviews.write writes and shares them, hr.reviews.read reads the shared ones, and hr.reviews.own lets a staff
// member read their own once it is shared. Nobody writes their own review, and a draft about oneself is never mentioned.

type Branch = { id: string; name: string; timezone: string };
const REVIEW = {
  scores: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
  branch: { select: { name: true } },
  employeeProfile: { select: { fullName: true, userId: true } },
} satisfies Prisma.StaffReviewInclude;
type ReviewRow = Prisma.StaffReviewGetPayload<{ include: typeof REVIEW }>;

const monthDate = (month: string) => toDbDate(`${month}-01`);
const monthOf = (date: Date) => fromDbDate(date).slice(0, 7);
const scored = (row: { scores: { score: number }[] }) =>
  averageOf(row.scores.map((one) => one.score));

/** A figure is shown to whoever may open the page it comes from; the person it is about sees all of theirs. */
const FACT_READERS: Record<FactPart, readonly Permission[]> = {
  attendance: ["hr.attendance.read"],
  tasks: ["task.read", "task.manage"],
  target: ["target.read", "target.manage"],
  sessions: ["subscription.edit"],
  warnings: ["hr.warnings.read"],
};

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly facts: ReviewFactsService,
  ) {}

  // ---------- Reading ----------

  /** Everybody who worked at the branch in the month, and how far their review is. */
  async month(
    actor: StaffContext,
    q: ReviewMonthQueryDto,
    now = new Date(),
  ): Promise<ReviewMonthResponse> {
    const branch = await this.branch(actor, q.branchId, "all");
    const today = todayIn(branch.timezone, now);
    const month = q.month ?? today.slice(0, 7);
    const { from, to } = monthSpan(month);
    const before = shiftMonth(month, -1);
    const [people, own, rows] = await Promise.all([
      employeesAt(this.prisma, branch.id, from, to),
      ownProfileId(this.prisma, actor),
      this.prisma.staffReview.findMany({
        where: {
          branchId: branch.id,
          month: { in: [monthDate(before), monthDate(month)] },
        },
        include: { scores: { select: { score: true } } },
      }),
    ]);
    const find = (id: string, of: string) =>
      rows.find(
        (one) => one.employeeProfileId === id && monthOf(one.month) === of,
      );
    const list = people.map((employee): ReviewMonthRow => {
      const mine = employee.employeeProfileId === own;
      const reader = this.reader(actor, branch.id, mine);
      const review = find(employee.employeeProfileId, month);
      const last = find(employee.employeeProfileId, before);
      const state = stateOf(review);
      const shared = state === "SHARED" || state === "READ";
      const open = shared && rightsOn(reader, state).see ? review : undefined;
      const lastState = stateOf(last);
      return {
        employee,
        own: mine,
        state: toldState(mine, state),
        average: open ? scored(open) : null,
        previousAverage:
          last && lastState !== "DRAFT" && rightsOn(reader, lastState).see
            ? scored(last)
            : null,
        sharedAt: open?.sharedAt?.toISOString() ?? null,
        readAt: open?.acknowledgedAt?.toISOString() ?? null,
        hasReply: Boolean(open?.employeeReply),
      };
    });
    const averages = list.flatMap((row) =>
      row.average === null ? [] : [row.average],
    );
    const count = (states: readonly string[]) =>
      list.filter((row) => states.includes(row.state)).length;
    return {
      branchId: branch.id,
      branchName: branch.name,
      month,
      today,
      rows: list,
      figures: {
        people: list.length,
        drafts: count(["DRAFT"]),
        shared: count(["SHARED", "READ"]),
        read: count(["READ"]),
        average: averageOf(averages),
      },
      can: {
        write:
          hasPermission(actor, "hr.reviews.write", branch.id) &&
          monthInReach(month, today),
        criteria: holdsAtOrganizationLevel(actor, "hr.reviews.criteria"),
      },
    };
  }

  /** One's own shared reviews, from every branch. */
  async mine(actor: StaffContext): Promise<MyReviewsResponse> {
    if (!hasPermission(actor, "hr.reviews.own"))
      throw new ForbiddenException("Your reviews are not in your role");
    const employeeProfileId = await ownProfileId(this.prisma, actor);
    const rows = employeeProfileId
      ? await this.prisma.staffReview.findMany({
          where: { employeeProfileId, status: "SHARED" },
          include: {
            scores: { select: { score: true } },
            branch: { select: { name: true } },
          },
          orderBy: [{ month: "desc" }, { id: "asc" }],
          take: 36,
        })
      : [];
    return {
      employeeProfileId,
      reviews: rows.flatMap((row) =>
        row.sharedAt === null
          ? []
          : [
              {
                id: row.id,
                branchId: row.branchId,
                branchName: row.branch.name,
                month: monthOf(row.month),
                average: scored(row),
                sharedAt: row.sharedAt.toISOString(),
                readAt: row.acknowledgedAt?.toISOString() ?? null,
              },
            ],
      ),
    };
  }

  /** One person's review of one month, with the month's figures. */
  async one(
    actor: StaffContext,
    q: ReviewQueryDto,
    now = new Date(),
  ): Promise<ReviewDetail> {
    const found = await this.find(actor, q.branchId, q.employeeProfileId);
    return this.detail(actor, found, q.month, now);
  }

  /** One's own by its id: the branch may be one that they do not work at any more. */
  async ownById(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<ReviewDetail> {
    const row = await this.prisma.staffReview.findFirst({
      where: { id, employeeProfile: { userId: actor.userId } },
      select: { branchId: true, employeeProfileId: true, month: true },
    });
    if (!row || !hasPermission(actor, "hr.reviews.own"))
      throw new NotFoundException("Review not found");
    const found = await this.find(actor, row.branchId, row.employeeProfileId);
    return this.detail(actor, found, monthOf(row.month), now);
  }

  /** Month by month, for one person. A draft says only that it is one. */
  async history(
    actor: StaffContext,
    q: ReviewHistoryQueryDto,
    now = new Date(),
  ): Promise<ReviewHistoryResponse> {
    const { branch, employee, reader } = await this.find(
      actor,
      q.branchId,
      q.employeeProfileId,
    );
    const count = q.months ?? 6;
    const latest = todayIn(branch.timezone, now).slice(0, 7);
    const months = Array.from({ length: count }, (_, index) =>
      shiftMonth(latest, index - count + 1),
    );
    const rows = await this.prisma.staffReview.findMany({
      where: {
        branchId: branch.id,
        employeeProfileId: employee.employeeProfileId,
        month: {
          gte: monthDate(months[0] ?? latest),
          lte: monthDate(latest),
        },
      },
      include: { scores: { select: { score: true } } },
    });
    return {
      branchId: branch.id,
      employeeProfileId: employee.employeeProfileId,
      months: months.map((month) => {
        const row = rows.find((one) => monthOf(one.month) === month);
        const state = stateOf(row);
        const shown = row && state !== "DRAFT" && rightsOn(reader, state).see;
        return {
          month,
          state: toldState(reader.own, state),
          average: shown ? scored(row) : null,
        };
      }),
    };
  }

  // ---------- Writing ----------

  /** Writes a draft, or changes it. With share, it also becomes final and the employee can read it. */
  async save(
    actor: StaffContext,
    dto: SaveReviewDto,
    now = new Date(),
  ): Promise<ReviewDetail> {
    const found = await this.find(actor, dto.branchId, dto.employeeProfileId);
    const { branch, employee, reader } = found;
    if (reader.own)
      throw new ForbiddenException("Nobody writes their own review");
    if (!reader.write)
      throw new ForbiddenException("Writing reviews is not in your role");
    const today = todayIn(branch.timezone, now);
    if (dto.month > today.slice(0, 7))
      throw new BadRequestException("This month has not started");
    if (!monthInReach(dto.month, today))
      throw new BadRequestException(
        `A review can be written for the last ${MONTHS_BACK} months only`,
      );
    const { from, to } = monthSpan(dto.month);
    const here = await employeesAt(this.prisma, branch.id, from, to);
    if (
      !here.some((one) => one.employeeProfileId === employee.employeeProfileId)
    )
      throw new BadRequestException(
        "The employee did not work at this branch in that month",
      );
    // Counted before the step below, and kept with the review from then on.
    const facts = dto.share
      ? await this.facts.forMonth(branch, employee, dto.month, now)
      : null;

    await this.prisma.$transaction(async (tx) => {
      const key = `staff-review:${branch.id}:${employee.employeeProfileId}:${dto.month}`;
      await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))) AS "review_lock"`;
      const [{ fields }, criteria, old] = await Promise.all([
        loadScreenLayout(tx, "reviews"),
        activeCriteria(tx),
        tx.staffReview.findUnique({
          where: {
            branchId_employeeProfileId_month: {
              branchId: branch.id,
              employeeProfileId: employee.employeeProfileId,
              month: monthDate(dto.month),
            },
          },
          include: { scores: true },
        }),
      ]);
      if (old?.status === "SHARED")
        throw new ConflictException(
          "This review is shared; take it back to change it",
        );
      if (
        dto.scores.some(
          (one) => !criteria.some((item) => item.id === one.criterionId),
        )
      )
        throw new BadRequestException(
          "The review items changed; open the review again",
        );
      // A field that is hidden in the settings keeps what was there.
      const text = (
        name: "strengths" | "improvements" | "privateNote",
      ): string | null =>
        fields[name] === "HIDDEN" || dto[name] === undefined
          ? (old?.[name] ?? null)
          : dto[name];
      const strengths = text("strengths");
      const improvements = text("improvements");
      if (dto.share) {
        if (dto.scores.length < criteria.length)
          throw new BadRequestException(
            "Score every item before sharing the review",
          );
        if (fields.strengths === "REQUIRED" && !strengths)
          throw new BadRequestException("Write what they do well");
        if (fields.improvements === "REQUIRED" && !improvements)
          throw new BadRequestException("Write what to work on");
      }
      const values = {
        strengths,
        improvements,
        privateNote: text("privateNote"),
        updatedById: actor.userId,
        ...(facts
          ? {
              status: "SHARED",
              facts: { ...facts },
              sharedById: actor.userId,
              sharedAt: now,
            }
          : {}),
      };
      const row = old
        ? await tx.staffReview.update({ where: { id: old.id }, data: values })
        : await tx.staffReview.create({
            data: {
              ...values,
              branchId: branch.id,
              employeeProfileId: employee.employeeProfileId,
              month: monthDate(dto.month),
              createdById: actor.userId,
            },
          });
      await tx.staffReviewScore.deleteMany({ where: { reviewId: row.id } });
      await tx.staffReviewScore.createMany({
        data: criteria.flatMap((item, index) => {
          const given = dto.scores.find((one) => one.criterionId === item.id);
          const before = old?.scores.find((one) => one.criterionId === item.id);
          if (!given) return [];
          return [
            {
              reviewId: row.id,
              criterionId: item.id,
              nameAr: item.nameAr,
              nameEn: item.nameEn,
              sortOrder: index,
              score: given.score,
              note:
                fields.scoreNote === "HIDDEN" || given.note === undefined
                  ? (before?.note ?? null)
                  : given.note,
            },
          ];
        }),
      });
      await this.audit.record(
        {
          action: dto.share ? "HR_REVIEW_SHARED" : "HR_REVIEW_SAVED",
          entity: "staff_review",
          entityId: row.id,
          actorUserId: actor.userId,
          branchId: branch.id,
          data: {
            month: dto.month,
            employeeProfileId: employee.employeeProfileId,
            scored: dto.scores.length,
            average: averageOf(dto.scores.map((one) => one.score)),
          },
        },
        tx,
      );
    });
    return this.detail(actor, found, dto.month, now);
  }

  /** Back to a draft, for a mistake, until the employee has confirmed that they read it. */
  reopen(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<ReviewDetail> {
    return this.step(actor, id, now, async (tx, row, rights) => {
      if (row.status !== "SHARED")
        throw new ConflictException("This review is a draft already");
      if (row.acknowledgedAt)
        throw new ConflictException(
          "The employee has read this review, so it stays as it is",
        );
      if (!rights.reopen)
        throw new ForbiddenException("Writing reviews is not in your role");
      await tx.staffReview.update({
        where: { id: row.id },
        data: {
          status: "DRAFT",
          sharedAt: null,
          sharedById: null,
          facts: Prisma.DbNull,
          updatedById: actor.userId,
        },
      });
      await this.record(tx, actor, "HR_REVIEW_REOPENED", row);
    });
  }

  /** The employee's own act: they read it. It is not agreement, and they may write their side once. */
  acknowledge(
    actor: StaffContext,
    id: string,
    dto: AcknowledgeReviewDto,
    now = new Date(),
  ): Promise<ReviewDetail> {
    return this.step(actor, id, now, async (tx, row, rights) => {
      if (row.acknowledgedAt)
        throw new ConflictException("You already confirmed this review");
      if (!rights.acknowledge)
        throw new ForbiddenException("Only the employee confirms their review");
      const { fields } = await loadScreenLayout(tx, "reviews");
      const reply = fields.reply === "HIDDEN" ? null : (dto.reply ?? null);
      await tx.staffReview.update({
        where: { id: row.id },
        data: { acknowledgedAt: now, employeeReply: reply },
      });
      await this.record(tx, actor, "HR_REVIEW_ACKNOWLEDGED", row, {
        withReply: Boolean(reply),
      });
    });
  }

  /** Only a draft goes away; a shared review stays in the file. */
  async remove(actor: StaffContext, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { row, rights } = await this.lock(tx, actor, id);
      if (row.status !== "DRAFT")
        throw new ConflictException("A shared review stays in the file");
      if (!rights.remove)
        throw new ForbiddenException("Writing reviews is not in your role");
      await tx.staffReview.delete({ where: { id: row.id } });
      await this.record(tx, actor, "HR_REVIEW_REMOVED", row);
    });
  }

  // ---------- Shared ----------

  private async step(
    actor: StaffContext,
    id: string,
    now: Date,
    act: (
      tx: Tx,
      row: ReviewRow,
      rights: ReturnType<typeof rightsOn>,
    ) => Promise<void>,
  ): Promise<ReviewDetail> {
    const row = await this.prisma.$transaction(async (tx) => {
      const locked = await this.lock(tx, actor, id);
      await act(tx, locked.row, locked.rights);
      return locked.row;
    });
    const found = await this.find(actor, row.branchId, row.employeeProfileId);
    return this.detail(actor, found, monthOf(row.month), now);
  }

  /** Two people acting on one review wait for each other. A review one may not know of is not found. */
  private async lock(
    tx: Tx,
    actor: StaffContext,
    id: string,
  ): Promise<{ row: ReviewRow; rights: ReturnType<typeof rightsOn> }> {
    await tx.$queryRaw`SELECT id FROM staff_reviews WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.staffReview.findUnique({
      where: { id },
      include: REVIEW,
    });
    if (!row) throw new NotFoundException("Review not found");
    const reader = this.reader(
      actor,
      row.branchId,
      row.employeeProfile.userId === actor.userId,
    );
    const rights = rightsOn(reader, stateOf(row));
    if (!rights.see) throw new NotFoundException("Review not found");
    return { row, rights };
  }

  private record(
    tx: Tx,
    actor: StaffContext,
    action: string,
    row: ReviewRow,
    data: Record<string, boolean> = {},
  ): Promise<void> {
    return this.audit.record(
      {
        action,
        entity: "staff_review",
        entityId: row.id,
        actorUserId: actor.userId,
        branchId: row.branchId,
        data: {
          month: monthOf(row.month),
          employeeProfileId: row.employeeProfileId,
          average: scored(row),
          ...data,
        },
      },
      tx,
    );
  }

  private reader(
    actor: StaffContext,
    branchId: string,
    own: boolean,
  ): ReviewReader {
    return {
      own,
      ownRight: hasPermission(actor, "hr.reviews.own"),
      read: hasPermission(actor, "hr.reviews.read", branchId),
      write: hasPermission(actor, "hr.reviews.write", branchId),
    };
  }

  /** all: the list of a branch, only for whoever reads or writes everybody's reviews there. */
  private async branch(
    actor: StaffContext,
    branchId: string,
    whose: "all" | "own",
  ): Promise<Branch> {
    if (whose === "all") {
      assertBranch(actor, branchId);
      const { read, write } = this.reader(actor, branchId, false);
      if (!read && !write)
        throw new ForbiddenException("The team's reviews are not in your role");
    }
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, name: true, timezone: true },
    });
    if (!branch) throw new NotFoundException("Branch not found");
    return branch;
  }

  private async find(
    actor: StaffContext,
    branchId: string,
    employeeProfileId: string,
  ) {
    const profile = await this.prisma.employeeProfile.findFirst({
      where: {
        id: employeeProfileId,
        employmentPeriods: { some: { placements: { some: { branchId } } } },
      },
      select: { id: true, fullName: true, userId: true },
    });
    const own = profile?.userId === actor.userId;
    const branch = await this.branch(actor, branchId, own ? "own" : "all");
    if (!profile) throw new NotFoundException("Employee not found");
    return {
      branch,
      employee: {
        employeeProfileId: profile.id,
        fullName: profile.fullName,
        userId: profile.userId,
      },
      reader: this.reader(actor, branchId, own),
    };
  }

  private async detail(
    actor: StaffContext,
    found: Awaited<ReturnType<ReviewsService["find"]>>,
    month: string,
    now: Date,
  ): Promise<ReviewDetail> {
    const { branch, employee, reader } = found;
    const before = shiftMonth(month, -1);
    const [rows, layout] = await Promise.all([
      this.prisma.staffReview.findMany({
        where: {
          branchId: branch.id,
          employeeProfileId: employee.employeeProfileId,
          month: { in: [monthDate(before), monthDate(month)] },
        },
        include: REVIEW,
      }),
      loadScreenLayout(this.prisma, "reviews"),
    ]);
    const row = rows.find((one) => monthOf(one.month) === month);
    const last = rows.find((one) => monthOf(one.month) === before);
    const state = stateOf(row);
    const rights = rightsOn(reader, state);
    const inReach = monthInReach(month, todayIn(branch.timezone, now));
    const write = rights.write && inReach;
    const lastState = stateOf(last);
    return {
      branchId: branch.id,
      branchName: branch.name,
      month,
      employee: {
        employeeProfileId: employee.employeeProfileId,
        fullName: employee.fullName,
        hasAccount: employee.userId !== null,
      },
      own: reader.own,
      state: toldState(reader.own, state),
      review:
        row && rights.see
          ? await this.content(row, layout, rights.seePrivate)
          : null,
      facts: await this.shownFacts(actor, found, row, layout, {
        month,
        now,
        allowed: rights.see || write,
      }),
      previousAverage:
        last && lastState !== "DRAFT" && rightsOn(reader, lastState).see
          ? scored(last)
          : null,
      criteria: write ? await activeCriteria(this.prisma) : [],
      can: {
        write,
        reopen: rights.reopen,
        remove: rights.remove,
        acknowledge: rights.acknowledge,
      },
    };
  }

  private async content(
    row: ReviewRow,
    { fields }: ScreenLayout,
    seePrivate: boolean,
  ): Promise<ReviewContent> {
    const person = await staffNames(this.prisma, [
      row.createdById,
      row.sharedById,
    ]);
    // What the settings hide stays in the database and is not sent, to the employee or to the writer.
    const shown = (
      name:
        "scoreNote" | "strengths" | "improvements" | "privateNote" | "reply",
      text: string | null,
    ) => (fields[name] === "HIDDEN" ? null : text);
    return {
      id: row.id,
      average: scored(row),
      scores: row.scores.map((one) => ({
        criterionId: one.criterionId,
        nameAr: one.nameAr,
        nameEn: one.nameEn,
        score: one.score,
        note: shown("scoreNote", one.note),
      })),
      strengths: shown("strengths", row.strengths),
      improvements: shown("improvements", row.improvements),
      privateNote: seePrivate ? shown("privateNote", row.privateNote) : null,
      writtenBy: person(row.createdById),
      updatedAt: row.updatedAt.toISOString(),
      sharedBy: row.sharedById ? person(row.sharedById) : null,
      sharedAt: row.sharedAt?.toISOString() ?? null,
      readAt: row.acknowledgedAt?.toISOString() ?? null,
      reply: shown("reply", row.employeeReply),
    };
  }

  /** A draft's figures are counted now; a shared review keeps the ones it was shared with. */
  private async shownFacts(
    actor: StaffContext,
    { branch, employee, reader }: Awaited<ReturnType<ReviewsService["find"]>>,
    row: ReviewRow | undefined,
    { columns }: ScreenLayout,
    { month, now, allowed }: { month: string; now: Date; allowed: boolean },
  ): Promise<ReviewFacts | null> {
    if (!allowed) return null;
    const kept =
      row?.status === "SHARED"
        ? (row.facts as unknown as ReviewFacts | null)
        : await this.facts.forMonth(branch, employee, month, now);
    if (!kept) return null;
    return keepFacts(
      kept,
      (part) =>
        columns[part] !== "HIDDEN" &&
        (reader.own ||
          FACT_READERS[part].some((code) =>
            hasPermission(actor, code, branch.id),
          )),
    );
  }
}
