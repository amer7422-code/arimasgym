import { Prisma } from "@prisma/client";
import type { Db, Tx } from "../accounting/accounting.common";
import { monthOf } from "../accounting/accounting.rules";
import { fromDbDate } from "../common/dates";
import { ZERO } from "../common/money";
import { ACCOUNTS } from "../finance/ledger.service";
import type { AssetFigures } from "./assets.rules";

// FIN-PAGES-01: the accounts an asset moves. Money itself moves on the expenses page, and for a sale through the drawer or the
// bank like every other way of being paid.
export const ASSET_ACCOUNTS = {
  COST: "1500",
  ACCUMULATED: "1590",
  PROFIT: "4320",
  DEPRECIATION: "5310",
  LOSS: ACCOUNTS.ASSET_LOSS,
} as const;

export const ASSET_INCLUDE = {
  branch: { select: { name: true, timezone: true } },
  category: { select: { id: true, nameAr: true, nameEn: true } },
  supplier: { select: { id: true, name: true } },
  expense: { select: { id: true, expenseNo: true } },
  maintenance: { orderBy: [{ startsOn: "desc" }, { createdAt: "desc" }] },
  disposals: { where: { status: "POSTED" } },
} satisfies Prisma.FixedAssetInclude;
export type AssetRow = Prisma.FixedAssetGetPayload<{
  include: typeof ASSET_INCLUDE;
}>;

// Whatever changes what a branch owns waits for the one before it: a month is never posted over an asset that is being sold.
export async function lockBranchAssets(
  tx: Tx,
  branchId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`assets:${branchId}`}, 0))) AS "assets_lock"`;
}

export async function lastPostedMonths(
  db: Db,
  branchIds: readonly string[],
): Promise<Map<string, string>> {
  const rows = await db.depreciationRun.groupBy({
    by: ["branchId"],
    where: { branchId: { in: [...new Set(branchIds)] }, status: "POSTED" },
    _max: { month: true },
  });
  return new Map(
    rows.flatMap((row) =>
      row._max.month
        ? [[row.branchId, monthOf(fromDbDate(row._max.month))] as const]
        : [],
    ),
  );
}

// What each asset lost in the months that stand.
export async function postedDepreciation(
  db: Db,
  assetIds: readonly string[],
): Promise<Map<string, Prisma.Decimal>> {
  if (assetIds.length === 0) return new Map();
  const rows = await db.depreciationLine.groupBy({
    by: ["assetId"],
    where: {
      assetId: { in: [...assetIds] },
      run: { is: { status: "POSTED" } },
    },
    _sum: { amount: true },
  });
  return new Map(rows.map((row) => [row.assetId, row._sum.amount ?? ZERO]));
}

export function assetFigures(
  row: {
    cost: Prisma.Decimal;
    residual: Prisma.Decimal;
    openingDepreciation: Prisma.Decimal;
    lifeMonths: number | null;
    inUseFrom: Date;
    depreciatesFrom: Date;
  },
  posted: Prisma.Decimal | undefined,
): AssetFigures {
  return {
    cost: row.cost,
    residual: row.residual,
    accumulated: row.openingDepreciation.plus(posted ?? ZERO),
    lifeMonths: row.lifeMonths,
    inUseFrom: fromDbDate(row.inUseFrom),
    depreciatesFrom: fromDbDate(row.depreciatesFrom),
  };
}
