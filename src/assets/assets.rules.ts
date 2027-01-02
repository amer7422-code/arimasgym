import { Prisma } from "@prisma/client";
import { addMonths, monthOf } from "../accounting/accounting.rules";
import { ZERO } from "../common/money";

const SMALLEST = new Prisma.Decimal("0.01");

// FIN-PAGES-01: what an asset loses each month, with no database behind it. A month is YYYY-MM and a day YYYY-MM-DD.
// The straight line: what is left to lose, shared over the months that are left. A changed life or residual value therefore
// counts from the next month on and never rewrites a month that was posted.

export interface AssetFigures {
  cost: Prisma.Decimal;
  residual: Prisma.Decimal;
  /** Lost so far: before the app, and in every posted month. */
  accumulated: Prisma.Decimal;
  lifeMonths: number | null;
  inUseFrom: string;
  depreciatesFrom: string;
}

export function monthsBetween(from: string, to: string): number {
  const [fromYear, fromMonth] = from.split("-").map(Number);
  const [toYear, toMonth] = to.split("-").map(Number);
  return (toYear - fromYear) * 12 + (toMonth - fromMonth);
}

// What is still to lose before only the residual value is left.
export function leftToLose(
  asset: Pick<AssetFigures, "cost" | "residual" | "accumulated">,
): Prisma.Decimal {
  const left = asset.cost.minus(asset.residual).minus(asset.accumulated);
  return left.isNegative() ? ZERO : left;
}

// The month's share. Zero before it starts, once nothing is left, and while nobody has written how long it is used. The month
// it came into use counts whole.
export function monthlyDepreciation(
  asset: AssetFigures,
  month: string,
): Prisma.Decimal {
  if (!asset.lifeMonths || month < monthOf(asset.depreciatesFrom)) return ZERO;
  const left = leftToLose(asset);
  if (left.isZero()) return ZERO;
  const monthsLeft =
    asset.lifeMonths - monthsBetween(monthOf(asset.inUseFrom), month);
  if (monthsLeft <= 1) return left;
  // Never nothing, or a month with one tiny share could not be posted and the ones after it would wait for ever.
  const share = Prisma.Decimal.max(
    left.dividedBy(monthsLeft).toDecimalPlaces(2),
    SMALLEST,
  );
  return share.greaterThan(left) ? left : share;
}

// The first month an asset loses value in the app: the month it was written here, or the later one it comes into use in. An
// earlier month is never touched: the months that are left share what is left.
export function firstDepreciationMonth(input: {
  inUseFrom: string;
  today: string;
  lastPostedMonth: string | null;
}): string {
  const wanted = later(monthOf(input.inUseFrom), monthOf(input.today));
  return input.lastPostedMonth
    ? later(wanted, addMonths(input.lastPostedMonth, 1))
    : wanted;
}

function later(a: string, b: string): string {
  return a > b ? a : b;
}

// Months are posted in order. The next one is the first after the last posted month in which something loses value; null when
// nothing does before the month that runs.
export function nextDepreciationMonth(input: {
  assets: readonly AssetFigures[];
  lastPostedMonth: string | null;
  currentMonth: string;
}): string | null {
  const starts = input.assets
    .filter((asset) => asset.lifeMonths && !leftToLose(asset).isZero())
    .map((asset) => monthOf(asset.depreciatesFrom))
    .sort();
  if (starts.length === 0) return null;
  const from = input.lastPostedMonth
    ? later(starts[0], addMonths(input.lastPostedMonth, 1))
    : starts[0];
  return from < input.currentMonth ? from : null;
}

// What letting go of an asset brings: what was paid for it against what it was still worth in the books.
export function disposalGain(input: {
  cost: Prisma.Decimal;
  accumulated: Prisma.Decimal;
  amount: Prisma.Decimal;
}): Prisma.Decimal {
  return input.amount.minus(input.cost.minus(input.accumulated));
}
