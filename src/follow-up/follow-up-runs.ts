import type { FollowUpRun, FollowUpSequence, Prisma } from "@prisma/client";
import type { AuditService } from "../audit/audit.service";
import { fromDbDate, toDbDate, todayIn } from "../common/dates";
import { readSteps, stepDueAt } from "./follow-up.rules";

// FOLLOW-UP-01: one person going through the steps of a sequence. One follow-up is open at a time: a lead has one date, so
// the next step is the lead's next follow-up, and a member gets one follow-up of the kind the member's file already has.
// Recording the contact opens the next step; becoming a member, subscribing or being lost ends the run.
//
// These are functions and not a service, so that the leads, the members and the sales can call them inside their own
// transaction without depending on this module. Nothing here sends a message.

type Tx = Prisma.TransactionClient;
export type StopReason =
  "SUBSCRIBED" | "CONVERTED" | "LOST" | "STAFF" | "MERGED";

export interface RunStart {
  sequence: Pick<FollowUpSequence, "id" | "name" | "steps">;
  branch: { id: string; timezone: string };
  person: { leadId: string } | { memberId: string };
  assignedToId: string | null;
  // Null when a new lead starts it by itself.
  startedById: string | null;
}

/** Starts the steps and opens the first one. The caller has checked who may, and that no other run is going. */
export async function startRun(
  tx: Tx,
  audit: AuditService,
  start: RunStart,
  now: Date,
): Promise<FollowUpRun> {
  const run = await tx.followUpRun.create({
    data: {
      ...start.person,
      sequenceId: start.sequence.id,
      branchId: start.branch.id,
      steps: readSteps(
        start.sequence.steps,
      ) as unknown as Prisma.InputJsonValue,
      startedOn: toDbDate(todayIn(start.branch.timezone, now)),
      assignedToId: start.assignedToId,
      startedById: start.startedById,
    },
  });
  await audit.record(
    {
      action: "FOLLOW_UP_RUN_STARTED",
      entity: "follow_up_run",
      entityId: run.id,
      branchId: start.branch.id,
      data: {
        ...start.person,
        sequenceId: start.sequence.id,
        byItself: start.startedById === null,
      },
    },
    tx,
  );
  await openStep(tx, run, 0, {
    timeZone: start.branch.timezone,
    now,
    createdById: start.startedById,
  });
  return run;
}

/** The steps of a new lead, when a sequence of its branch, or one for every branch, starts by itself. */
export async function startForNewLead(
  tx: Tx,
  audit: AuditService,
  lead: { id: string; branchId: string; assignedToId: string | null },
  now: Date = new Date(),
): Promise<boolean> {
  const sequences = await tx.followUpSequence.findMany({
    where: {
      audience: "LEAD",
      starts: "NEW_LEAD",
      isActive: true,
      OR: [{ branchId: lead.branchId }, { branchId: null }],
    },
  });
  const sequence = sequences.find((one) => one.branchId) ?? sequences[0];
  if (!sequence || readSteps(sequence.steps).length === 0) return false;
  const branch = await tx.branch.findUniqueOrThrow({
    where: { id: lead.branchId },
    select: { id: true, timezone: true },
  });
  await startRun(
    tx,
    audit,
    {
      sequence,
      branch,
      person: { leadId: lead.id },
      assignedToId: lead.assignedToId,
      startedById: null,
    },
    now,
  );
  return true;
}

/**
 * The contact of a lead is recorded: the next follow-up is the date staff chose, or the next step's. Null when there is
 * neither, which leaves the lead without a date as before.
 */
export async function nextForLead(
  tx: Tx,
  audit: AuditService,
  lead: { id: string; branchId: string },
  chosen: Date | null,
  now: Date,
): Promise<Date | null> {
  const run = await tx.followUpRun.findFirst({
    where: { leadId: lead.id, status: "RUNNING" },
  });
  if (!run) return chosen;
  const next = await moveOn(tx, audit, run, run.stepIndex, now);
  if (next === null || chosen) return chosen;
  return dueOf(run, next, await timeZoneOf(tx, run.branchId), now);
}

/** A member's follow-up is closed: opens the next step, when it was the one the run was waiting for. */
export async function nextForMember(
  tx: Tx,
  audit: AuditService,
  closed: { runId: string | null; runStep: number | null },
  chosen: Date | null,
  staffId: string,
  now: Date,
): Promise<boolean> {
  if (!closed.runId || closed.runStep === null) return false;
  const run = await tx.followUpRun.findUnique({ where: { id: closed.runId } });
  if (!run) return false;
  const next = await moveOn(tx, audit, run, closed.runStep, now);
  if (next === null) return false;
  await openStep(tx, run, next, {
    timeZone: await timeZoneOf(tx, run.branchId),
    now,
    createdById: staffId,
    dueAt: chosen,
  });
  return true;
}

/** Ends whatever run a person has. A follow-up it opened for a member who has just subscribed is no longer needed. */
export async function stopRuns(
  tx: Tx,
  audit: AuditService,
  person: { leadId: string } | { memberId: string },
  reason: StopReason,
  endedById: string | null = null,
  now: Date = new Date(),
): Promise<number> {
  const running = await tx.followUpRun.findMany({
    where: { ...person, status: "RUNNING" },
    select: { id: true, branchId: true },
  });
  for (const run of running) {
    await tx.followUpRun.update({
      where: { id: run.id },
      data: {
        status: "STOPPED",
        stopReason: reason,
        endedAt: now,
        endedById,
      },
    });
    // When staff stop the steps, the follow-up that is open stays theirs to do.
    if (reason !== "STAFF")
      await tx.memberFollowUp.updateMany({
        where: { runId: run.id, status: "OPEN" },
        data: { status: "CANCELLED", doneAt: now },
      });
    await audit.record(
      {
        action: "FOLLOW_UP_RUN_STOPPED",
        entity: "follow_up_run",
        entityId: run.id,
        branchId: run.branchId,
        data: { ...person, reason },
      },
      tx,
    );
  }
  return running.length;
}

// ---------- Shared ----------

/** Moves a run on from a step; the index of the next one, or null when it was the last or the run had moved already. */
async function moveOn(
  tx: Tx,
  audit: AuditService,
  run: FollowUpRun,
  from: number,
  now: Date,
): Promise<number | null> {
  const next = from + 1;
  const ends = next >= readSteps(run.steps).length;
  // Two people who close the same step at once move it on once.
  const moved = await tx.followUpRun.updateMany({
    where: { id: run.id, status: "RUNNING", stepIndex: from },
    data: ends ? { status: "FINISHED", endedAt: now } : { stepIndex: next },
  });
  if (moved.count !== 1) return null;
  if (!ends) return next;
  await audit.record(
    {
      action: "FOLLOW_UP_RUN_FINISHED",
      entity: "follow_up_run",
      entityId: run.id,
      branchId: run.branchId,
      data: run.leadId ? { leadId: run.leadId } : { memberId: run.memberId },
    },
    tx,
  );
  return null;
}

async function openStep(
  tx: Tx,
  run: FollowUpRun,
  index: number,
  at: {
    timeZone: string;
    now: Date;
    createdById: string | null;
    dueAt?: Date | null;
  },
): Promise<void> {
  const step = readSteps(run.steps)[index];
  const dueAt = at.dueAt ?? dueOf(run, index, at.timeZone, at.now);
  if (!step || !dueAt) return;
  if (run.leadId) {
    await tx.lead.update({
      where: { id: run.leadId },
      data: { nextFollowUpAt: dueAt },
    });
    return;
  }
  if (!run.memberId || !at.createdById) return;
  await tx.memberFollowUp.create({
    data: {
      memberId: run.memberId,
      branchId: run.branchId,
      dueAt,
      channel: step.channel,
      note: step.note,
      assignedToId: run.assignedToId,
      createdById: at.createdById,
      runId: run.id,
      runStep: index,
    },
  });
}

function dueOf(
  run: FollowUpRun,
  index: number,
  timeZone: string,
  now: Date,
): Date | null {
  const step = readSteps(run.steps)[index];
  return step
    ? stepDueAt(fromDbDate(run.startedOn), step, timeZone, now)
    : null;
}

async function timeZoneOf(tx: Tx, branchId: string): Promise<string> {
  const branch = await tx.branch.findUniqueOrThrow({
    where: { id: branchId },
    select: { timezone: true },
  });
  return branch.timezone;
}
