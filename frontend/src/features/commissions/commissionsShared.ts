import { ApiError } from "../../api/client";
import { formatDate } from "../../shared/formatters";
import type { StatusBadgeProps } from "../../shared/ui/Controls";
import { csvText } from "../hr/staffScreensShared";
import { branchWords, localeOf, money, say } from "../targets/targetsShared";

// COMM-01: the shapes of the /commissions routes, with the words the commission screens share. Shapes follow
// docs/openapi.json. Every figure comes from the server; the browser only draws it.

export type CommissionKind =
  "SUBSCRIPTION" | "RENEWAL" | "SHOP" | "SERVICE" | "SESSION";
export type CommissionState = "WAITING" | "DRAFT" | "APPROVED" | "WAIVED";
export type CommissionSource =
  "ALLOCATION" | "RELEASE" | "SESSION" | "SESSION_BACK";
export type NoPayslipReason =
  | "NO_EMPLOYEE_FILE"
  | "NO_APPROVED_SALARY"
  | "NO_SALARY_AMOUNT"
  | "NOT_MONTHLY"
  | "OTHER_CURRENCY"
  | "NOT_CALCULATED"
  | "NEXT_PAYSLIP";
export type RatesView = {
  active: boolean;
  subscriptions: string | null;
  renewals: string | null;
  shop: string | null;
  services: string | null;
  sessionAmount: string | null;
  currency: string;
};
export type CommissionTotals = {
  currency: string;
  total: string;
  kinds: Record<CommissionKind, string>;
  states: Record<CommissionState, string>;
};
export type CommissionPerson = {
  user: { id: string; name: string | null };
  totals: CommissionTotals[];
  waitingFor: NoPayslipReason | null;
  rates: (RatesView & { own: boolean }) | null;
};
export type Commissions = {
  branchId: string;
  branchName: string;
  currency: string;
  month: string;
  today: string;
  startsOn: string | null;
  active: boolean;
  mine: CommissionPerson | null;
  people: CommissionPerson[];
  totals: CommissionTotals[];
  can: { seeAll: boolean; manage: boolean };
};
export type DetailRow = {
  source: CommissionSource;
  sourceId: string;
  kind: CommissionKind;
  date: string;
  title: string;
  member: string | null;
  base: string | null;
  rate: string | null;
  amount: string;
  currency: string;
  state: CommissionState;
};
export type CommissionDetail = {
  branchId: string;
  userId: string;
  month: string;
  rows: DetailRow[];
  count: number;
  truncated: boolean;
};
export type SavedRates = RatesView & { fromMonth: string };
export type CommissionRates = {
  branchId: string;
  currency: string;
  month: string;
  firstMonth: string;
  lastMonth: string;
  branch: SavedRates | null;
  people: {
    user: { id: string; name: string | null };
    earns: boolean;
    rates: SavedRates | null;
  }[];
  later: string[];
  renewalsMarked: boolean;
};

/** Any of these opens the page; the server decides what it shows. */
export const COMMISSION_READERS = [
  "commission.own",
  "commission.read",
  "commission.manage",
] as const;
export const COMMISSIONS_HASH = "#/commissions";
export const goToCommissions = (): void => {
  window.location.hash = COMMISSIONS_HASH;
};

// ---------- Words ----------

type Label = { ar: string; en: string };

export const KINDS: Record<CommissionKind, Label> = {
  SUBSCRIPTION: { ar: "الاشتراكات", en: "Subscriptions" },
  RENEWAL: { ar: "التجديدات", en: "Renewals" },
  SHOP: { ar: "المتجر", en: "Shop" },
  SERVICE: { ar: "الخدمات", en: "Services" },
  SESSION: { ar: "جلسات المدرب", en: "Trainer sessions" },
};
export const KIND_KEYS = Object.keys(KINDS) as CommissionKind[];

export const SOURCES: Record<CommissionSource, Label> = {
  ALLOCATION: { ar: "تحصيل", en: "Collected" },
  RELEASE: { ar: "إلغاء أو إشعار دائن", en: "Cancelled or credited" },
  SESSION: { ar: "جلسة تمت", en: "Session done" },
  SESSION_BACK: { ar: "جلسة أُلغيت", en: "Session taken back" },
};

type StateWords = Label & {
  key: string;
  tone: NonNullable<StatusBadgeProps["tone"]>;
};
export const STATES: Record<CommissionState, StateWords> = {
  WAITING: {
    key: "WAITING",
    ar: "لم تدخل كشف راتب بعد",
    en: "On no payslip yet",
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
  WAIVED: {
    key: "CANCELLED",
    ar: "استُبعدت من الراتب",
    en: "Left out of the salary",
    tone: "neutral",
  },
};
export const STATE_KEYS = Object.keys(STATES) as CommissionState[];

/** Why what waits has no payslip, as one sentence that says what to do about it. */
export const REASONS: Record<NoPayslipReason, Label> = {
  NO_EMPLOYEE_FILE: {
    ar: "لا يوجد ملف موظف، فلا يشمله كشف الرواتب. أضف الملف من قائمة الموظفين.",
    en: "There is no employee file, so payroll does not know them. Add it from the staff list.",
  },
  NO_APPROVED_SALARY: {
    ar: "لا يوجد راتب شهري معتمد. أضف الراتب واعتمده ثم احسب الشهر من جديد.",
    en: "No approved monthly salary. Add one, approve it, then calculate the month again.",
  },
  NO_SALARY_AMOUNT: {
    ar: "العقد المعتمد بلا مبلغ راتب. اكتب المبلغ ثم احسب الشهر من جديد.",
    en: "The approved contract has no amount. Write it, then calculate the month again.",
  },
  NOT_MONTHLY: {
    ar: "العقد ليس شهرياً، وكشف الرواتب للعقود الشهرية فقط.",
    en: "The contract is not monthly, and payroll pays monthly contracts only.",
  },
  OTHER_CURRENCY: {
    ar: "الراتب بعملة غير عملة العمولة، فلا تدخل الكشف.",
    en: "The salary is in another currency than the commission, so the payslip cannot hold it.",
  },
  NOT_CALCULATED: {
    ar: "تدخل كشف الراتب حين يُحسب هذا الشهر.",
    en: "It goes on the payslip when this month is calculated.",
  },
  NEXT_PAYSLIP: {
    ar: "لم تدخل كشف هذا الشهر قبل اعتماده، فتدخل الكشف التالي.",
    en: "It was not on this month's payslip when it was approved, so it goes on the next payslip.",
  },
};
/** These stay until somebody does something; the others settle themselves. */
export const needsSomebody = (reason: NoPayslipReason): boolean =>
  reason !== "NOT_CALCULATED" && reason !== "NEXT_PAYSLIP";

/** "2.50" as "2.5%". */
export const rateText = (rate: string): string => `${Number(rate)}%`;

export function dayText(date: string, isArabic: boolean): string {
  return formatDate(`${date}T00:00:00Z`, localeOf(isArabic), {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** The rates that pay something, in words: "Subscriptions 5%". */
export function rateWords(
  rates: RatesView,
  isArabic: boolean,
): { key: string; text: string }[] {
  const parts: [CommissionKind, string | null][] = [
    ["SUBSCRIPTION", rates.subscriptions],
    ["RENEWAL", rates.renewals],
    ["SHOP", rates.shop],
    ["SERVICE", rates.services],
  ];
  const words = parts.flatMap(([kind, rate]) =>
    rate !== null && Number(rate) > 0
      ? [{ key: kind, text: `${say(KINDS[kind], isArabic)} ${rateText(rate)}` }]
      : [],
  );
  if (rates.sessionAmount !== null && Number(rates.sessionAmount) > 0)
    words.push({
      key: "SESSION",
      text: isArabic
        ? `كل جلسة ${money(rates.sessionAmount, rates.currency, true)}`
        : `Each session ${money(rates.sessionAmount, rates.currency, false)}`,
    });
  return words;
}

// ---------- Writing a rate ----------

const EASTERN = "٠١٢٣٤٥٦٧٨٩";
const plainNumber = (text: string): string =>
  text
    .replace(/[٠-٩]/g, (digit) => String(EASTERN.indexOf(digit)))
    .replace(/٫/g, ".")
    .replace(/[,٬%٪\s]/g, "");

/** What was typed as the server wants it: null when empty, undefined when it is not a number from 0 to 100. */
export function readPercent(text: string): string | null | undefined {
  const plain = plainNumber(text);
  if (plain === "") return null;
  return /^\d{1,3}(\.\d{1,2})?$/.test(plain) && Number(plain) <= 100
    ? plain.replace(/^0+(?=\d)/, "")
    : undefined;
}

/** The same for the amount of a session. */
export function readSessionAmount(text: string): string | null | undefined {
  const plain = plainNumber(text);
  if (plain === "") return null;
  return /^\d{1,10}(\.\d{1,2})?$/.test(plain) ? plain : undefined;
}

// ---------- The file ----------

export function commissionsCsv(data: Commissions, isArabic: boolean): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return csvText(
    [
      p("الشهر", "Month"),
      p("الفرع", "Branch"),
      p("الموظف", "Staff member"),
      p("العملة", "Currency"),
      p("العمولة", "Commission"),
      ...KIND_KEYS.map((kind) => say(KINDS[kind], isArabic)),
      ...STATE_KEYS.map((state) => say(STATES[state], isArabic)),
    ],
    data.people.flatMap((person) =>
      person.totals.map((one) => [
        data.month,
        branchWords(data.branchName, isArabic),
        person.user.name ?? p("بلا اسم", "No name"),
        one.currency,
        one.total,
        ...KIND_KEYS.map((kind) => one.kinds[kind]),
        ...STATE_KEYS.map((state) => one.states[state]),
      ]),
    ),
  );
}

// ---------- Refusals ----------

const REFUSALS: [start: string, ar: string][] = [
  ["The month is over", "انتهى هذا الشهر، فلا تتغير نسبه."],
  ["Rates can be written at most", "تُكتب النسب لسنة قادمة على الأكثر."],
  ["Nobody sets their own commission", "لا يكتب أحد عمولته بنفسه."],
  [
    "Rates can only be given to somebody",
    "هذا الموظف لا يبيع ولا يدرب في هذا الفرع الآن.",
  ],
  ["You can see your own commissions only", "تظهر لك عمولتك فقط."],
  ["You cannot open the commissions", "العمولات ليست في صلاحياتك."],
];

export function commissionError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}
