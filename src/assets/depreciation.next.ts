import { Prisma } from "@prisma/client";
import type { Db } from "../accounting/accounting.common";
import { monthOf } from "../accounting/accounting.rules";
import { todayIn } from "../common/dates";
import { ZERO } from "../common/money";
import {
  assetFigures,
  lastPostedMonths,
  postedDepreciation,
} from "./assets.common";
import {
  monthlyDepreciation,
  monthsBetween,
  nextDepreciationMonth,
  type AssetFigures,
} from "./assets.rules";

export interface MonthLine {
  id: string;
  assetNo: string;
  name: string;
  figures: AssetFigures;
  amount: Prisma.Decimal;
}

export interface NextMonth {
  month: string;
  total: Prisma.Decimal;
  lines: MonthLine[];
  waiting: number;
}

// FIN-PAGES-01: the month a branch posts next, for the page that posts it and the bell that says it waits. Null when no month
// that has ended is left.
export async function nextDepreciation(
  db: Db,
  branch: { id: string; timezone: string },
  now: Date,
): Promise<NextMonth | null> {
  const rows = await db.fixedAsset.findMany({
    where: {
      branchId: branch.id,
      status: "ACTIVE",
      lifeMonths: { not: null },
    },
    orderBy: { assetNo: "asc" },
  });
  if (rows.length === 0) return null;
  const [posted, lastPosted] = await Promise.all([
    postedDepreciation(
      db,
      rows.map((row) => row.id),
    ),
    lastPostedMonths(db, [branch.id]),
  ]);
  const assets = rows.map((row) => ({
    id: row.id,
    assetNo: row.assetNo,
    name: row.name,
    figures: assetFigures(row, posted.get(row.id)),
  }));
  const currentMonth = monthOf(todayIn(branch.timezone, now));
  const month = nextDepreciationMonth({
    assets: assets.map((asset) => asset.figures),
    lastPostedMonth: lastPosted.get(branch.id) ?? null,
    currentMonth,
  });
  if (!month) return null;
  const lines = assets
    .map((asset) => ({
      ...asset,
      amount: monthlyDepreciation(asset.figures, month),
    }))
    .filter((line) => line.amount.greaterThan(ZERO));
  return {
    month,
    lines,
    total: lines.reduce((sum, line) => sum.plus(line.amount), ZERO),
    waiting: monthsBetween(month, currentMonth),
  };
}
