import { ApiError, apiRequest } from "../../api/client";
import type { StatusBadgeProps } from "../../shared/ui/Controls";
import type { ExpenseMethod, ExpenseStatus } from "../expenses/expensesShared";
import { newIdempotencyKey, query } from "../hr/hrShared";
import { csvText } from "../hr/staffScreensShared";
import type { StockSummary } from "../store/catalogApi";

// INV-01: the shapes of /inventory/stock, /inventory/profit, /suppliers, /purchases and /stock-transfers, with the words
// and small sums the inventory page shares. Shapes follow docs/openapi.json.

export type UnitName = { nameAr: string; nameEn: string };
export type StockRow = {
  productId: string;
  name: string;
  code: string | null;
  category: { id: string; name: string } | null;
  currency: string;
  price: string;
  unit: UnitName & { id: string };
  purchaseUnits: (UnitName & { unitId: string; factor: string })[];
  stock: StockSummary | null;
  costPrice: string | null;
  value: string | null;
};
export type StockOverview = {
  currency: string;
  costs: boolean;
  rows: StockRow[];
  truncated: boolean;
  totals:
    | {
        currency: string;
        value: string;
        saleValue: string;
        withoutCost: number;
      }[]
    | null;
};

export type ProfitRow = {
  productId: string;
  name: string;
  currency: string;
  quantity: string;
  revenue: string;
  cost: string | null;
  profit: string | null;
};
export type ProfitAnswer = {
  rows: ProfitRow[];
  totals: {
    currency: string;
    revenue: string;
    cost: string;
    profit: string;
    revenueWithoutCost: string;
    losses: string;
  }[];
};

type Person = { id: string; name: string | null };
export type Supplier = {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  isActive: boolean;
};
export type SupplierRow = Supplier & {
  balances: {
    currency: string;
    purchases: number;
    total: string;
    paid: string;
    waiting: string;
    owed: string;
  }[];
};

export type PurchaseRow = {
  id: string;
  purchaseNo: string;
  branchId: string;
  branchName: string;
  supplier: { id: string; name: string } | null;
  supplierInvoiceNo: string | null;
  purchasedOn: string;
  currency: string;
  status: "RECEIVED" | "CANCELLED";
  lineCount: number;
  total: string;
  paid: string;
  waiting: string;
  owed: string;
};
export type Purchase = PurchaseRow & {
  note: string | null;
  lines: {
    productId: string;
    productName: string;
    unit: UnitName & { id: string };
    factor: string;
    quantity: string;
    baseQuantity: string;
    unitCost: string;
    lineTotal: string;
  }[];
  payments: {
    id: string;
    expenseNo: string;
    amount: string;
    method: ExpenseMethod;
    reference: string | null;
    spentOn: string;
    status: ExpenseStatus;
  }[];
  recordedBy: Person;
  recordedAt: string;
  cancelledBy: Person | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  actions: { pay: boolean; cancel: boolean };
};
export type PurchasePage = {
  items: PurchaseRow[];
  total: number;
  page: number;
  pageSize: number;
  owed: { currency: string; amount: string; purchases: number }[];
};

export type TransferStatus = "SENT" | "RECEIVED" | "CANCELLED";
type BranchName = { id: string; name: string };
export type TransferRow = {
  id: string;
  transferNo: string;
  fromBranch: BranchName;
  toBranch: BranchName;
  status: TransferStatus;
  lineCount: number;
  sentBy: Person;
  sentAt: string;
  decidedBy: Person | null;
  decidedAt: string | null;
};
export type Transfer = TransferRow & {
  note: string | null;
  decisionNote: string | null;
  lines: {
    lineNo: number;
    productId: string;
    productName: string;
    unit: UnitName & { id: string };
    quantity: string;
    toProductId: string | null;
    toProductName: string | null;
    suggestedProductId: string | null;
  }[];
  actions: { receive: boolean; cancel: boolean };
};
export type TransferPage = {
  items: TransferRow[];
  total: number;
  page: number;
  pageSize: number;
  incoming: number;
};

type Tone = NonNullable<StatusBadgeProps["tone"]>;
export const TRANSFER_WORDS: Record<
  TransferStatus,
  { ar: string; en: string; tone: Tone }
> = {
  SENT: { ar: "في الطريق", en: "On its way", tone: "warning" },
  RECEIVED: { ar: "استُلمت", en: "Received", tone: "success" },
  CANCELLED: { ar: "أُلغيت", en: "Cancelled", tone: "neutral" },
};

/** What a purchase's badge says: cancelled first, then how much of it is paid. */
export function purchaseState(
  row: Pick<PurchaseRow, "status" | "paid" | "waiting" | "owed">,
): { ar: string; en: string; tone: Tone } {
  if (row.status === "CANCELLED")
    return { ar: "ملغاة", en: "Cancelled", tone: "neutral" };
  if (Number(row.owed) > 0)
    return Number(row.paid) > 0
      ? { ar: "مدفوع جزء منها", en: "Partly paid", tone: "warning" }
      : { ar: "غير مدفوعة", en: "Not paid", tone: "danger" };
  return Number(row.waiting) > 0
    ? { ar: "الدفع ينتظر الموافقة", en: "Payment waiting", tone: "warning" }
    : { ar: "مدفوعة", en: "Paid", tone: "success" };
}

export const unitText = (unit: UnitName, isArabic: boolean): string =>
  isArabic ? unit.nameAr : unit.nameEn;

export const QUANTITY = /^\d{1,10}(\.\d{1,3})?$/;
export const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
export const COST = /^\d{1,10}(\.\d{1,4})?$/;

/** What the supplier's line comes to, as the server rounds it; null until both numbers can be read. */
export function lineTotal(quantity: string, unitCost: string): number | null {
  if (!QUANTITY.test(quantity) || !MONEY.test(unitCost)) return null;
  // Thousandths times cents, so 0.1 + 0.2 never shows as 0.30000000000000004.
  const milli = Math.round(Number(quantity) * 1000);
  const cents = Math.round(Number(unitCost) * 100);
  return Math.round((milli * cents) / 1000) / 100;
}

/** Every product somebody counted, beside the balance they saw. An empty box was not counted. */
export function countLines(
  rows: readonly StockRow[],
  counted: Readonly<Record<string, string>>,
): { productId: string; counted: string; expected: string }[] {
  return rows.flatMap((row) => {
    const value = counted[row.productId]?.trim() ?? "";
    return row.stock && QUANTITY.test(value)
      ? [
          {
            productId: row.productId,
            counted: value,
            expected: row.stock.quantity,
          },
        ]
      : [];
  });
}

export function findRows(rows: readonly StockRow[], words: string): StockRow[] {
  const wanted = words.trim().toLowerCase();
  if (!wanted) return [...rows];
  return rows.filter((row) =>
    [row.name, row.code, row.category?.name].some((text) =>
      text?.toLowerCase().includes(wanted),
    ),
  );
}

// ---------- Requests ----------

/** The same step sent again after a lost answer keeps its key, so it happens once. */
export function stepKeys(): (step: string, body: unknown) => string {
  const keys = new Map<string, string>();
  return (step, body) => {
    const scope = `${step}:${JSON.stringify(body)}`;
    const key = keys.get(scope) ?? newIdempotencyKey();
    keys.set(scope, key);
    return key;
  };
}

export const send = <T>(path: string, body: unknown, key: string): Promise<T> =>
  apiRequest<T>(path, {
    method: "POST",
    body,
    headers: { "Idempotency-Key": key },
  });

export const loadStock = (branchId: string): Promise<StockOverview> =>
  apiRequest<StockOverview>(`/inventory/stock${query({ branchId })}`);

// The refusals a person can meet in daily work, in Arabic. Anything else shows as the server wrote it.
const REFUSALS: [start: string, ar: string][] = [
  ["Stock of ", "أحد المنتجات لم يبدأ تتبع مخزونه. اكتب الكمية الموجودة الآن."],
  ["Not enough stock", "الكمية الموجودة لا تكفي. حدّث الصفحة وراجع الرصيد."],
  [
    "Take back its payments first",
    "ألغِ دفعات هذا الشراء من صفحة المصروفات أولاً.",
  ],
  ["Only ", "المبلغ أكبر من الباقي على هذا الشراء."],
  [
    "Switch on an expense category",
    "فعّل فئة «بضاعة للبيع» من إعدادات المصروفات أولاً.",
  ],
  [
    "Cash moves through the open cash drawer",
    "النقد يخرج من درج الفرع المفتوح. افتح الصندوق أولاً.",
  ],
  ["Expenses are switched off", "المصروفات متوقفة في هذا الفرع من الإعدادات."],
  ["This transfer was already", "تغيّرت حالة هذا النقل قبل قليل."],
  ["This purchase was", "أُلغي هذا الشراء قبل قليل."],
  ["There is already a supplier", "يوجد مورد بهذا الاسم."],
  ["The balance of ", "تغيّر رصيد أحد المنتجات أثناء الجرد. أعد عدّه."],
  ["A bank transfer or wallet", "اكتب رقم مرجع التحويل أو المحفظة."],
  [
    "Choose a different product for each line",
    "اخترت المنتج نفسه لأكثر من سطر. اختر منتجاً مختلفاً لكل سطر.",
  ],
];

export function inventoryError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}

// ---------- Files ----------

export function stockCsv(
  rows: readonly StockRow[],
  costs: boolean,
  isArabic: boolean,
): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return csvText(
    [
      p("المنتج", "Product"),
      p("الكود", "Code"),
      p("الفئة", "Category"),
      p("الوحدة", "Unit"),
      p("الكمية", "Quantity"),
      p("سعر البيع", "Price"),
      ...(costs ? [p("سعر التكلفة", "Cost"), p("القيمة", "Value")] : []),
      p("العملة", "Currency"),
    ],
    rows.map((row) => [
      row.name,
      row.code ?? "",
      row.category?.name ?? "",
      unitText(row.unit, isArabic),
      row.stock?.quantity ?? "",
      row.price,
      ...(costs ? [row.costPrice ?? "", row.value ?? ""] : []),
      row.currency,
    ]),
  );
}

export function profitCsv(
  rows: readonly ProfitRow[],
  isArabic: boolean,
): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return csvText(
    [
      p("المنتج", "Product"),
      p("الكمية المباعة", "Sold"),
      p("المبيعات", "Sales"),
      p("التكلفة", "Cost"),
      p("الربح", "Profit"),
      p("العملة", "Currency"),
    ],
    rows.map((row) => [
      row.name,
      row.quantity,
      row.revenue,
      row.cost ?? "",
      row.profit ?? "",
      row.currency,
    ]),
  );
}
