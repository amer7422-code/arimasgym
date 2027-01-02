import { ApiError, apiRequest } from "../../api/client";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import { csvText } from "../hr/staffScreensShared";
import { soldLabel, type DeskMember } from "./trainersDesk";

// TRN-FILE-01: the shapes of the trainer's file, schedule and report, the words of a refusal, and the one way to mark a
// planned session done.

type Pair = { ar: string; en: string };
export const say = (pair: Pair, isArabic: boolean) =>
  isArabic ? pair.ar : pair.en;

export type CertificateState = "NO_END" | "VALID" | "SOON" | "EXPIRED";
export type Certificate = {
  id: string;
  title: string;
  issuer: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  state: CertificateState;
};
export type TrainerFile = {
  branchId: string;
  trainer: { id: string; name: string; available: boolean };
  profile: {
    specialities: string[];
    bio: string | null;
    experienceSince: number | null;
    updatedAt: string | null;
  };
  certificates: Certificate[];
  load: {
    capacity: number;
    activeMembers: number;
    branchMembers: number;
    sessionsLeft: number;
  };
  knownSpecialities: string[];
  can: { manageProfile: boolean; plan: boolean };
};

export type AppointmentStatus = "PLANNED" | "DONE" | "MISSED" | "CANCELLED";
export type Appointment = {
  id: string;
  branchId: string;
  trainerId: string;
  trainerName: string;
  member: DeskMember;
  subscriptionId: string;
  plan: string;
  startsAt: string;
  endsAt: string;
  date: string;
  start: string;
  end: string;
  status: AppointmentStatus;
  note: string | null;
  reason: string | null;
  takesSession: boolean;
  sessionRecorded: boolean;
  makeUpForId: string | null;
  madeUp: boolean;
  problem:
    "TRAINER_CHANGED" | "SUBSCRIPTION_CLOSED" | "SUBSCRIPTION_FROZEN" | null;
};
export type ScheduleAnswer = {
  branchId: string;
  from: string;
  to: string;
  today: string;
  trainers: { id: string; name: string }[];
  appointments: Appointment[];
  bookings: {
    id: string;
    trainerId: string;
    service: string;
    person: string;
    date: string;
    start: string;
    end: string;
    status: string;
  }[];
  shifts: {
    trainerId: string;
    name: string;
    color: string;
    date: string;
    start: string;
    end: string;
  }[];
  away: { trainerId: string; from: string; to: string }[];
  can: { planAll: boolean; planOwn: boolean };
};
export type PlanAnswer = {
  created: Appointment[];
  skipped: { date: string; problem: string }[];
};
export type TodayAnswer = {
  date: string;
  trainers: {
    id: string;
    name: string;
    away: boolean;
    rows: {
      member: DeskMember;
      subscriptionId: string;
      plan: string;
      sessionsLeft: number | null;
      cameAt: string | null;
      sessionsToday: number;
      appointments: Appointment[];
    }[];
  }[];
};
export type HoursAnswer = {
  total: number;
  cells: { weekday: number; hour: number; count: number }[];
};
export type MissedAnswer = { rows: Appointment[]; waiting: number };
export type TrainerReport = {
  branchId: string;
  month: string;
  trainer: { id: string; name: string };
  sessions: number;
  takenBack: number;
  members: number;
  planned: number;
  done: number;
  missed: number;
  cancelled: number;
  attendanceRate: number | null;
  bookings: number;
  newSubscriptions: number;
  renewals: number;
  /** Off: the club does not mark renewals, so they are not shown apart. */
  renewalsMarked: boolean;
  ended: number;
  endedRenewed: number;
  renewalRate: number | null;
  series: { month: string; sessions: number }[];
  rows: {
    member: DeskMember;
    sessions: number;
    done: number;
    missed: number;
    lastOn: string | null;
  }[];
};

export const CERTIFICATE_STATES: Record<
  CertificateState,
  Pair & { tone: "success" | "warning" | "danger" | "neutral"; status: string }
> = {
  NO_END: {
    ar: "بلا تاريخ انتهاء",
    en: "No end date",
    tone: "neutral",
    status: "ACTIVE",
  },
  VALID: { ar: "سارية", en: "Valid", tone: "success", status: "ACTIVE" },
  SOON: {
    ar: "تنتهي قريباً",
    en: "Ending soon",
    tone: "warning",
    status: "UPCOMING",
  },
  EXPIRED: { ar: "منتهية", en: "Expired", tone: "danger", status: "EXPIRED" },
};
export const APPOINTMENT_STATES: Record<
  AppointmentStatus,
  Pair & { tone: "info" | "success" | "danger" | "neutral"; status: string }
> = {
  PLANNED: { ar: "محجوزة", en: "Planned", tone: "info", status: "UPCOMING" },
  DONE: { ar: "تمت", en: "Done", tone: "success", status: "DONE" },
  MISSED: { ar: "لم يحضر", en: "Missed", tone: "danger", status: "MISSED" },
  CANCELLED: {
    ar: "ملغاة",
    en: "Cancelled",
    tone: "neutral",
    status: "CANCELLED",
  },
};

export const TRAINER_WORDS: Record<string, Pair> = {
  PAST: { ar: "هذا الوقت مضى.", en: "This time has passed." },
  BRANCH_CLOSED: {
    ar: "الفرع مغلق في هذا اليوم.",
    en: "The branch is closed on this day.",
  },
  OUTSIDE_HOURS: {
    ar: "خارج ساعات عمل الفرع.",
    en: "Outside the branch's opening hours.",
  },
  TRAINER_AWAY: {
    ar: "المدرب في إجازة هذا اليوم.",
    en: "The trainer is on leave that day.",
  },
  TRAINER_BUSY: {
    ar: "عند المدرب جلسة أو حجز في هذا الوقت.",
    en: "The trainer has a session or a booking at this time.",
  },
  MEMBER_BUSY: {
    ar: "عند العضو جلسة أو حجز في هذا الوقت.",
    en: "The member has a session or a booking at this time.",
  },
  OUTSIDE_SUBSCRIPTION: {
    ar: "الاشتراك غير ساري في هذا اليوم.",
    en: "The subscription does not run on this day.",
  },
  NO_SESSIONS_LEFT: {
    ar: "كل الجلسات المتبقية محجوزة.",
    en: "Every session left is already planned.",
  },
  NO_TRAINER: {
    ar: "حدّد مدرباً لهذا الاشتراك أولاً.",
    en: "Give this subscription a trainer first.",
  },
  TRAINER_CHANGED: {
    ar: "انتقل العضو إلى مدرب آخر. ألغِ هذه الجلسة واحجزها مع مدربه الجديد.",
    en: "The member moved to another trainer. Cancel this session and plan it with the new one.",
  },
  TRAINER_NOT_HERE: {
    ar: "المدرب لا يعمل في هذا الفرع.",
    en: "The trainer does not work at this branch.",
  },
  SUBSCRIPTION_CLOSED: {
    ar: "الاشتراك ملغي أو موقوف.",
    en: "The subscription is cancelled or suspended.",
  },
  SUBSCRIPTION_FROZEN: {
    ar: "الاشتراك مجمّد.",
    en: "The subscription is frozen.",
  },
  BRANCH_NOT_ALLOWED: {
    ar: "الاشتراك لا يشمل هذا الفرع.",
    en: "The subscription does not cover this branch.",
  },
  NO_TRAINER_SESSIONS: {
    ar: "لا جلسات مدرب متبقية في هذا الاشتراك.",
    en: "No trainer sessions are left on this subscription.",
  },
  NO_VALID_SUBSCRIPTION: {
    ar: "الاشتراك غير ساري اليوم، فلا تُسجَّل الجلسة عليه.",
    en: "The subscription is not valid today, so the session cannot be recorded on it.",
  },
  WAITING_FIRST_VISIT: {
    ar: "سجّل حضور العضو أولاً، فاشتراكه يبدأ بأول حضور.",
    en: "Check the member in first: the subscription starts on the first attendance.",
  },
  NOT_STARTED: {
    ar: "لم يحن موعد الجلسة بعد.",
    en: "The session has not started yet.",
  },
  ALREADY_DECIDED: {
    ar: "غيّر شخص آخر هذه الجلسة. حدّثنا القائمة.",
    en: "Somebody else changed this session. The list is up to date now.",
  },
  ALREADY_MADE_UP: {
    ar: "لهذه الجلسة موعد بديل.",
    en: "This session already has another time.",
  },
  NOT_MISSED: {
    ar: "هذه الجلسة ليست فائتة الآن.",
    en: "This session is not a missed one now.",
  },
  SESSION_RECORDED: {
    ar: "سُجّلت جلسة في رصيد العضو. ألغها من ملفه أولاً.",
    en: "A session was recorded for the member. Take it back from their file first.",
  },
  TOO_MANY_CERTIFICATES: {
    ar: "وصل الملف إلى أكبر عدد من الشهادات.",
    en: "The file has the most certificates it takes.",
  },
};

/** The server starts a refusal with its code: "TRAINER_BUSY: …". */
export const codeOf = (error: unknown): string | null =>
  error instanceof ApiError
    ? (/^([A-Z_]+):/.exec(error.message)?.[1] ?? null)
    : null;

export function trainerError(
  error: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  const words = TRAINER_WORDS[codeOf(error) ?? ""];
  if (words) return say(words, isArabic);
  return error instanceof Error && error.message ? error.message : fallback;
}

export const TRAINER_FILE_PREFIX = "#/hr/trainers/";
export const trainerFileHash = (id: string): string =>
  `${TRAINER_FILE_PREFIX}${encodeURIComponent(id)}`;

/**
 * Asks, then marks the session done. Gives null when the person says no. A package that counts a session when it is
 * completed loses one; a second one on the same day is asked about again.
 */
export async function markDone(
  row: Appointment,
  isArabic: boolean,
): Promise<Appointment | null> {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const send = (again: boolean) =>
    apiRequest<Appointment>(
      `/trainers/appointments/${encodeURIComponent(row.id)}/done`,
      { method: "POST", body: again ? { again: true } : {} },
    );
  const sure = await askConfirm({
    title: p(
      `هل تمت جلسة ${row.member.fullName}؟`,
      `Did ${row.member.fullName}'s session take place?`,
    ),
    message: row.takesSession
      ? p(
          "تُخصم جلسة واحدة من رصيد المدرب عند العضو.",
          "One trainer session is deducted from the member.",
        )
      : p(
          "هذه الباقة تخصم الجلسة مع تسجيل الحضور، فلا يُخصم شيء الآن.",
          "This package deducts the session at check-in, so nothing is deducted now.",
        ),
    confirmLabel: p("تمت الجلسة", "Session done"),
    cancelLabel: p("رجوع", "Back"),
  });
  if (!sure) return null;
  try {
    return await send(false);
  } catch (error) {
    if (codeOf(error) !== "ALREADY_TODAY") throw error;
  }
  const another = await askConfirm({
    title: p(
      "سُجّلت جلسة لهذا العضو اليوم",
      "A session was already recorded today",
    ),
    message: p(
      "إن كانت هذه جلسة ثانية فسجّلها، وإلا فارجع حتى لا تُخصم الجلسة مرتين.",
      "Record this one only if it is a second session, so the same session is not deducted twice.",
    ),
    confirmLabel: p("تسجيل جلسة ثانية", "Record a second session"),
    cancelLabel: p("رجوع", "Back"),
  });
  return another ? send(true) : null;
}

/** The specialities as the person typed them, with a comma (Arabic or Latin) or a new line between two. */
export const specialitiesOf = (text: string): string[] => [
  ...new Set(
    text
      .split(/[,،\n]/)
      .map((item) => item.trim().replace(/\s+/g, " "))
      .filter(Boolean),
  ),
];

/** The hours the map shows: from the first busy one to the last, at least six. */
export function hourRange(cells: HoursAnswer["cells"]): number[] {
  if (cells.length === 0) return [];
  const hours = cells.map((cell) => cell.hour);
  let first = Math.min(...hours);
  let last = Math.max(...hours);
  while (last - first < 5) {
    if (last < 23) last += 1;
    else first -= 1;
  }
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

/** How strong a cell is drawn, 0 to 4, beside its number. */
export const heatLevel = (count: number, most: number): number =>
  count <= 0 || most <= 0 ? 0 : Math.max(1, Math.ceil((count / most) * 4));

export function reportCsv(report: TrainerReport, isArabic: boolean): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const rate = (value: number | null) => (value === null ? "" : `${value}%`);
  const figures: [string, string | number][] = [
    [p("المدرب", "Trainer"), report.trainer.name],
    [p("الشهر", "Month"), report.month],
    [p("الجلسات", "Sessions"), report.sessions],
    [p("جلسات أُلغيت", "Taken back"), report.takenBack],
    [p("الأعضاء", "Members"), report.members],
    [p("مواعيد تمت", "Planned sessions done"), report.done],
    [p("مواعيد فائتة", "Planned sessions missed"), report.missed],
    [p("مواعيد ملغاة", "Planned sessions cancelled"), report.cancelled],
    [p("نسبة الالتزام", "Attendance"), rate(report.attendanceRate)],
    [p("حجوزات خدمات تمت", "Service bookings done"), report.bookings],
    [soldLabel(report.renewalsMarked, isArabic), report.newSubscriptions],
    ...(report.renewalsMarked
      ? ([[p("تجديدات", "Renewals"), report.renewals]] as [string, number][])
      : []),
    [p("اشتراكات انتهت", "Subscriptions ended"), report.ended],
    [p("جدّد منها", "Of them renewed"), report.endedRenewed],
  ];
  return csvText(
    [p("البند", "Item"), p("القيمة", "Value"), "", "", ""],
    [
      ...figures.map(([name, value]) => [name, value, "", "", ""]),
      ["", "", "", "", ""],
      [
        p("رقم العضو", "Member no."),
        p("العضو", "Member"),
        p("الجلسات", "Sessions"),
        p("فاتته", "Missed"),
        p("آخر جلسة", "Last session"),
      ],
      ...report.rows.map((row) => [
        row.member.memberNo,
        row.member.fullName,
        row.sessions,
        row.missed,
        row.lastOn ?? "",
      ]),
    ],
  );
}
