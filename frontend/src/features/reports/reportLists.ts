import { csvText } from "../hr/staffScreensShared";
import { paymentMethod } from "../../shared/ui/statusSymbols";

// REP-LISTS-01: the shapes of the report lists (GET /reports/lists/*), and each list as a file.

export type ListKey =
  "instalments" | "absent" | "refunds" | "sellers" | "subscriptions";
export const LIST_KEYS: ListKey[] = [
  "instalments",
  "absent",
  "refunds",
  "sellers",
  "subscriptions",
];

export type ListMember = {
  id: string;
  memberNo: number;
  fullName: string;
  phone: string | null;
};
export type InstalmentRow = {
  branch: string;
  member: ListMember;
  subscriptionId: string;
  plan: string;
  seq: number;
  dueDate: string;
  daysOverdue: number;
  remaining: string;
  currency: string;
};
export type InstalmentTotal = {
  currency: string;
  overdue: string;
  overdueCount: number;
  upcoming: string;
  upcomingCount: number;
};
export type AbsentRow = {
  branch: string;
  member: ListMember;
  plan: string;
  endDate: string;
  lastVisit: string | null;
  daysAway: number;
};
export type RefundRow = {
  id: string;
  receiptNo: string;
  refundOfReceiptNo: string | null;
  branch: string;
  date: string;
  member: ListMember | null;
  source: "MEMBER" | "SHOP" | "SERVICE";
  amount: string;
  currency: string;
  method: string;
  reason: string | null;
  staffName: string | null;
};
export type RefundTotal = { currency: string; amount: string; count: number };
export type SalesPart = { amount: string; count: number };
export type SellerRow = {
  sellerId: string | null;
  sellerName: string | null;
  currency: string;
  subscriptions: SalesPart;
  shop: SalesPart;
  services: SalesPart;
  total: string;
};
export type SoldRow = {
  id: string;
  branch: string;
  date: string;
  member: ListMember;
  plan: string;
  startDate: string;
  endDate: string;
  price: string;
  currency: string;
  status: "ACTIVE" | "FROZEN" | "CANCELLED" | "SUSPENDED";
  isRenewal: boolean;
  sellerName: string | null;
};

type Cut = { count: number; truncated: boolean };
export type ListData =
  | ({
      list: "instalments";
      rows: InstalmentRow[];
      totals: InstalmentTotal[];
    } & Cut)
  | ({ list: "absent"; rows: AbsentRow[] } & Cut)
  | ({ list: "refunds"; rows: RefundRow[]; totals: RefundTotal[] } & Cut)
  | {
      list: "sellers";
      rows: SellerRow[];
      view: "own" | "all" | null;
      mayChooseView: boolean;
    }
  | ({ list: "subscriptions"; rows: SoldRow[]; renewals: number } & Cut);
export type ListRow = ListData["rows"][number];

type Pair = { ar: string; en: string };
export const LIST_NAMES: Record<ListKey, Pair> = {
  instalments: { ar: "الأقساط", en: "Instalments" },
  absent: { ar: "الأعضاء الغائبون", en: "Members away" },
  refunds: { ar: "الاستردادات", en: "Refunds" },
  sellers: { ar: "مقارنة البائعين", en: "Sellers" },
  subscriptions: { ar: "الاشتراكات المباعة", en: "Subscriptions sold" },
};
export const LIST_NOTES: Record<ListKey, Pair> = {
  instalments: {
    ar: "كل قسط متأخر، وما يحل موعده خلال الأيام المختارة.",
    en: "Every overdue instalment, and those due within the days chosen.",
  },
  absent: {
    ar: "أعضاء باشتراك سارٍ لم يدخلوا أي فرع منذ الأيام المختارة. المجمّد لا يظهر.",
    en: "Members with a running subscription who came to no branch for the days chosen. Frozen ones are left out.",
  },
  refunds: {
    ar: "المبالغ المعادة في الفترة: حسابات الأعضاء والمتجر والخدمات.",
    en: "Money given back in the period: member accounts, shop and services.",
  },
  sellers: {
    ar: "ما باعه كل موظف في الفترة. بيع المتجر والحجز الملغيان لا يُحسبان.",
    en: "What each seller sold in the period. Cancelled shop sales and bookings are left out.",
  },
  subscriptions: {
    ar: "كل اشتراك سُجّل في الفترة، ومنه التجديدات.",
    en: "Every subscription recorded in the period, renewals included.",
  },
};
export const REFUND_SOURCES: Record<RefundRow["source"], Pair> = {
  MEMBER: { ar: "حساب العضو", en: "Member account" },
  SHOP: { ar: "المتجر", en: "Shop" },
  SERVICE: { ar: "خدمة", en: "Service" },
};
export const SOLD_STATUSES: Record<
  SoldRow["status"],
  Pair & { tone: "success" | "info" | "danger" | "warning" }
> = {
  ACTIVE: { ar: "فعّال", en: "Active", tone: "success" },
  FROZEN: { ar: "مجمّد", en: "Frozen", tone: "info" },
  CANCELLED: { ar: "ملغي", en: "Cancelled", tone: "danger" },
  SUSPENDED: { ar: "موقوف", en: "Suspended", tone: "warning" },
};

/** Lists that ask for dates; the other two ask for a number of days. */
export const usesPeriod = (list: ListKey): boolean =>
  list === "refunds" || list === "sellers" || list === "subscriptions";

/** The server's answer with its list's name; anything that does not look like one counts as an empty list. */
export function asListData(list: ListKey, answer: unknown): ListData {
  const value = (answer ?? {}) as Record<string, unknown>;
  const rows = Array.isArray(value.rows) ? value.rows : [];
  const count = typeof value.count === "number" ? value.count : rows.length;
  return {
    totals: [],
    renewals: 0,
    view: null,
    mayChooseView: false,
    ...value,
    list,
    rows,
    count,
    truncated: value.truncated === true,
  } as unknown as ListData;
}

const nameOf = (row: ListRow): string[] => {
  if ("sellerId" in row) return [row.sellerName ?? ""];
  const extra = "receiptNo" in row ? [row.receiptNo] : [];
  return row.member
    ? [
        row.member.fullName,
        String(row.member.memberNo),
        row.member.phone ?? "",
        ...extra,
      ]
    : extra;
};

/** The rows whose member (or seller, or receipt) holds the words searched for. */
export function searchRows<Row extends ListRow>(
  rows: readonly Row[],
  words: string,
): Row[] {
  const wanted = words.trim().toLowerCase();
  if (!wanted) return [...rows];
  return rows.filter((row) =>
    nameOf(row).some((text) => text.toLowerCase().includes(wanted)),
  );
}

/** The list as a CSV file text: the rows on screen, with the member's phone only when the club shows it. */
export function listCsv(
  data: ListData,
  isArabic: boolean,
  withPhone: boolean,
): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const word = (pair: Pair) => (isArabic ? pair.ar : pair.en);
  const memberHead = [
    p("رقم العضو", "Member no."),
    p("العضو", "Member"),
    ...(withPhone ? [p("الهاتف", "Phone")] : []),
  ];
  const member = (m: ListMember | null) => [
    m?.memberNo ?? "",
    m?.fullName ?? "",
    ...(withPhone ? [m?.phone ?? ""] : []),
  ];
  switch (data.list) {
    case "instalments":
      return csvText(
        [
          p("الفرع", "Branch"),
          ...memberHead,
          p("الباقة", "Package"),
          p("رقم القسط", "Instalment"),
          p("الاستحقاق", "Due"),
          p("أيام التأخير", "Days overdue"),
          p("المتبقي", "Remaining"),
          p("العملة", "Currency"),
        ],
        data.rows.map((r) => [
          r.branch,
          ...member(r.member),
          r.plan,
          r.seq,
          r.dueDate,
          r.daysOverdue,
          r.remaining,
          r.currency,
        ]),
      );
    case "absent":
      return csvText(
        [
          p("الفرع", "Branch"),
          ...memberHead,
          p("الباقة", "Package"),
          p("آخر زيارة", "Last visit"),
          p("أيام الغياب", "Days away"),
          p("نهاية الاشتراك", "Subscription ends"),
        ],
        data.rows.map((r) => [
          r.branch,
          ...member(r.member),
          r.plan,
          r.lastVisit ?? "",
          r.daysAway,
          r.endDate,
        ]),
      );
    case "refunds":
      return csvText(
        [
          p("التاريخ", "Date"),
          p("الفرع", "Branch"),
          p("رقم الإيصال", "Receipt"),
          p("إيصال الدفع", "Payment receipt"),
          ...memberHead,
          p("النوع", "Kind"),
          p("المبلغ", "Amount"),
          p("العملة", "Currency"),
          p("الطريقة", "Method"),
          p("السبب", "Reason"),
          p("الموظف", "Staff"),
        ],
        data.rows.map((r) => [
          r.date,
          r.branch,
          r.receiptNo,
          r.refundOfReceiptNo ?? "",
          ...member(r.member),
          word(REFUND_SOURCES[r.source]),
          r.amount,
          r.currency,
          paymentMethod(r.method, isArabic).name,
          r.reason ?? "",
          r.staffName ?? "",
        ]),
      );
    case "sellers":
      return csvText(
        [
          p("البائع", "Seller"),
          p("العملة", "Currency"),
          p("الاشتراكات", "Subscriptions"),
          p("عددها", "Count"),
          p("المتجر", "Shop"),
          p("عددها", "Count"),
          p("الخدمات", "Services"),
          p("عددها", "Count"),
          p("الإجمالي", "Total"),
        ],
        data.rows.map((r) => [
          r.sellerName ?? p("غير محدد", "Not set"),
          r.currency,
          r.subscriptions.amount,
          r.subscriptions.count,
          r.shop.amount,
          r.shop.count,
          r.services.amount,
          r.services.count,
          r.total,
        ]),
      );
    case "subscriptions":
      return csvText(
        [
          p("التاريخ", "Date"),
          p("الفرع", "Branch"),
          ...memberHead,
          p("الباقة", "Package"),
          p("البداية", "Starts"),
          p("النهاية", "Ends"),
          p("السعر", "Price"),
          p("العملة", "Currency"),
          p("تجديد", "Renewal"),
          p("الحالة", "Status"),
          p("البائع", "Seller"),
        ],
        data.rows.map((r) => [
          r.date,
          r.branch,
          ...member(r.member),
          r.plan,
          r.startDate,
          r.endDate,
          r.price,
          r.currency,
          r.isRenewal ? p("نعم", "Yes") : p("لا", "No"),
          word(SOLD_STATUSES[r.status]),
          r.sellerName ?? "",
        ]),
      );
  }
}
