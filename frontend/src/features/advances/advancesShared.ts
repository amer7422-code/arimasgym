import { ApiError } from "../../api/client";
import type { StatusBadgeProps } from "../../shared/ui/Controls";
import { money, monthText } from "../targets/targetsShared";

// ADV-01: salary advances: types, words and small checks, shared by the page, its forms, "حضوري" and the settings. Shapes
// follow docs/openapi.json.

export type AdvanceStatus =
  "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" | "PAID" | "RETURNED";
export type AdvanceMethod = "CASH" | "BANK_TRANSFER" | "MOBILE_WALLET";
export type AdvanceProblem = "OFF" | "DAYS" | "NO_SALARY" | "TIMES" | "FULL";

type Person = { id: string; name: string | null };

export type Advance = {
  id: string;
  branchId: string;
  branchName: string;
  employee: { id: string; name: string };
  month: string;
  amount: string;
  currency: string;
  reason: string | null;
  status: AdvanceStatus;
  expired: boolean;
  requestedBy: Person;
  requestedAt: string;
  decidedBy: Person | null;
  decidedAt: string | null;
  decisionNote: string | null;
  method: AdvanceMethod | null;
  reference: string | null;
  paidBy: Person | null;
  paidAt: string | null;
  returnMethod: AdvanceMethod | null;
  returnReason: string | null;
  returnedBy: Person | null;
  returnedAt: string | null;
  payslip: { month: string; approved: boolean } | null;
  actions: {
    approve: boolean;
    reject: boolean;
    withdraw: boolean;
    pay: boolean;
    return: boolean;
  };
};

export type AdvanceSettings = {
  branchId: string;
  currency: string;
  enabled: boolean;
  maxPercent: string;
  maxPerMonth: number;
  fromDay: number;
  untilDay: number;
  staffMayAsk: boolean;
  reasonRequired: boolean;
  referenceRequired: boolean;
};

export type AdvanceOptions = AdvanceSettings & {
  today: string;
  drawerOpen: boolean;
  approves: boolean;
};

type CountAndAmount = { count: number; amount: string };

export type AdvancePage = {
  items: Advance[];
  total: number;
  page: number;
  pageSize: number;
  currency: string;
  waiting: CountAndAmount;
  toPay: CountAndAmount;
  paid: CountAndAmount;
  owed: CountAndAmount;
};

export type AdvancePerson = {
  employeeProfileId: string;
  name: string;
  available: string | null;
  problem: AdvanceProblem | null;
};

export type MyAdvancesData = {
  branch: { id: string; name: string; currency: string } | null;
  month: string;
  enabled: boolean;
  staffMayAsk: boolean;
  reasonRequired: boolean;
  maxPercent: string;
  maxPerMonth: number;
  fromDay: number;
  untilDay: number;
  limit: string;
  available: string;
  problem: AdvanceProblem | null;
  items: Advance[];
};

export const ADVANCES_HASH = "#/advances";

export const ADVANCE_METHODS: AdvanceMethod[] = [
  "CASH",
  "BANK_TRANSFER",
  "MOBILE_WALLET",
];
export const ADVANCE_STATUSES: AdvanceStatus[] = [
  "PENDING",
  "APPROVED",
  "PAID",
  "REJECTED",
  "CANCELLED",
  "RETURNED",
];

// ---------- Words ----------

export const STATUS_WORDS: Record<
  AdvanceStatus,
  {
    ar: string;
    en: string;
    tone: NonNullable<StatusBadgeProps["tone"]>;
    /** The drawing of a state the kit knows already. */
    symbol: string;
  }
> = {
  PENDING: {
    ar: "بانتظار الموافقة",
    en: "Waiting for approval",
    tone: "warning",
    symbol: "PENDING",
  },
  APPROVED: {
    ar: "بانتظار الصرف",
    en: "Waiting to be paid",
    tone: "info",
    symbol: "APPROVED",
  },
  PAID: { ar: "صُرفت", en: "Paid", tone: "success", symbol: "PAID" },
  REJECTED: {
    ar: "مرفوضة",
    en: "Rejected",
    tone: "danger",
    symbol: "REJECTED",
  },
  CANCELLED: {
    ar: "مسحوبة",
    en: "Withdrawn",
    tone: "neutral",
    symbol: "CANCELLED",
  },
  RETURNED: {
    ar: "أعادها الموظف",
    en: "Given back",
    tone: "neutral",
    symbol: "REVERSED",
  },
};

/** What a paid advance waits for, or where it was taken from. Null for one with nothing to take. */
export function payslipText(
  advance: Pick<Advance, "status" | "month" | "payslip">,
  isArabic: boolean,
): string | null {
  if (advance.status !== "PAID") return null;
  if (!advance.payslip)
    return isArabic
      ? `تُخصم من راتب ${monthText(advance.month, true)}`
      : `To be taken from the salary of ${monthText(advance.month, false)}`;
  const month = monthText(advance.payslip.month, isArabic);
  if (advance.payslip.approved)
    return isArabic
      ? `خُصمت من راتب ${month}`
      : `Taken from the salary of ${month}`;
  return isArabic
    ? `في كشف راتب ${month} ولم يُعتمد بعد`
    : `On the payslip of ${month}, which is not approved yet`;
}

/** Why one cannot be taken now, for the person it is for. */
export function problemText(
  problem: AdvanceProblem,
  rules: Pick<
    AdvanceSettings,
    "fromDay" | "untilDay" | "maxPerMonth" | "maxPercent"
  >,
  isArabic: boolean,
): string {
  const words: Record<AdvanceProblem, [string, string]> = {
    OFF: [
      "السلف متوقفة في هذا الفرع الآن.",
      "Salary advances are off at this branch.",
    ],
    DAYS: [
      `تُطلب السلف من يوم ${rules.fromDay} إلى يوم ${rules.untilDay} من الشهر.`,
      `Advances are taken from day ${rules.fromDay} to day ${rules.untilDay} of the month.`,
    ],
    NO_SALARY: [
      "تحتاج السلفة إلى راتب شهري معتمد بعملة الفرع في ملف الموظف.",
      "An advance needs an approved monthly salary in the branch's currency.",
    ],
    TIMES: [
      `وصلت إلى العدد المسموح هذا الشهر: ${rules.maxPerMonth}.`,
      `The number allowed this month is reached: ${rules.maxPerMonth}.`,
    ],
    FULL: [
      `استُخدم حد هذا الشهر كله، وهو ${rules.maxPercent}% من الراتب.`,
      `This month's whole limit is used: ${rules.maxPercent}% of the salary.`,
    ],
  };
  return words[problem][isArabic ? 0 : 1];
}

/** The question before a step, naming whose advance and how much. */
export const advanceName = (advance: Advance, isArabic: boolean): string =>
  isArabic
    ? `سلفة ${advance.employee.name} بمبلغ ${money(advance.amount, advance.currency, true)}`
    : `${advance.employee.name}'s advance of ${money(advance.amount, advance.currency, false)}`;

// The refusals a person can meet in daily work, in Arabic. Anything else shows as the server wrote it.
const REFUSALS: [start: string, ar: string][] = [
  [
    "Cash moves through the open cash drawer",
    "النقد يخرج من درج الفرع المفتوح ويعود إليه. افتح الصندوق أولاً.",
  ],
  [
    "Salary advances are switched off",
    "السلف متوقفة في هذا الفرع من الإعدادات.",
  ],
  [
    "Advances are not taken on this day",
    "لا تُؤخذ السلف في هذا اليوم من الشهر حسب الإعدادات.",
  ],
  [
    "An advance needs an approved monthly salary",
    "تحتاج السلفة إلى راتب شهري معتمد بعملة الفرع في ملف الموظف.",
  ],
  ["No more advances this month", "وصل الموظف إلى العدد المسموح هذا الشهر."],
  ["The month's limit for advances", "استُخدم حد السلف لهذا الشهر كله."],
  [
    "This is more than what is left",
    "المبلغ أكبر من المتبقي من حد السلف لهذا الشهر.",
  ],
  ["Write a reason", "اكتب سبب السلفة."],
  ["Employees do not ask", "تسجّل الإدارة السلف في هذا الفرع."],
  [
    "This advance was already taken from the salary",
    "خُصمت هذه السلفة من الراتب.",
  ],
  [
    "This advance is on a payslip",
    "هذه السلفة في كشف راتب لم يُعتمد. أجّل سطرها من صفحة الرواتب أولاً.",
  ],
  ["This advance was already", "تغيّرت حالة هذه السلفة قبل قليل. حدّثتُ القائمة."],
  [
    "The month of this advance is over",
    "انتهى شهر هذه السلفة. سجّل طلباً جديداً.",
  ],
  [
    "The payroll of this month is already reviewed",
    "رُوجعت رواتب هذا الشهر، فلا يمكن خصم سلفة جديدة منها.",
  ],
  ["Nobody approves their own", "لا أحد يوافق على سلفته."],
  ["Nobody decides their own", "لا أحد يقرر في سلفته."],
  ["Nobody pays an advance to themselves", "لا أحد يصرف سلفة لنفسه."],
  ["Nobody takes back their own", "يسجّل إعادة السلفة شخص آخر."],
  [
    "A bank transfer or wallet payment needs",
    "اكتب رقم مرجع التحويل أو المحفظة.",
  ],
];

export function advanceError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}
