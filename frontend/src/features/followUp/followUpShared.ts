import { ApiError } from "../../api/client";
import { readBrandingCache } from "../../shared/clubBranding";
import { formatDate, formatNumber, formatTime } from "../../shared/formatters";
import {
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import type { StatusBadgeProps } from "../../shared/ui/Controls";

// FOLLOW-UP-01: the shapes of the /follow-up routes, with the words that the page and the contact form share. Shapes
// follow docs/openapi.json. Nothing here sends a message: a WhatsApp link opens the staff member's own phone.

export type Channel = "CALL" | "WHATSAPP" | "VISIT" | "OTHER";
export type ContactResult =
  | "ANSWERED"
  | "INTERESTED"
  | "CALL_LATER"
  | "VISIT_BOOKED"
  | "NOT_INTERESTED"
  | "MESSAGE_SENT"
  | "NO_ANSWER"
  | "WRONG_NUMBER";
export type Situation =
  | "NEW_LEAD"
  | "NO_ANSWER"
  | "TRIAL"
  | "EXPIRING"
  | "ENDED"
  | "ABSENT"
  | "GENERAL";
type Person = { id: string; name: string };

export type Template = {
  id: string;
  situation: Situation;
  title: string;
  body: string;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
};
export type Templates = { templates: Template[]; actions: { manage: boolean } };

export type Step = {
  afterDays: number;
  channel: Channel;
  templateId: string | null;
  note: string | null;
};
export type Sequence = {
  id: string;
  branchId: string | null;
  branchName: string | null;
  name: string;
  audience: "LEAD" | "MEMBER";
  starts: "MANUAL" | "NEW_LEAD";
  steps: Step[];
  isActive: boolean;
  running: number;
  updatedAt: string;
};
export type Sequences = { sequences: Sequence[]; actions: { manage: boolean } };

export type Run = {
  id: string;
  sequence: Person;
  kind: "LEAD" | "MEMBER";
  person: Person & { memberNo: number | null };
  assignedTo: Person | null;
  status: "RUNNING" | "FINISHED" | "STOPPED";
  stopReason: "SUBSCRIBED" | "CONVERTED" | "LOST" | "STAFF" | "MERGED" | null;
  step: number;
  steps: number;
  dueAt: string | null;
  channel: Channel | null;
  note: string | null;
  templateId: string | null;
  startedAt: string;
  byItself: boolean;
  endedAt: string | null;
};
export type Runs = { runs: Run[] };

export type FollowUpSettings = {
  branchId: string;
  graceDays: number;
  goalPercent: number | null;
  actions: { manage: boolean };
};

export type ContactRow = {
  id: string;
  kind: "LEAD" | "MEMBER";
  person: Person & { memberNo: number | null };
  channel: Channel | null;
  result: ContactResult | null;
  note: string | null;
  staff: Person | null;
  at: string;
  dueAt: string | null;
};
export type ContactLogPage = {
  items: ContactRow[];
  total: number;
  page: number;
  pageSize: number;
  summary: {
    withResult: number;
    reached: number;
    results: { result: ContactResult; count: number }[];
  };
  staff: Person[];
};

export type Tally = {
  onTime: number;
  late: number;
  missed: number;
  waiting: number;
};
export type OnTimeRow = {
  staff: Person | null;
  leads: Tally;
  members: Tally;
  percent: number | null;
};
export type OnTime = {
  branchId: string;
  from: string;
  to: string;
  graceDays: number;
  goalPercent: number | null;
  total: Tally;
  percent: number | null;
  rows: OnTimeRow[];
  ownOnly: boolean;
};

type Stage = "NEW" | "CONTACTED" | "TRIAL";
export type StageFunnel = {
  branchId: string;
  from: string;
  to: string;
  total: number;
  contacted: number;
  trial: number;
  converted: number;
  convertedAfterTrial: number;
  convertedWithoutTrial: number;
  lost: number;
  lostAt: Record<Stage, number>;
  openAt: Record<Stage, number>;
  days: {
    toContact: number | null;
    toTrial: number | null;
    toMember: number | null;
  };
};

// ---------- Who opens what ----------

/** Whoever works on leads or on members' follow-ups records contacts, and uses the texts and the steps. */
export const FOLLOW_UP_WORKERS = [
  "lead.manage",
  "member.followup.manage",
] as const;
/** Any of these opens the page; the server decides what it shows. */
export const CALLS_READERS = [
  ...FOLLOW_UP_WORKERS,
  "followup.report.view",
  "followup.template.manage",
  "followup.settings.manage",
] as const;
export const CALLS_HASH = "#/calls";
export const goToCalls = (): void => {
  window.location.hash = CALLS_HASH;
};

// ---------- Words ----------

type Label = { ar: string; en: string };
export const say = (words: Label, isArabic: boolean): string =>
  isArabic ? words.ar : words.en;
export const localeOf = (isArabic: boolean) => (isArabic ? "ar-EG" : "en-GB");
export const countText = (count: number, isArabic: boolean): string =>
  formatNumber(count, localeOf(isArabic));
export const momentText = (at: string, isArabic: boolean): string =>
  `${formatDate(at, localeOf(isArabic))} · ${formatTime(at, localeOf(isArabic))}`;

export const CHANNELS: Record<Channel, Label> = {
  CALL: { ar: "اتصال", en: "Call" },
  WHATSAPP: { ar: "واتساب", en: "WhatsApp" },
  VISIT: { ar: "زيارة", en: "Visit" },
  OTHER: { ar: "أخرى", en: "Other" },
};
export const CHANNEL_KEYS = Object.keys(CHANNELS) as Channel[];

type ResultWords = Label & {
  /** Its switch in Settings. */
  part: string;
  /** The state whose drawing it takes. */
  status: string;
  tone: NonNullable<StatusBadgeProps["tone"]>;
};
export const RESULTS: Record<ContactResult, ResultWords> = {
  ANSWERED: {
    part: "answered",
    status: "CONTACTED",
    ar: "رد وتحدثنا",
    en: "Answered",
    tone: "success",
  },
  INTERESTED: {
    part: "interested",
    status: "ON_TRACK",
    ar: "مهتم",
    en: "Interested",
    tone: "success",
  },
  CALL_LATER: {
    part: "callLater",
    status: "PENDING",
    ar: "طلب التواصل لاحقاً",
    en: "Asked for later",
    tone: "info",
  },
  VISIT_BOOKED: {
    part: "visitBooked",
    status: "SCHEDULED",
    ar: "حدد موعد زيارة",
    en: "Visit arranged",
    tone: "success",
  },
  NOT_INTERESTED: {
    part: "notInterested",
    status: "DECLINED",
    ar: "غير مهتم",
    en: "Not interested",
    tone: "neutral",
  },
  MESSAGE_SENT: {
    part: "messageSent",
    status: "SHARED",
    ar: "أُرسلت رسالة",
    en: "Message sent",
    tone: "info",
  },
  NO_ANSWER: {
    part: "noAnswer",
    status: "MISSED",
    ar: "لم يرد",
    en: "No answer",
    tone: "warning",
  },
  WRONG_NUMBER: {
    part: "wrongNumber",
    status: "BLOCKED",
    ar: "رقم خاطئ",
    en: "Wrong number",
    tone: "danger",
  },
};
export const RESULT_KEYS = Object.keys(RESULTS) as ContactResult[];
/** The results that Settings leave on the form. */
export const shownResults = (layout: ScreenLayout): ContactResult[] =>
  RESULT_KEYS.filter((key) => isShown(layout, "columns", RESULTS[key].part));

export const SITUATIONS: Record<Situation, Label> = {
  NEW_LEAD: { ar: "استفسار جديد", en: "New enquiry" },
  NO_ANSWER: { ar: "لم يرد", en: "No answer" },
  TRIAL: { ar: "بعد التجربة", en: "After a trial" },
  EXPIRING: { ar: "اشتراك قارب على الانتهاء", en: "Subscription ending soon" },
  ENDED: { ar: "اشتراك انتهى", en: "Subscription ended" },
  ABSENT: { ar: "غائب عن النادي", en: "Has not come for a while" },
  GENERAL: { ar: "عام", en: "General" },
};
export const SITUATION_KEYS = Object.keys(SITUATIONS) as Situation[];

export const AUDIENCES: Record<Sequence["audience"], Label> = {
  LEAD: { ar: "العملاء المحتملون", en: "Leads" },
  MEMBER: { ar: "الأعضاء", en: "Members" },
};

/** "The same day", "After 3 days". */
export function afterText(days: number, isArabic: boolean): string {
  if (days === 0) return isArabic ? "في اليوم نفسه" : "The same day";
  const count = countText(days, isArabic);
  if (!isArabic) return days === 1 ? "After 1 day" : `After ${count} days`;
  if (days === 1) return "بعد يوم";
  if (days === 2) return "بعد يومين";
  return days <= 10 ? `بعد ${count} أيام` : `بعد ${count} يوماً`;
}

/** "within 3 days". Half days are possible, as a median has them. */
export function withinText(days: number, isArabic: boolean): string {
  if (days < 1) return isArabic ? "خلال أقل من يوم" : "within a day";
  const count = countText(days, isArabic);
  if (!isArabic) return days === 1 ? "within 1 day" : `within ${count} days`;
  if (days === 1) return "خلال يوم";
  if (days === 2) return "خلال يومين";
  if (!Number.isInteger(days)) return `خلال ${count} يوم`;
  return days <= 10 ? `خلال ${count} أيام` : `خلال ${count} يوماً`;
}

// ---------- Ready texts ----------

export const PLACEHOLDERS: { key: string; ar: string; en: string }[] = [
  { key: "first_name", ar: "الاسم الأول", en: "First name" },
  { key: "name", ar: "الاسم كاملاً", en: "Full name" },
  { key: "staff", ar: "اسمك", en: "Your name" },
  { key: "branch", ar: "الفرع", en: "Branch" },
  { key: "club", ar: "النادي", en: "Club" },
];
export type TextValues = Record<string, string>;

/** The words between braces replaced by the person's own; one that is not known stays as it is, so that it is noticed. */
export const fillText = (body: string, values: TextValues): string =>
  body.replace(/\{([^{}]*)\}/g, (whole, key: string) => values[key] ?? whole);

/** The club's name as its branding has it, or the branch's until there is one. */
export function textValues(
  person: string,
  staff: string,
  branch: string,
): TextValues {
  const club = readBrandingCache(window.localStorage).identity?.name?.trim();
  return {
    name: person,
    first_name: person.trim().split(/\s+/)[0] ?? person,
    staff,
    branch,
    club: club || branch,
  };
}

// ---------- Refusals ----------

const REFUSALS: readonly (readonly [start: string, arabic: string])[] = [
  ["Choose what came of the contact", "اختر نتيجة التواصل."],
  ["Write a note about the contact", "اكتب ملاحظة عن التواصل."],
  [
    "The text has words between braces",
    "في النص كلمة بين قوسين لا يعرفها النظام. استخدم الأزرار لإضافة الاسم والفرع.",
  ],
  ["Text not found", "هذا النص لم يعد موجوداً."],
  ["Steps not found", "هذه الخطوات لم تعد موجودة."],
  [
    "People are going through these steps",
    "يسير أشخاص في هذه الخطوات الآن، فلا يتغير لمن هي.",
  ],
  [
    "People have gone through these steps",
    "سار أشخاص في هذه الخطوات، فلا تُحذف. أوقفها بدلاً من ذلك.",
  ],
  ["Only steps for leads", "البدء التلقائي للعملاء المحتملين فقط."],
  ["A step cannot come before", "رتّب الأيام: لا تسبق خطوة ما قبلها."],
  ["A step names a text", "إحدى الخطوات تستخدم نصاً لم يعد موجوداً."],
  [
    "Other steps start by themselves",
    "توجد خطوات أخرى تبدأ تلقائياً لكل استفسار جديد هنا. أوقفها أولاً.",
  ],
  ["You do not work on", "لا تعمل على المتابعات في هذا الفرع."],
  ["These steps cannot be used here", "لا يمكن استخدام هذه الخطوات هنا."],
  [
    "This person is going through steps already",
    "يسير هذا الشخص في خطوات بالفعل. أوقفها أولاً.",
  ],
  ["These steps have ended already", "انتهت هذه الخطوات من قبل."],
  ["Lead is closed", "أُغلق هذا العميل."],
  ["The period is a year at most", "اختر فترة لا تزيد على سنة."],
];

export function followUpError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}
