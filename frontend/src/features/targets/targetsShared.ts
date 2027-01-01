import { ApiError } from "../../api/client";
import {
  formatCurrency,
  formatDate,
  formatNumber,
} from "../../shared/formatters";
import type { StatusBadgeProps } from "../../shared/ui/Controls";
import type { ProgressRingProps } from "../../shared/ui/Shapes";
import { csvText } from "../hr/staffScreensShared";

// TARGETS-01: the shapes of the /targets routes, with the words the sales target screens share. Shapes follow
// docs/openapi.json. Every figure comes from the server; the browser only draws it.

export type Counts = "ALL" | "SUBSCRIPTIONS" | "SHOP" | "SERVICES";
export type TargetStatus =
  | "NOT_STARTED"
  | "ON_TRACK"
  | "BEHIND"
  | "REACHED"
  | "MISSED";
export type BonusState =
  "RUNNING" | "MISSED" | "WAITING" | "DRAFT" | "APPROVED" | "LEFT_OUT";
export type TargetPart = { amount: string; count: number };
export type TargetRow = {
  seller: { id: string; name: string | null } | null;
  sells: boolean;
  target: {
    id: string;
    amount: string;
    counts: Counts;
    /** Null without one, and for a reader who may not see bonuses. */
    bonus: string | null;
    note: string | null;
    updatedAt: string;
  } | null;
  currency: string;
  sold: {
    total: string;
    counted: string;
    subscriptions: TargetPart;
    shop: TargetPart;
    services: TargetPart;
    others: { currency: string; amount: string }[];
  };
  progress: {
    status: TargetStatus;
    percent: number;
    remaining: string;
    expected: string;
    perDay: string | null;
  } | null;
  bonus: { state: BonusState; noEmployeeFile: boolean } | null;
  previous: { target: string | null; sold: string };
};
export type Targets = {
  branchId: string;
  branchName: string;
  currency: string;
  month: string;
  today: string;
  daysInMonth: number;
  daysLeft: number;
  branch: TargetRow | null;
  mine: TargetRow | null;
  sellers: TargetRow[];
  sellersTarget: string | null;
  can: {
    manage: boolean;
    copy: boolean;
    seeSellers: boolean;
    seeBonuses: boolean;
  };
};
export type HistoryMonth = {
  month: string;
  currency: string;
  target: string | null;
  counts: Counts;
  sold: string;
  percent: number | null;
  status: TargetStatus | null;
};
export type TargetHistory = {
  branchId: string;
  sellerId: string | null;
  months: HistoryMonth[];
};

/** Any of these opens the page; the server decides what it shows. */
export const TARGET_READERS = [
  "target.own",
  "target.read",
  "target.manage",
] as const;
export const TARGETS_HASH = "#/targets";
export const goToTargets = (): void => {
  window.location.hash = TARGETS_HASH;
};

// ---------- Words ----------

type Label = { ar: string; en: string };
export const say = (words: Label, isArabic: boolean): string =>
  isArabic ? words.ar : words.en;

export const COUNTS: Record<Counts, Label> = {
  ALL: { ar: "كل المبيعات", en: "All sales" },
  SUBSCRIPTIONS: { ar: "الاشتراكات فقط", en: "Subscriptions only" },
  SHOP: { ar: "المتجر فقط", en: "Shop only" },
  SERVICES: { ar: "الخدمات فقط", en: "Services only" },
};
export const COUNT_KEYS = Object.keys(COUNTS) as Counts[];

export const PARTS = [
  { key: "subscriptions", ar: "الاشتراكات", en: "Subscriptions" },
  { key: "shop", ar: "المتجر", en: "Shop" },
  { key: "services", ar: "الخدمات", en: "Services" },
] as const;

type StatusWords = Label & {
  key: string;
  tone: NonNullable<StatusBadgeProps["tone"]>;
  ring: NonNullable<ProgressRingProps["tone"]>;
};
const STATUSES: Record<TargetStatus, StatusWords> = {
  NOT_STARTED: {
    key: "UPCOMING",
    ar: "لم يبدأ الشهر",
    en: "Not started",
    tone: "info",
    ring: "info",
  },
  ON_TRACK: {
    key: "ON_TRACK",
    ar: "يسير كما خُطط له",
    en: "On track",
    tone: "success",
    ring: "success",
  },
  BEHIND: {
    key: "BEHIND",
    ar: "أقل من المتوقع حتى اليوم",
    en: "Behind so far",
    tone: "warning",
    ring: "warning",
  },
  REACHED: {
    key: "REACHED",
    ar: "تحقق الهدف",
    en: "Reached",
    tone: "success",
    ring: "success",
  },
  MISSED: {
    key: "MISSED",
    ar: "لم يتحقق",
    en: "Not reached",
    tone: "danger",
    ring: "danger",
  },
};
const RUNNING: StatusWords = {
  key: "IN_PROGRESS",
  ar: "الشهر جارٍ",
  en: "In progress",
  tone: "info",
  ring: "info",
};

/** The state in words. With the comparison to an even pace switched off, a running month is only running. */
export function statusWords(status: TargetStatus, pace: boolean): StatusWords {
  return !pace && (status === "ON_TRACK" || status === "BEHIND")
    ? RUNNING
    : STATUSES[status];
}

/** Where the bonus of a target stands, a trainer's as well as a seller's. */
type BonusWords = Label & {
  key: string;
  tone: NonNullable<StatusBadgeProps["tone"]>;
};
export const BONUS_STATES: Record<BonusState, BonusWords> = {
  RUNNING: {
    key: "IN_PROGRESS",
    ar: "تُحسم بعد انتهاء الشهر",
    en: "Decided once the month is over",
    tone: "info",
  },
  MISSED: {
    key: "MISSED",
    ar: "لم تُستحق",
    en: "Not earned",
    tone: "neutral",
  },
  WAITING: {
    key: "WAITING",
    ar: "استُحقت وتنتظر كشف الراتب",
    en: "Earned, waiting for the payslip",
    tone: "warning",
  },
  DRAFT: {
    key: "IN_PROGRESS",
    ar: "في كشف راتب لم يُعتمد",
    en: "On a payslip not approved yet",
    tone: "info",
  },
  APPROVED: {
    key: "APPROVED",
    ar: "في كشف راتب معتمد",
    en: "On an approved payslip",
    tone: "success",
  },
  LEFT_OUT: {
    key: "CANCELLED",
    ar: "استُبعدت من الراتب",
    en: "Left out of the salary",
    tone: "neutral",
  },
};

/** The bonus and its currency, or a dash. */
export const targetBonusText = (row: TargetRow, isArabic: boolean): string =>
  row.target?.bonus ? money(row.target.bonus, row.currency, isArabic) : "—";

/** "Dokki branch". Many branches carry the word in their own name, so it is never said twice. */
export const branchWords = (name: string, isArabic: boolean): string =>
  isArabic
    ? `فرع ${name.replace(/^فرع\s+/, "")}`
    : /branch/i.test(name)
      ? name
      : `${name} branch`;

export const localeOf = (isArabic: boolean) => (isArabic ? "ar-EG" : "en-GB");

/** The amount and its currency hold together inside an Arabic sentence, as they do alone. */
export const money = (
  amount: string,
  currency: string,
  isArabic: boolean,
): string =>
  `\u2068${formatCurrency(amount, currency, localeOf(isArabic))}\u2069`;

export const percentText = (percent: number, isArabic: boolean): string =>
  `${formatNumber(percent, localeOf(isArabic))}%`;

export function monthText(
  month: string,
  isArabic: boolean,
  form: "long" | "short" = "long",
): string {
  return formatDate(`${month}-01T00:00:00Z`, localeOf(isArabic), {
    month: form,
    ...(form === "long" ? { year: "numeric" as const } : {}),
    timeZone: "UTC",
  });
}

/** "6 days left", with today counted. */
export function daysText(days: number, isArabic: boolean): string {
  if (days <= 1) return isArabic ? "اليوم آخر يوم" : "today is the last day";
  const count = formatNumber(days, localeOf(isArabic));
  if (!isArabic) return `${count} days left`;
  if (days === 2) return "بقي يومان";
  return days <= 10 ? `بقي ${count} أيام` : `بقي ${count} يوماً`;
}

export function shiftMonth(month: string, by: number): string {
  return new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1),
  )
    .toISOString()
    .slice(0, 7);
}

/** One sentence that says the whole ring, for a screen reader and under the pointer. */
export function progressSentence(
  row: TargetRow,
  isArabic: boolean,
): string | null {
  if (!row.target || !row.progress) return null;
  const sold = money(row.sold.counted, row.currency, isArabic);
  const target = money(row.target.amount, row.currency, isArabic);
  const percent = percentText(row.progress.percent, isArabic);
  return isArabic
    ? `بيع ${sold} من هدف ${target}، أي ${percent}`
    : `Sold ${sold} of a target of ${target}, ${percent}`;
}

// ---------- Writing an amount ----------

const EASTERN = "٠١٢٣٤٥٦٧٨٩";
/** What a person types ("10,000" or Arabic digits) as the server wants it, or null when it is not an amount above zero. */
export function readAmount(text: string): string | null {
  const plain = text
    .replace(/[٠-٩]/g, (digit) => String(EASTERN.indexOf(digit)))
    .replace(/٫/g, ".")
    .replace(/[,٬\s]/g, "");
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(plain)) return null;
  return Number(plain) > 0 ? plain : null;
}

export const cents = (amount: string): number =>
  Math.round(Number(amount) * 100);
export const fromCents = (value: number): string => (value / 100).toFixed(2);

// ---------- The file ----------

export function targetsCsv(data: Targets, isArabic: boolean): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const rows = [...(data.branch ? [data.branch] : []), ...data.sellers];
  return csvText(
    [
      p("الشهر", "Month"),
      p("البائع", "Seller"),
      p("الهدف", "Target"),
      p("ما يُحسب", "Counts"),
      p("المحقق", "Sold"),
      p("النسبة", "Percent"),
      p("المتبقي", "Remaining"),
      p("الاشتراكات", "Subscriptions"),
      p("المتجر", "Shop"),
      p("الخدمات", "Services"),
      p("العملة", "Currency"),
      p("الحالة", "State"),
      ...(data.can.seeBonuses
        ? [p("المكافأة", "Bonus"), p("حالة المكافأة", "Bonus state")]
        : []),
      p("ملاحظة", "Note"),
    ],
    rows.map((row) => [
      data.month,
      row.seller
        ? (row.seller.name ?? p("بلا اسم", "No name"))
        : branchWords(data.branchName, isArabic),
      row.target?.amount ?? "",
      row.target ? say(COUNTS[row.target.counts], isArabic) : "",
      row.sold.counted,
      row.progress ? row.progress.percent : "",
      row.progress?.remaining ?? "",
      row.sold.subscriptions.amount,
      row.sold.shop.amount,
      row.sold.services.amount,
      row.currency,
      row.progress ? say(statusWords(row.progress.status, true), isArabic) : "",
      ...(data.can.seeBonuses
        ? [
            row.target?.bonus ?? "",
            row.bonus ? say(BONUS_STATES[row.bonus.state], isArabic) : "",
          ]
        : []),
      row.target?.note ?? "",
    ]),
  );
}

// ---------- Refusals ----------

const REFUSALS: [start: string, ar: string][] = [
  ["The month is over", "انتهى هذا الشهر، فلا تتغير أهدافه."],
  ["Targets can be written at most", "تُكتب الأهداف لسنة قادمة على الأكثر."],
  ["A target is more than zero", "الهدف أكبر من صفر."],
  ["A bonus is more than zero", "المكافأة أكبر من صفر."],
  ["A branch's own target has no bonus", "المكافأة للبائعين، لا لهدف الفرع."],
  ["Nobody writes a target with a bonus for themselves", "لا يكتب أحد مكافأته ولا هدفاً له عليه مكافأة."],
  ["A target can only be given", "هذا الموظف لا يبيع في هذا الفرع الآن."],
  ["The month before has no targets", "لا أهداف في الشهر السابق لنسخها."],
  ["You can see your own target only", "يظهر لك هدفك فقط."],
  ["You cannot open the sales targets", "أهداف المبيعات ليست في صلاحياتك."],
];

export function targetError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}
