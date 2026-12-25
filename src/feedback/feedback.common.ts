import { BadRequestException, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import {
  ASSIGNMENT_RESOLUTION_SELECT,
  settingsFor,
  toAssignmentLike,
} from "../auth/staff-loader";
import {
  hasPermission,
  needsAllBranchIds,
  resolveStaffContext,
  type AssignmentLike,
  type StaffContext,
} from "../auth/staff-scope";
import { fromDbDate, isDateString, toDbDate, todayIn } from "../common/dates";
import type { PrismaService } from "../prisma/prisma.service";
import type { FeedbackStaffMember, FeedbackSummary } from "./feedback.response";
import {
  isOverdue,
  rightsOn,
  type CaseRights,
  type FeedbackCategory,
  type FeedbackEventType,
  type FeedbackKind,
  type FeedbackPriority,
  type FeedbackStatus,
  type Reader,
} from "./feedback.rules";

// CARE-01: what the staff's and the members' own routes share.
export type Tx = Prisma.TransactionClient;
export type Db = Tx | PrismaService;

const PERSON = { select: { id: true, fullName: true, phone: true } } as const;
export const CASE = {
  branch: { select: { name: true, timezone: true } },
  member: { select: { id: true, memberNo: true, fullName: true } },
  aboutUser: PERSON,
  assignedTo: PERSON,
} satisfies Prisma.MemberFeedbackInclude;
export type CaseRow = Prisma.MemberFeedbackGetPayload<{ include: typeof CASE }>;

type PersonRow = { id: string; fullName: string | null; phone: string };
const person = (user: PersonRow | null) =>
  user ? { id: user.id, name: user.fullName ?? user.phone } : null;

export function readerAt(actor: StaffContext, branchId: string): Reader {
  return {
    userId: actor.userId,
    create: hasPermission(actor, "feedback.create", branchId),
    read: hasPermission(actor, "feedback.read", branchId),
    manage: hasPermission(actor, "feedback.manage", branchId),
  };
}

/** The same rule as rightsOn(...).see, for the database: never about oneself, and only one's own without the list. */
export function visibleWhere(reader: Reader): Prisma.MemberFeedbackWhereInput {
  const notAboutMe: Prisma.MemberFeedbackWhereInput = {
    OR: [{ aboutUserId: null }, { aboutUserId: { not: reader.userId } }],
  };
  if (reader.read || reader.manage) return notAboutMe;
  return {
    AND: [
      notAboutMe,
      { OR: [{ createdById: reader.userId }, { assignedToId: reader.userId }] },
    ],
  };
}

export function rightsFor(actor: StaffContext, row: CaseRow): CaseRights {
  return rightsOn(readerAt(actor, row.branchId), row);
}

export function summary(
  row: CaseRow,
  now: Date,
  name: (id: string) => { id: string; name: string | null },
): FeedbackSummary {
  const dueOn = row.dueOn ? fromDbDate(row.dueOn) : null;
  return {
    id: row.id,
    feedbackNo: row.feedbackNo,
    branchId: row.branchId,
    branchName: row.branch.name,
    kind: row.kind as FeedbackKind,
    source: row.source as FeedbackSummary["source"],
    category: row.category as FeedbackCategory,
    priority: row.priority as FeedbackPriority,
    status: row.status as FeedbackStatus,
    details: row.details,
    member: row.member,
    contactName: row.contactName,
    aboutStaff: person(row.aboutUser),
    assignedTo: person(row.assignedTo),
    dueOn,
    overdue: isOverdue(row.status, dueOn, todayIn(row.branch.timezone, now)),
    rating: row.rating,
    createdBy: row.createdById ? name(row.createdById) : null,
    createdAt: row.createdAt.toISOString(),
    closedAt: row.closedAt?.toISOString() ?? null,
  };
}

export async function names(
  db: Pick<Tx, "user">,
  ids: readonly (string | null)[],
): Promise<(id: string) => { id: string; name: string | null }> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const people =
    wanted.length === 0
      ? []
      : await db.user.findMany({
          where: { id: { in: wanted } },
          select: { id: true, fullName: true, phone: true },
        });
  const known = new Map(people.map((p) => [p.id, p.fullName ?? p.phone]));
  return (id) => ({ id, name: known.get(id) ?? null });
}

/** Active staff of the branch by name, without the kiosk. canHandle: a case can be given to them. */
export async function branchPeople(
  db: Db,
  branchId: string,
): Promise<FeedbackStaffMember[]> {
  const rows = await db.staffAssignment.findMany({
    where: {
      OR: [{ branchId: null }, { branchId }],
      role: { not: "KIOSK" },
      user: { status: "ACTIVE" },
    },
    select: { ...ASSIGNMENT_RESOLUTION_SELECT, user: PERSON },
  });
  const people = new Map<
    string,
    { user: PersonRow; assignments: AssignmentLike[] }
  >();
  for (const row of rows) {
    const found = people.get(row.user.id) ?? {
      user: row.user,
      assignments: [],
    };
    found.assignments.push(toAssignmentLike(row));
    people.set(row.user.id, found);
  }
  const all = [...people.values()];
  const assignments = all.flatMap((one) => one.assignments);
  const settings = await settingsFor(db as Tx, assignments);
  const allBranchIds = needsAllBranchIds(assignments, settings)
    ? (await db.branch.findMany({ select: { id: true } })).map((b) => b.id)
    : undefined;
  return all
    .map((one) => {
      const reader = readerAt(
        resolveStaffContext(one.user.id, one.assignments, {
          settings,
          allBranchIds,
        }),
        branchId,
      );
      return {
        id: one.user.id,
        name: one.user.fullName ?? one.user.phone,
        canHandle: reader.create || reader.read || reader.manage,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

export interface EventInput {
  type: FeedbackEventType;
  body?: string | null;
  status?: FeedbackStatus;
  personId?: string | null;
  rating?: number;
}

/** Writes what happened, a millisecond apart so that the order is kept. */
export async function addEvents(
  tx: Tx,
  feedbackId: string,
  authorId: string | null,
  now: Date,
  events: readonly EventInput[],
): Promise<void> {
  await tx.memberFeedbackEvent.createMany({
    data: events.map((event, index) => ({
      feedbackId,
      authorId,
      type: event.type,
      body: event.body ?? null,
      status: event.status ?? null,
      personId: event.personId ?? null,
      rating: event.rating ?? null,
      createdAt: new Date(now.getTime() + index),
    })),
  });
}

/** Locks one case, so two people closing or giving it at once cannot both win. */
export async function lockCase(tx: Tx, id: string): Promise<CaseRow> {
  await tx.$queryRaw`SELECT id FROM member_feedback WHERE id = ${id}::uuid FOR UPDATE`;
  const row = await tx.memberFeedback.findUnique({
    where: { id },
    include: CASE,
  });
  if (!row) throw new NotFoundException("Complaint or suggestion not found");
  return row;
}

export async function openBranch(
  db: Pick<Tx, "branch">,
  branchId: string,
  write = false,
): Promise<{ timezone: string }> {
  const branch = await db.branch.findUnique({
    where: { id: branchId },
    select: { timezone: true, isActive: true },
  });
  if (!branch || (write && !branch.isActive))
    throw new NotFoundException("Branch not found or inactive");
  return { timezone: branch.timezone };
}

/** A day to answer by: a real calendar day that has not passed. */
export function dueDay(
  value: string | null | undefined,
  today: string,
): Date | null {
  if (!value) return null;
  if (!isDateString(value))
    throw new BadRequestException("dueOn must be a calendar date");
  if (value < today)
    throw new BadRequestException("The day to answer by has passed");
  return toDbDate(value);
}
