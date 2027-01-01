import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  canAccessBranch,
  type StaffContext,
} from "../auth/staff-scope";
import { addDays, fromDbDate, toDbDate, todayIn } from "../common/dates";
import { pageResult, pageWindow } from "../common/pagination";
import { OutboxService } from "../events/outbox.service";
import { names, openBranch } from "../feedback/feedback.common";
import { PrismaService } from "../prisma/prisma.service";
import { loadScreenLayout } from "../screen-layouts/screen-layouts";
import {
  addEvents,
  dueDay,
  lockTask,
  readerAt,
  repeatDay,
  rightsFor,
  seesCase,
  summary,
  TASK,
  taskStaff,
  visibleWhere,
  type Db,
  type EventInput,
  type TaskRow,
  type Tx,
} from "./tasks.common";
import type {
  AssignTaskDto,
  CreateTaskDto,
  ListTasksDto,
  TaskNoteDto,
  TaskStatusDto,
  TaskStepDto,
  TickStepDto,
  UpdateTaskDto,
} from "./tasks.dto";
import type {
  TaskPageResponse,
  TaskResponse,
  TaskStaffMember,
} from "./tasks.response";
import {
  checkStatusChange,
  CLOSED_STATUSES,
  isClosed,
  nextDueOn,
  OPEN_STATUSES,
  rightsOn,
  type Reader,
  type TaskEventType,
  type TaskRepeat,
  type TaskRights,
  type TaskStatus,
} from "./tasks.rules";

// TASKS-01: team tasks, as the staff work with them.
//
// Who may: task.create writes a task for oneself or for whoever takes it, and works on what one was given; task.read
// sees the branch's list and its figures; task.manage gives tasks to anybody, changes, cancels and reopens them. A task
// nobody has is shown to the whole team, and whoever starts it takes it. Finishing a repeating task writes the next one,
// once. Every step is kept in its timeline. No screen is assumed, so a staff app can use the routes as they are.

const NOT_FOUND = "Task not found";

function searchWhere(q: string | undefined): Prisma.StaffTaskWhereInput {
  if (!q) return {};
  const text = { contains: q, mode: "insensitive" as const };
  const number = /^#?\d{1,9}$/.test(q) ? Number(q.replace("#", "")) : null;
  return {
    OR: [
      { title: text },
      { details: text },
      { steps: { some: { title: text } } },
      ...(number === null ? [] : [{ taskNo: number }]),
    ],
  };
}

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  // ---------- Reading ----------

  async list(
    actor: StaffContext,
    q: ListTasksDto,
    now = new Date(),
  ): Promise<TaskPageResponse> {
    const reader = this.reader(actor, q.branchId);
    const { timezone } = await openBranch(this.prisma, q.branchId);
    const today = todayIn(timezone, now);
    const view = q.view ?? "mine";
    const open: Prisma.StaffTaskWhereInput = { status: { in: OPEN_STATUSES } };
    const due: Prisma.StaffTaskWhereInput = !q.due
      ? {}
      : {
          ...open,
          dueOn:
            q.due === "overdue"
              ? { lt: toDbDate(today) }
              : q.due === "today"
                ? toDbDate(today)
                : { gte: toDbDate(today), lte: toDbDate(addDays(today, 6)) },
        };
    const where: Prisma.StaffTaskWhereInput = {
      AND: [
        { branchId: q.branchId },
        visibleWhere(reader),
        view === "closed"
          ? { status: { in: CLOSED_STATUSES } }
          : view === "all"
            ? {}
            : open,
        view === "mine" ? { assignedToId: actor.userId } : {},
        view === "team" ? { assignedToId: null } : {},
        q.priority ? { priority: q.priority } : {},
        q.assignedTo
          ? { assignedToId: q.assignedTo === "none" ? null : q.assignedTo }
          : {},
        due,
        q.repeating ? { repeat: { not: "NONE" } } : {},
        q.memberId ? { memberId: q.memberId } : {},
        q.feedbackId ? { feedbackId: q.feedbackId } : {},
        searchWhere(q.q),
      ],
    };
    const { page, pageSize, skip, take } = pageWindow(q);
    const [total, rows] = await Promise.all([
      this.prisma.staffTask.count({ where }),
      this.prisma.staffTask.findMany({
        where,
        include: TASK,
        // Work: what is due first, the urgent first on the same day. The rest: the latest first.
        orderBy:
          view === "closed"
            ? [{ closedAt: "desc" }, { id: "asc" }]
            : view === "all"
              ? [{ createdAt: "desc" }, { id: "asc" }]
              : [
                  { dueOn: { sort: "asc", nulls: "last" } },
                  { priority: "desc" },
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
      rows.map((r) => summary(actor, r, now, name)),
      total,
      page,
      pageSize,
    );
  }

  async get(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<TaskResponse> {
    const row = await this.prisma.staffTask.findUnique({
      where: { id },
      include: TASK,
    });
    if (!row || !rightsFor(actor, row).see)
      throw new NotFoundException(NOT_FOUND);
    return this.view(this.prisma, actor, row, now);
  }

  async staff(
    actor: StaffContext,
    branchId: string,
  ): Promise<TaskStaffMember[]> {
    this.reader(actor, branchId);
    return taskStaff(this.prisma, branchId);
  }

  // ---------- Writing ----------

  async create(
    actor: StaffContext,
    dto: CreateTaskDto,
    now = new Date(),
  ): Promise<TaskResponse> {
    assertBranch(actor, dto.branchId);
    const reader = readerAt(actor, dto.branchId);
    if (dto.memberId && dto.feedbackId)
      throw new BadRequestException(
        "A task is about a member or a complaint, not both",
      );
    const steps = (dto.steps ?? []).map((step) => step.trim());
    if (steps.some((step) => !step))
      throw new BadRequestException("A step has no words");
    const assignee = dto.assignedToId ?? null;
    if (assignee && !reader.manage && assignee !== actor.userId)
      throw new ForbiddenException(
        "Giving a task to another staff member needs task.manage",
      );
    return this.prisma.$transaction(async (tx) => {
      const { timezone } = await openBranch(tx, dto.branchId, true);
      const { fields } = await loadScreenLayout(tx, "tasks");
      if (fields.details === "REQUIRED" && !dto.details)
        throw new BadRequestException("Write the details of the task");
      // Only who may choose anybody is asked to choose.
      if (fields.assignee === "REQUIRED" && reader.manage && !assignee)
        throw new BadRequestException("Choose who does the task");
      if (fields.dueOn === "REQUIRED" && !dto.dueOn)
        throw new BadRequestException("Write the day to finish by");
      if (dto.memberId) {
        const member = await tx.member.findUnique({
          where: { id: dto.memberId },
          select: { homeBranchId: true },
        });
        if (!member || !canAccessBranch(actor, member.homeBranchId))
          throw new NotFoundException("Member not found");
      }
      const about = dto.feedbackId
        ? await tx.memberFeedback.findUnique({
            where: { id: dto.feedbackId },
            select: TASK.feedback.select,
          })
        : null;
      if (
        dto.feedbackId &&
        (!about || about.branchId !== dto.branchId || !seesCase(actor, about))
      )
        throw new NotFoundException("Complaint or suggestion not found");
      if (assignee)
        await this.checkAssignee(
          tx,
          dto.branchId,
          assignee,
          about?.aboutUserId ?? null,
        );
      const repeat = dto.repeat ?? "NONE";
      const dueOn = dueDay(dto.dueOn, todayIn(timezone, now));
      const row = await tx.staffTask.create({
        data: {
          branchId: dto.branchId,
          title: dto.title,
          details: dto.details ?? null,
          priority: dto.priority ?? "NORMAL",
          assignedToId: assignee,
          assignedAt: assignee ? now : null,
          dueOn,
          repeat,
          repeatDay: repeatDay(repeat, dueOn),
          memberId: dto.memberId ?? null,
          feedbackId: dto.feedbackId ?? null,
          createdById: actor.userId,
          createdAt: now,
          steps: {
            create: steps.map((title, position) => ({ title, position })),
          },
        },
        include: TASK,
      });
      await addEvents(tx, row.id, actor.userId, now, [
        { type: "CREATED" },
        ...(assignee
          ? [{ type: "ASSIGNED" as const, personId: assignee }]
          : []),
      ]);
      await this.record(tx, row, "TASK_CREATED", "created", {
        priority: row.priority,
        repeat,
        assignedToId: assignee,
      });
      return this.view(tx, actor, row, now);
    });
  }

  update(
    actor: StaffContext,
    id: string,
    dto: UpdateTaskDto,
    now = new Date(),
  ): Promise<TaskResponse> {
    return this.change(actor, id, "edit", now, async (tx, before) => {
      const next = {
        title: dto.title ?? before.title,
        details: dto.details === undefined ? before.details : dto.details,
        priority: dto.priority ?? before.priority,
        repeat: dto.repeat ?? before.repeat,
        dueOn: before.dueOn,
      };
      if (dto.dueOn !== undefined) {
        const kept = before.dueOn ? fromDbDate(before.dueOn) : null;
        // Saving the form again with a day that has passed since is not a change.
        if (dto.dueOn !== kept)
          next.dueOn = dueDay(dto.dueOn, todayIn(before.branch.timezone, now));
      }
      const changed: string[] = (
        ["title", "details", "priority", "dueOn", "repeat"] as const
      ).filter((key) => String(next[key]) !== String(before[key]));
      // The day of the month moves only with the day itself, so the 31st stays the 31st after a short month.
      const day =
        changed.includes("dueOn") || changed.includes("repeat")
          ? repeatDay(next.repeat, next.dueOn)
          : before.repeatDay;
      if (dto.steps && (await this.saveSteps(tx, before, dto.steps)))
        changed.push("steps");
      if (changed.length === 0) return before;
      const row = await tx.staffTask.update({
        where: { id },
        data: { ...next, repeatDay: day },
        include: TASK,
      });
      await addEvents(tx, id, actor.userId, now, [
        { type: "EDITED", body: changed.join(",") },
      ]);
      await this.record(tx, row, "TASK_UPDATED", null, { changed });
      return row;
    });
  }

  assign(
    actor: StaffContext,
    id: string,
    dto: AssignTaskDto,
    now = new Date(),
  ): Promise<TaskResponse> {
    return this.change(actor, id, "assign", now, async (tx, before) => {
      const next = dto.assignedToId;
      if (next === before.assignedToId) return before;
      if (next)
        await this.checkAssignee(
          tx,
          before.branchId,
          next,
          before.feedback?.aboutUserId ?? null,
        );
      const row = await tx.staffTask.update({
        where: { id },
        data: { assignedToId: next, assignedAt: next ? now : null },
        include: TASK,
      });
      await addEvents(tx, id, actor.userId, now, [
        { type: "ASSIGNED", personId: next },
      ]);
      await this.record(tx, row, "TASK_ASSIGNED", "assigned", {
        from: before.assignedToId,
        to: next,
      });
      return row;
    });
  }

  note(
    actor: StaffContext,
    id: string,
    dto: TaskNoteDto,
    now = new Date(),
  ): Promise<TaskResponse> {
    return this.change(actor, id, "note", now, async (tx, row) => {
      await addEvents(tx, id, actor.userId, now, [
        { type: "NOTE", body: dto.note },
      ]);
      await this.record(tx, row, "TASK_NOTE_ADDED", null, {});
      return row;
    });
  }

  // Ticking the first step starts the task, and takes it when nobody has it.
  tick(
    actor: StaffContext,
    id: string,
    stepId: string,
    dto: TickStepDto,
    now = new Date(),
  ): Promise<TaskResponse> {
    return this.change(actor, id, "work", now, async (tx, before) => {
      const step = before.steps.find((one) => one.id === stepId);
      if (!step) throw new NotFoundException("Step not found");
      if ((step.doneAt !== null) === dto.done) return before;
      await tx.staffTaskStep.update({
        where: { id: stepId },
        data: dto.done
          ? { doneAt: now, doneById: actor.userId }
          : { doneAt: null, doneById: null },
      });
      if (dto.done && before.status === "TODO")
        return this.move(tx, actor, before, "IN_PROGRESS", null, now);
      return tx.staffTask.findUniqueOrThrow({ where: { id }, include: TASK });
    });
  }

  setStatus(
    actor: StaffContext,
    id: string,
    dto: TaskStatusDto,
    now = new Date(),
  ): Promise<TaskResponse> {
    return this.change(actor, id, "see", now, async (tx, before, rights) => {
      const check = checkStatusChange(before.status, dto.status, dto.note);
      const allowed = isClosed(before.status)
        ? rights.reopen
        : dto.status === "CANCELLED"
          ? rights.cancel
          : rights.work;
      if (!allowed)
        throw new ForbiddenException("This task is not yours to change");
      if (!check.ok) throw new ConflictException(check.reason);
      if (dto.status === "DONE" && before.steps.some((s) => !s.doneAt)) {
        const { columns } = await loadScreenLayout(tx, "tasks");
        if (columns.stepsFirst === "SHOWN")
          throw new ConflictException("Finish the steps of the task first");
      }
      const row = await this.move(
        tx,
        actor,
        before,
        dto.status,
        dto.note ?? null,
        now,
      );
      if (dto.status === "DONE" && row.repeat !== "NONE")
        await this.writeNext(tx, row, now);
      return row;
    });
  }

  // ---------- Shared ----------

  private reader(actor: StaffContext, branchId: string): Reader {
    assertBranch(actor, branchId);
    const reader = readerAt(actor, branchId);
    if (!reader.create && !reader.read && !reader.manage)
      throw new ForbiddenException(
        "Team tasks are not in your role at this branch",
      );
    return reader;
  }

  // One locked change to a task the caller sees and may change this way.
  private change(
    actor: StaffContext,
    id: string,
    needs: keyof TaskRights,
    now: Date,
    act: (tx: Tx, before: TaskRow, rights: TaskRights) => Promise<TaskRow>,
  ): Promise<TaskResponse> {
    return this.prisma.$transaction(async (tx) => {
      const before = await lockTask(tx, id);
      const rights = rightsFor(actor, before);
      if (!rights.see) throw new NotFoundException(NOT_FOUND);
      if (!rights[needs]) {
        if (needs !== "note" && isClosed(before.status))
          throw new ConflictException("Reopen the task before changing it");
        throw new ForbiddenException("This task is not yours to change");
      }
      return this.view(tx, actor, await act(tx, before, rights), now);
    });
  }

  // Starting or finishing a task that nobody has takes it.
  private async move(
    tx: Tx,
    actor: StaffContext,
    before: TaskRow,
    status: TaskStatus,
    note: string | null,
    now: Date,
  ): Promise<TaskRow> {
    const closes = isClosed(status);
    const takes = status !== "CANCELLED" && before.assignedToId === null;
    const row = await tx.staffTask.update({
      where: { id: before.id },
      data: {
        status,
        closedAt: closes ? now : null,
        closedById: closes ? actor.userId : null,
        ...(takes ? { assignedToId: actor.userId, assignedAt: now } : {}),
      },
      include: TASK,
    });
    const events: EventInput[] = [{ type: "STATUS", status, body: note }];
    if (takes) events.unshift({ type: "ASSIGNED", personId: actor.userId });
    await addEvents(tx, row.id, actor.userId, now, events);
    await this.record(tx, row, "TASK_STATUS_CHANGED", "status_changed", {
      from: before.status,
      to: status,
      reopened: isClosed(before.status),
    });
    return row;
  }

  // The next one of a repeating task, with the same words, steps and person. A task that was reopened and finished again
  // has its next one already.
  private async writeNext(tx: Tx, done: TaskRow, now: Date): Promise<void> {
    if (!done.dueOn) return;
    const written = await tx.staffTask.findUnique({
      where: { previousId: done.id },
      select: { id: true },
    });
    if (written) return;
    // Whoever left the branch, lost the section or is the one a complaint is about does not get it again.
    const staff = await taskStaff(tx, done.branchId);
    const assignee =
      done.assignedToId !== null &&
      done.assignedToId !== done.feedback?.aboutUserId &&
      staff.some((one) => one.id === done.assignedToId)
        ? done.assignedToId
        : null;
    const dueOn = nextDueOn(
      done.repeat as Exclude<TaskRepeat, "NONE">,
      done.repeatDay,
      fromDbDate(done.dueOn),
      todayIn(done.branch.timezone, now),
    );
    const row = await tx.staffTask.create({
      data: {
        branchId: done.branchId,
        title: done.title,
        details: done.details,
        priority: done.priority,
        assignedToId: assignee,
        assignedAt: assignee ? now : null,
        dueOn: toDbDate(dueOn),
        repeat: done.repeat,
        repeatDay: done.repeatDay,
        previousId: done.id,
        memberId: done.memberId,
        feedbackId: done.feedbackId,
        createdById: done.createdById,
        createdAt: now,
        steps: {
          create: done.steps.map(({ title }, position) => ({
            title,
            position,
          })),
        },
      },
      include: TASK,
    });
    await addEvents(tx, row.id, null, now, [
      { type: "CREATED" },
      ...(assignee ? [{ type: "ASSIGNED" as const, personId: assignee }] : []),
    ]);
    await this.record(tx, row, "TASK_CREATED", "created", {
      repeat: row.repeat,
      previousTaskNo: done.taskNo,
      assignedToId: assignee,
    });
  }

  /** True when the list of steps is not what it was. A step that stays keeps its tick. */
  private async saveSteps(
    tx: Tx,
    before: TaskRow,
    steps: readonly TaskStepDto[],
  ): Promise<boolean> {
    const known = new Map(before.steps.map((step) => [step.id, step]));
    if (steps.some((step) => step.id && !known.has(step.id)))
      throw new BadRequestException("A step is not part of this task");
    const same =
      steps.length === before.steps.length &&
      steps.every(
        (step, index) =>
          step.id === before.steps[index]!.id &&
          step.title === before.steps[index]!.title,
      );
    if (same) return false;
    const kept = steps.flatMap((step) => (step.id ? [step.id] : []));
    await tx.staffTaskStep.deleteMany({
      where: { taskId: before.id, id: { notIn: kept } },
    });
    for (const [position, step] of steps.entries()) {
      const { title } = step;
      if (step.id)
        await tx.staffTaskStep.update({
          where: { id: step.id },
          data: { position, title },
        });
      else
        await tx.staffTaskStep.create({
          data: { taskId: before.id, position, title },
        });
    }
    return true;
  }

  private async checkAssignee(
    db: Db,
    branchId: string,
    assignee: string,
    about: string | null,
  ): Promise<void> {
    const staff = await taskStaff(db, branchId);
    if (!staff.some((one) => one.id === assignee))
      throw new BadRequestException(
        "A task can only be given to active staff of this branch whose role has team tasks",
      );
    if (assignee === about)
      throw new BadRequestException(
        "The staff member a case is about cannot be given a task on it",
      );
  }

  // The audit row names what changed, never the words of the task; the event is for other parts of the app.
  private async record(
    tx: Tx,
    row: TaskRow,
    action: string,
    event: string | null,
    data: Prisma.InputJsonObject,
  ): Promise<void> {
    await this.audit.record(
      {
        action,
        entity: "staff_task",
        entityId: row.id,
        branchId: row.branchId,
        data: { taskNo: row.taskNo, ...data },
      },
      tx,
    );
    if (!event) return;
    await this.outbox.append(tx, {
      eventType: `team.task.${event}`,
      aggregateType: "staff_task",
      aggregateId: row.id,
      branchId: row.branchId,
      payload: {
        taskId: row.id,
        branchId: row.branchId,
        status: row.status,
        priority: row.priority,
        dueOn: row.dueOn ? fromDbDate(row.dueOn) : null,
        assignedToId: row.assignedToId,
      },
    });
  }

  private async view(
    db: Db,
    actor: StaffContext,
    row: TaskRow,
    now: Date,
  ): Promise<TaskResponse> {
    const [events, following] = await Promise.all([
      db.staffTaskEvent.findMany({
        where: { taskId: row.id },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
      db.staffTask.findUnique({
        where: { previousId: row.id },
        select: {
          id: true,
          taskNo: true,
          dueOn: true,
          status: true,
          createdById: true,
          assignedToId: true,
        },
      }),
    ]);
    const name = await names(db as Tx, [
      row.createdById,
      row.closedById,
      ...row.steps.map((step) => step.doneById),
      ...events.flatMap((e) => [e.authorId, e.personId]),
    ]);
    const { edit, assign, work, cancel, reopen, note } = rightsFor(actor, row);
    const next =
      following && rightsOn(readerAt(actor, row.branchId), following).see
        ? following
        : null;
    return {
      ...summary(actor, row, now, name),
      stepList: row.steps.map((step) => ({
        id: step.id,
        title: step.title,
        doneAt: step.doneAt?.toISOString() ?? null,
        doneBy: step.doneById ? name(step.doneById) : null,
      })),
      closedBy: row.closedById ? name(row.closedById) : null,
      next: next && {
        id: next.id,
        taskNo: next.taskNo,
        dueOn: next.dueOn ? fromDbDate(next.dueOn) : null,
      },
      can: { edit, assign, work, cancel, reopen, note },
      events: events.map((e) => ({
        id: e.id,
        type: e.type as TaskEventType,
        body: e.body,
        status: e.status as TaskStatus | null,
        person: e.personId ? name(e.personId) : null,
        author: e.authorId ? name(e.authorId) : null,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  }
}
