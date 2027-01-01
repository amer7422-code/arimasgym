import type { LeadStatus, Prisma } from "@prisma/client";
import {
  addDays,
  daysBetween,
  localMidnightUtc,
  todayIn,
} from "../common/dates";

// FOLLOW-UP-01: what the calls, the steps and the two reports agree on. Nothing here reads the database.

export const CONTACT_CHANNELS = ["CALL", "WHATSAPP", "VISIT", "OTHER"] as const;
export type ContactChannel = (typeof CONTACT_CHANNELS)[number];

export const CONTACT_RESULTS = [
  "ANSWERED",
  "INTERESTED",
  "CALL_LATER",
  "VISIT_BOOKED",
  "NOT_INTERESTED",
  "MESSAGE_SENT",
  "NO_ANSWER",
  "WRONG_NUMBER",
] as const;
export type ContactResult = (typeof CONTACT_RESULTS)[number];

/** The results that say that nobody was spoken to. */
export const NOT_REACHED: readonly string[] = [
  "MESSAGE_SENT",
  "NO_ANSWER",
  "WRONG_NUMBER",
];

/** Whether a contact moves a new lead on to "contacted". One without a result does, as it always did. */
export const reachesLead = (result: string | null | undefined): boolean =>
  result !== "NO_ANSWER" && result !== "WRONG_NUMBER";

// ---------- Ready texts ----------

export const SITUATIONS = [
  "NEW_LEAD",
  "NO_ANSWER",
  "TRIAL",
  "EXPIRING",
  "ENDED",
  "ABSENT",
  "GENERAL",
] as const;
export type Situation = (typeof SITUATIONS)[number];

/** What a text can hold between braces. The screen fills it in, for the person it is opened for. */
export const PLACEHOLDERS = [
  "name",
  "first_name",
  "staff",
  "branch",
  "club",
] as const;

/** The words between braces that no screen can fill in, such as {nmae}. */
export function unknownPlaceholders(body: string): string[] {
  const found = [...body.matchAll(/\{([^{}]*)\}/g)].map((match) => match[1]);
  return [
    ...new Set(
      found.filter(
        (key) => !(PLACEHOLDERS as readonly string[]).includes(key ?? ""),
      ),
    ),
  ].map((key) => `{${key ?? ""}}`);
}

/** The texts the page can add to an empty list; the owner changes them freely afterwards. */
export const STARTER_TEMPLATES: readonly {
  situation: Situation;
  title: string;
  body: string;
}[] = [
  {
    situation: "NEW_LEAD",
    title: "ترحيب باستفسار جديد",
    body: "أهلاً {first_name}، معك {staff} من {club}. شكراً لاستفسارك. ما الوقت المناسب لك لزيارة النادي والتعرف عليه؟",
  },
  {
    situation: "NO_ANSWER",
    title: "لم يرد على الاتصال",
    body: "أهلاً {first_name}، اتصلت بك من {club} ولم أجدك. متى يناسبك أن أتصل مرة أخرى؟",
  },
  {
    situation: "TRIAL",
    title: "بعد زيارة التجربة",
    body: "أهلاً {first_name}، سعدنا بزيارتك لـ{club}. كيف كانت تجربتك؟ يمكنني مساعدتك في اختيار الباقة المناسبة.",
  },
  {
    situation: "EXPIRING",
    title: "اشتراك قارب على الانتهاء",
    body: "أهلاً {first_name}، اشتراكك في {club} يقترب من نهايته. هل تريد أن نجدده لك حتى لا يتوقف تدريبك؟",
  },
  {
    situation: "ENDED",
    title: "اشتراك انتهى",
    body: "أهلاً {first_name}، اشتقنا لك في {club}. انتهى اشتراكك، ويسعدنا أن تعود إلى التدريب معنا. هل أرسل لك الباقات المتاحة؟",
  },
  {
    situation: "ABSENT",
    title: "غياب عن النادي",
    body: "أهلاً {first_name}، لم نرك في {club} منذ أيام. هل كل شيء على ما يرام؟ نحن هنا إن احتجت إلى أي مساعدة.",
  },
];

// ---------- Steps ----------

export const MAX_STEPS = 12;
export const MAX_AFTER_DAYS = 365;
/** When a follow-up that a step opens is due, in the branch's own time. */
const STEP_HOUR = 10;

export interface FollowUpStep {
  // Days after the start; 0 is the same day.
  afterDays: number;
  channel: ContactChannel;
  templateId: string | null;
  note: string | null;
}

/** The steps as they are stored. What was written by hand into the column is never trusted to be whole. */
export function readSteps(stored: Prisma.JsonValue): FollowUpStep[] {
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((one) => {
    if (!one || typeof one !== "object" || Array.isArray(one)) return [];
    const { afterDays, channel, templateId, note } = one;
    if (typeof afterDays !== "number") return [];
    return [
      {
        afterDays,
        channel: (CONTACT_CHANNELS as readonly unknown[]).includes(channel)
          ? (channel as ContactChannel)
          : "CALL",
        templateId: typeof templateId === "string" ? templateId : null,
        note: typeof note === "string" ? note : null,
      },
    ];
  });
}

/** The days must not go back: a step is never due before the one it follows. */
export const stepsInOrder = (
  steps: readonly { afterDays: number }[],
): boolean =>
  steps.every(
    (step, index) =>
      index === 0 || step.afterDays >= (steps[index - 1]?.afterDays ?? 0),
  );

/** When a step is due: its day after the start, or today when that day has passed. */
export function stepDueAt(
  startedOn: string,
  step: { afterDays: number },
  timeZone: string,
  now: Date,
): Date {
  const planned = addDays(startedOn, step.afterDays);
  const today = todayIn(timeZone, now);
  const midnight = localMidnightUtc(
    planned < today ? today : planned,
    timeZone,
  );
  return new Date(midnight.getTime() + STEP_HOUR * 3_600_000);
}

// ---------- On time or not ----------

export type Punctuality = "ON_TIME" | "LATE" | "MISSED" | "WAITING";

/**
 * Whether a planned contact was made by the end of its day, and the days of grace after it, in the branch's own time.
 * WAITING: not made, and there is still time.
 */
export function punctuality(
  dueAt: Date,
  doneAt: Date | null,
  timeZone: string,
  graceDays: number,
  now: Date,
): Punctuality {
  const lastDay = addDays(todayIn(timeZone, dueAt), graceDays);
  if (doneAt) return todayIn(timeZone, doneAt) <= lastDay ? "ON_TIME" : "LATE";
  return todayIn(timeZone, now) <= lastDay ? "WAITING" : "MISSED";
}

export interface Tally {
  onTime: number;
  late: number;
  missed: number;
  waiting: number;
}
export const emptyTally = (): Tally => ({
  onTime: 0,
  late: 0,
  missed: 0,
  waiting: 0,
});

export function addTo(tally: Tally, outcome: Punctuality): void {
  if (outcome === "ON_TIME") tally.onTime += 1;
  else if (outcome === "LATE") tally.late += 1;
  else if (outcome === "MISSED") tally.missed += 1;
  else tally.waiting += 1;
}

/** Whole percent made on time of those whose time is over, never rounded up; null when there is none. */
export function onTimePercent(tally: Tally): number | null {
  const due = tally.onTime + tally.late + tally.missed;
  return due === 0 ? null : Math.floor((tally.onTime * 100) / due);
}

// ---------- The funnel ----------

export interface FunnelLead {
  status: LeadStatus;
  createdAt: Date;
  contactedAt: Date | null;
  trialAt: Date | null;
  convertedAt: Date | null;
}
export type FunnelStage = "NEW" | "CONTACTED" | "TRIAL";

const wasContacted = (lead: FunnelLead): boolean =>
  lead.contactedAt !== null ||
  lead.trialAt !== null ||
  lead.status === "CONTACTED" ||
  lead.status === "TRIAL" ||
  lead.status === "CONVERTED";
const hadTrial = (lead: FunnelLead): boolean =>
  lead.trialAt !== null || lead.status === "TRIAL";

/** The furthest stage of a lead that did not become a member. */
const furthest = (lead: FunnelLead): FunnelStage =>
  hadTrial(lead) ? "TRIAL" : wasContacted(lead) ? "CONTACTED" : "NEW";

/** The middle one, which a single lead that waited for a year does not move; with one decimal, or null for none. */
export function medianDays(
  pairs: readonly (readonly [Date, Date | null])[],
): number | null {
  const days = pairs
    .flatMap(([from, to]) =>
      to ? [Math.max(0, to.getTime() - from.getTime()) / 86_400_000] : [],
    )
    .sort((a, b) => a - b);
  if (days.length === 0) return null;
  const middle = Math.floor(days.length / 2);
  const value =
    days.length % 2 === 1
      ? (days[middle] ?? 0)
      : ((days[middle - 1] ?? 0) + (days[middle] ?? 0)) / 2;
  return Math.round(value * 10) / 10;
}

export interface FunnelCount {
  total: number;
  contacted: number;
  trial: number;
  converted: number;
  // Of those who became members, how many came for a trial first, and how many did not.
  convertedAfterTrial: number;
  convertedWithoutTrial: number;
  lost: number;
  // Where the ones who were lost, and the ones still open, got to.
  lostAt: Record<FunnelStage, number>;
  openAt: Record<FunnelStage, number>;
  // Half of them took no longer than this.
  days: {
    toContact: number | null;
    toTrial: number | null;
    toMember: number | null;
  };
}

export function countFunnel(leads: readonly FunnelLead[]): FunnelCount {
  const lostAt = { NEW: 0, CONTACTED: 0, TRIAL: 0 };
  const openAt = { NEW: 0, CONTACTED: 0, TRIAL: 0 };
  for (const lead of leads) {
    if (lead.status === "LOST") lostAt[furthest(lead)] += 1;
    else if (lead.status !== "CONVERTED") openAt[furthest(lead)] += 1;
  }
  const converted = leads.filter((lead) => lead.status === "CONVERTED");
  const afterTrial = converted.filter(hadTrial).length;
  return {
    total: leads.length,
    contacted: leads.filter(wasContacted).length,
    trial: leads.filter(hadTrial).length,
    converted: converted.length,
    convertedAfterTrial: afterTrial,
    convertedWithoutTrial: converted.length - afterTrial,
    lost: lostAt.NEW + lostAt.CONTACTED + lostAt.TRIAL,
    lostAt,
    openAt,
    days: {
      toContact: medianDays(
        leads.map((lead) => [lead.createdAt, lead.contactedAt]),
      ),
      toTrial: medianDays(leads.map((lead) => [lead.createdAt, lead.trialAt])),
      toMember: medianDays(
        converted.map((lead) => [lead.createdAt, lead.convertedAt]),
      ),
    },
  };
}

// ---------- Periods ----------

export const MAX_PERIOD_DAYS = 366;

/** A period the reports accept: whole days, the first not after the last, a year at most. */
export const isPeriod = (from: string, to: string): boolean =>
  from <= to && daysBetween(from, to) < MAX_PERIOD_DAYS;
