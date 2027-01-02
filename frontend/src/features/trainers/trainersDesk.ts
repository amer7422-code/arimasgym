import { ApiError } from "../../api/client";
import { csvText } from "../hr/staffScreensShared";

// TRN-TEAM-01: the shapes of GET /trainers/*, and each table as a file.

export type DeskMember = { id: string; memberNo: number; fullName: string };
export type TrainerLoad = {
  id: string;
  name: string;
  available: boolean;
  activeMembers: number;
  branchMembers: number;
  frozen: number;
  sessionsLeft: number;
  endingSoon: number;
};
export type LoadAnswer = {
  capacity: number;
  trainers: TrainerLoad[];
  unassigned: number;
};
export type TrainerMember = {
  subscriptionId: string;
  member: DeskMember;
  plan: string;
  status: "ACTIVE" | "FROZEN" | "CANCELLED" | "SUSPENDED";
  startDate: string;
  endDate: string;
  sessionsLeft: number | null;
  preferredTime: string | null;
  locked: boolean;
};
export type MembersAnswer = {
  rows: TrainerMember[];
  count: number;
  truncated: boolean;
};
export type SessionRow = {
  id: string;
  at: string;
  date: string;
  member: DeskMember;
  plan: string;
  source: string;
  trainerId: string | null;
  trainerName: string | null;
  recordedByName: string | null;
  reversed: boolean;
};
export type SessionsAnswer = {
  rows: SessionRow[];
  count: number;
  truncated: boolean;
};
export type CompareRow = {
  trainerId: string | null;
  trainerName: string | null;
  sessions: number;
  takenBack: number;
  members: number;
  newSubscriptions: number;
  renewals: number;
};
export type CompareAnswer = {
  /** Off: the club does not mark renewals, so they are not shown apart. */
  renewalsMarked: boolean;
  rows: CompareRow[];
};
/** What the count of sales is called: all of them, or only the new ones. */
export const soldLabel = (renewalsMarked: boolean, isArabic: boolean) =>
  renewalsMarked
    ? isArabic
      ? "اشتراكات جديدة"
      : "New subscriptions"
    : isArabic
      ? "اشتراكات بيعت"
      : "Subscriptions sold";

/** One move carries at most this many; the server refuses more. */
export const MOVE_LIMIT = 200;

type Pair = { ar: string; en: string };
export const MEMBER_STATUS: Record<
  TrainerMember["status"],
  Pair & { tone: "success" | "info" | "danger" | "warning" }
> = {
  ACTIVE: { ar: "فعّال", en: "Active", tone: "success" },
  FROZEN: { ar: "مجمّد", en: "Frozen", tone: "info" },
  CANCELLED: { ar: "ملغي", en: "Cancelled", tone: "danger" },
  SUSPENDED: { ar: "موقوف", en: "Suspended", tone: "warning" },
};
const SOURCES: Record<string, Pair> = {
  CHECK_IN: { ar: "مع تسجيل الحضور", en: "At check-in" },
  TRAINING_COMPLETED: { ar: "سُجّلت كمكتملة", en: "Recorded as completed" },
};
export const sourceText = (source: string, isArabic: boolean): string => {
  const words = SOURCES[source];
  return words ? (isArabic ? words.ar : words.en) : source;
};

export const isOverCapacity = (error: unknown): boolean =>
  error instanceof ApiError && error.message.startsWith("OVER_CAPACITY");

const contains = (words: string, ...texts: (string | number | null)[]) => {
  const wanted = words.trim().toLowerCase();
  return (
    !wanted ||
    texts.some((text) =>
      String(text ?? "")
        .toLowerCase()
        .includes(wanted),
    )
  );
};
export const findMembers = (rows: readonly TrainerMember[], words: string) =>
  rows.filter((row) =>
    contains(words, row.member.fullName, row.member.memberNo),
  );
export const findSessions = (rows: readonly SessionRow[], words: string) =>
  rows.filter((row) =>
    contains(words, row.member.fullName, row.member.memberNo, row.trainerName),
  );

export function sessionsCsv(
  rows: readonly SessionRow[],
  isArabic: boolean,
): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return csvText(
    [
      p("التاريخ", "Date"),
      p("المدرب", "Trainer"),
      p("رقم العضو", "Member no."),
      p("العضو", "Member"),
      p("الباقة", "Package"),
      p("كيف سُجّلت", "How"),
      p("سجّلها", "Recorded by"),
      p("أُلغيت", "Taken back"),
    ],
    rows.map((row) => [
      row.date,
      row.trainerName ?? "",
      row.member.memberNo,
      row.member.fullName,
      row.plan,
      sourceText(row.source, isArabic),
      row.recordedByName ?? "",
      row.reversed ? p("نعم", "Yes") : "",
    ]),
  );
}

export function compareCsv(
  rows: readonly CompareRow[],
  renewalsMarked: boolean,
  isArabic: boolean,
): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return csvText(
    [
      p("المدرب", "Trainer"),
      p("الجلسات", "Sessions"),
      p("الأعضاء", "Members"),
      p("جلسات أُلغيت", "Taken back"),
      soldLabel(renewalsMarked, isArabic),
      ...(renewalsMarked ? [p("تجديدات", "Renewals")] : []),
    ],
    rows.map((row) => [
      row.trainerName ?? "",
      row.sessions,
      row.members,
      row.takenBack,
      row.newSubscriptions,
      ...(renewalsMarked ? [row.renewals] : []),
    ]),
  );
}
