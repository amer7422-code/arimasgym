import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import { normalizePhone } from "../auth/identity";
import {
  assertBranch,
  canAccessBranch,
  type StaffContext,
} from "../auth/staff-scope";
import {
  addDays,
  fromDbDate,
  isDateString,
  localMidnightUtc,
  toDbDate,
  todayIn,
} from "../common/dates";
import { pageResult, pageWindow } from "../common/pagination";
import { OutboxService } from "../events/outbox.service";
import { PrismaService } from "../prisma/prisma.service";
import { loadScreenLayout } from "../screen-layouts/screen-layouts";
import {
  addEvents,
  branchPeople,
  CASE,
  dueDay,
  lockCase,
  names,
  openBranch,
  readerAt,
  rightsFor,
  summary,
  visibleWhere,
  type CaseRow,
  type Db,
  type EventInput,
  type Tx,
} from "./feedback.common";
import type {
  AssignFeedbackDto,
  CreateFeedbackDto,
  FeedbackNoteDto,
  FeedbackStatusDto,
  ListFeedbackDto,
  RateFeedbackDto,
  UpdateFeedbackDto,
} from "./feedback.dto";
import type {
  FeedbackPageResponse,
  FeedbackResponse,
  FeedbackStaffMember,
  MemberFeedbackResponse,
} from "./feedback.response";
import {
  ABOUT_PEOPLE,
  checkStatusChange,
  CLOSED_STATUSES,
  isClosed,
  OPEN_STATUSES,
  type CaseRights,
  type FeedbackEventType,
  type FeedbackStatus,
} from "./feedback.rules";

// CARE-01: complaints and suggestions, as the staff work with them.
//
// Who may: feedback.create records one and follows what they recorded or were given; feedback.read sees the branch's
// list; feedback.manage classifies, gives, answers and reopens. Whoever a case is given to can work on it and close it.
// The staff member a case is about never sees it and never gets it, whatever they hold. A member's words are never
// edited, a closed case always has its answer, and every step is kept in its timeline. Nothing here touches money: a
// refund that a complaint ends in is made on its own screen, under its own permission.

const MEMBER_HISTORY = 50;
const NOT_FOUND = "Complaint or suggestion not found";

function searchWhere(q: string | undefined): Prisma.MemberFeedbackWhereInput {
  if (!q) return {};
  const text = { contains: q, mode: "insensitive" as const };
  // A phone the way people type it: spaces, dashes and the first zero do not count.
  const phone = q.replace(/[\s\-()+]/g, "").replace(/^0+/, "");
  const number = /^#?\d{1,9}$/.test(q) ? Number(q.replace("#", "")) : null;
  return {
    OR: [
      { details: text },
      { contactName: text },
      { member: { fullName: text } },
      ...(number === null
        ? []
        : [{ feedbackNo: number }, { member: { memberNo: number } }]),
      ...(/^\d{4,15}$/.test(phone)
        ? [
            { contactPhone: { contains: phone } },
            { member: { phone: { contains: phone } } },
          ]
        : []),
    ],
  };
}

@Injectable()
export class FeedbackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  // ---------- Reading ----------

  async list(
    actor: StaffContext,
    q: ListFeedbackDto,
    now = new Date(),
  ): Promise<FeedbackPageResponse> {
    const reader = this.reader(actor, q.branchId);
    const { timezone } = await openBranch(this.prisma, q.branchId);
    if (
      (q.from && !isDateString(q.from)) ||
      (q.to && !isDateString(q.to)) ||
      (q.from && q.to && q.to < q.from)
    )
      throw new BadRequestException(
        "The dates must be calendar dates in order",
      );
    const view = q.view ?? "open";
    const where: Prisma.MemberFeedbackWhereInput = {
      AND: [
        { branchId: q.branchId },
        visibleWhere(reader),
        view === "closed"
          ? { status: { in: CLOSED_STATUSES } }
          : view === "all"
            ? {}
            : { status: { in: OPEN_STATUSES } },
        view === "mine" ? { assignedToId: actor.userId } : {},
        q.status ? { status: q.status } : {},
        q.kind ? { kind: q.kind } : {},
        q.category ? { category: q.category } : {},
        q.priority ? { priority: q.priority } : {},
        q.assignedTo
          ? { assignedToId: q.assignedTo === "none" ? null : q.assignedTo }
          : {},
        q.overdue
          ? {
              status: { in: OPEN_STATUSES },
              dueOn: { lt: toDbDate(todayIn(timezone, now)) },
            }
          : {},
        q.from
          ? { createdAt: { gte: localMidnightUtc(q.from, timezone) } }
          : {},
        q.to
          ? { createdAt: { lt: localMidnightUtc(addDays(q.to, 1), timezone) } }
          : {},
        searchWhere(q.q),
      ],
    };
    const { page, pageSize, skip, take } = pageWindow(q);
    const [total, rows] = await Promise.all([
      this.prisma.memberFeedback.count({ where }),
      this.prisma.memberFeedback.findMany({
        where,
        include: CASE,
        // Work: the urgent first, then what is due first, then who has waited longest. The rest: the latest first.
        orderBy:
          view === "closed"
            ? [{ closedAt: "desc" }, { id: "asc" }]
            : view === "all"
              ? [{ createdAt: "desc" }, { id: "asc" }]
              : [
                  { priority: "desc" },
                  { dueOn: { sort: "asc", nulls: "last" } },
                  { createdAt: "asc" },
                  { id: "asc" },
                ],
        skip,
        take,
      }),
    ]);
    const name = await names(
      this.prisma,
      rows.map((r) => r.createdById),
    );
    return pageResult(
      rows.map((r) => summary(r, now, name)),
      total,
      page,
      pageSize,
    );
  }

  async get(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<FeedbackResponse> {
    const row = await this.prisma.memberFeedback.findUnique({
      where: { id },
      include: CASE,
    });
    if (!row || !rightsFor(actor, row).see)
      throw new NotFoundException(NOT_FOUND);
    return this.view(this.prisma, actor, row, now);
  }

  /** Whom a case can be about or given to. */
  async staff(
    actor: StaffContext,
    branchId: string,
  ): Promise<FeedbackStaffMember[]> {
    this.reader(actor, branchId);
    return branchPeople(this.prisma, branchId);
  }

  // A member's cases in their file: the ones the caller would see on the page.
  async forMember(
    actor: StaffContext,
    memberId: string,
    now = new Date(),
  ): Promise<MemberFeedbackResponse> {
    const member = await this.prisma.member.findUnique({
      where: { id: memberId },
      select: { homeBranchId: true },
    });
    if (!member || !canAccessBranch(actor, member.homeBranchId))
      throw new NotFoundException("Member not found");
    const rows = await this.prisma.memberFeedback.findMany({
      where: { memberId },
      include: CASE,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: MEMBER_HISTORY,
    });
    const seen = rows.filter((row) => rightsFor(actor, row).see);
    const name = await names(
      this.prisma,
      seen.map((r) => r.createdById),
    );
    return {
      memberId,
      canCreate: readerAt(actor, member.homeBranchId).create,
      items: seen.map((r) => summary(r, now, name)),
    };
  }

  // ---------- Writing ----------

  async create(
    actor: StaffContext,
    dto: CreateFeedbackDto,
    now = new Date(),
  ): Promise<FeedbackResponse> {
    assertBranch(actor, dto.branchId);
    const reader = readerAt(actor, dto.branchId);
    const phone = dto.contactPhone ? normalizePhone(dto.contactPhone) : null;
    if (dto.contactPhone && !phone)
      throw new BadRequestException(
        "contactPhone must be in international format, e.g. +249912345678",
      );
    if (dto.memberId && (dto.contactName || dto.contactPhone))
      throw new BadRequestException(
        "A member is reached through their file; leave the visitor's name and phone out",
      );
    if (dto.contactPhone && !dto.contactName)
      throw new BadRequestException("Write the visitor's name with the phone");
    const assignee = dto.assignedToId ?? null;
    if (assignee && !reader.manage && assignee !== actor.userId)
      throw new ForbiddenException(
        "Giving a case to another staff member needs feedback.manage",
      );
    return this.prisma.$transaction(async (tx) => {
      const { timezone } = await openBranch(tx, dto.branchId, true);
      const { fields } = await loadScreenLayout(tx, "feedback");
      if (fields.contactPhone === "REQUIRED" && dto.contactName && !phone)
        throw new BadRequestException("Write the visitor's phone");
      if (
        fields.aboutStaff === "REQUIRED" &&
        dto.kind === "COMPLAINT" &&
        ABOUT_PEOPLE.includes(dto.category) &&
        !dto.aboutUserId
      )
        throw new BadRequestException("Choose the staff member it is about");
      // Only who may choose anybody is asked to choose.
      if (fields.assignee === "REQUIRED" && reader.manage && !assignee)
        throw new BadRequestException("Choose who handles it");
      if (fields.dueOn === "REQUIRED" && !dto.dueOn)
        throw new BadRequestException("Write the day to answer by");
      if (dto.memberId) {
        const member = await tx.member.findUnique({
          where: { id: dto.memberId },
          select: { homeBranchId: true },
        });
        if (!member || !canAccessBranch(actor, member.homeBranchId))
          throw new NotFoundException("Member not found");
      }
      await this.checkPeople(tx, actor, dto.branchId, {
        about: dto.aboutUserId ?? null,
        assignee,
      });
      const row = await tx.memberFeedback.create({
        data: {
          branchId: dto.branchId,
          kind: dto.kind,
          source: "STAFF",
          category: dto.category,
          priority: dto.priority ?? "NORMAL",
          details: dto.details,
          memberId: dto.memberId ?? null,
          contactName: dto.contactName ?? null,
          contactPhone: phone,
          aboutUserId: dto.aboutUserId ?? null,
          // Somebody has it, so it is not waiting to be read any more.
          status: assignee ? "IN_PROGRESS" : "NEW",
          assignedToId: assignee,
          assignedAt: assignee ? now : null,
          dueOn: dueDay(dto.dueOn, todayIn(timezone, now)),
          createdById: actor.userId,
          createdAt: now,
        },
        include: CASE,
      });
      await addEvents(tx, row.id, actor.userId, now, [
        { type: "CREATED" },
        ...(assignee
          ? [{ type: "ASSIGNED" as const, personId: assignee }]
          : []),
      ]);
      await this.record(tx, row, "FEEDBACK_CREATED", "created", {
        kind: row.kind,
        category: row.category,
        priority: row.priority,
        aboutUserId: row.aboutUserId,
        assignedToId: assignee,
      });
      return this.view(tx, actor, row, now);
    });
  }

  // What the club wrote about the case; the member's words stay as they are.
  update(
    actor: StaffContext,
    id: string,
    dto: UpdateFeedbackDto,
    now = new Date(),
  ): Promise<FeedbackResponse> {
    return this.change(actor, id, "manage", async (tx, before) => {
      const next = {
        kind: dto.kind ?? before.kind,
        category: dto.category ?? before.category,
        priority: dto.priority ?? before.priority,
        aboutUserId:
          dto.aboutUserId === undefined ? before.aboutUserId : dto.aboutUserId,
        dueOn: before.dueOn,
      };
      if (dto.dueOn !== undefined) {
        const kept = before.dueOn ? fromDbDate(before.dueOn) : null;
        // Saving the form again with a day that has passed since is not a change.
        if (dto.dueOn !== kept)
          next.dueOn = dueDay(dto.dueOn, todayIn(before.branch.timezone, now));
      }
      const changed = (
        ["kind", "category", "priority", "aboutUserId", "dueOn"] as const
      ).filter((key) => String(next[key]) !== String(before[key]));
      if (changed.length === 0) return before;
      if (next.aboutUserId && next.aboutUserId !== before.aboutUserId)
        await this.checkPeople(tx, actor, before.branchId, {
          about: next.aboutUserId,
          assignee: before.assignedToId,
          keepAssignee: true,
        });
      const row = await tx.memberFeedback.update({
        where: { id },
        data: next,
        include: CASE,
      });
      await addEvents(tx, id, actor.userId, now, [
        { type: "EDITED", body: changed.join(",") },
      ]);
      await this.record(tx, row, "FEEDBACK_UPDATED", null, {
        changed: [...changed],
      });
      return row;
    });
  }

  assign(
    actor: StaffContext,
    id: string,
    dto: AssignFeedbackDto,
    now = new Date(),
  ): Promise<FeedbackResponse> {
    return this.change(actor, id, "manage", async (tx, before) => {
      const next = dto.assignedToId;
      if (next === before.assignedToId) return before;
      if (next)
        await this.checkPeople(tx, actor, before.branchId, {
          about: before.aboutUserId,
          assignee: next,
          keepAbout: true,
        });
      const row = await tx.memberFeedback.update({
        where: { id },
        data: {
          assignedToId: next,
          assignedAt: next ? now : null,
          ...(next && before.status === "NEW" ? { status: "IN_PROGRESS" } : {}),
        },
        include: CASE,
      });
      await addEvents(tx, id, actor.userId, now, [
        { type: "ASSIGNED", personId: next },
      ]);
      await this.record(tx, row, "FEEDBACK_ASSIGNED", "assigned", {
        from: before.assignedToId,
        to: next,
      });
      return row;
    });
  }

  note(
    actor: StaffContext,
    id: string,
    dto: FeedbackNoteDto,
    now = new Date(),
  ): Promise<FeedbackResponse> {
    return this.change(actor, id, "note", async (tx, row) => {
      await addEvents(tx, id, actor.userId, now, [
        { type: "NOTE", body: dto.note },
      ]);
      await this.record(tx, row, "FEEDBACK_NOTE_ADDED", null, {});
      return row;
    });
  }

  // Starting a case that nobody has takes it. Reopening clears the answer and the rating; the timeline keeps both.
  setStatus(
    actor: StaffContext,
    id: string,
    dto: FeedbackStatusDto,
    now = new Date(),
  ): Promise<FeedbackResponse> {
    return this.change(actor, id, "see", async (tx, before, rights) => {
      const check = checkStatusChange(before.status, dto.status, dto.note);
      const allowed = isClosed(before.status) ? rights.reopen : rights.work;
      if (!allowed)
        throw new ForbiddenException(
          "Whoever has the case works on it, and feedback.manage reopens it",
        );
      if (!check.ok) throw new ConflictException(check.reason);
      const closes = isClosed(dto.status);
      const takes = !closes && before.assignedToId === null;
      const row = await tx.memberFeedback.update({
        where: { id },
        data: {
          status: dto.status,
          resolution: closes ? (dto.note ?? null) : null,
          closedAt: closes ? now : null,
          closedById: closes ? actor.userId : null,
          ...(check.reopens
            ? { rating: null, ratingNote: null, ratedAt: null }
            : {}),
          ...(takes ? { assignedToId: actor.userId, assignedAt: now } : {}),
        },
        include: CASE,
      });
      const events: EventInput[] = [
        { type: "STATUS", status: dto.status, body: dto.note ?? null },
      ];
      if (takes) events.push({ type: "ASSIGNED", personId: actor.userId });
      await addEvents(tx, id, actor.userId, now, events);
      await this.record(tx, row, "FEEDBACK_STATUS_CHANGED", "status_changed", {
        from: before.status,
        to: dto.status,
        reopened: check.reopens,
      });
      return row;
    });
  }

  // What the member said about the answer, when staff asked them.
  rate(
    actor: StaffContext,
    id: string,
    dto: RateFeedbackDto,
    now = new Date(),
  ): Promise<FeedbackResponse> {
    return this.change(actor, id, "see", async (tx, before, rights) => {
      if (!isClosed(before.status))
        throw new ConflictException("Only an answered case is rated");
      if (before.rating !== null)
        throw new ConflictException("This case is already rated");
      if (!rights.rate)
        throw new ForbiddenException("This case is not yours to rate");
      const row = await tx.memberFeedback.update({
        where: { id },
        data: {
          rating: dto.rating,
          ratingNote: dto.note ?? null,
          ratedAt: now,
        },
        include: CASE,
      });
      await addEvents(tx, id, actor.userId, now, [
        { type: "RATED", rating: dto.rating, body: dto.note ?? null },
      ]);
      await this.record(tx, row, "FEEDBACK_RATED", "rated", {
        rating: dto.rating,
        by: "STAFF",
      });
      return row;
    });
  }

  // ---------- Shared ----------

  private reader(actor: StaffContext, branchId: string) {
    assertBranch(actor, branchId);
    const reader = readerAt(actor, branchId);
    if (!reader.create && !reader.read && !reader.manage)
      throw new ForbiddenException(
        "Complaints and suggestions are not in your role at this branch",
      );
    return reader;
  }

  // One locked change to a case the caller sees and may change this way.
  private change(
    actor: StaffContext,
    id: string,
    needs: keyof CaseRights,
    act: (tx: Tx, before: CaseRow, rights: CaseRights) => Promise<CaseRow>,
  ): Promise<FeedbackResponse> {
    return this.prisma.$transaction(async (tx) => {
      const before = await lockCase(tx, id);
      const rights = rightsFor(actor, before);
      if (!rights.see) throw new NotFoundException(NOT_FOUND);
      if (!rights[needs]) {
        if (needs === "manage" && isClosed(before.status))
          throw new ConflictException("Reopen the case before changing it");
        throw new ForbiddenException("This case is not yours to change");
      }
      return this.view(
        tx,
        actor,
        await act(tx, before, rights),
        new Date(),
      );
    });
  }

  private async checkPeople(
    db: Db,
    actor: StaffContext,
    branchId: string,
    people: {
      about: string | null;
      assignee: string | null;
      keepAbout?: boolean;
      keepAssignee?: boolean;
    },
  ): Promise<void> {
    const { about, assignee } = people;
    if (!about && !assignee) return;
    if (about && about === actor.userId)
      throw new BadRequestException(
        "A case about you is recorded by somebody else",
      );
    if (about && about === assignee)
      throw new BadRequestException(
        "The staff member a case is about cannot handle it",
      );
    const staff = await branchPeople(db, branchId);
    if (about && !people.keepAbout && !staff.some((one) => one.id === about))
      throw new BadRequestException(
        "The staff member it is about does not work at this branch",
      );
    if (
      assignee &&
      !people.keepAssignee &&
      !staff.some((one) => one.id === assignee && one.canHandle)
    )
      throw new BadRequestException(
        "A case can only be given to active staff of this branch whose role has complaints and suggestions",
      );
  }

  // The audit row names what changed, never the member's words or the answer; the event is for other parts of the app.
  private async record(
    tx: Tx,
    row: CaseRow,
    action: string,
    event: string | null,
    data: Prisma.InputJsonObject,
  ): Promise<void> {
    await this.audit.record(
      {
        action,
        entity: "member_feedback",
        entityId: row.id,
        branchId: row.branchId,
        data: { feedbackNo: row.feedbackNo, ...data },
      },
      tx,
    );
    if (!event) return;
    await this.outbox.append(tx, {
      eventType: `care.feedback.${event}`,
      aggregateType: "member_feedback",
      aggregateId: row.id,
      branchId: row.branchId,
      payload: {
        feedbackId: row.id,
        branchId: row.branchId,
        memberId: row.memberId,
        kind: row.kind,
        status: row.status,
        assignedToId: row.assignedToId,
      },
    });
  }

  private async view(
    db: Db,
    actor: StaffContext,
    row: CaseRow,
    now: Date,
  ): Promise<FeedbackResponse> {
    const events = await db.memberFeedbackEvent.findMany({
      where: { feedbackId: row.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const name = await names(db as Tx, [
      row.createdById,
      row.closedById,
      ...events.flatMap((e) => [e.authorId, e.personId]),
    ]);
    const { manage, work, reopen, note, rate } = rightsFor(actor, row);
    return {
      ...summary(row, now, name),
      contactPhone: row.contactPhone,
      resolution: row.resolution,
      closedBy: row.closedById ? name(row.closedById) : null,
      ratingNote: row.ratingNote,
      ratedAt: row.ratedAt?.toISOString() ?? null,
      can: { manage, work, reopen, note, rate },
      events: events.map((e) => ({
        id: e.id,
        type: e.type as FeedbackEventType,
        body: e.body,
        status: e.status as FeedbackStatus | null,
        person: e.personId ? name(e.personId) : null,
        rating: e.rating,
        author: e.authorId ? name(e.authorId) : null,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  }
}
