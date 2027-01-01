import { ApiError } from "../../api/client";
import { formatCurrency } from "../../shared/formatters";

// SMALL-01: members entered twice, and subscriptions that run side by side, as the server sends them
// (src/members/member-merge.*), and the words for them.

export type DuplicateReason = "IDENTITY" | "PHONE" | "EMAIL" | "NAME";

export type DuplicateMember = {
  id: string;
  memberNo: number;
  fullName: string;
  phone: string | null;
  status: "ACTIVE" | "INACTIVE" | "BLOCKED";
  birthDate: string | null;
  homeBranchId: string;
  homeBranchName: string;
  createdAt: string;
  subscriptions: number;
  lastEndDate: string | null;
};

export type DuplicatePair = {
  reasons: DuplicateReason[];
  first: DuplicateMember;
  second: DuplicateMember;
  actions: { merge: boolean; dismiss: boolean };
};

export type DuplicatesAnswer = {
  total: number;
  cut: boolean;
  pairs: DuplicatePair[];
};

export type MergeMoves = {
  subscriptions: number;
  points: number;
  bookings: number;
  followUps: number;
  fitnessPlans: number;
  feedback: number;
  tasks: number;
};

export type MergePreview = {
  keep: DuplicateMember;
  duplicate: DuplicateMember;
  moves: MergeMoves;
  stays: { payments: number; invoices: number; visits: number };
  fills: string[];
  blockers: string[];
  balances: { currency: string; amount: string }[];
};

export type MergeAnswer = {
  keptId: string;
  closedId: string;
  closedMemberNo: number;
  moves: MergeMoves;
};

export type OverlapSubscription = {
  id: string;
  planName: string;
  typeName: string | null;
  startDate: string;
  endDate: string;
  frozen: boolean;
};

export type OverlapRow = {
  memberId: string;
  memberNo: number;
  fullName: string;
  homeBranchId: string;
  homeBranchName: string;
  first: OverlapSubscription;
  second: OverlapSubscription;
  sameType: boolean;
  from: string;
  to: string;
  days: number;
};

export type OverlapsAnswer = {
  total: number;
  cut: boolean;
  overlapByType: boolean;
  rows: OverlapRow[];
};

type Words = [ar: string, en: string];
export const say = (words: Words, isArabic: boolean): string =>
  words[isArabic ? 0 : 1];
export const localeOf = (isArabic: boolean) => (isArabic ? "ar-EG" : "en-GB");

export const REASONS: Record<DuplicateReason, Words> = {
  IDENTITY: ["رقم الوثيقة نفسه", "The same document number"],
  PHONE: ["الهاتف نفسه", "The same phone"],
  EMAIL: ["البريد نفسه", "The same email"],
  NAME: ["الاسم نفسه", "The same name"],
};

export const MOVES: Record<keyof MergeMoves, Words> = {
  subscriptions: ["اشتراكات", "Subscriptions"],
  points: ["نقاط", "Points"],
  bookings: ["حجوزات", "Bookings"],
  followUps: ["متابعات", "Follow-ups"],
  fitnessPlans: ["خطط تمارين وتغذية", "Workout and meal plans"],
  feedback: ["شكاوى ومقترحات", "Complaints and suggestions"],
  tasks: ["مهام الفريق", "Team tasks"],
};

const FILLS: Record<string, Words> = {
  APP_ACCOUNT: ["حساب التطبيق", "App account"],
  PHONE: ["الهاتف", "Phone"],
  IDENTITY: ["رقم الوثيقة", "Document number"],
  EMAIL: ["البريد", "Email"],
  GENDER: ["الجنس", "Gender"],
  BIRTH_DATE: ["تاريخ الميلاد", "Birth date"],
  NOTES: ["الملاحظات", "Notes"],
  EMERGENCY_CONTACT: ["جهة اتصال الطوارئ", "Emergency contact"],
  GUARDIAN: ["ولي الأمر", "Guardian"],
  PHOTO: ["الصورة", "Photo"],
  HEALTH_PROFILE: ["الملف الصحي", "Health profile"],
};
export const fillText = (fill: string, isArabic: boolean): string =>
  FILLS[fill] ? say(FILLS[fill], isArabic) : fill;

const BLOCKERS: Record<string, Words> = {
  ALREADY_MERGED: [
    "أحد الملفين دُمج من قبل.",
    "One of the two files was already merged.",
  ],
  KEEP_NOT_ACTIVE: [
    "الملف الذي يبقى غير نشط. نشّطه أولاً أو بدّل بين الملفين.",
    "The file that stays is not active. Activate it first, or swap the two.",
  ],
  DUPLICATE_BLOCKED: [
    "الملف الآخر محظور، ولا يُرفع الحظر بالدمج.",
    "The other file is blocked, and a merge does not lift a block.",
  ],
  BALANCE_NOT_ZERO: [
    "على الملف الآخر دين أو له رصيد. سوِّ الحساب أولاً.",
    "The other file owes money or has credit. Settle the account first.",
  ],
  PENDING_REQUEST: [
    "ينتظر أحد اشتراكاتهما موافقة على تحويل أو إلغاء.",
    "A transfer or a cancel of one of their subscriptions waits for an approval.",
  ],
  SUBSCRIPTIONS_OVERLAP: [
    "لكل ملف اشتراك يعمل في الأيام نفسها. ألغِ أحدهما أولاً.",
    "Each file has a subscription running on the same days. Cancel one first.",
  ],
};
export const blockerText = (blocker: string, isArabic: boolean): string =>
  BLOCKERS[blocker]
    ? say(BLOCKERS[blocker], isArabic)
    : isArabic
      ? "لا يمكن دمج هذين الملفين الآن."
      : "These two files cannot be merged now.";

/** "owes 50.00 EGP" or "has 50.00 EGP with the club". */
export function balanceText(
  balance: { currency: string; amount: string },
  isArabic: boolean,
): string {
  const owes = !balance.amount.startsWith("-");
  const amount = formatCurrency(
    balance.amount.replace(/^-/, ""),
    balance.currency,
    localeOf(isArabic),
  );
  if (owes) return isArabic ? `عليه ${amount}` : `Owes ${amount}`;
  return isArabic ? `له ${amount}` : `Has ${amount} with the club`;
}

const REFUSALS: [string, string][] = [
  ["Choose two different members", "اختر ملفين مختلفين."],
  ["Member not found", "لم يعد أحد الملفين متاحاً."],
  ["These members cannot be merged", "تغيّر شيء في الملفين. راجعهما مرة أخرى."],
];

export function duplicateError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}

/** The pairs that hold the words: a name, a member number or a phone. */
export function filterPairs(
  pairs: readonly DuplicatePair[],
  search: string,
): DuplicatePair[] {
  const words = search.trim().toLowerCase();
  if (!words) return [...pairs];
  return pairs.filter((pair) =>
    [pair.first, pair.second].some(
      (member) =>
        member.fullName.toLowerCase().includes(words) ||
        String(member.memberNo) === words ||
        (member.phone ?? "").includes(words),
    ),
  );
}
