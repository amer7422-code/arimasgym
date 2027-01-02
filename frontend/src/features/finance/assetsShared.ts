import type { StatusBadgeProps } from "../../shared/ui/Controls";
import type { IncomeMethod } from "../accounting/accountingShared";
import { csvText } from "../hr/staffScreensShared";
import { cents, fromCents, say } from "../targets/targetsShared";

// FIN-PAGES-01: the shapes of the /assets and /finance-settings routes and their words. Shapes follow docs/openapi.json. Every figure
// comes from the server; the browser only suggests what an older asset has lost, for a person to change.

type Person = { id: string; name: string | null };
type Label = { ar: string; en: string };
type Named = { nameAr: string; nameEn: string | null };

export type AssetSource = "EXPENSE" | "OWNED" | "IN_BOOKS";
export type AssetState = "IN_USE" | "MAINTENANCE" | "DISPOSED" | "REMOVED";
export type DisposalKind = "SOLD" | "SCRAPPED";

export type FinanceSettings = {
  branchId: string;
  currency: string;
  assetMinCost: string;
  budgetWarnPercent: number;
};
export type AssetCategory = Named & {
  id: string;
  lifeMonths: number | null;
  isActive: boolean;
};
export type AssetOptions = {
  branchId: string;
  currency: string;
  today: string;
  drawerOpen: boolean;
  assetMinCost: string;
  referenceRequired: boolean;
  categories: AssetCategory[];
  suppliers: { id: string; name: string }[];
  can: {
    add: boolean;
    fromExpense: boolean;
    dispose: boolean;
    depreciate: boolean;
    manageSettings: boolean;
  };
};
export type AssetExpense = {
  id: string;
  expenseNo: string;
  spentOn: string;
  category: string;
  payee: string | null;
  note: string | null;
  currency: string;
  amount: string;
  left: string;
};
export type Asset = {
  id: string;
  assetNo: string;
  name: string;
  branchId: string;
  branchName: string;
  category: Named & { id: string };
  quantity: number;
  serialNo: string | null;
  location: string | null;
  supplier: { id: string; name: string } | null;
  source: AssetSource;
  expense: { id: string; expenseNo: string } | null;
  currency: string;
  cost: string;
  residual: string;
  accumulated: string;
  bookValue: string;
  acquiredOn: string;
  inUseFrom: string;
  depreciatesFrom: string;
  lifeMonths: number | null;
  monthly: string;
  note: string | null;
  state: AssetState;
  maintenanceDue: string | null;
  disposal: {
    kind: DisposalKind;
    disposedOn: string;
    amount: string;
    method: IncomeMethod | null;
    payer: string | null;
    reference: string | null;
    reason: string;
    gain: string;
    recordedBy: Person;
    entryId: string;
  } | null;
  removalReason: string | null;
  entryId: string | null;
  createdBy: Person;
  createdAt: string;
  actions: {
    edit: boolean;
    maintain: boolean;
    remove: boolean;
    dispose: boolean;
    undoDisposal: boolean;
  };
};
export type AssetPage = {
  items: Asset[];
  total: number;
  page: number;
  pageSize: number;
  totals: {
    currency: string;
    count: number;
    cost: string;
    accumulated: string;
    bookValue: string;
  }[];
  withoutLife: number;
};
export type Maintenance = {
  id: string;
  startsOn: string;
  endedOn: string | null;
  nextOn: string | null;
  note: string;
  expense: { id: string; expenseNo: string; amount: string | null } | null;
  createdBy: Person;
};
export type AssetDetail = Asset & {
  maintenance: Maintenance[];
  depreciation: { month: string; amount: string }[];
};
export type DepreciationRun = {
  id: string;
  month: string;
  currency: string;
  total: string;
  assets: number;
  status: "POSTED" | "REVERSED";
  entryId: string;
  postedBy: Person;
  postedAt: string;
  reversalReason: string | null;
  actions: { reverse: boolean };
};
export type DepreciationLine = {
  assetId: string;
  assetNo: string;
  name: string;
  amount: string;
  accumulated: string;
  bookValue: string;
};
export type Depreciation = {
  branchId: string;
  branchName: string;
  currency: string;
  next: {
    month: string;
    total: string;
    lines: DepreciationLine[];
    monthClosed: boolean;
    waiting: number;
  } | null;
  withoutLife: { id: string; assetNo: string; name: string }[];
  runs: DepreciationRun[];
  can: { post: boolean };
};

// ---------- Words ----------

export const STATES: Record<
  AssetState,
  Label & { tone: NonNullable<StatusBadgeProps["tone"]>; key: string }
> = {
  IN_USE: { ar: "قيد الاستخدام", en: "In use", tone: "success", key: "ACTIVE" },
  MAINTENANCE: {
    ar: "في الصيانة",
    en: "Under maintenance",
    tone: "warning",
    key: "PAUSED",
  },
  DISPOSED: {
    ar: "بِيع أو استُبعد",
    en: "Sold or written off",
    tone: "neutral",
    key: "ARCHIVED",
  },
  REMOVED: {
    ar: "حُذف من القائمة",
    en: "Removed",
    tone: "neutral",
    key: "CANCELLED",
  },
};
export const STATE_KEYS = Object.keys(STATES) as AssetState[];

export const SOURCES: Record<AssetSource, Label & { help: Label }> = {
  EXPENSE: {
    ar: "اشتُري بمصروف مسجّل هنا",
    en: "Bought with an expense recorded here",
    help: {
      ar: "تنتقل تكلفته من المصروفات إلى الأصول، فلا يُحسب ثمنه كله على شهر الشراء.",
      en: "Its cost moves from expenses to assets, so the month it was bought does not carry all of it.",
    },
  },
  OWNED: {
    ar: "يملكه النادي من قبل",
    en: "The club owned it already",
    help: {
      ar: "لم يُسجَّل في الحسابات. يدخلها بقيمته الآن مقابل رأس المال.",
      en: "The accounts do not know it. It enters them at its value now, against the owner's capital.",
    },
  },
  IN_BOOKS: {
    ar: "مسجّل في الحسابات بقيد يدوي",
    en: "Already in the accounts by a journal",
    help: {
      ar: "تكلفته في حساب الأصول. يُضاف إلى القائمة فقط، دون قيد جديد.",
      en: "Its cost stands in the assets account. It joins the list only, with no new entry.",
    },
  },
};
export const SOURCE_KEYS = Object.keys(SOURCES) as AssetSource[];

export const named = (one: Named, isArabic: boolean): string =>
  isArabic ? one.nameAr : one.nameEn || one.nameAr;

/** 60 months as "5 years", 30 as "2 years and 6 months". */
export function lifeText(months: number, isArabic: boolean): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (!isArabic)
    return [
      years > 0 && `${years} ${years === 1 ? "year" : "years"}`,
      rest > 0 && `${rest} ${rest === 1 ? "month" : "months"}`,
    ]
      .filter(Boolean)
      .join(" and ");
  const count = (n: number, one: string, two: string, few: string) =>
    n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${one}`;
  return [
    years > 0 && count(years, "سنة", "سنتان", "سنوات"),
    rest > 0 && count(rest, "شهر", "شهران", "أشهر"),
  ]
    .filter(Boolean)
    .join(" و");
}

// ---------- Small sums ----------

const monthIndex = (day: string): number =>
  Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));

/**
 * What an older asset has lost by the end of last month, spread evenly over its years of use. Only a suggestion: whoever knows
 * better writes another amount.
 */
export function suggestedLoss(input: {
  cost: string;
  residual: string;
  lifeMonths: number | null;
  inUseFrom: string;
  today: string;
}): string {
  const loses = cents(input.cost) - cents(input.residual);
  if (!input.lifeMonths || loses <= 0) return "0.00";
  const used = monthIndex(input.today) - monthIndex(input.inUseFrom);
  const months = Math.min(input.lifeMonths, Math.max(0, used));
  return fromCents(Math.floor((loses * months) / input.lifeMonths));
}

/** How much of what it loses is gone, for the bar beside an asset. */
export function shareLost(
  asset: Pick<Asset, "cost" | "residual" | "accumulated">,
): {
  value: number;
  max: number;
} {
  return {
    value: cents(asset.accumulated),
    max: Math.max(0, cents(asset.cost) - cents(asset.residual)),
  };
}

// ---------- Files ----------

export function assetsCsv(rows: readonly Asset[], isArabic: boolean): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return csvText(
    [
      p("الرقم", "Number"),
      p("الأصل", "Asset"),
      p("النوع", "Kind"),
      p("الفرع", "Branch"),
      p("المكان", "Place"),
      p("الرقم التسلسلي", "Serial number"),
      p("العدد", "Quantity"),
      p("تاريخ الشراء", "Bought on"),
      p("التكلفة", "Cost"),
      p("الإهلاك حتى الآن", "Depreciation so far"),
      p("القيمة الآن", "Value now"),
      p("العملة", "Currency"),
      p("الحالة", "State"),
    ],
    rows.map((row) => [
      row.assetNo,
      row.name,
      named(row.category, isArabic),
      row.branchName,
      row.location ?? "",
      row.serialNo ?? "",
      row.quantity,
      row.acquiredOn,
      row.cost,
      row.accumulated,
      row.bookValue,
      row.currency,
      say(STATES[row.state], isArabic),
    ]),
  );
}
