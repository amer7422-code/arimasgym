import { ApiError } from "../../api/client";
import { formatDate, formatNumber } from "../../shared/formatters";
import type { StatusBadgeProps } from "../../shared/ui/Controls";
import { csvText } from "../hr/staffScreensShared";

// CARE-01: the shapes of the /feedback routes and /members/:id/feedback, with the words the complaints and suggestions
// screens share. Shapes follow docs/openapi.json.

export type Kind = "COMPLAINT" | "SUGGESTION";
export type Category =
  | "CLEANLINESS"
  | "EQUIPMENT"
  | "CROWDING"
  | "TRAINING"
  | "STAFF"
  | "SUBSCRIPTION"
  | "PAYMENT"
  | "SERVICES"
  | "OTHER";
export type Priority = "NORMAL" | "URGENT";
export type Status = "NEW" | "IN_PROGRESS" | "RESOLVED" | "DECLINED";
export type Person = { id: string; name: string | null };
export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};

export type FeedbackRow = {
  id: string;
  feedbackNo: number;
  branchId: string;
  branchName: string;
  kind: Kind;
  source: "STAFF" | "MEMBER_APP";
  category: Category;
  priority: Priority;
  status: Status;
  details: string;
  member: { id: string; memberNo: number; fullName: string } | null;
  contactName: string | null;
  aboutStaff: Person | null;
  assignedTo: Person | null;
  dueOn: string | null;
  overdue: boolean;
  rating: number | null;
  createdBy: Person | null;
  createdAt: string;
  closedAt: string | null;
};
export type FeedbackEvent = {
  id: string;
  type: "CREATED" | "EDITED" | "NOTE" | "STATUS" | "ASSIGNED" | "RATED";
  body: string | null;
  status: Status | null;
  person: Person | null;
  rating: number | null;
  author: Person | null;
  createdAt: string;
};
export type Feedback = FeedbackRow & {
  contactPhone: string | null;
  resolution: string | null;
  closedBy: Person | null;
  ratingNote: string | null;
  ratedAt: string | null;
  can: {
    manage: boolean;
    work: boolean;
    reopen: boolean;
    note: boolean;
    rate: boolean;
  };
  events: FeedbackEvent[];
};
export type StaffChoice = { id: string; name: string; canHandle: boolean };
export type FeedbackFigures = {
  from: string;
  to: string;
  total: number;
  unread: number;
  open: number;
  overdue: number;
  complaints: number;
  suggestions: number;
  ratings: number;
  averageRating: number | null;
  visitRatings: number;
  averageVisitRating: number | null;
  averageDaysToClose: number | null;
  categories: {
    category: Category;
    complaints: number;
    suggestions: number;
    open: number;
  }[];
  handlers: (Person & { open: number; closed: number })[];
};
export type MemberFeedback = {
  memberId: string;
  canCreate: boolean;
  items: FeedbackRow[];
};

/** Any of these opens the page; what each case shows is decided by the server. */
export const FEEDBACK_READERS = [
  "feedback.create",
  "feedback.read",
  "feedback.manage",
] as const;

// ---------- Words ----------

type Label = { ar: string; en: string };
type Words = Label & { tone: StatusBadgeProps["tone"] };

export const KINDS: Record<Kind, Words> = {
  COMPLAINT: { ar: "شكوى", en: "Complaint", tone: "danger" },
  SUGGESTION: { ar: "مقترح", en: "Suggestion", tone: "info" },
};
export const KIND_KEYS = Object.keys(KINDS) as Kind[];

export const CATEGORIES: Record<Category, Label> = {
  CLEANLINESS: { ar: "النظافة", en: "Cleanliness" },
  EQUIPMENT: { ar: "الأجهزة والمعدات", en: "Equipment" },
  CROWDING: { ar: "الازدحام", en: "Crowding" },
  TRAINING: { ar: "التدريب والمدربون", en: "Training and trainers" },
  STAFF: { ar: "تعامل الموظفين", en: "Staff conduct" },
  SUBSCRIPTION: { ar: "الاشتراك والباقة", en: "Subscription and package" },
  PAYMENT: { ar: "الدفع والفواتير", en: "Payment and invoices" },
  SERVICES: { ar: "الخدمات والحجوزات", en: "Services and bookings" },
  OTHER: { ar: "أخرى", en: "Other" },
};
export const CATEGORY_KEYS = Object.keys(CATEGORIES) as Category[];
/** The categories where Settings can ask for the staff member it is about. */
export const ABOUT_PEOPLE: readonly Category[] = ["TRAINING", "STAFF"];

export const STATUSES: Record<Status, Words> = {
  NEW: { ar: "جديدة", en: "New", tone: "info" },
  IN_PROGRESS: { ar: "قيد المتابعة", en: "In progress", tone: "warning" },
  RESOLVED: { ar: "حُلّت", en: "Resolved", tone: "success" },
  DECLINED: { ar: "اعتُذر عنها", en: "Declined", tone: "neutral" },
};

export const say = (words: Label, isArabic: boolean): string =>
  isArabic ? words.ar : words.en;

export const isClosed = (status: Status): boolean =>
  status === "RESOLVED" || status === "DECLINED";

/** Who it came from: the member, the visitor or nobody named. */
export function fromWhom(
  row: Pick<FeedbackRow, "member" | "contactName">,
  isArabic: boolean,
): string {
  return (
    row.member?.fullName ??
    row.contactName ??
    (isArabic ? "بلا اسم" : "Not named")
  );
}

const localeOf = (isArabic: boolean) => (isArabic ? "ar-EG" : "en-GB");
export const numberText = (
  value: number,
  isArabic: boolean,
  options?: Intl.NumberFormatOptions,
): string => formatNumber(value, localeOf(isArabic), options);

/** A calendar day, the same in every time zone. */
export function dayText(day: string | null, isArabic: boolean): string {
  if (!day) return "—";
  return formatDate(`${day}T00:00:00Z`, localeOf(isArabic), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function momentText(at: string, isArabic: boolean): string {
  return formatDate(at, localeOf(isArabic), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const CHANGED: Record<string, Label> = {
  kind: { ar: "النوع", en: "kind" },
  category: { ar: "التصنيف", en: "category" },
  priority: { ar: "الأولوية", en: "priority" },
  aboutUserId: { ar: "الموظف المعني", en: "staff member concerned" },
  dueOn: { ar: "موعد الرد", en: "day to answer by" },
};

/** One line of the timeline, without who did it and when. */
export function eventText(event: FeedbackEvent, isArabic: boolean): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  switch (event.type) {
    case "CREATED":
      return p("سُجّلت", "Recorded");
    case "NOTE":
      return p("تعليق", "Note");
    case "EDITED": {
      const names = (event.body ?? "")
        .split(",")
        .flatMap((key) => {
          const label = CHANGED[key];
          return label ? [say(label, isArabic)] : [];
        })
        .join(isArabic ? "، " : ", ");
      return p(`تعديل: ${names}`, `Changed: ${names}`);
    }
    case "ASSIGNED":
      return event.person
        ? p(
            `أُسندت إلى ${event.person.name ?? "موظف"}`,
            `Given to ${event.person.name ?? "a staff member"}`,
          )
        : p("سُحبت من المسؤول", "Taken back");
    case "RATED":
      return p(
        `تقييم الرد: ${numberText(event.rating ?? 0, isArabic)} من ${numberText(5, isArabic)}`,
        `The answer was rated ${event.rating ?? 0} of 5`,
      );
    case "STATUS":
      return event.status ? say(STATUSES[event.status], isArabic) : "";
  }
}

export function feedbackCsv(
  rows: readonly FeedbackRow[],
  isArabic: boolean,
): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return csvText(
    [
      p("الرقم", "Number"),
      p("التاريخ", "Date"),
      p("النوع", "Kind"),
      p("التصنيف", "Category"),
      p("الأولوية", "Priority"),
      p("الحالة", "Status"),
      p("من", "From"),
      p("رقم العضوية", "Member number"),
      p("التفاصيل", "Details"),
      p("المسؤول", "Handled by"),
      p("موعد الرد", "Answer by"),
      p("أُغلقت في", "Closed on"),
      p("التقييم", "Rating"),
    ],
    rows.map((row) => [
      row.feedbackNo,
      momentText(row.createdAt, false),
      say(KINDS[row.kind], isArabic),
      say(CATEGORIES[row.category], isArabic),
      row.priority === "URGENT" ? p("عاجلة", "Urgent") : p("عادية", "Normal"),
      say(STATUSES[row.status], isArabic),
      fromWhom(row, isArabic),
      row.member?.memberNo ?? "",
      row.details,
      row.assignedTo?.name ?? "",
      row.dueOn ?? "",
      row.closedAt ? momentText(row.closedAt, false) : "",
      row.rating ?? "",
    ]),
  );
}

// ---------- Refusals ----------

// The refusals a person can meet in daily work, in Arabic. Anything else shows as the server wrote it.
const REFUSALS: [start: string, ar: string][] = [
  ["Complaint or suggestion not found", "لم تعد هذه الملاحظة متاحة لك."],
  ["contactPhone must be", "اكتب الهاتف مع رمز الدولة، مثل +249912345678."],
  ["Write the visitor's phone", "اكتب هاتف الزائر."],
  ["Write the visitor's name", "اكتب اسم الزائر مع هاتفه."],
  ["Choose the staff member it is about", "اختر الموظف المعني."],
  ["Choose who handles it", "اختر المسؤول عن المتابعة."],
  ["Write the day to answer by", "اكتب موعد الرد."],
  ["The day to answer by has", "موعد الرد مضى."],
  ["A case about you", "الشكوى عنك يسجّلها موظف آخر."],
  ["The staff member a case is about", "الموظف المعني لا يتولى المتابعة."],
  ["The staff member it is about does", "الموظف المعني لا يعمل في هذا الفرع."],
  ["A case can only be given", "لا يمكن الإسناد إلى هذا الموظف في هذا الفرع."],
  ["Giving a case to another", "الإسناد إلى موظف آخر يحتاج صلاحية الإدارة."],
  ["Reopen the case", "أعد فتحها أولاً."],
  ["The case already has", "تغيّرت حالتها قبل قليل."],
  ["This case is already rated", "قُيّم الرد من قبل."],
  ["Only an answered case", "يُقيّم الرد بعد الإغلاق."],
  ["Whoever has the case", "المتابعة للمسؤول عنها، وإعادة الفتح للإدارة."],
  ["This case is not yours", "هذه الخطوة ليست في صلاحياتك."],
  ["Member not found", "لم نجد هذا العضو في فروعك."],
];

export function feedbackError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}

// ---------- From another page to this one ----------

export type FeedbackVisit =
  { open: string } | { member: { id: string; fullName: string } };
let visit: FeedbackVisit | null = null;

/** Opens the page on one case, or on a new one from a member. */
export function goToFeedback(where: FeedbackVisit): void {
  visit = where;
  window.location.hash = "#/feedback";
}

/** Taken once, so the next time the page opens it starts at the list. */
export function takeFeedbackVisit(): FeedbackVisit | null {
  const taken = visit;
  visit = null;
  return taken;
}
