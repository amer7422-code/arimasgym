import { BadRequestException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { loadBranch } from "../accounting/accounting.common";
import {
  addMonths,
  firstDay,
  lastDay,
  monthOf,
} from "../accounting/accounting.rules";
import { loadFinanceSettings } from "../assets/finance-settings.service";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { fromDbDate, toDbDate, todayIn } from "../common/dates";
import { fmt, toMoney, ZERO } from "../common/money";
import { PrismaService } from "../prisma/prisma.service";
import type { CopyBudgetsDto, SaveBudgetsDto } from "./budgets.dto";
import type { BudgetRowResponse, BudgetsResponse } from "./budgets.response";
import { budgetState, monthsOfYear, usedPercent } from "./budgets.rules";

// FIN-PAGES-01: what a branch means to spend each month on each expense category, beside what it spent. It warns and never stops
// an expense; the approval limit does that (EXP-01).

const inMonth = (month: string) => ({
  gte: toDbDate(firstDay(month)),
  lte: toDbDate(lastDay(month)),
});

@Injectable()
export class BudgetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async read(
    actor: StaffContext,
    branchId: string,
    wanted?: string,
    now = new Date(),
  ): Promise<BudgetsResponse> {
    assertBranch(actor, branchId);
    const branch = await loadBranch(this.prisma, branchId);
    const currentMonth = monthOf(todayIn(branch.timezone, now));
    const month = wanted ?? currentMonth;
    const previous = addMonths(month, -1);
    const year = monthsOfYear(month);
    const yearDays = {
      gte: toDbDate(firstDay(year[0])),
      lte: toDbDate(lastDay(year[11])),
    };
    const mine = { branchId, currency: branch.currency };
    const [settings, categories, budgets, spent, before, yearBudgets, yearSpent] =
      await Promise.all([
        loadFinanceSettings(this.prisma, branchId),
        this.prisma.expenseCategory.findMany({
          orderBy: [{ sortOrder: "asc" }, { nameAr: "asc" }],
        }),
        this.prisma.expenseBudget.findMany({
          where: { ...mine, month: toDbDate(firstDay(month)) },
        }),
        this.prisma.expense.groupBy({
          by: ["categoryId", "status"],
          where: {
            ...mine,
            status: { in: ["APPROVED", "PENDING"] },
            spentOn: inMonth(month),
          },
          _sum: { amount: true },
        }),
        this.prisma.expense.groupBy({
          by: ["categoryId"],
          where: { ...mine, status: "APPROVED", spentOn: inMonth(previous) },
          _sum: { amount: true },
        }),
        this.prisma.expenseBudget.groupBy({
          by: ["month"],
          where: { ...mine, month: yearDays },
          _sum: { amount: true },
        }),
        this.prisma.$queryRaw<Array<{ month: string; spent: Prisma.Decimal }>>`
          SELECT to_char("spent_on", 'YYYY-MM') AS "month", SUM("amount") AS "spent" FROM "expenses"
          WHERE "branch_id" = ${branchId}::uuid AND "currency" = ${branch.currency} AND "status" = 'APPROVED'
            AND "spent_on" BETWEEN ${firstDay(year[0])}::date AND ${lastDay(year[11])}::date
          GROUP BY 1`,
      ]);
    const budgetOf = new Map(budgets.map((row) => [row.categoryId, row.amount]));
    const sumOf = (status: string) =>
      new Map(
        spent
          .filter((row) => row.status === status)
          .map((row) => [row.categoryId, row._sum.amount ?? ZERO]),
      );
    const approved = sumOf("APPROVED");
    const pending = sumOf("PENDING");
    const beforeOf = new Map(
      before.map((row) => [row.categoryId, row._sum.amount ?? ZERO]),
    );
    const figures = categories
      .map((category) => ({
        category,
        budget: budgetOf.get(category.id) ?? null,
        spent: approved.get(category.id) ?? ZERO,
        waiting: pending.get(category.id) ?? ZERO,
        previous: beforeOf.get(category.id) ?? ZERO,
      }))
      // A category that is off stays only while it holds something of these two months.
      .filter(
        (row) =>
          row.category.isActive ||
          row.budget !== null ||
          !row.spent.plus(row.waiting).plus(row.previous).isZero(),
      );
    const sum = (rows: typeof figures, pick: (row: (typeof figures)[number]) => Prisma.Decimal) =>
      rows.reduce((total, row) => total.plus(pick(row)), ZERO);
    const planned = figures.filter((row) => row.budget !== null);
    const totalBudget = sum(planned, (row) => row.budget ?? ZERO);
    const totalSpent = sum(planned, (row) => row.spent);
    const yearBudgetOf = new Map(
      yearBudgets.map((row) => [monthOf(fromDbDate(row.month)), row._sum.amount]),
    );
    const yearSpentOf = new Map(yearSpent.map((row) => [row.month, row.spent]));
    return {
      branchId,
      branchName: branch.name,
      currency: branch.currency,
      month,
      currentMonth,
      warnPercent: settings.budgetWarnPercent,
      rows: figures.map((row): BudgetRowResponse => ({
        category: {
          id: row.category.id,
          nameAr: row.category.nameAr,
          nameEn: row.category.nameEn,
          isActive: row.category.isActive,
        },
        budget: row.budget ? fmt(row.budget) : null,
        spent: fmt(row.spent),
        waiting: fmt(row.waiting),
        left: row.budget ? fmt(row.budget.minus(row.spent)) : null,
        usedPercent: usedPercent(row.budget, row.spent),
        state: budgetState(row.budget, row.spent, settings.budgetWarnPercent),
        previousSpent: fmt(row.previous),
      })),
      totals: {
        budget: fmt(totalBudget),
        spent: fmt(totalSpent),
        left: fmt(totalBudget.minus(totalSpent)),
        usedPercent: usedPercent(totalBudget, totalSpent),
        state: budgetState(
          totalBudget,
          totalSpent,
          settings.budgetWarnPercent,
        ),
        waiting: fmt(sum(figures, (row) => row.waiting)),
        unplanned: fmt(sum(figures, (row) => row.spent).minus(totalSpent)),
        previousSpent: fmt(sum(figures, (row) => row.previous)),
      },
      year: year.map((one) => ({
        month: one,
        budget: fmt(yearBudgetOf.get(one)),
        spent: fmt(yearSpentOf.get(one)),
      })),
      can: { manage: hasPermission(actor, "budget.manage", branchId) },
    };
  }

  async save(
    actor: StaffContext,
    dto: SaveBudgetsDto,
    now = new Date(),
  ): Promise<BudgetsResponse> {
    assertBranch(actor, dto.branchId);
    await this.prisma.$transaction(async (tx) => {
      const branch = await loadBranch(tx, dto.branchId);
      if (!branch.isActive)
        throw new BadRequestException("Unknown or inactive branch");
      const ids = dto.items.map((item) => item.categoryId);
      if (
        (await tx.expenseCategory.count({ where: { id: { in: ids } } })) !==
        ids.length
      )
        throw new BadRequestException("Unknown expense category");
      const month = toDbDate(firstDay(dto.month));
      const before = await tx.expenseBudget.findMany({
        where: { branchId: branch.id, month, categoryId: { in: ids } },
      });
      for (const item of dto.items) {
        const amount = toMoney(item.amount ?? "0");
        const key = {
          branchId: branch.id,
          month,
          categoryId: item.categoryId,
        };
        if (amount.isZero()) {
          await tx.expenseBudget.deleteMany({ where: key });
          continue;
        }
        const data = {
          amount,
          currency: branch.currency,
          updatedById: actor.userId,
        };
        await tx.expenseBudget.upsert({
          where: { branchId_month_categoryId: key },
          create: { ...key, ...data },
          update: data,
        });
      }
      await this.audit.record(
        {
          action: "BUDGETS_SAVED",
          entity: "expense_budget",
          entityId: branch.id,
          branchId: branch.id,
          data: {
            month: dto.month,
            currency: branch.currency,
            before: before.map((row) => ({
              categoryId: row.categoryId,
              amount: fmt(row.amount),
            })),
            after: dto.items.map((item) => ({
              categoryId: item.categoryId,
              amount: fmt(toMoney(item.amount ?? "0")),
            })),
          },
        },
        tx,
      );
    });
    return this.read(actor, dto.branchId, dto.month, now);
  }

  async copy(
    actor: StaffContext,
    dto: CopyBudgetsDto,
    now = new Date(),
  ): Promise<BudgetsResponse> {
    assertBranch(actor, dto.branchId);
    if (dto.to.includes(dto.month))
      throw new BadRequestException("A month is copied to other months");
    await this.prisma.$transaction(async (tx) => {
      const branch = await loadBranch(tx, dto.branchId);
      const rows = await tx.expenseBudget.findMany({
        where: {
          branchId: branch.id,
          month: toDbDate(firstDay(dto.month)),
          currency: branch.currency,
        },
      });
      if (rows.length === 0)
        throw new BadRequestException("This month has no budget to copy");
      const made = await tx.expenseBudget.createMany({
        data: dto.to.flatMap((month) =>
          rows.map((row) => ({
            branchId: branch.id,
            month: toDbDate(firstDay(month)),
            categoryId: row.categoryId,
            amount: row.amount,
            currency: branch.currency,
            updatedById: actor.userId,
          })),
        ),
        skipDuplicates: true,
      });
      await this.audit.record(
        {
          action: "BUDGETS_COPIED",
          entity: "expense_budget",
          entityId: branch.id,
          branchId: branch.id,
          data: { from: dto.month, to: dto.to, created: made.count },
        },
        tx,
      );
    });
    return this.read(actor, dto.branchId, dto.to[0], now);
  }
}
