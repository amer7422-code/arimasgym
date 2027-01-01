import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import {
  assertBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { toDbDate } from "../common/dates";
import { PrismaService } from "../prisma/prisma.service";
import { trainersAtBranch } from "../subscriptions/sale-rules";

// TRN-FILE-01: who may open what. The trainers page's readers (subscription.edit with member.read) see every trainer of
// the branch; a trainer sees their own file, schedule and report and nobody else's.

export type TrainerBranch = { id: string; timezone: string };
type Db = Prisma.TransactionClient | PrismaService;

@Injectable()
export class TrainerAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async branch(staff: StaffContext, branchId: string): Promise<TrainerBranch> {
    assertBranch(staff, branchId);
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, timezone: true },
    });
    if (!branch) throw new NotFoundException("Branch not found");
    return branch;
  }

  seesAll(staff: StaffContext, branchId: string): boolean {
    return (
      hasPermission(staff, "subscription.edit", branchId) &&
      hasPermission(staff, "member.read", branchId)
    );
  }

  mayPlan(
    staff: StaffContext,
    branchId: string,
    trainerId: string | null,
  ): boolean {
    return (
      hasPermission(staff, "trainer.schedule.manage", branchId) ||
      (trainerId === staff.userId &&
        hasPermission(staff, "trainer.schedule.own", branchId))
    );
  }

  /** The branch's subscriptions that still run or are coming, by the member's home branch as on the trainers page. */
  running(branchId: string, today: string): Prisma.SubscriptionWhereInput {
    return {
      member: { homeBranchId: branchId },
      status: { not: "CANCELLED" },
      endDate: { gte: toDbDate(today) },
    };
  }

  /** One trainer the reader may open here. Someone who left keeps a file while their past work is in this branch. */
  async trainer(
    staff: StaffContext,
    branch: TrainerBranch,
    trainerId: string,
  ): Promise<{ id: string; name: string; available: boolean }> {
    if (trainerId !== staff.userId && !this.seesAll(staff, branch.id))
      throw new ForbiddenException("You may open your own trainer file only");
    const [here, user] = await Promise.all([
      trainersAtBranch(this.prisma, branch.id),
      this.prisma.user.findUnique({
        where: { id: trainerId },
        select: { fullName: true, phone: true },
      }),
    ]);
    const available = here.has(trainerId);
    if (!user || (!available && !(await this.workedHere(branch.id, trainerId))))
      throw new NotFoundException("Trainer not found");
    return { id: trainerId, name: user.fullName ?? user.phone, available };
  }

  private async workedHere(
    branchId: string,
    trainerId: string,
  ): Promise<boolean> {
    const [subscription, appointment] = await Promise.all([
      this.prisma.subscription.findFirst({
        where: {
          trainerId,
          OR: [
            { soldAtBranchId: branchId },
            { member: { homeBranchId: branchId } },
          ],
        },
        select: { id: true },
      }),
      this.prisma.trainerAppointment.findFirst({
        where: { trainerId, branchId },
        select: { id: true },
      }),
    ]);
    return subscription !== null || appointment !== null;
  }

  /** The trainers the reader may see in a list: everybody here, or only themselves. */
  async visible(
    staff: StaffContext,
    branchId: string,
    only?: string,
  ): Promise<Map<string, string>> {
    const here = await trainersAtBranch(this.prisma, branchId);
    if (this.seesAll(staff, branchId)) {
      if (!only) return here;
      const name = here.get(only) ?? (await this.nameOf(only));
      return name === null ? new Map() : new Map([[only, name]]);
    }
    if (only && only !== staff.userId)
      throw new ForbiddenException("You may open your own schedule only");
    const own = here.get(staff.userId);
    if (own === undefined)
      throw new ForbiddenException(
        "This page is for the branch's trainers and their managers",
      );
    return new Map([[staff.userId, own]]);
  }

  private async nameOf(id: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { fullName: true, phone: true },
    });
    return user ? (user.fullName ?? user.phone) : null;
  }

  /** The trainer sessions that were taken back, by the id of the session. */
  async takenBack(db: Db, ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await db.trainerSessionConsumption.findMany({
      where: { sourceType: "REVERSAL", sourceReference: { in: ids } },
      select: { sourceReference: true },
    });
    return new Set(rows.map((row) => row.sourceReference!));
  }
}
