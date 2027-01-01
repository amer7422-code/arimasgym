import { formatNumber } from "../../shared/formatters";
import type { StatusBadgeProps } from "../../shared/ui/Controls";
import type { ProgressRingProps } from "../../shared/ui/Shapes";
import { csvText } from "../hr/staffScreensShared";
import { localeOf, say } from "../targets/targetsShared";

// REVIEWS-01: the shapes of the /hr/reviews routes, with the words the review screens share. Shapes follow
// docs/openapi.json. Who sees what is decided on the server; the browser shows what it is given.

export type ReviewState = "NONE" | "DRAFT" | "SHARED" | "READ";
export type ReviewCriterion = {
  id: string;
  nameAr: string;
  nameEn: string | null;
  help: string | null;
};
export type ReviewScore = {
  criterionId: string;
  nameAr: string;
  nameEn: string | null;
  score: number;
  note: string | null;
};
type Person = { id: string; name: string | null };
export type ReviewContent = {
  id: string;
  average: number | null;
  scores: ReviewScore[];
  strengths: string | null;
  improvements: string | null;
  privateNote: string | null;
  writtenBy: Person;
  updatedAt: string;
  sharedBy: Person | null;
  sharedAt: string | null;
  readAt: string | null;
  reply: string | null;
};
export type ReviewFacts = {
  through: string;
  attendance: {
    days: number;
    present: number;
    absent: number;
    onLeave: number;
    lateDays: number;
    lateMinutes: number;
    workedMinutes: number;
  } | null;
  tasks: {
    done: number;
    withDay: number;
    onTime: number;
    overdue: number;
  } | null;
  target: { percent: number; reached: boolean } | null;
  sessions: number | null;
  warnings: number | null;
};
export type ReviewDetail = {
  branchId: string;
  branchName: string;
  month: string;
  employee: {
    employeeProfileId: string;
    fullName: string;
    hasAccount: boolean;
  };
  own: boolean;
  state: ReviewState;
  review: ReviewContent | null;
  facts: ReviewFacts | null;
  previousAverage: number | null;
  criteria: ReviewCriterion[];
  can: {
    write: boolean;
    reopen: boolean;
    remove: boolean;
    acknowledge: boolean;
  };
};
export type ReviewMonthRow = {
  employee: {
    employeeProfileId: string;
    employeeNo: number;
    fullName: string;
    title: string | null;
  };
  own: boolean;
  state: ReviewState;
  average: number | null;
  previousAverage: number | null;
  sharedAt: string | null;
  readAt: string | null;
  hasReply: boolean;
};
export type ReviewMonth = {
  branchId: string;
  branchName: string;
  month: string;
  today: string;
  rows: ReviewMonthRow[];
  figures: {
    people: number;
    drafts: number;
    shared: number;
    read: number;
    average: number | null;
  };
  can: { write: boolean; criteria: boolean };
};
export type MyReview = {
  id: string;
  branchId: string;
  branchName: string;
  month: string;
  average: number | null;
  sharedAt: string;
  readAt: string | null;
};
export type MyReviews = {
  employeeProfileId: string | null;
  reviews: MyReview[];
};
export type ReviewHistory = {
  branchId: string;
  employeeProfileId: string;
  months: { month: string; state: ReviewState; average: number | null }[];
};

/** Any of these opens the page; the server decides what it shows. */
export const REVIEW_READERS = [
  "hr.reviews.own",
  "hr.reviews.read",
  "hr.reviews.write",
] as const;
export const REVIEWS_HASH = "#/hr/reviews";
export const goToReviews = (): void => {
  window.location.hash = REVIEWS_HASH;
};

// ---------- Words ----------

type Label = { ar: string; en: string };
export const TOP_SCORE = 5;
/** What each score means, from 1 up. */
export const SCORE_WORDS: readonly Label[] = [
  { ar: "ضعيف", en: "Poor" },
  { ar: "يحتاج تحسيناً", en: "Needs work" },
  { ar: "جيد", en: "Good" },
  { ar: "جيد جداً", en: "Very good" },
  { ar: "ممتاز", en: "Excellent" },
];
export const scoreWord = (score: number, isArabic: boolean): string => {
  const words = SCORE_WORDS[score - 1];
  return words ? say(words, isArabic) : "";
};

const STATES: Record<
  ReviewState,
  Label & { tone: NonNullable<StatusBadgeProps["tone"]> }
> = {
  NONE: { ar: "لم يُكتب", en: "Not written", tone: "neutral" },
  DRAFT: { ar: "مسودة", en: "Draft", tone: "warning" },
  SHARED: { ar: "بانتظار قراءته", en: "Not read yet", tone: "info" },
  READ: { ar: "قرأه الموظف", en: "Read", tone: "success" },
};
const MINE: Record<"SHARED" | "READ", Label> = {
  SHARED: { ar: "جديد", en: "New" },
  READ: { ar: "قرأته", en: "You read it" },
};
export function stateWords(state: ReviewState, own = false) {
  const words = STATES[state];
  return own && (state === "SHARED" || state === "READ")
    ? { ...words, ...MINE[state] }
    : words;
}

/** An item in the reader's language. Its English name may not be written. */
export const itemName = (
  item: { nameAr: string; nameEn: string | null },
  isArabic: boolean,
): string => (isArabic ? item.nameAr : (item.nameEn ?? item.nameAr));

/** "4.3": one decimal, always, so a column of them lines up. */
export const averageText = (average: number, isArabic: boolean): string =>
  formatNumber(average, localeOf(isArabic), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
export const outOfText = (average: number, isArabic: boolean): string =>
  isArabic
    ? `${averageText(average, true)} من ${formatNumber(TOP_SCORE, localeOf(true))}`
    : `${averageText(average, false)} of ${TOP_SCORE}`;

export function averageTone(
  average: number,
): NonNullable<ProgressRingProps["tone"]> {
  if (average < 2) return "danger";
  if (average < 3) return "warning";
  return average < 4 ? "info" : "success";
}

/** Higher or lower than the month before, in words. Null when there is nothing to compare with. */
export function changeWords(
  average: number | null,
  previous: number | null,
  isArabic: boolean,
): string | null {
  if (average === null || previous === null) return null;
  const by = Math.round((average - previous) * 10) / 10;
  if (by === 0) return isArabic ? "كالشهر السابق" : "As the month before";
  const size = averageText(Math.abs(by), isArabic);
  return by > 0
    ? isArabic
      ? `أعلى من الشهر السابق بـ ${size}`
      : `${size} above the month before`
    : isArabic
      ? `أقل من الشهر السابق بـ ${size}`
      : `${size} below the month before`;
}

// ---------- The file ----------

export function reviewsCsv(data: ReviewMonth, isArabic: boolean): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return csvText(
    [
      p("الشهر", "Month"),
      p("رقم الموظف", "Employee no."),
      p("الموظف", "Employee"),
      p("الوظيفة", "Title"),
      p("الحالة", "State"),
      p("المتوسط من 5", "Average of 5"),
      p("الشهر السابق", "Month before"),
      p("تاريخ المشاركة", "Shared on"),
      p("تاريخ القراءة", "Read on"),
    ],
    data.rows.map((row) => [
      data.month,
      row.employee.employeeNo,
      row.employee.fullName,
      row.employee.title ?? "",
      say(stateWords(row.state), isArabic),
      row.average ?? "",
      row.previousAverage ?? "",
      row.sharedAt?.slice(0, 10) ?? "",
      row.readAt?.slice(0, 10) ?? "",
    ]),
  );
}

// ---------- Refusals ----------

const REFUSALS: [start: string, ar: string][] = [
  ["Score every item", "قيّم كل البنود قبل المشاركة."],
  ["Write what they do well", "اكتب نقاط القوة قبل المشاركة."],
  ["Write what to work on", "اكتب ما يحتاج تحسيناً قبل المشاركة."],
  ["Nobody writes their own", "لا أحد يكتب تقييمه بنفسه."],
  ["This month has not started", "لم يبدأ هذا الشهر بعد."],
  ["A review can be written", "يُكتب التقييم للأشهر الـ12 السابقة على الأكثر."],
  ["The employee did not work", "لم يعمل الموظف في هذا الفرع في ذلك الشهر."],
  ["This review is shared", "تمت مشاركة هذا التقييم. أعده إلى مسودة لتغييره."],
  ["This review is a draft", "هذا التقييم مسودة بالفعل."],
  ["The employee has read", "قرأ الموظف هذا التقييم، فلا يتغير."],
  ["A shared review stays", "التقييم الذي تمت مشاركته يبقى في الملف."],
  ["You already confirmed", "أكدت قراءة هذا التقييم من قبل."],
  ["Only the employee confirms", "لا يؤكد القراءة إلا الموظف نفسه."],
  ["An item is in the list twice", "أحد البنود مكرر في القائمة."],
  ["Employee not found", "لم يعد هذا الموظف متاحاً لك."],
  ["Your reviews are not", "التقييمات ليست في صلاحياتك."],
  [
    "The review items changed",
    "تغيرت بنود التقييم. أغلق النافذة وافتحها من جديد.",
  ],
  ["Review not found", "لم يعد هذا التقييم متاحاً لك."],
  ["The team's reviews are not", "تقييمات الفريق ليست في صلاحياتك."],
  ["Writing reviews is not", "كتابة التقييمات ليست في صلاحياتك."],
];

export function reviewError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}
