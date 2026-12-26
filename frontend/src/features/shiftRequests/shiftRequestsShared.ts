import { ApiError } from "../../api/client";
import { formatDate, formatTime } from "../../shared/formatters";
import type { ScreenLayout } from "../../shared/screenLayout/screenLayouts";
import {
  fieldRequired,
  isShown,
} from "../../shared/screenLayout/screenLayouts";
import type { StatusBadgeProps } from "../../shared/ui/Controls";
import type { PermitKind, PermitMark, PlannedShift } from "../hr/hrShared";

// SHIFT-SWAP-01: the shapes of the /hr/shift-requests, /hr/shift-swaps and /hr/time-permits routes, with the words the
// screens share. Shapes follow docs/openapi.json.

export type SwapKind = "SWAP" | "COVER";
export type SwapStatus =
  | "WAITING_COLLEAGUE"
  | "WAITING_MANAGER"
  | "APPROVED"
  | "DECLINED"
  | "REJECTED"
  | "CANCELLED";
export type PermitStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type Obstacle = "NOT_PLACED" | "ON_LEAVE" | "BUSY";

export type RequestPerson = {
  employeeProfileId: string;
  fullName: string;
  userId: string | null;
};
export type RequestShift = {
  name: string;
  workDate: string;
  startsAt: string;
  endsAt: string;
};
export type Swap = {
  id: string;
  branchId: string;
  branchName: string;
  timeZone: string;
  kind: SwapKind;
  status: SwapStatus;
  problem: "EXPIRED" | "CHANGED" | null;
  requester: RequestPerson;
  colleague: RequestPerson;
  shift: RequestShift;
  colleagueShift: RequestShift | null;
  reason: string | null;
  answeredAt: string | null;
  answerNote: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  cancelledAt: string | null;
  createdAt: string;
  can: {
    accept: boolean;
    decline: boolean;
    approve: boolean;
    reject: boolean;
    cancel: boolean;
  };
};
export type Permit = {
  id: string;
  branchId: string;
  branchName: string;
  timeZone: string;
  kind: PermitKind;
  status: PermitStatus;
  employee: RequestPerson;
  shift: RequestShift;
  fromAt: string;
  toAt: string;
  minutes: number;
  reason: string | null;
  requestedByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  cancelledByName: string | null;
  cancelledAt: string | null;
  createdAt: string;
  can: { approve: boolean; reject: boolean; cancel: boolean };
};
export type MyShift = PlannedShift & {
  onLeave: boolean;
  openSwapId: string | null;
  permits: (PermitMark & { status: "PENDING" | "APPROVED" })[];
};
export type MyShiftBranch = {
  id: string;
  name: string;
  timeZone: string;
  permitMaxMinutes: number | null;
  permitsPerMonth: number | null;
  permitsThisMonth: number;
  swapNoticeHours: number;
};
export type MyShiftRequests = {
  employeeProfileId: string;
  fullName: string;
  branches: MyShiftBranch[];
  shifts: MyShift[];
  asked: Swap[];
  swaps: Swap[];
  permits: Permit[];
};
export type SwapColleague = {
  employeeProfileId: string;
  fullName: string;
  title: string | null;
  obstacle: Obstacle | null;
  shifts: PlannedShift[];
};
export type SwapColleagues = { shiftId: string; colleagues: SwapColleague[] };
export type BranchShiftRequests = {
  branchId: string;
  approvesSwaps: boolean;
  approvesPermits: boolean;
  swaps: Swap[];
  permits: Permit[];
};

// ---------- Words ----------

type Words = { ar: string; en: string };
type Tone = NonNullable<StatusBadgeProps["tone"]>;
export const say = (words: Words, isArabic: boolean): string =>
  isArabic ? words.ar : words.en;

export const SWAP_KINDS: Record<SwapKind, Words> = {
  SWAP: { ar: "تبديل وردية", en: "Shift swap" },
  COVER: { ar: "تغطية وردية", en: "Shift cover" },
};
export const PERMIT_KINDS: Record<PermitKind, Words> = {
  LATE: { ar: "إذن تأخير", en: "Late arrival" },
  EARLY: { ar: "إذن خروج مبكر", en: "Early leave" },
  OUT: { ar: "إذن خروج مؤقت", en: "Going out" },
};
/** The page's switches, one for each kind of permit. */
export const PERMIT_BUTTONS: Record<PermitKind, string> = {
  LATE: "permitLate",
  EARLY: "permitEarly",
  OUT: "permitOut",
};
export const SWAP_STATUSES: Record<SwapStatus, Words & { tone: Tone }> = {
  WAITING_COLLEAGUE: {
    ar: "ينتظر رد الزميل",
    en: "Waiting for the colleague",
    tone: "warning",
  },
  WAITING_MANAGER: {
    ar: "ينتظر موافقة المدير",
    en: "Waiting for a manager",
    tone: "info",
  },
  APPROVED: { ar: "تمت الموافقة", en: "Approved", tone: "success" },
  DECLINED: { ar: "اعتذر الزميل", en: "Colleague declined", tone: "neutral" },
  REJECTED: { ar: "مرفوض", en: "Refused", tone: "danger" },
  CANCELLED: { ar: "سُحب", en: "Withdrawn", tone: "neutral" },
};
export const PERMIT_STATUSES: Record<PermitStatus, Words & { tone: Tone }> = {
  PENDING: { ar: "ينتظر القرار", en: "Waiting", tone: "warning" },
  APPROVED: { ar: "تمت الموافقة", en: "Approved", tone: "success" },
  REJECTED: { ar: "مرفوض", en: "Refused", tone: "danger" },
  CANCELLED: { ar: "ملغى", en: "Cancelled", tone: "neutral" },
};
const PROBLEMS: Record<NonNullable<Swap["problem"]>, Words> = {
  EXPIRED: { ar: "انتهى وقته", en: "Ran out" },
  CHANGED: { ar: "تغيّر الجدول", en: "The plan changed" },
};
export const OBSTACLES: Record<Obstacle, Words> = {
  NOT_PLACED: { ar: "لا يعمل هنا ذلك اليوم", en: "not working here that day" },
  ON_LEAVE: { ar: "في إجازة", en: "on leave" },
  BUSY: { ar: "لديه وردية في الوقت نفسه", en: "has a shift at that time" },
};

/** An open swap that can no longer go on says why in place of its status. */
export function swapState(swap: Pick<Swap, "status" | "problem">): Words & {
  tone: Tone;
  symbol: string;
} {
  return swap.problem
    ? { ...PROBLEMS[swap.problem], tone: "neutral", symbol: "EXPIRED" }
    : { ...SWAP_STATUSES[swap.status], symbol: swap.status };
}

export const localeOf = (isArabic: boolean): string =>
  isArabic ? "ar-EG" : "en-GB";

/** "الأحد، 27 ديسمبر" */
export const dayText = (day: string, isArabic: boolean): string =>
  formatDate(`${day}T00:00:00Z`, localeOf(isArabic), {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });

/** The two times stay on one line: a long line breaks before them, not between them. */
export function timesText(
  from: string,
  to: string,
  timeZone: string | undefined,
  isArabic: boolean,
): string {
  const time = (at: string) => formatTime(at, localeOf(isArabic), timeZone);
  return isArabic
    ? `من\u00a0${time(from)}\u00a0إلى\u00a0${time(to)}`
    : `${time(from)}\u00a0to\u00a0${time(to)}`;
}

/** A shift in a list to choose from, short enough for a phone: "الأحد، 27 ديسمبر: المساء، 02:00 م" */
export const shiftChoice = (
  shift: RequestShift,
  timeZone: string,
  isArabic: boolean,
): string =>
  `${dayText(shift.workDate, isArabic)}: ${shift.name}${isArabic ? "، " : ", "}${formatTime(shift.startsAt, localeOf(isArabic), timeZone)}`;

/** "26 ديسمبر": the day something was asked, on the club's clock. */
export const shortDate = (
  at: string,
  timeZone: string,
  isArabic: boolean,
): string =>
  formatDate(at, localeOf(isArabic), {
    day: "numeric",
    month: "long",
    timeZone,
  }).replace(/ /g, "\u00a0");

/** "الصباحية، الأحد 27 ديسمبر، من 8:00 ص إلى 4:00 م" */
export const shiftText = (
  shift: RequestShift,
  timeZone: string,
  isArabic: boolean,
): string =>
  [
    shift.name,
    dayText(shift.workDate, isArabic),
    timesText(shift.startsAt, shift.endsAt, timeZone, isArabic),
  ].join(isArabic ? "، " : ", ");

/** What a permit allows, in one line: when the person arrives, leaves, or is out. */
export function permitText(
  permit: { kind: PermitKind; fromAt: string; toAt: string },
  timeZone: string | undefined,
  isArabic: boolean,
): string {
  const time = (at: string) => formatTime(at, localeOf(isArabic), timeZone);
  if (permit.kind === "LATE")
    return isArabic
      ? `الحضور الساعة ${time(permit.toAt)}`
      : `Arrives at ${time(permit.toAt)}`;
  if (permit.kind === "EARLY")
    return isArabic
      ? `الخروج الساعة ${time(permit.fromAt)}`
      : `Leaves at ${time(permit.fromAt)}`;
  return isArabic
    ? `الخروج ${timesText(permit.fromAt, permit.toAt, timeZone, true)}`
    : `Out ${timesText(permit.fromAt, permit.toAt, timeZone, false)}`;
}

// ---------- Times of a shift ----------

/** The clock of the club at an instant, as a time field writes it: "08:30". */
export function clockAt(at: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(new Date(at));
}

const minuteOf = (clock: string): number => {
  const [hours, minutes] = clock.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
};

/** The instant inside a shift when the club's clock shows this time, also after midnight; null outside the shift. */
export function instantIn(
  shift: { startsAt: string; endsAt: string },
  clock: string,
  timeZone: string,
): string | null {
  if (!/^\d{2}:\d{2}$/.test(clock)) return null;
  const after =
    (minuteOf(clock) - minuteOf(clockAt(shift.startsAt, timeZone)) + 1440) %
    1440;
  const at = Date.parse(shift.startsAt) + after * 60_000;
  return at > Date.parse(shift.endsAt) ? null : new Date(at).toISOString();
}

/** The body of a permit, or what is wrong with the times. */
export function permitTimes(
  kind: PermitKind,
  shift: { startsAt: string; endsAt: string },
  clocks: { from: string; to: string },
  timeZone: string,
):
  | { fromAt?: string; toAt?: string; minutes: number }
  | { problem: "MISSING" | "OUTSIDE" } {
  const needs = {
    from: kind !== "LATE",
    to: kind !== "EARLY",
  };
  if ((needs.from && !clocks.from) || (needs.to && !clocks.to))
    return { problem: "MISSING" };
  const from = needs.from
    ? instantIn(shift, clocks.from, timeZone)
    : shift.startsAt;
  const to = needs.to ? instantIn(shift, clocks.to, timeZone) : shift.endsAt;
  if (!from || !to) return { problem: "OUTSIDE" };
  const [start, end] = [Date.parse(shift.startsAt), Date.parse(shift.endsAt)];
  const [first, last] = [Date.parse(from), Date.parse(to)];
  if (
    first >= last ||
    (needs.from && first <= start) ||
    (needs.to && last >= end)
  )
    return { problem: "OUTSIDE" };
  return {
    ...(needs.from ? { fromAt: from } : {}),
    ...(needs.to ? { toAt: to } : {}),
    minutes: Math.round((last - first) / 60_000),
  };
}

// ---------- What the page's settings allow ----------

export const permitKindsShown = (layout: ScreenLayout): PermitKind[] =>
  (["LATE", "EARLY", "OUT"] as const).filter((kind) =>
    isShown(layout, "buttons", PERMIT_BUTTONS[kind]),
  );
export const swapKindsShown = (layout: ScreenLayout): SwapKind[] =>
  (["SWAP", "COVER"] as const).filter((kind) =>
    isShown(layout, "buttons", kind === "SWAP" ? "swap" : "cover"),
  );
export const reasonMissing = (layout: ScreenLayout, reason: string): boolean =>
  fieldRequired(layout, "reason") && !reason.trim();

// ---------- Refusals ----------

// The refusals a person can meet in daily work, in Arabic. Anything else shows as the server wrote it.
const REFUSALS: [start: string, ar: string][] = [
  [
    "Your account has no employee file",
    "حسابك غير مرتبط بملف موظف. اطلب من المدير إكماله.",
  ],
  ["Shift not found", "تغيّرت هذه الوردية. حدّث الصفحة."],
  ["The colleague's shift was not found", "تغيّرت وردية الزميل. اختر غيرها."],
  ["The colleague has no account", "هذا الزميل لا يستطيع الرد من حسابه."],
  ["The two shifts are at the same time", "الورديتان في الوقت نفسه."],
  ["A shift that started", "بدأت الوردية، فلا يمكن تبديلها."],
  ["A swap is asked for at least", "مضى وقت طلب التبديل لهذه الوردية."],
  [
    "One of the shifts is in another request",
    "إحدى الورديتين في طلب آخر لم يُحسم.",
  ],
  ["The colleague is on leave", "الزميل في إجازة ذلك اليوم."],
  ["The colleague does not work", "الزميل لا يعمل في هذا الفرع ذلك اليوم."],
  ["The colleague already has", "لدى الزميل وردية أخرى في الوقت نفسه."],
  ["The requester is on leave", "صاحب الطلب في إجازة ذلك اليوم."],
  ["The requester does not work", "صاحب الطلب لا يعمل في هذا الفرع ذلك اليوم."],
  ["The requester already has", "لدى صاحب الطلب وردية أخرى في الوقت نفسه."],
  [
    "The request can no longer be decided: the shift started",
    "بدأت الوردية، فانتهى وقت هذا الطلب.",
  ],
  ["The request can no longer be decided", "تغيّر جدول الورديات بعد هذا الطلب."],
  ["The request was already", "حُسم هذا الطلب قبل قليل."],
  ["The permit was already", "حُسم هذا الإذن قبل قليل."],
  ["The colleague has not answered", "لم يرد الزميل بعد."],
  ["Nobody decides their own", "يقرر في طلبك شخص آخر."],
  ["Swap request not found", "لم يعد هذا الطلب متاحاً لك."],
  ["Permit not found", "لم يعد هذا الإذن متاحاً لك."],
  [
    "This kind of request is switched off",
    "هذا النوع من الطلبات موقوف من الإعدادات.",
  ],
  ["Write the reason", "اكتب سبب الطلب."],
  ["The permit must be inside", "اكتب وقتاً داخل الوردية وأقصر منها."],
  [
    "A permit is written at most 7 days after",
    "مضى أكثر من 7 أيام على هذه الوردية.",
  ],
  ["A permit is written at most 62 days ahead", "لا يُطلب إذن قبل موعده بأكثر من 62 يوماً."],
  ["That day is already an approved leave", "هذا اليوم إجازة معتمدة."],
  ["Another permit covers", "يوجد إذن آخر في هذا الوقت."],
  ["The person has no shift", "لم تعد للموظف وردية في هذا الوقت."],
  ["An approved permit of your own", "إذنك المعتمد يلغيه المدير."],
  ["Only an approved permit", "تغيّرت حالة هذا الإذن قبل قليل."],
];

export function requestError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  if (!isArabic) return reason.message;
  const longest = /^A permit is at most (\d+) minutes/.exec(reason.message);
  if (longest) return `أطول إذن في هذا الفرع ${longest[1]} دقيقة.`;
  const monthly = /^No permits left this month: (\d+)/.exec(reason.message);
  if (monthly) return `استُخدمت أذونات الشهر كلها، وعددها ${monthly[1]}.`;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known ? known[1] : reason.message;
}

export const REQUESTS_ROUTE = "#/hr/requests";
