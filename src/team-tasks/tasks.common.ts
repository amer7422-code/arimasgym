import { BadRequestException, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { branchStaff } from "../auth/branch-staff";
import { hasPermission, type StaffContext } from "../auth/staff-scope";
import { fromDbDate, isDateString, toDbDate, todayIn } from "../common/dates";
import { readerAt as caseReaderAt } from "../feedback/feedback.common";
import { rightsOn as caseRightsOn } from "../feedback/feedback.rules";
import type { PrismaService } from "../prisma/prisma.service";
import type {
  TaskPerson,
  TaskStaffMember,
  TaskSummary,
} from "./tasks.response";
import {
  isOverdue,
  OPEN_STATUSES,
  rightsOn,
  type Reader,
  type TaskEventType,
  type TaskPriority,
  type TaskRepeat,
  type TaskRights,
  type TaskStatus,
} from "./tasks.rules";

// TASKS-01: what the list, one task and the figures share.
export type Tx = Prisma.TransactionClient;
export type Db = Tx | PrismaService;

export const TASK = {
  branch: { select: { name: true, timezone: true } },
  assignedTo: { select: { id: true, fullName: true, phone: true } },
  member: { select: { id: true, memberNo: true, fullName: true } },
  feedback: {
    select: {
      id: true,
      feedbackNo: true,
      branchId: true,
      status: true,
      rating: true,
      aboutUserId: true,
      createdById: true,
      assignedToId: true,
    },
  },
  steps: { orderBy: [{ position: "asc" }, { id: "asc" }] },
} satisfies Prisma.StaffTaskInclude;
export type TaskRow = Prisma.StaffTaskGetPayload<{ include: typeof TASK }>;

export function readerAt(actor: StaffContext, branchId: string): Reader {
  return {
    userId: actor.userId,
    create: hasPermission(actor, "task.create", branchId),
    read: hasPermission(actor, "task.read", branchId),
    manage: hasPermission(actor, "task.manage", branchId),
  };
}

export const seesBranch = (reader: Reader): boolean =>
  reader.read || reader.manage;

/** The same rule as rightsOn(...).see, for the database. */
export function visibleWhere(reader: Reader): Prisma.StaffTaskWhereInput {
  if (seesBranch(reader)) return {};
  return {
    OR: [
      { createdById: reader.userId },
      { assignedToId: reader.userId },
      { assignedToId: null, status: { in: OPEN_STATUSES } },
    ],
  };
}

export function rightsFor(actor: StaffContext, row: TaskRow): TaskRights {
  return rightsOn(readerAt(actor, row.branchId), row);
}

/** A complaint or suggestion keeps its own rule here too: nobody learns of one about themselves. */
export function seesCase(
  actor: StaffContext,
  feedback: NonNullable<TaskRow["feedback"]>,
): boolean {
  return caseRightsOn(caseReaderAt(actor, feedback.branchId), feedback).see;
}

export function summary(
  actor: StaffContext,
  row: TaskRow,
  now: Date,
  name: (id: string) => TaskPerson,
): TaskSummary {
  const dueOn = row.dueOn ? fromDbDate(row.dueOn) : null;
  return {
    id: row.id,
    taskNo: row.taskNo,
    branchId: row.branchId,
    branchName: row.branch.name,
    title: row.title,
    details: row.details,
    priority: row.priority as TaskPriority,
    status: row.status as TaskStatus,
    assignedTo: row.assignedTo
      ? {
          id: row.assignedTo.id,
          name: row.assignedTo.fullName ?? row.assignedTo.phone,
        }
      : null,
    dueOn,
    overdue: isOverdue(row.status, dueOn, todayIn(row.branch.timezone, now)),
    repeat: row.repeat as TaskRepeat,
    steps: {
      total: row.steps.length,
      done: row.steps.filter((step) => step.doneAt !== null).length,
    },
    member: hasPermission(actor, "member.read") ? row.member : null,
    feedback:
      row.feedback && seesCase(actor, row.feedback)
        ? { id: row.feedback.id, feedbackNo: row.feedback.feedbackNo }
        : null,
    createdBy: name(row.createdById),
    createdAt: row.createdAt.toISOString(),
    closedAt: row.closedAt?.toISOString() ?? null,
    canWork: rightsFor(actor, row).work,
  };
}

/** Whom a task of the branch can be given to: active staff whose role has team tasks. */
export async function taskStaff(
  db: Db,
  branchId: string,
): Promise<TaskStaffMember[]> {
  return (await branchStaff(db, branchId))
    .filter(({ context }) => {
      const reader = readerAt(context, branchId);
      return reader.create || reader.read || reader.manage;
    })
    .map(({ id, name }) => ({ id, name }));
}

export interface EventInput {
  type: TaskEventType;
  body?: string | null;
  status?: TaskStatus;
  personId?: string | null;
}

/** Writes what happened, a millisecond apart so that the order is kept. No author: a repeating task did it. */
export async function addEvents(
  tx: Tx,
  taskId: string,
  authorId: string | null,
  now: Date,
  events: readonly EventInput[],
): Promise<void> {
  await tx.staffTaskEvent.createMany({
    data: events.map((event, index) => ({
      taskId,
      authorId,
      type: event.type,
      body: event.body ?? null,
      status: event.status ?? null,
      personId: event.personId ?? null,
      createdAt: new Date(now.getTime() + index),
    })),
  });
}

/** Locks one task, so two people taking or finishing it at once cannot both win. */
export async function lockTask(tx: Tx, id: string): Promise<TaskRow> {
  await tx.$queryRaw`SELECT id FROM staff_tasks WHERE id = ${id}::uuid FOR UPDATE`;
  const row = await tx.staffTask.findUnique({ where: { id }, include: TASK });
  if (!row) throw new NotFoundException("Task not found");
  return row;
}

/** A day to finish by: a real calendar day that has not passed. */
export function dueDay(
  value: string | null | undefined,
  today: string,
): Date | null {
  if (!value) return null;
  if (!isDateString(value))
    throw new BadRequestException("dueOn must be a calendar date");
  if (value < today) throw new BadRequestException("The task's day has passed");
  return toDbDate(value);
}

export function repeatDay(repeat: string, dueOn: Date | null): number | null {
  if (repeat === "NONE") return null;
  if (!dueOn)
    throw new BadRequestException("A repeating task needs its first day");
  return repeat === "MONTHLY" ? Number(fromDbDate(dueOn).slice(8, 10)) : null;
}
