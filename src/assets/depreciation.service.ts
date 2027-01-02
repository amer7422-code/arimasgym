import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import {
  countedAt,
  isDayClosed,
  loadBranch,
  peopleNames,
  takenBackAt,
} from "../accounting/accounting.common";
import { firstDay, lastDay, monthOf } from "../accounting/accounting.rules";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  canAccessBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { fromDbDate, toDbDate } from "../common/dates";
import { fmt } from "../common/money";
import { LedgerService } from "../finance/ledger.service";
import { PrismaService } from "../prisma/prisma.service";
import {
  ASSET_ACCOUNTS,
  lastPostedMonths,
  lockBranchAssets,
} from "./assets.common";
import type { PostDepreciationDto } from "./assets.dto";
import type { DepreciationResponse } from "./assets.response";
import { nextDepreciation } from "./depreciation.next";

// FIN-PAGES-01: what the assets of a branch lose each month. A person reads the month and posts it; nothing posts by itself.
//   * Months go in order and only once they have ended. One entry holds the whole month: debit depreciation, credit accumulated
//     depreciation, on the month's last day, or today once that month is closed.
//   * What is posted is what was read: the month and the total come back with the press, and anything that moved in between is
//     refused.
//   * Only the latest month can be taken back, and then posted again.

const RUNS_SHOWN = 24;

@Injectable()
export class DepreciationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
  ) {}

  async read(
    actor: StaffContext,
    branchId: string,
    now = new Date(),
  ): Promise<DepreciationResponse> {
    assertBranch(actor, branchId);
    const branch = await loadBranch(this.prisma, branchId);
    const [next, withoutLife, runs, months] = await Promise.all([
      nextDepreciation(this.prisma, branch, now),
      this.prisma.fixedAsset.findMany({
        where: { branchId, status: "ACTIVE", lifeMonths: null },
        select: { id: true, assetNo: true, name: true },
        orderBy: { assetNo: "asc" },
      }),
      this.prisma.depreciationRun.findMany({
        where: { branchId },
        include: { _count: { select: { lines: true } } },
        orderBy: [{ month: "desc" }, { postedAt: "desc" }],
        take: RUNS_SHOWN,
      }),
      lastPostedMonths(this.prisma, [branchId]),
    ]);
    const person = await peopleNames(
      this.prisma,
      runs.map((run) => run.postedById),
    );
    const posts = hasPermission(actor, "asset.depreciate", branchId);
    return {
      branchId,
      branchName: branch.name,
      currency: branch.currency,
      next: next
        ? {
            month: next.month,
            total: fmt(next.total),
            lines: next.lines.map((line) => {
              const accumulated = line.figures.accumulated.plus(line.amount);
              return {
                assetId: line.id,
                assetNo: line.assetNo,
                name: line.name,
                amount: fmt(line.amount),
                accumulated: fmt(accumulated),
                bookValue: fmt(line.figures.cost.minus(accumulated)),
              };
            }),
            monthClosed: await isDayClosed(
              this.prisma,
              branchId,
              lastDay(next.month),
            ),
            waiting: next.waiting,
          }
        : null,
      withoutLife,
      runs: runs.map((run) => {
        const month = monthOf(fromDbDate(run.month));
        return {
          id: run.id,
          month,
          currency: run.currency,
          total: fmt(run.total),
          assets: run._count.lines,
          status: run.status as "POSTED" | "REVERSED",
          entryId: run.entryId,
          postedBy: person(run.postedById),
          postedAt: run.postedAt.toISOString(),
          reversalReason: run.reversalReason,
          actions: {
            reverse:
              posts &&
              run.status === "POSTED" &&
              months.get(branchId) === month,
          },
        };
      }),
      can: { post: posts },
    };
  }

  async post(
    actor: StaffContext,
    dto: PostDepreciationDto,
    now = new Date(),
  ): Promise<DepreciationResponse> {
    assertBranch(actor, dto.branchId);
    await this.prisma.$transaction(async (tx) => {
      const branch = await loadBranch(tx, dto.branchId);
      await lockBranchAssets(tx, branch.id);
      const next = await nextDepreciation(tx, branch, now);
      if (!next) throw new ConflictException("No month waits for depreciation");
      if (next.month !== dto.month || fmt(next.total) !== dto.total)
        throw new ConflictException(
          "The depreciation changed since you read it; read it again",
        );
      const id = randomUUID();
      const entryId = await this.ledger.post(tx, {
        branchId: branch.id,
        currency: branch.currency,
        sourceType: "DEPRECIATION",
        sourceId: id,
        memo: `depreciation ${next.month}`,
        createdById: actor.userId,
        postedAt: await countedAt(tx, branch, lastDay(next.month), now),
        lines: [
          { account: ASSET_ACCOUNTS.DEPRECIATION, debit: next.total },
          { account: ASSET_ACCOUNTS.ACCUMULATED, credit: next.total },
        ],
      });
      await tx.depreciationRun.create({
        data: {
          id,
          branchId: branch.id,
          month: toDbDate(firstDay(next.month)),
          currency: branch.currency,
          total: next.total,
          entryId,
          postedById: actor.userId,
          postedAt: now,
          lines: {
            create: next.lines.map((line) => ({
              assetId: line.id,
              amount: line.amount,
            })),
          },
        },
      });
      await this.audit.record(
        {
          action: "DEPRECIATION_POSTED",
          entity: "depreciation_run",
          entityId: id,
          branchId: branch.id,
          data: {
            month: next.month,
            total: fmt(next.total),
            currency: branch.currency,
            assets: next.lines.length,
            journalEntryId: entryId,
          },
        },
        tx,
      );
    });
    return this.read(actor, dto.branchId, now);
  }

  async reverse(
    actor: StaffContext,
    id: string,
    reason: string,
    now = new Date(),
  ): Promise<DepreciationResponse> {
    const branchId = await this.prisma.$transaction(async (tx) => {
      const found = await tx.depreciationRun.findUnique({
        where: { id },
        select: { branchId: true },
      });
      if (
        !found ||
        !canAccessBranch(actor, found.branchId) ||
        !hasPermission(actor, "asset.depreciate", found.branchId)
      )
        throw new NotFoundException("Depreciation not found");
      await lockBranchAssets(tx, found.branchId);
      const run = await tx.depreciationRun.findUniqueOrThrow({
        where: { id },
        include: { lines: { select: { asset: { select: { status: true } } } } },
      });
      const month = monthOf(fromDbDate(run.month));
      if (run.status !== "POSTED")
        throw new ConflictException("This month was already taken back");
      const last = (await lastPostedMonths(tx, [run.branchId])).get(
        run.branchId,
      );
      if (last !== month)
        throw new ConflictException("Only the latest month can be taken back");
      // What a sale brought was counted with this month's share in it.
      if (run.lines.some((line) => line.asset.status === "DISPOSED"))
        throw new ConflictException(
          "An asset of this month was sold or written off since; take that back first",
        );
      const branch = await loadBranch(tx, run.branchId);
      const reversalEntryId = await this.ledger.reverse(
        tx,
        run.entryId,
        "DEPRECIATION_REVERSAL",
        actor.userId,
        `depreciation ${month} taken back`,
        await takenBackAt(tx, branch, run.entryId, now),
      );
      await tx.depreciationRun.update({
        where: { id },
        data: {
          status: "REVERSED",
          reversedById: actor.userId,
          reversedAt: now,
          reversalReason: reason,
          reversalEntryId,
        },
      });
      await this.audit.record(
        {
          action: "DEPRECIATION_REVERSED",
          entity: "depreciation_run",
          entityId: id,
          branchId: run.branchId,
          data: {
            month,
            total: fmt(run.total),
            currency: run.currency,
            reason,
            journalEntryId: reversalEntryId,
          },
        },
        tx,
      );
      return run.branchId;
    });
    return this.read(actor, branchId, now);
  }
}
