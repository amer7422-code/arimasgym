import { ApiError } from "../../api/client";
import { formatNumber } from "../../shared/formatters";
import type { StatusBadgeProps } from "../../shared/ui/Controls";
import { csvText } from "../hr/staffScreensShared";
import {
  branchWords,
  localeOf,
  money,
  percentText,
  say,
  statusWords,
  type TargetStatus,
} from "../targets/targetsShared";

// TRN-TARGETS-01: the shapes of the /trainer-targets routes, with the words the trainers' target screens share. Shapes
// follow docs/openapi.json. Every figure comes from the server; the browser only draws it.

export type BonusState =
  "RUNNING" | "MISSED" | "WAITING" | "DRAFT" | "APPROVED" | "LEFT_OUT";
export type TrainerProgress = {
  status: TargetStatus;
  percent: number;
  sessionsPercent: number;
  renewalShare: number | null;
  renewalReached: boolean | null;
  remaining: number;
  expected: number;
  perDay: number | null;
};
export type TrainerTargetRow = {
  trainer: { id: string; name: string | null };
  trains: boolean;
  target: {
    id: string;
    sessions: number;
    renewalPercent: number | null;
    bonus: string | null;
    currency: string;
    note: string | null;
    updatedAt: string;
  } | null;
  done: {
    sessions: number;
    ended: number;
    renewed: number;
    renewalShare: number | null;
  };
  progress: TrainerProgress | null;
  bonus: { state: BonusState; noEmployeeFile: boolean } | null;
  previous: {
    sessions: number;
    renewalShare: number | null;
    target: number | null;
  };
};
export type RankedTrainer = {
  rank: number;
  trainer: { id: string; name: string | null };
  percent: number;
  sessions: number;
  reached: boolean;
};
export type TrainerTargets = {
  branchId: string;
  branchName: string;
  currency: string;
  month: string;
  today: string;
  daysInMonth: number;
  daysLeft: number;
  mine: TrainerTargetRow | null;
  trainers: TrainerTargetRow[];
  ranking: RankedTrainer[];
  can: {
    manage: boolean;
    copy: boolean;
    seeAll: boolean;
    seeBonuses: boolean;
  };
};
export type TrainerTargetHistory = {
  branchId: string;
  trainerId: string;
  months: {
    month: string;
    target: number | null;
    renewalPercent: number | null;
    sessions: number;
    renewalShare: number | null;
    percent: number | null;
    status: TargetStatus | null;
  }[];
};

/** Any of these opens the page; the server decides what it shows. */
export const TRAINER_TARGET_READERS = [
  "trainer.target.own",
  "trainer.target.read",
  "trainer.target.manage",
] as const;
export const TRAINER_TARGETS_HASH = "#/hr/trainer-targets";
export const goToTrainerTargets = (): void => {
  window.location.hash = TRAINER_TARGETS_HASH;
};

// ---------- Words ----------

type Label = { ar: string; en: string };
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

export const countText = (count: number, isArabic: boolean): string =>
  formatNumber(count, localeOf(isArabic));

/** "80 sessions". Arabic has its own word for one, for two and for more than ten. */
export function sessionsText(count: number, isArabic: boolean): string {
  const number = countText(count, isArabic);
  if (!isArabic) return count === 1 ? "1 session" : `${number} sessions`;
  if (count === 1) return "جلسة واحدة";
  if (count === 2) return "جلستان";
  const tail = count % 100;
  return tail >= 3 && tail <= 10 ? `${number} جلسات` : `${number} جلسة`;
}

/** What was asked for, in one line: "80 sessions · 70% renewed". */
export function goalText(
  target: { sessions: number; renewalPercent: number | null },
  isArabic: boolean,
): string {
  const parts = [sessionsText(target.sessions, isArabic)];
  if (target.renewalPercent !== null)
    parts.push(
      isArabic
        ? `تجديد ${percentText(target.renewalPercent, true)} ممن انتهت اشتراكاتهم`
        : `${percentText(target.renewalPercent, false)} of ended subscriptions renewed`,
    );
  return parts.join(" · ");
}

/** "7 of 10 renewed", or that nobody's subscription ended yet. */
export function renewalText(
  done: TrainerTargetRow["done"],
  isArabic: boolean,
): string {
  if (done.ended === 0)
    return isArabic ? "لم ينته اشتراك أحد بعد" : "No subscription ended yet";
  const [renewed, ended] = [done.renewed, done.ended].map((count) =>
    countText(count, isArabic),
  );
  return isArabic
    ? `جدّد ${renewed} من ${ended}`
    : `${renewed} of ${ended} renewed`;
}

/** One sentence that says the whole ring, for a screen reader and under the pointer. */
export function trainerSentence(
  row: TrainerTargetRow,
  isArabic: boolean,
): string | null {
  if (!row.target || !row.progress) return null;
  const done = sessionsText(row.done.sessions, isArabic);
  const target = sessionsText(row.target.sessions, isArabic);
  const percent = percentText(row.progress.percent, isArabic);
  return isArabic
    ? `تمت ${done} من هدف ${target}، والإنجاز ${percent}`
    : `${done} done of a target of ${target}, ${percent} overall`;
}

export const bonusText = (row: TrainerTargetRow, isArabic: boolean): string =>
  row.target?.bonus
    ? money(row.target.bonus, row.target.currency, isArabic)
    : "—";

// ---------- Writing a target ----------

const EASTERN = "٠١٢٣٤٥٦٧٨٩";
/** What was typed as a whole number: null when empty, undefined when it is not one from 1 to the most allowed. */
export function readWhole(
  text: string,
  most: number,
): number | null | undefined {
  const plain = text
    .replace(/[٠-٩]/g, (digit) => String(EASTERN.indexOf(digit)))
    .replace(/[,٬%٪\s]/g, "");
  if (plain === "") return null;
  if (!/^\d{1,6}$/.test(plain)) return undefined;
  const value = Number(plain);
  return value >= 1 && value <= most ? value : undefined;
}

export const MAX_SESSIONS = 2000;

// ---------- The file ----------

export function trainerTargetsCsv(
  data: TrainerTargets,
  isArabic: boolean,
): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return csvText(
    [
      p("الشهر", "Month"),
      p("الفرع", "Branch"),
      p("المدرب", "Trainer"),
      p("هدف الجلسات", "Sessions target"),
      p("جلسات تمت", "Sessions done"),
      p("هدف التجديد", "Renewal target"),
      p("اشتراكات انتهت", "Subscriptions ended"),
      p("جُدد منها", "Renewed"),
      p("الإنجاز", "Percent"),
      p("الحالة", "State"),
      ...(data.can.seeBonuses
        ? [
            p("المكافأة", "Bonus"),
            p("العملة", "Currency"),
            p("حالة المكافأة", "Bonus state"),
          ]
        : []),
      p("ملاحظة", "Note"),
    ],
    data.trainers.map((row) => [
      data.month,
      branchWords(data.branchName, isArabic),
      row.trainer.name ?? p("بلا اسم", "No name"),
      row.target?.sessions ?? "",
      row.done.sessions,
      row.target?.renewalPercent ?? "",
      row.done.ended,
      row.done.renewed,
      row.progress?.percent ?? "",
      row.progress ? say(statusWords(row.progress.status, true), isArabic) : "",
      ...(data.can.seeBonuses
        ? [
            row.target?.bonus ?? "",
            row.target?.bonus ? row.target.currency : "",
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
  ["Nobody writes their own target", "لا يكتب أحد هدفه بنفسه."],
  ["A bonus is more than zero", "المكافأة أكبر من صفر."],
  ["A target can only be given", "لم يعد هذا الموظف مدرباً في هذا الفرع."],
  ["The month before has no targets", "لا أهداف في الشهر السابق لنسخها."],
  ["You can see your own target only", "يظهر لك هدفك فقط."],
  ["You cannot open the trainers' targets", "أهداف المدربين ليست في صلاحياتك."],
];

export function trainerTargetError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}
