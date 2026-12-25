import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import {
  ASSIGNMENT_RESOLUTION_SELECT,
  settingsFor,
  toAssignmentLike,
} from "../auth/staff-loader";
import {
  assertBranch,
  hasPermission,
  needsAllBranchIds,
  resolveStaffContext,
  type AssignmentLike,
  type StaffContext,
} from "../auth/staff-scope";
import { localMidnightUtc, todayIn } from "../common/dates";
import { OutboxService } from "../events/outbox.service";
import { PrismaService } from "../prisma/prisma.service";
import type { AssignLeadsDto, LeadBranchQueryDto } from "./members.dto";
import type {
  AssignLeadsResponse,
  LeadPerson,
  LeadStaffResponse,
} from "./leads.response";

// LEADS-02: the staff member who looks after a lead. Whoever holds lead.assign at the branch gives leads to anyone
// there; everybody else who works on the leads can take one that nobody has, and give back their own.

type Db = PrismaService | Prisma.TransactionClient;
const OPEN: Prisma.LeadWhereInput = {
  status: { in: ["NEW", "CONTACTED", "TRIAL"] },
};

/** What a lead's row brings of its staff member, and how it is answered. */
export const ASSIGNEE = {
  assignedTo: { select: { id: true, fullName: true, phone: true } },
} as const;
type PersonRow = { id: string; fullName: string | null; phone: string };
export const person = (user: PersonRow | null): LeadPerson | null =>
  user ? { id: user.id, name: user.fullName ?? user.phone } : null;

export function withAssignee<Row extends { assignedTo: PersonRow | null }>(
  row: Row,
): Omit<Row, "assignedTo"> & { assignedTo: LeadPerson | null } {
  return { ...row, assignedTo: person(row.assignedTo) };
}

/** The filter of the list, the stages and the calendar: a staff member, or "none" for the leads nobody has. */
export function assigneeWhere(
  assignedTo: string | undefined,
): Prisma.LeadWhereInput {
  return assignedTo
    ? { assignedToId: assignedTo === "none" ? null : assignedTo }
    : {};
}

/** Without lead.assign: take a lead that nobody has, or give back one's own. */
export function mayAssign(
  canAssign: boolean,
  userId: string,
  current: string | null,
  next: string | null,
): boolean {
  if (canAssign || current === next) return true;
  return (
    (current === null && next === userId) ||
    (current === userId && next === null)
  );
}

/** Active staff who can work on the leads of the branch, by name. */
export async function leadStaff(
  db: Db,
  branchId: string,
): Promise<LeadPerson[]> {
  const rows = await db.staffAssignment.findMany({
    where: {
      OR: [{ branchId: null }, { branchId }],
      role: { not: "KIOSK" },
      user: { status: "ACTIVE" },
    },
    select: {
      ...ASSIGNMENT_RESOLUTION_SELECT,
      user: { select: { id: true, fullName: true, phone: true } },
    },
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
  const settings = await settingsFor(
    db as Prisma.TransactionClient,
    assignments,
  );
  const allBranchIds = needsAllBranchIds(assignments, settings)
    ? (await db.branch.findMany({ select: { id: true } })).map(
        (branch) => branch.id,
      )
    : undefined;
  return all
    .filter((one) =>
      hasPermission(
        resolveStaffContext(one.user.id, one.assignments, {
          settings,
          allBranchIds,
        }),
        "lead.manage",
        branchId,
      ),
    )
    .map((one) => ({
      id: one.user.id,
      name: one.user.fullName ?? one.user.phone,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

/** Refuses a staff member the caller may not choose, or who does not work on the leads of the branch. */
export async function checkNewAssignee(
  db: Db,
  staff: StaffContext,
  branchId: string,
  assignedToId: string,
): Promise<void> {
  if (
    !mayAssign(
      hasPermission(staff, "lead.assign", branchId),
      staff.userId,
      null,
      assignedToId,
    )
  ) {
    throw new ForbiddenException(
      "Giving a lead to another staff member needs lead.assign",
    );
  }
  await assertLeadStaff(db, branchId, assignedToId);
}

export async function assertLeadStaff(
  db: Db,
  branchId: string,
  userId: string,
): Promise<void> {
  if (!(await leadStaff(db, branchId)).some((one) => one.id === userId)) {
    throw new BadRequestException(
      "A lead can only be given to active staff who work on the leads of this branch",
    );
  }
}

@Injectable()
export class LeadAssignService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  // Who a lead can be given to, with the open leads each has now. Someone who has open leads but no longer works on
  // the leads here stays on the list as not eligible, so that their leads can be found and given to others.
  async staff(
    actor: StaffContext,
    dto: LeadBranchQueryDto,
  ): Promise<LeadStaffResponse> {
    assertBranch(actor, dto.branchId);
    const branch = await this.prisma.branch.findUnique({
      where: { id: dto.branchId },
      select: { timezone: true },
    });
    if (!branch) throw new NotFoundException("Branch not found");
    const startOfToday = localMidnightUtc(
      todayIn(branch.timezone),
      branch.timezone,
    );
    const mine = { branchId: dto.branchId, ...OPEN };
    const [eligible, open, overdue] = await Promise.all([
      leadStaff(this.prisma, dto.branchId),
      this.prisma.lead.groupBy({
        by: ["assignedToId"],
        where: mine,
        _count: { _all: true },
      }),
      this.prisma.lead.groupBy({
        by: ["assignedToId"],
        where: { ...mine, nextFollowUpAt: { lt: startOfToday } },
        _count: { _all: true },
      }),
    ]);
    const openOf = new Map(
      open.map((row) => [row.assignedToId, row._count._all]),
    );
    const overdueOf = new Map(
      overdue.map((row) => [row.assignedToId, row._count._all]),
    );
    const known = new Set(eligible.map((one) => one.id));
    const others = open
      .map((row) => row.assignedToId)
      .filter((id): id is string => id !== null && !known.has(id));
    const left =
      others.length === 0
        ? []
        : await this.prisma.user.findMany({
            where: { id: { in: others } },
            select: { id: true, fullName: true, phone: true },
          });
    const row = (one: LeadPerson, canTake: boolean) => ({
      ...one,
      eligible: canTake,
      open: openOf.get(one.id) ?? 0,
      overdue: overdueOf.get(one.id) ?? 0,
    });
    return {
      canAssign: hasPermission(actor, "lead.assign", dto.branchId),
      unassigned: openOf.get(null) ?? 0,
      staff: [
        ...eligible.map((one) => row(one, true)),
        ...left.map((user) => row(person(user)!, false)),
      ],
    };
  }

  // Gives open leads of one branch to a staff member, or takes them back (null). A lead that closed, that already has
  // this staff member, or that the caller may not touch is skipped and counted.
  async assign(
    actor: StaffContext,
    dto: AssignLeadsDto,
  ): Promise<AssignLeadsResponse> {
    assertBranch(actor, dto.branchId);
    const canAssign = hasPermission(actor, "lead.assign", dto.branchId);
    const next = dto.assignedToId;
    if (!canAssign && next !== null && next !== actor.userId)
      throw new ForbiddenException(
        "Giving a lead to another staff member needs lead.assign",
      );
    const ids = [...new Set(dto.leadIds)].sort();
    return this.prisma.$transaction(
      async (tx) => {
        if (next !== null) await assertLeadStaff(tx, dto.branchId, next);
        await tx.$queryRaw(
          Prisma.sql`SELECT "id" FROM "leads" WHERE "id" IN (${Prisma.join(ids.map((id) => Prisma.sql`CAST(${id} AS uuid)`))}) ORDER BY "id" FOR UPDATE`,
        );
        const rows = await tx.lead.findMany({
          where: { id: { in: ids }, branchId: dto.branchId, ...OPEN },
          select: { id: true, assignedToId: true },
        });
        if (rows.length === 0)
          throw new NotFoundException("No open lead of this branch was chosen");
        const moving = rows.filter(
          (row) =>
            row.assignedToId !== next &&
            mayAssign(canAssign, actor.userId, row.assignedToId, next),
        );
        if (
          moving.length === 0 &&
          rows.some((row) => row.assignedToId !== next)
        )
          throw new ForbiddenException(
            "Another staff member already has this lead",
          );
        if (moving.length > 0) {
          await tx.lead.updateMany({
            where: { id: { in: moving.map((row) => row.id) } },
            data: { assignedToId: next },
          });
          const one = moving.length === 1 ? moving[0] : null;
          await this.audit.record(
            {
              action: "LEAD_ASSIGNED",
              entity: one ? "lead" : "branch",
              entityId: one ? one.id : dto.branchId,
              branchId: dto.branchId,
              data: {
                to: next,
                count: moving.length,
                leads: moving.map((row) => ({
                  id: row.id,
                  from: row.assignedToId,
                })),
              },
            },
            tx,
          );
          for (const row of moving) {
            await this.outbox.append(tx, {
              eventType: "crm.lead.assigned",
              aggregateType: "lead",
              aggregateId: row.id,
              branchId: dto.branchId,
              payload: {
                leadId: row.id,
                branchId: dto.branchId,
                previousAssignedToId: row.assignedToId,
                assignedToId: next,
              },
            });
          }
        }
        return { assigned: moving.length, skipped: ids.length - moving.length };
      },
      { timeout: 30_000 },
    );
  }
}
