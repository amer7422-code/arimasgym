import { nextDepreciation } from "../../assets/depreciation.next";
import { loadFinanceSettings } from "../../assets/finance-settings.service";
import { budgetState } from "../../budgets/budgets.rules";
import { fromDbDate, toDbDate, todayIn } from "../../common/dates";
import { ZERO } from "../../common/money";
import {
  DAY_PATTERN,
  UUID_PATTERN,
  type NotificationCard,
  type NotificationSource,
} from "./types";

// FIN-PAGES-01: a month that waits for its depreciation, maintenance that is due, and budgets that are nearly or fully spent.
// The cards carry counts and no amounts; the pages show those to whoever may open them.

export const depreciationDueSource: NotificationSource = {
  id: "accounting.depreciation_due",
  receiveKind: "accounting",
  screen: "asset.depreciate",
  keyPattern: `accounting\\.depreciation_due:${UUID_PATTERN}:\\d{4}-\\d{2}`,
  async collect({ prisma, branches, now }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const next = await nextDepreciation(prisma, branch, now);
      if (!next) continue;
      items.push({
        key: `accounting.depreciation_due:${branch.id}:${next.month}`,
        kind: "accounting.depreciation_due",
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: toDbDate(todayIn(branch.timezone, now)).toISOString(),
        count: next.waiting,
        month: next.month,
      });
    }
    return items;
  },
};

// The latest maintenance of an asset says when the next one is due.
export const maintenanceDueSource: NotificationSource = {
  id: "accounting.maintenance_due",
  receiveKind: "accounting",
  screen: "asset.manage",
  keyPattern: `accounting\\.maintenance_due:${UUID_PATTERN}:${DAY_PATTERN}`,
  async collect({ prisma, branches, now }) {
    const items: NotificationCard[] = [];
    if (branches.length === 0) return items;
    const assets = await prisma.fixedAsset.findMany({
      where: {
        status: "ACTIVE",
        branchId: { in: branches.map((branch) => branch.id) },
        maintenance: { some: { nextOn: { not: null } } },
      },
      select: {
        branchId: true,
        maintenance: {
          select: { nextOn: true, endedOn: true },
          orderBy: [{ startsOn: "desc" }, { createdAt: "desc" }],
        },
      },
    });
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const due = assets
        .filter(
          (asset) =>
            asset.branchId === branch.id &&
            asset.maintenance.every((one) => one.endedOn),
        )
        .flatMap(({ maintenance: [latest] }) =>
          latest?.nextOn ? [fromDbDate(latest.nextOn)] : [],
        )
        .filter((day) => day <= today)
        .sort();
      const newest = due.at(-1);
      if (!newest) continue;
      items.push({
        key: `accounting.maintenance_due:${branch.id}:${newest}`,
        kind: "accounting.maintenance_due",
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: toDbDate(newest).toISOString(),
        count: due.length,
      });
    }
    return items;
  },
};

// This month's budgets that are nearly spent, and how many of them are passed. One more of either raises the card again.
export const budgetReachedSource: NotificationSource = {
  id: "accounting.budget_reached",
  receiveKind: "accounting",
  screen: "budget.read",
  keyPattern: `accounting\\.budget_reached:${UUID_PATTERN}:\\d{4}-\\d{2}:\\d{1,4}:\\d{1,4}`,
  async collect({ prisma, branches, now }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const month = today.slice(0, 7);
      const budgets = await prisma.expenseBudget.findMany({
        where: { branchId: branch.id, month: toDbDate(`${month}-01`) },
      });
      if (budgets.length === 0) continue;
      const [settings, spent] = await Promise.all([
        loadFinanceSettings(prisma, branch.id),
        prisma.expense.groupBy({
          by: ["categoryId", "currency"],
          where: {
            branchId: branch.id,
            status: "APPROVED",
            categoryId: { in: budgets.map((budget) => budget.categoryId) },
            spentOn: { gte: toDbDate(`${month}-01`), lte: toDbDate(today) },
          },
          _sum: { amount: true },
        }),
      ]);
      const states = budgets.map((budget) =>
        budgetState(
          budget.amount,
          spent.find(
            (row) =>
              row.categoryId === budget.categoryId &&
              row.currency === budget.currency,
          )?._sum.amount ?? ZERO,
          settings.budgetWarnPercent,
        ),
      );
      const over = states.filter((state) => state === "OVER").length;
      const count = over + states.filter((state) => state === "NEAR").length;
      if (count === 0) continue;
      items.push({
        key: `accounting.budget_reached:${branch.id}:${month}:${count}:${over}`,
        kind: "accounting.budget_reached",
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: toDbDate(today).toISOString(),
        count,
        month,
        ...(over > 0 ? { outCount: over } : {}),
      });
    }
    return items;
  },
};
