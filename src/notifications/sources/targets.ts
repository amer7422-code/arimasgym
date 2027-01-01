import type { SalesTarget } from "@prisma/client";
import { toDbDate, todayIn } from "../../common/dates";
import { branchSales } from "../../reports/seller-sales";
import {
  daysLeftIn,
  monthSpan,
  progressOf,
  shiftMonth,
  soldOf,
  type TargetCounts,
} from "../../targets/targets.rules";
import {
  UUID_PATTERN,
  type BranchRow,
  type NotificationCard,
  type NotificationSource,
  type SourceContext,
} from "./types";

// TARGETS-01: sales targets. The bell says a percentage and the days left, never an amount: the page shows those to whoever
// may see them. Sales are read only where this month has a target, so a club without targets costs one small query.

/** Being behind is said in the last days only, when there is still time to sell. */
const LAST_DAYS = 7;
/** A month without targets is said in its first days, and only where the month before had some. */
const FIRST_DAYS = 10;

const monthDate = (month: string) => toDbDate(`${month}-01`);

async function card(
  { prisma }: SourceContext,
  branch: BranchRow,
  target: SalesTarget,
  today: string,
): Promise<NotificationCard | null> {
  const month = today.slice(0, 7);
  const { from, to } = monthSpan(month);
  const seller = target.sellerId ?? undefined;
  const sales = await branchSales(prisma, branch.id, from, to, seller);
  const { counted } = soldOf(
    sales,
    month,
    target.currency,
    target.counts as TargetCounts,
    seller,
  );
  const progress = progressOf(target.amount, counted, month, today);
  const reached = progress.status === "REACHED";
  if (
    !reached &&
    (progress.status !== "BEHIND" || progress.daysLeft > LAST_DAYS)
  )
    return null;
  const kind = seller
    ? reached
      ? "targets.reached"
      : "targets.behind"
    : reached
      ? "targets.branch_reached"
      : "targets.branch_behind";
  return {
    key: `${kind}:${target.id}`,
    kind,
    category: "team",
    branchId: branch.id,
    branchName: branch.name,
    at: toDbDate(today).toISOString(),
    percent: progress.percent,
    daysLeft: progress.daysLeft,
  };
}

async function cards(
  ctx: SourceContext,
  sellerId: string | null,
): Promise<NotificationCard[]> {
  const items: NotificationCard[] = [];
  for (const branch of ctx.branches) {
    const today = todayIn(branch.timezone, ctx.now);
    const target = await ctx.prisma.salesTarget.findFirst({
      where: {
        branchId: branch.id,
        sellerId,
        month: monthDate(today.slice(0, 7)),
      },
    });
    const item = target && (await card(ctx, branch, target, today));
    if (item) items.push(item);
  }
  return items;
}

/** The reader's own target. */
export const ownTargetSource: NotificationSource = {
  id: "targets.own",
  receiveKind: "targets",
  screen: "target.own",
  keyPattern: `targets\\.(?:reached|behind):${UUID_PATTERN}`,
  collect: (ctx) => cards(ctx, ctx.readerId),
};

/** The branch's target, for whoever sees every target. */
export const branchTargetSource: NotificationSource = {
  id: "targets.branch",
  receiveKind: "targets",
  screen: "target.read",
  keyPattern: `targets\\.(?:branch_reached|branch_behind):${UUID_PATTERN}`,
  collect: (ctx) => cards(ctx, null),
};

/** A new month without targets, for whoever writes them. */
export const targetsNotSetSource: NotificationSource = {
  id: "targets.not_set",
  receiveKind: "targets",
  screen: "target.manage",
  keyPattern: `targets\\.not_set:${UUID_PATTERN}:\\d{4}-\\d{2}`,
  async collect({ prisma, branches, now }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const month = today.slice(0, 7);
      if (Number(today.slice(8, 10)) > FIRST_DAYS) continue;
      const [written, before] = await Promise.all([
        prisma.salesTarget.count({
          where: { branchId: branch.id, month: monthDate(month) },
        }),
        prisma.salesTarget.count({
          where: { branchId: branch.id, month: monthDate(shiftMonth(month, -1)) },
        }),
      ]);
      if (written > 0 || before === 0) continue;
      items.push({
        key: `targets.not_set:${branch.id}:${month}`,
        kind: "targets.not_set",
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: monthDate(month).toISOString(),
        daysLeft: daysLeftIn(month, today),
      });
    }
    return items;
  },
};
