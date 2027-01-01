import { ApiError } from "../../api/client";
import { formatDate, formatTime } from "../../shared/formatters";
import type { StatusBadgeProps } from "../../shared/ui/Controls";
import { durationText } from "../hr/hrShared";
import { localeOf, monthText } from "../targets/targetsShared";

// PAY-EXTRAS-01: fixed allowances and approved overtime: types, words and small checks, shared by the page, its forms,
// "حضوري", payroll and the settings. Shapes follow docs/openapi.json.

export type OvertimeState = "WAITING" | "APPROVED" | "REJECTED";
export type AllowanceState =
  "WAITING" | "UPCOMING" | "ACTIVE" | "ENDED" | "REJECTED" | "CANCELLED";

type Person = { id: string; name: string | null };

export type Overtime = {
  id: string | null;
  shiftId: string | null;
  branchId: string;
  branchName: string;
  timeZone: string;
  employee: { id: string; name: string };
  workDate: string;
  shiftName: string;
  from: string;
  to: string;
  state: OvertimeState;
  minutes: number;
  approvedMinutes: number;
  dayMinutes: number;
  nightMinutes: number;
  dayPercent: string;
  nightPercent: string;
  decidedBy: Person | null;
  decidedAt: string | null;
  note: string | null;
  changed: boolean;
  payslip: { month: string; approved: boolean } | null;
  amount: string | null;
  actions: { decide: boolean; undo: boolean };
};

export type OvertimeMonth = {
  month: string;
  currency: string;
  enabled: boolean;
  templatesWithOvertime: number;
  items: Overtime[];
  waiting: { count: number; minutes: number };
  approved: { count: number; minutes: number };
  rejected: { count: number };
  waitingBefore: number;
};

export type Allowance = {
  id: string;
  branchId: string;
  employee: { id: string; name: string };
  name: string;
  amount: string;
  currency: string;
  startsMonth: string;
  endsMonth: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  state: AllowanceState;
  requestedBy: Person;
  requestedAt: string;
  decidedBy: Person | null;
  decidedAt: string | null;
  decisionNote: string | null;
  stoppedBy: Person | null;
  stoppedAt: string | null;
  actions: {
    approve: boolean;
    reject: boolean;
    withdraw: boolean;
    stop: boolean;
  };
};

export type Allowances = {
  month: string;
  currency: string;
  enabled: boolean;
  items: Allowance[];
  waiting: number;
  monthTotal: string;
};

export type AllowancePerson = { employeeProfileId: string; name: string };

export type MyPayExtrasData = {
  month: string;
  branch: { id: string; name: string; currency: string } | null;
  overtimeEnabled: boolean;
  allowancesEnabled: boolean;
  overtime: Overtime[];
  waitingMinutes: number;
  approvedMinutes: number;
  allowances: {
    id: string;
    name: string;
    amount: string;
    currency: string;
    startsMonth: string;
    endsMonth: string | null;
  }[];
};

export type PayExtraSettings = {
  branchId: string;
  currency: string;
  overtimeEnabled: boolean;
  dayPercent: string;
  nightPercent: string;
  nightFromMinute: number;
  nightUntilMinute: number;
  minMinutes: number;
  hoursPerDay: string;
  withAllowances: boolean;
  allowancesEnabled: boolean;
  templatesWithOvertime: number;
};

export const PAY_EXTRAS_HASH = "#/hr/pay-extras";
/** The same page, opened on its allowances. */
export const ALLOWANCES_HASH = "#/hr/pay-extras/allowances";

/** Anyone holding one of these has something on the page. */
export const PAY_EXTRA_READERS = [
  "overtime.own",
  "overtime.approve",
  "allowance.record",
  "allowance.approve",
] as const;

// ---------- Words ----------

type Badge = {
  ar: string;
  en: string;
  tone: NonNullable<StatusBadgeProps["tone"]>;
  /** The drawing of a state the kit knows already. */
  symbol: string;
};

export const OVERTIME_WORDS: Record<OvertimeState, Badge> = {
  WAITING: {
    ar: "بانتظار الموافقة",
    en: "Waiting for approval",
    tone: "warning",
    symbol: "PENDING",
  },
  APPROVED: {
    ar: "تمت الموافقة",
    en: "Approved",
    tone: "success",
    symbol: "APPROVED",
  },
  REJECTED: {
    ar: "مرفوض",
    en: "Rejected",
    tone: "danger",
    symbol: "REJECTED",
  },
};

export const ALLOWANCE_WORDS: Record<AllowanceState, Badge> = {
  WAITING: {
    ar: "بانتظار الموافقة",
    en: "Waiting for approval",
    tone: "warning",
    symbol: "PENDING",
  },
  UPCOMING: {
    ar: "يبدأ لاحقاً",
    en: "Starts later",
    tone: "info",
    symbol: "UPCOMING",
  },
  ACTIVE: { ar: "سارٍ", en: "Active", tone: "success", symbol: "ACTIVE" },
  ENDED: { ar: "انتهى", en: "Ended", tone: "neutral", symbol: "EXPIRED" },
  REJECTED: {
    ar: "مرفوض",
    en: "Rejected",
    tone: "danger",
    symbol: "REJECTED",
  },
  CANCELLED: {
    ar: "أُلغي",
    en: "Cancelled",
    tone: "neutral",
    symbol: "CANCELLED",
  },
};

export const workDay = (date: string, isArabic: boolean): string =>
  formatDate(`${date}T00:00:00Z`, localeOf(isArabic), {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });

/** From the end of the shift to the clock-out, on the branch's own clock. */
export function clockText(
  one: Pick<Overtime, "from" | "to" | "timeZone">,
  isArabic: boolean,
): string {
  const at = (value: string) =>
    formatTime(value, localeOf(isArabic), one.timeZone);
  return isArabic
    ? `من ${at(one.from)} إلى ${at(one.to)}`
    : `${at(one.from)} to ${at(one.to)}`;
}

/** What the minutes of a day add to the hour, by day and by night. */
export function dayNightText(
  one: Pick<
    Overtime,
    "dayMinutes" | "nightMinutes" | "dayPercent" | "nightPercent"
  >,
  isArabic: boolean,
): string {
  const part = (
    minutes: number,
    percent: string,
    when: [ar: string, en: string],
  ) =>
    minutes === 0
      ? []
      : [
          isArabic
            ? `${when[0]} ${durationText(minutes, true)} (+${percent}%)`
            : `${when[1]} ${durationText(minutes, false)} (+${percent}%)`,
        ];
  return [
    ...part(one.dayMinutes, one.dayPercent, ["نهار", "Day"]),
    ...part(one.nightMinutes, one.nightPercent, ["ليل", "Night"]),
  ].join(" · ");
}

/** Which payslip pays an approved day. Null for one that is not approved. */
export function payslipText(
  one: Pick<Overtime, "state" | "payslip">,
  isArabic: boolean,
): string | null {
  if (one.state !== "APPROVED") return null;
  if (!one.payslip)
    return isArabic
      ? "يدخل الراتب عند حسابه"
      : "It joins the salary when that is calculated";
  const month = monthText(one.payslip.month, isArabic);
  if (one.payslip.approved)
    return isArabic ? `دخل راتب ${month}` : `Paid with the salary of ${month}`;
  return isArabic
    ? `في كشف راتب ${month} ولم يُعتمد بعد`
    : `On the payslip of ${month}, which is not approved yet`;
}

/** "From January 2027", or both ends. */
export function monthsText(
  one: { startsMonth: string; endsMonth: string | null },
  isArabic: boolean,
): string {
  const from = monthText(one.startsMonth, isArabic);
  if (one.endsMonth === null) return isArabic ? `من ${from}` : `From ${from}`;
  const to = monthText(one.endsMonth, isArabic);
  if (one.endsMonth === one.startsMonth)
    return isArabic ? `${from} فقط` : `${from} only`;
  return isArabic ? `من ${from} إلى ${to}` : `From ${from} to ${to}`;
}

// The refusals a person can meet in daily work, in Arabic. Anything else shows as the server wrote it.
const REFUSALS: [start: string, ar: string][] = [
  [
    "Overtime is switched off",
    "العمل الإضافي متوقف في هذا الفرع من الإعدادات.",
  ],
  [
    "Fixed allowances are switched off",
    "البدلات الثابتة متوقفة في هذا الفرع من الإعدادات.",
  ],
  [
    "More minutes than the attendance counted",
    "المدة أطول مما سجله الحضور. صحّح وقت الانصراف من الحضور أولاً.",
  ],
  [
    "The attendance no longer counts overtime",
    "تغيّر الحضور، ولم يعد في هذه الوردية وقت إضافي.",
  ],
  ["This overtime was already decided", "قرر شخص آخر في هذا اليوم قبل قليل."],
  ["This overtime was already paid", "دخل هذا الإضافي راتباً معتمداً."],
  [
    "The payroll that pays this overtime is reviewed",
    "رُوجع الراتب الذي يضم هذا الإضافي. أعده إلى الحساب من صفحة الرواتب أولاً.",
  ],
  ["Nobody decides their own overtime", "لا أحد يقرر في عمله الإضافي."],
  ["Nobody decides their own allowance", "لا أحد يقرر في بدله."],
  ["Nobody writes their own allowance", "لا أحد يكتب بدلاً لنفسه."],
  ["Somebody else approves", "يوافق على البدل شخص غير من كتبه."],
  ["This allowance was already decided", "قرر شخص آخر في هذا البدل قبل قليل."],
  ["This allowance is not being paid", "هذا البدل لا يُصرف الآن."],
  [
    "An allowance starts this month",
    "يبدأ البدل من هذا الشهر أو خلال 12 شهراً. أضف بدل شهر سابق إلى كشف الراتب يدوياً.",
  ],
  [
    "The last month comes after",
    "آخر شهر يأتي بعد شهر البداية أو يكون هو نفسه.",
  ],
  [
    "An allowance needs an approved monthly salary",
    "يحتاج البدل إلى راتب شهري معتمد بعملة الفرع في ملف الموظف.",
  ],
  ["An allowance stops with last month", "أقرب توقف هو نهاية الشهر السابق."],
  ["It already stops earlier", "يتوقف هذا البدل قبل ذلك أصلاً."],
  ["Only whoever wrote an allowance", "يسحب البدل من كتبه فقط."],
  ["amount must be", "اكتب مبلغاً أكبر من صفر."],
];

export function payExtraError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}
