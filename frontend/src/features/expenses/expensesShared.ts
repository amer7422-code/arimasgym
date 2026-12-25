import { ApiError } from "../../api/client";
import type { StatusBadgeProps } from "../../shared/ui/Controls";

// EXP-01: expense types, words and small checks, shared by the expenses page, its form and its settings. Shapes follow
// docs/openapi.json.

export type ExpenseMethod = "CASH" | "BANK_TRANSFER" | "MOBILE_WALLET";
export type ExpenseStatus =
  "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" | "REVERSED";

export type ExpenseCategory = {
  id: string;
  nameAr: string;
  nameEn: string | null;
  accountCode: string;
  isActive: boolean;
};

export type ExpenseSettings = {
  branchId: string;
  currency: string;
  enabled: boolean;
  approvalLimit: string;
  referenceRequired: boolean;
  payeeRequired: boolean;
  noteRequired: boolean;
  backdateDays: number;
};

export type ExpenseOptions = ExpenseSettings & {
  today: string;
  drawerOpen: boolean;
  approves: boolean;
  categories: ExpenseCategory[];
};

type Person = { id: string; name: string | null };

export type Expense = {
  id: string;
  expenseNo: string;
  branchId: string;
  branchName: string;
  category: { id: string; nameAr: string; nameEn: string | null };
  amount: string;
  currency: string;
  method: ExpenseMethod;
  payee: string | null;
  reference: string | null;
  note: string | null;
  spentOn: string;
  status: ExpenseStatus;
  requestedBy: Person;
  requestedAt: string;
  decidedBy: Person | null;
  decidedAt: string | null;
  decisionNote: string | null;
  reversedBy: Person | null;
  reversedAt: string | null;
  reversalReason: string | null;
  /** INV-01: the stock purchase this expense pays for. */
  purchase: { id: string; purchaseNo: string } | null;
  actions: {
    approve: boolean;
    reject: boolean;
    withdraw: boolean;
    reverse: boolean;
  };
};

export type ExpenseTotal = {
  categoryId: string;
  nameAr: string;
  nameEn: string | null;
  currency: string;
  amount: string;
  count: number;
};

export type ExpensePageData = {
  items: Expense[];
  total: number;
  page: number;
  pageSize: number;
  totals: ExpenseTotal[];
  pendingCount: number;
};

export const EXPENSE_METHODS: ExpenseMethod[] = [
  "CASH",
  "BANK_TRANSFER",
  "MOBILE_WALLET",
];
export const EXPENSE_STATUSES: ExpenseStatus[] = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
  "REVERSED",
];

export const STATUS_WORDS: Record<
  ExpenseStatus,
  { ar: string; en: string; tone: NonNullable<StatusBadgeProps["tone"]> }
> = {
  PENDING: {
    ar: "بانتظار الموافقة",
    en: "Waiting for approval",
    tone: "warning",
  },
  APPROVED: { ar: "معتمد", en: "Approved", tone: "success" },
  REJECTED: { ar: "مرفوض", en: "Rejected", tone: "danger" },
  CANCELLED: { ar: "مسحوب", en: "Withdrawn", tone: "neutral" },
  REVERSED: { ar: "أُلغي بعد الاعتماد", en: "Reversed", tone: "neutral" },
};

export const EXPENSE_AMOUNT = /^\d{1,10}(\.\d{1,2})?$/;

export function categoryName(
  category: { nameAr: string; nameEn: string | null },
  isArabic: boolean,
): string {
  return isArabic ? category.nameAr : category.nameEn || category.nameAr;
}

/** Amounts are compared and added in whole cents, never as fractions. */
export function cents(amount: string): number {
  return Math.round(Number(amount) * 100);
}

/** What the form says before it is sent; the server decides with the same rule. */
export function waitsForApproval(
  amount: string,
  options: Pick<ExpenseOptions, "approvalLimit" | "approves">,
): boolean {
  return !options.approves && cents(amount) > cents(options.approvalLimit);
}

/** The largest first inside each currency, with that currency's total. */
export function totalsByCurrency(
  totals: ExpenseTotal[],
): { currency: string; amount: string; rows: ExpenseTotal[] }[] {
  const groups = new Map<string, ExpenseTotal[]>();
  for (const row of totals)
    groups.set(row.currency, [...(groups.get(row.currency) ?? []), row]);
  return [...groups].map(([currency, rows]) => ({
    currency,
    amount: (
      rows.reduce((sum, row) => sum + cents(row.amount), 0) / 100
    ).toFixed(2),
    rows: [...rows].sort((a, b) => cents(b.amount) - cents(a.amount)),
  }));
}

// The refusals a person can meet in daily work, in Arabic. Anything else shows as the server wrote it.
const REFUSALS: [start: string, ar: string][] = [
  [
    "Cash moves through the open cash drawer",
    "النقد يخرج من درج الفرع المفتوح ويعود إليه. افتح الصندوق أولاً.",
  ],
  ["Expenses are switched off", "المصروفات متوقفة في هذا الفرع من الإعدادات."],
  [
    "This expense was already",
    "تغيّرت حالة هذا المصروف قبل قليل. حدّثتُ القائمة.",
  ],
  ["Nobody decides an expense", "لا أحد يوافق على مصروف سجّله بنفسه."],
  [
    "Unknown or switched-off expense category",
    "هذه الفئة متوقفة. اختر فئة أخرى.",
  ],
];

export function expenseError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}
