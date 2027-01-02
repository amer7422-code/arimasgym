import { ApiError } from "../../api/client";
import { formatNumber } from "../../shared/formatters";
import type { AppIconName } from "../../shared/ui/AppIcon";
import { csvText } from "../hr/staffScreensShared";
import type { PlanEmployee } from "../hr/hrShared";
import { branchWords, localeOf, say } from "../targets/targetsShared";

// POINTS-01: the shapes of the /hr/points routes, with the words the screens share. Shapes follow docs/openapi.json. Every
// figure comes from the server; the browser only draws it.

export type PointSource = "onTimeDay" | "task" | "target" | "review";
export type PointValues = Record<PointSource, number>;
export type GivenBadge = "TEAMWORK" | "CARE" | "INITIATIVE" | "THANKS";
export type Badge = "PUNCTUAL" | "TASKS" | "TARGET" | "REVIEW" | GivenBadge;
export type PointAward = {
  id: string;
  badge: GivenBadge;
  points: number;
  reason: string;
  givenAt: string;
  givenBy: { id: string; name: string | null };
  canCancel: boolean;
};
export type PointsOfMonth = {
  work: {
    onTimeDays: number;
    attended: number;
    tasks: number;
    missedTasks: number;
    targets: number;
    reviewed: boolean;
  };
  parts: PointValues;
  given: number;
  total: number;
  badges: Badge[];
  awards: PointAward[];
};
export type PointsRow = PointsOfMonth & {
  employee: PlanEmployee;
  rank: number;
  own: boolean;
};
export type PointsPlace = {
  rank: number;
  employeeProfileId: string;
  fullName: string;
  total: number;
  badges: Badge[];
};
export type StaffPoints = {
  branchId: string;
  branchName: string;
  month: string;
  today: string;
  over: boolean;
  values: PointValues | null;
  mine: PointsRow | null;
  people: PointsRow[];
  places: PointsPlace[];
  can: { seeAll: boolean; give: boolean; rules: boolean };
};
export type PointsHistory = {
  branchId: string;
  employeeProfileId: string;
  fullName: string;
  months: (PointsOfMonth & { month: string; active: boolean })[];
};
export type PointRules = {
  from: string | null;
  isActive: boolean;
  values: PointValues;
  thisMonth: string;
};

type Label = { ar: string; en: string };

export const SOURCES: readonly PointSource[] = [
  "onTimeDay",
  "task",
  "target",
  "review",
];
/** The most the server takes for each. */
export const MOST: PointValues = {
  onTimeDay: 50,
  task: 50,
  target: 500,
  review: 500,
};
export const MOST_GIVEN = 50;
/** What each thing is called in a list of points. */
export const SOURCE_WORDS: Record<PointSource, Label> = {
  onTimeDay: { ar: "أيام في الموعد", en: "Days on time" },
  task: { ar: "مهام في موعدها", en: "Tasks done in time" },
  target: { ar: "أهداف محققة", en: "Targets reached" },
  review: { ar: "تقييم الشهر", en: "Month's review" },
};
/** The same, where somebody writes how much it is worth. */
export const RULE_WORDS: Record<PointSource, { label: Label; help: Label }> = {
  onTimeDay: {
    label: { ar: "كل يوم عمل في الموعد", en: "Each working day on time" },
    help: {
      ar: "يوم له وردية في الجدول، حضر فيه الموظف دون تأخير.",
      en: "A day with a shift in the plan, attended without being late.",
    },
  },
  task: {
    label: { ar: "كل مهمة في موعدها", en: "Each task done in time" },
    help: {
      ar: "مهمة كتبها شخص آخر وأُنجزت قبل نهاية يومها. ما يكتبه الموظف لنفسه لا يُحسب.",
      en: "A task from somebody else, finished by its day. One's own tasks do not count.",
    },
  },
  target: {
    label: { ar: "كل هدف شهري محقق", en: "Each monthly target reached" },
    help: {
      ar: "هدف المبيعات وهدف المدرب، كل منهما وحده.",
      en: "The sales target and the trainer's target, each on its own.",
    },
  },
  review: {
    label: { ar: "أعلى تقييم شهري", en: "The best monthly review" },
    help: {
      ar: "لدرجة 5 من 5، وما دونها بنسبته. يُحسب بعد مشاركة التقييم مع الموظف.",
      en: "For 5 out of 5; less gives its share. It counts once the review is shared.",
    },
  },
};

export const GIVEN_BADGES: readonly GivenBadge[] = [
  "TEAMWORK",
  "CARE",
  "INITIATIVE",
  "THANKS",
];
export const EARNED_BADGES: readonly Badge[] = [
  "PUNCTUAL",
  "TASKS",
  "TARGET",
  "REVIEW",
];
export const BADGES: Record<
  Badge,
  { icon: AppIconName; name: Label; how: Label }
> = {
  PUNCTUAL: {
    icon: "staffAttendance",
    name: { ar: "ملتزم بالموعد", en: "Always on time" },
    how: {
      ar: "10 أيام عمل أو أكثر في الشهر، دون تأخير ولا غياب.",
      en: "10 working days or more in the month, never late and never absent.",
    },
  },
  TASKS: {
    icon: "tasks",
    name: { ar: "منجز المهام", en: "Gets it done" },
    how: {
      ar: "5 مهام أو أكثر في موعدها، دون مهمة فات موعدها.",
      en: "5 tasks or more done in time, and none missed.",
    },
  },
  TARGET: {
    icon: "targets",
    name: { ar: "محقق الهدف", en: "On target" },
    how: {
      ar: "حقق هدف المبيعات أو هدف المدرب.",
      en: "Reached the sales target or the trainer's target.",
    },
  },
  REVIEW: {
    icon: "reviews",
    name: { ar: "تقييم متميز", en: "Outstanding review" },
    how: {
      ar: "متوسط 4.5 من 5 أو أكثر في تقييم الشهر.",
      en: "An average of 4.5 out of 5 or more in the month's review.",
    },
  },
  TEAMWORK: {
    icon: "salesTeam",
    name: { ar: "روح الفريق", en: "Team spirit" },
    how: {
      ar: "يمنحها المدير لمن ساعد زملاءه.",
      en: "Given by a manager to whoever helped their colleagues.",
    },
  },
  CARE: {
    icon: "fitness",
    name: { ar: "عناية بالعملاء", en: "Care for members" },
    how: {
      ar: "يمنحها المدير لمن اعتنى بعميل عناية تُذكر.",
      en: "Given by a manager for looking after a member well.",
    },
  },
  INITIATIVE: {
    icon: "suggestions",
    name: { ar: "مبادرة", en: "Initiative" },
    how: {
      ar: "يمنحها المدير لمن بدأ عملاً نافعاً دون أن يُطلب منه.",
      en: "Given by a manager for something useful that nobody asked for.",
    },
  },
  THANKS: {
    icon: "ratings",
    name: { ar: "شكر خاص", en: "Special thanks" },
    how: {
      ar: "يمنحها المدير لأي سبب آخر يكتبه.",
      en: "Given by a manager for any other reason they write.",
    },
  },
};
export const badgeName = (badge: Badge, isArabic: boolean): string =>
  say(BADGES[badge].name, isArabic);

export const countText = (count: number, isArabic: boolean): string =>
  formatNumber(count, localeOf(isArabic));

export function pointsText(points: number, isArabic: boolean): string {
  const count = countText(points, isArabic);
  if (!isArabic) return points === 1 ? "1 point" : `${count} points`;
  if (points === 1) return "نقطة واحدة";
  if (points === 2) return "نقطتان";
  return points >= 3 && points <= 10 ? `${count} نقاط` : `${count} نقطة`;
}

/** How often each thing happened, beside the points it gave. */
export function workText(
  row: PointsOfMonth,
  source: PointSource,
  isArabic: boolean,
): string {
  const { work } = row;
  if (source === "onTimeDay" && work.attended === 0)
    return isArabic ? "لا أيام حضور" : "No days attended";
  if (source === "onTimeDay")
    return isArabic
      ? `${countText(work.onTimeDays, true)} من ${countText(work.attended, true)}`
      : `${countText(work.onTimeDays, false)} of ${countText(work.attended, false)}`;
  if (source === "task") return countText(work.tasks, isArabic);
  if (source === "target") return countText(work.targets, isArabic);
  if (work.reviewed) return isArabic ? "تمت مشاركته" : "Shared";
  return isArabic ? "لم يُشارك بعد" : "Not shared yet";
}

export function pointsCsv(data: StaffPoints, isArabic: boolean): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return csvText(
    [
      p("الشهر", "Month"),
      p("الفرع", "Branch"),
      p("الترتيب", "Place"),
      p("الموظف", "Employee"),
      ...SOURCES.map((source) => say(SOURCE_WORDS[source], isArabic)),
      p("نقاط الشارات", "Points of badges"),
      p("المجموع", "Total"),
      p("الشارات", "Badges"),
    ],
    data.people.map((row) => [
      data.month,
      branchWords(data.branchName, isArabic),
      row.rank,
      row.employee.fullName,
      ...SOURCES.map((source) => row.parts[source]),
      row.given,
      row.total,
      row.badges
        .map((badge) => badgeName(badge, isArabic))
        .join(p("، ", ", ")),
    ]),
  );
}

const REFUSALS: readonly [start: string, words: string][] = [
  ["The points are switched off", "نقاط الموظفين متوقفة الآن."],
  ["Nobody gives a badge to themselves", "لا أحد يمنح نفسه شارة."],
  ["Nobody takes back their own badge", "لا أحد يسحب شارته هو."],
  [
    "They already have this badge this month",
    "لديه هذه الشارة في هذا الشهر. اختر شارة أخرى.",
  ],
  ["This badge was taken back already", "سُحبت هذه الشارة من قبل."],
  ["The month is over, so its badges stay", "انتهى الشهر، فتبقى شاراته."],
  ["The employee does not work at this branch", "الموظف لا يعمل في هذا الفرع."],
  ["At least one thing must be worth points", "اكتب نقاطاً لبند واحد على الأقل."],
  ["There are no points for this month", "لا توجد نقاط لهذا الشهر."],
  ["You can see your own points only", "يمكنك رؤية نقاطك فقط."],
  ["This account has no employee file", "لا يوجد ملف موظف لهذا الحساب."],
];
export function pointsError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  if (!isArabic) return reason.message;
  return (
    REFUSALS.find(([start]) => reason.message.startsWith(start))?.[1] ??
    reason.message
  );
}
