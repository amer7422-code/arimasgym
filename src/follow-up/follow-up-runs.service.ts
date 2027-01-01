import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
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
import { PrismaService } from "../prisma/prisma.service";
import { staffAtBranch } from "../subscriptions/sale-rules";
import { assertWorksOnFollowUps } from "./follow-up-setup.service";
import { startRun, stopRuns } from "./follow-up-runs";
import type {
  FollowUpRunsQueryDto,
  StartFollowUpRunDto,
} from "./follow-up.dto";
import type {
  FollowUpRunResponse,
  FollowUpRunsResponse,
} from "./follow-up.response";
import { readSteps } from "./follow-up.rules";

// FOLLOW-UP-01: who is going through steps, and starting and stopping them by hand. Whoever works on the leads does it for
// leads, and whoever works on the members' follow-ups for members.

const SHOWN = 200;
const PERSON = { select: { id: true, fullName: true, phone: true } } as const;
const RUN_PARTS = {
  sequence: { select: { id: true, name: true } },
  lead: { select: { id: true, fullName: true, nextFollowUpAt: true } },
  member: { select: { id: true, fullName: true, memberNo: true } },
  assignedTo: PERSON,
  followUps: {
    where: { status: "OPEN" },
    select: { dueAt: true },
    orderBy: { dueAt: "asc" },
    take: 1,
  },
} satisfies Prisma.FollowUpRunInclude;
type RunRow = Prisma.FollowUpRunGetPayload<{ include: typeof RUN_PARTS }>;

@Injectable()
export class FollowUpRunsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(
    actor: StaffContext,
    q: FollowUpRunsQueryDto,
  ): Promise<FollowUpRunsResponse> {
    assertBranch(actor, q.branchId);
    assertWorksOnFollowUps(actor, q.branchId);
    const kinds: Prisma.FollowUpRunWhereInput[] = [
      ...(hasPermission(actor, "lead.manage", q.branchId)
        ? [{ leadId: { not: null } }]
        : []),
      ...(hasPermission(actor, "member.followup.manage", q.branchId)
        ? [{ memberId: { not: null } }]
        : []),
    ];
    const onePerson = Boolean(q.leadId ?? q.memberId);
    const rows = await this.prisma.followUpRun.findMany({
      where: {
        branchId: q.branchId,
        OR: kinds,
        ...(q.leadId ? { leadId: q.leadId } : {}),
        ...(q.memberId ? { memberId: q.memberId } : {}),
        ...(onePerson ? {} : { status: "RUNNING" }),
      },
      include: RUN_PARTS,
      orderBy: { startedAt: "desc" },
      take: onePerson ? 10 : SHOWN,
    });
    return { runs: rows.map(runView) };
  }

  async start(
    actor: StaffContext,
    dto: StartFollowUpRunDto,
    now = new Date(),
  ): Promise<FollowUpRunResponse> {
    const { leadId, memberId } = dto;
    if (Boolean(leadId) === Boolean(memberId))
      throw new BadRequestException("Choose a lead or a member");
    try {
      return await this.prisma.$transaction(async (tx) => {
        const found = leadId
          ? await this.lead(tx, actor, leadId)
          : await this.member(tx, actor, memberId ?? "", dto.assignedToId);
        const sequence = await tx.followUpSequence.findUnique({
          where: { id: dto.sequenceId },
        });
        if (
          !sequence?.isActive ||
          sequence.audience !== (leadId ? "LEAD" : "MEMBER") ||
          (sequence.branchId !== null && sequence.branchId !== found.branch.id)
        )
          throw new BadRequestException("These steps cannot be used here");
        const running = await tx.followUpRun.count({
          where: { ...found.person, status: "RUNNING" },
        });
        if (running > 0)
          throw new ConflictException(
            "This person is going through steps already: stop them first",
          );
        const run = await startRun(
          tx,
          this.audit,
          {
            sequence,
            branch: found.branch,
            person: found.person,
            assignedToId: found.assignedToId,
            startedById: actor.userId,
          },
          now,
        );
        return runView(
          await tx.followUpRun.findUniqueOrThrow({
            where: { id: run.id },
            include: RUN_PARTS,
          }),
        );
      });
    } catch (error) {
      // Two people who start the same person at once.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new ConflictException(
          "This person is going through steps already: stop them first",
        );
      throw error;
    }
  }

  /** The follow-up that is open stays: only the steps after it are taken off. */
  async stop(actor: StaffContext, id: string): Promise<FollowUpRunResponse> {
    return this.prisma.$transaction(async (tx) => {
      const run = await tx.followUpRun.findUnique({ where: { id } });
      if (!run || !canAccessBranch(actor, run.branchId))
        throw new NotFoundException("Steps not found");
      this.assertMay(actor, run.leadId !== null, run.branchId);
      if (run.status !== "RUNNING")
        throw new ConflictException("These steps have ended already");
      await stopRuns(
        tx,
        this.audit,
        run.leadId
          ? { leadId: run.leadId }
          : { memberId: run.memberId as string },
        "STAFF",
        actor.userId,
      );
      return runView(
        await tx.followUpRun.findUniqueOrThrow({
          where: { id },
          include: RUN_PARTS,
        }),
      );
    });
  }

  private async lead(
    tx: Prisma.TransactionClient,
    actor: StaffContext,
    leadId: string,
  ) {
    const lead = await tx.lead.findUnique({
      where: { id: leadId },
      select: {
        status: true,
        assignedToId: true,
        branch: { select: { id: true, timezone: true } },
      },
    });
    if (!lead || !canAccessBranch(actor, lead.branch.id))
      throw new NotFoundException("Lead not found");
    this.assertMay(actor, true, lead.branch.id);
    if (lead.status === "CONVERTED" || lead.status === "LOST")
      throw new ConflictException("Lead is closed");
    return {
      branch: lead.branch,
      person: { leadId },
      assignedToId: lead.assignedToId,
    };
  }

  private async member(
    tx: Prisma.TransactionClient,
    actor: StaffContext,
    memberId: string,
    assignedToId: string | undefined,
  ) {
    const member = await tx.member.findUnique({
      where: { id: memberId },
      select: { homeBranch: { select: { id: true, timezone: true } } },
    });
    if (!member || !canAccessBranch(actor, member.homeBranch.id))
      throw new NotFoundException("Member not found");
    this.assertMay(actor, false, member.homeBranch.id);
    if (
      assignedToId &&
      !(await staffAtBranch(tx, assignedToId, member.homeBranch.id))
    )
      throw new BadRequestException(
        "The follow-up can only be given to active staff at this branch",
      );
    return {
      branch: member.homeBranch,
      person: { memberId },
      assignedToId: assignedToId ?? actor.userId,
    };
  }

  private assertMay(
    actor: StaffContext,
    isLead: boolean,
    branchId: string,
  ): void {
    if (
      !hasPermission(
        actor,
        isLead ? "lead.manage" : "member.followup.manage",
        branchId,
      )
    )
      throw new ForbiddenException("You do not work on these follow-ups");
  }
}

function runView(row: RunRow): FollowUpRunResponse {
  const steps = readSteps(row.steps);
  const running = row.status === "RUNNING";
  const step = running ? steps[row.stepIndex] : undefined;
  const person = row.lead ?? row.member;
  const due = row.lead?.nextFollowUpAt ?? row.followUps[0]?.dueAt ?? null;
  return {
    id: row.id,
    sequence: row.sequence,
    kind: row.leadId ? "LEAD" : "MEMBER",
    person: {
      id: person?.id ?? "",
      name: person?.fullName ?? "",
      memberNo: row.member?.memberNo ?? null,
    },
    assignedTo: row.assignedTo
      ? {
          id: row.assignedTo.id,
          name: row.assignedTo.fullName ?? row.assignedTo.phone,
        }
      : null,
    status: row.status as FollowUpRunResponse["status"],
    stopReason: row.stopReason as FollowUpRunResponse["stopReason"],
    step: Math.min(row.stepIndex + 1, steps.length),
    steps: steps.length,
    dueAt: running ? (due?.toISOString() ?? null) : null,
    channel: step?.channel ?? null,
    note: step?.note ?? null,
    templateId: step?.templateId ?? null,
    startedAt: row.startedAt.toISOString(),
    byItself: row.startedById === null,
    endedAt: row.endedAt?.toISOString() ?? null,
  };
}
