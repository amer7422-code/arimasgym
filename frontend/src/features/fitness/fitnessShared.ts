import { ApiError } from "../../api/client";
import { formatDate } from "../../shared/formatters";
import type { StatusBadgeProps } from "../../shared/ui/Controls";
import { addDaysIso } from "../hr/hrShared";

// FIT-PLANS-01: the shapes of the /fitness routes, /members/:id/fitness-plans and /plans/:id/fitness-templates, with the
// words the workout and nutrition screens share. Shapes follow docs/openapi.json.

export type Kind = "WORKOUT" | "MEAL";
export type MuscleGroup =
  | "CHEST"
  | "BACK"
  | "SHOULDERS"
  | "ARMS"
  | "LEGS"
  | "GLUTES"
  | "CORE"
  | "FULL_BODY"
  | "CARDIO"
  | "STRETCH";
export type Slot = "BREAKFAST" | "LUNCH" | "DINNER" | "SNACK" | "ANY";
export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};

export type Exercise = {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment: string | null;
  instructions: string | null;
  videoUrl: string | null;
  isActive: boolean;
};
export type Meal = {
  id: string;
  name: string;
  slot: Slot;
  ingredients: string | null;
  preparation: string | null;
  allergens: string | null;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  isActive: boolean;
};
export type Line = {
  dayNo: number;
  exerciseId: string | null;
  mealId: string | null;
  name: string;
  slot: Slot | null;
  sets: number | null;
  reps: string | null;
  weight: string | null;
  minutes: number | null;
  restSeconds: number | null;
  amount: string | null;
  note: string | null;
  exercise: Exercise | null;
  meal: Meal | null;
};
export type DayTotal = {
  dayNo: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  incomplete: boolean;
};
export type TemplateSummary = {
  id: string;
  kind: Kind;
  name: string;
  goal: string | null;
  days: number;
  weeks: number | null;
  isActive: boolean;
  lineCount: number;
  packageCount: number;
  createdBy: { id: string; name: string | null };
  /** Calories a day, over the days whose meals have figures. Null for workouts and when none has. */
  dailyCalories: number | null;
};
export type Template = TemplateSummary & {
  note: string | null;
  lines: Line[];
  totals: DayTotal[];
};
export type PlanState = "UPCOMING" | "CURRENT" | "ENDING" | "DONE" | "ENDED";
export type PlanSummary = {
  id: string;
  kind: Kind;
  name: string;
  goal: string | null;
  days: number;
  startsOn: string;
  endsOn: string | null;
  state: PlanState;
  lineCount: number;
  member: { id: string; memberNo: number; fullName: string };
  createdBy: { id: string; name: string | null };
  createdAt: string;
  fromPackage: boolean;
  endedAt: string | null;
};
export type PlanRow = PlanSummary & { dailyCalories: number | null };
export type PlanFigures = {
  kind: Kind;
  days: number;
  running: number;
  writtenThisWeek: number;
  subscribedMembers: number;
  membersWithPlan: number;
  averageDailyCalories: number | null;
  withVideo: number;
  written: number;
  fromPackage: number;
  writers: { id: string; name: string | null; count: number }[];
  most: { name: string; count: number }[];
  calorieBands: { from: number; to: number | null; count: number }[];
  months: { month: string; count: number }[];
};
export type Plan = PlanSummary & {
  note: string | null;
  endedBy: { id: string; name: string | null } | null;
  canManage: boolean;
  lines: Line[];
  totals: DayTotal[];
};
export type MemberWithoutPlan = {
  id: string;
  memberNo: number;
  fullName: string;
  planName: string;
  endDate: string;
  trainerName: string | null;
};
export type MemberPlans = {
  memberId: string;
  canManage: boolean;
  plans: PlanSummary[];
};
export type PackageTemplateChoice = {
  id: string;
  name: string;
  days: number;
  weeks: number | null;
  isActive: boolean;
};
export type PackageTemplates = {
  planId: string;
  assignOnSale: boolean;
  workout: PackageTemplateChoice | null;
  meal: PackageTemplateChoice | null;
};

export const FITNESS_READERS = [
  "fitness.library.manage",
  "fitness.plan.read",
  "fitness.plan.manage",
  "fitness.plan.own",
] as const;

// ---------- Words ----------

type Words = { ar: string; en: string };
export const say = (words: Words, isArabic: boolean): string =>
  isArabic ? words.ar : words.en;

export const MUSCLES: Record<MuscleGroup, Words> = {
  CHEST: { ar: "الصدر", en: "Chest" },
  BACK: { ar: "الظهر", en: "Back" },
  SHOULDERS: { ar: "الأكتاف", en: "Shoulders" },
  ARMS: { ar: "الذراعان", en: "Arms" },
  LEGS: { ar: "الأرجل", en: "Legs" },
  GLUTES: { ar: "الأرداف", en: "Glutes" },
  CORE: { ar: "البطن والجذع", en: "Core" },
  FULL_BODY: { ar: "الجسم كله", en: "Full body" },
  CARDIO: { ar: "كارديو", en: "Cardio" },
  STRETCH: { ar: "إطالة", en: "Stretching" },
};
export const MUSCLE_KEYS = Object.keys(MUSCLES) as MuscleGroup[];

export const SLOTS: Record<Slot, Words> = {
  BREAKFAST: { ar: "الإفطار", en: "Breakfast" },
  LUNCH: { ar: "الغداء", en: "Lunch" },
  DINNER: { ar: "العشاء", en: "Dinner" },
  SNACK: { ar: "وجبة خفيفة", en: "Snack" },
  ANY: { ar: "أي وقت", en: "Any time" },
};
export const SLOT_KEYS = Object.keys(SLOTS) as Slot[];

export const STATES: Record<
  PlanState,
  Words & { tone: StatusBadgeProps["tone"] }
> = {
  UPCOMING: { ar: "لم تبدأ بعد", en: "Not started yet", tone: "info" },
  CURRENT: { ar: "جارية", en: "Running", tone: "success" },
  ENDING: { ar: "تنتهي قريباً", en: "Ends soon", tone: "warning" },
  DONE: { ar: "انتهت مدتها", en: "Its days are over", tone: "danger" },
  ENDED: { ar: "منتهية", en: "Ended", tone: "neutral" },
};

/** Arabic counts days in words of their own: يوم، يومان، 3 أيام. */
export function daysText(days: number, isArabic: boolean): string {
  if (!isArabic) return days === 1 ? "1 day" : `${days} days`;
  if (days === 1) return "يوم واحد";
  return days === 2 ? "يومان" : `${days} أيام`;
}
export function weeksText(weeks: number | null, isArabic: boolean): string {
  if (weeks === null) return isArabic ? "بلا مدة محددة" : "No set length";
  if (!isArabic) return weeks === 1 ? "1 week" : `${weeks} weeks`;
  if (weeks === 1) return "أسبوع واحد";
  if (weeks === 2) return "أسبوعان";
  return weeks <= 10 ? `${weeks} أسابيع` : `${weeks} أسبوعاً`;
}
export const dayText = (day: string, isArabic: boolean): string =>
  formatDate(`${day}T00:00:00Z`, isArabic ? "ar-EG" : "en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  });
export function datesText(
  plan: Pick<PlanSummary, "startsOn" | "endsOn">,
  isArabic: boolean,
): string {
  const from = dayText(plan.startsOn, isArabic);
  if (!plan.endsOn) return isArabic ? `منذ ${from}` : `Since ${from}`;
  const to = dayText(plan.endsOn, isArabic);
  return isArabic ? `${from} إلى ${to}` : `${from} to ${to}`;
}

/** The figures of one line in reading order: 4 × 8-10 · 60 كجم · راحة 90 ث. */
export function lineFigures(line: Line, isArabic: boolean): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const parts: string[] = [];
  if (line.sets && line.reps) parts.push(`${line.sets} × ${line.reps}`);
  else if (line.sets)
    parts.push(p(`${line.sets} مجموعات`, `${line.sets} sets`));
  else if (line.reps) parts.push(p(`${line.reps} تكرار`, `${line.reps} reps`));
  if (line.weight) parts.push(line.weight);
  if (line.minutes)
    parts.push(p(`${line.minutes} دقيقة`, `${line.minutes} min`));
  if (line.restSeconds)
    parts.push(p(`راحة ${line.restSeconds} ث`, `rest ${line.restSeconds} s`));
  if (line.amount) parts.push(line.amount);
  if (line.meal?.calories !== null && line.meal?.calories !== undefined)
    parts.push(p(`${line.meal.calories} سعرة`, `${line.meal.calories} kcal`));
  return parts.join(" · ");
}

export function totalText(total: DayTotal, isArabic: boolean): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const figures = [
    p(`${total.calories} سعرة`, `${total.calories} kcal`),
    ...(total.proteinG
      ? [p(`بروتين ${total.proteinG} غ`, `protein ${total.proteinG} g`)]
      : []),
    ...(total.carbsG
      ? [p(`كربوهيدرات ${total.carbsG} غ`, `carbs ${total.carbsG} g`)]
      : []),
    ...(total.fatG ? [p(`دهون ${total.fatG} غ`, `fat ${total.fatG} g`)] : []),
  ].join(" · ");
  return total.incomplete
    ? `${figures} (${p("بعض الوجبات بلا أرقام", "some meals have no figures")})`
    : figures;
}

/** The whole plan as plain words, to paste into a message to the member. */
export function planAsText(
  plan: Pick<Plan, "name" | "goal" | "note" | "days" | "lines"> &
    Partial<Pick<Plan, "startsOn" | "endsOn">>,
  isArabic: boolean,
): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const out = [plan.name];
  if (plan.goal) out.push(p(`الهدف: ${plan.goal}`, `Goal: ${plan.goal}`));
  if (plan.startsOn)
    out.push(
      datesText(
        { startsOn: plan.startsOn, endsOn: plan.endsOn ?? null },
        isArabic,
      ),
    );
  for (let day = 1; day <= plan.days; day += 1) {
    const lines = plan.lines.filter((l) => l.dayNo === day);
    out.push("", p(`اليوم ${day}`, `Day ${day}`));
    if (lines.length === 0) out.push(p("راحة", "Rest"));
    for (const line of lines) {
      const figures = lineFigures(line, isArabic);
      const slot =
        line.slot && line.slot !== "ANY"
          ? `${say(SLOTS[line.slot], isArabic)}: `
          : "";
      out.push(`- ${slot}${line.name}${figures ? ` (${figures})` : ""}`);
      if (line.note) out.push(`  ${line.note}`);
    }
  }
  if (plan.note) out.push("", plan.note);
  return out.join("\n");
}

// ---------- Writing a plan or a template ----------

/** One line while it is being written: numbers stay as typed until they are sent. */
export type DraftLine = {
  key: number;
  dayNo: number;
  thingId: string;
  name: string;
  slot: Slot;
  sets: string;
  reps: string;
  weight: string;
  minutes: string;
  restSeconds: string;
  amount: string;
  note: string;
};

let lastKey = 0;
export const nextKey = (): number => (lastKey += 1);

export function newLine(
  dayNo: number,
  thing: { id: string; name: string; slot?: Slot },
): DraftLine {
  return {
    key: nextKey(),
    dayNo,
    thingId: thing.id,
    name: thing.name,
    slot: thing.slot ?? "ANY",
    sets: "",
    reps: "",
    weight: "",
    minutes: "",
    restSeconds: "",
    amount: "",
    note: "",
  };
}

const typed = (value: number | null): string =>
  value === null ? "" : String(value);
export const toDraft = (lines: readonly Line[]): DraftLine[] =>
  lines.map((l) => ({
    key: nextKey(),
    dayNo: l.dayNo,
    thingId: l.exerciseId ?? l.mealId ?? "",
    name: l.name,
    slot: l.slot ?? "ANY",
    sets: typed(l.sets),
    reps: l.reps ?? "",
    weight: l.weight ?? "",
    minutes: typed(l.minutes),
    restSeconds: typed(l.restSeconds),
    amount: l.amount ?? "",
    note: l.note ?? "",
  }));

const LIMITS = {
  sets: [1, 50],
  minutes: [1, 600],
  restSeconds: [0, 3600],
} as const;
/** Whether a number box is empty or holds a whole number the server takes. */
export function figureOk(field: keyof typeof LIMITS, value: string): boolean {
  if (!value.trim()) return true;
  const number = Number(value);
  const [low, high] = LIMITS[field];
  return Number.isInteger(number) && number >= low && number <= high;
}

/** The lines as the server takes them, day by day, in the order they stand on the screen. */
export function linesToSend(kind: Kind, days: number, lines: DraftLine[]) {
  const number = (value: string) => (value.trim() ? Number(value) : null);
  const words = (value: string) => value.trim() || null;
  return lines
    .filter((l) => l.dayNo <= days)
    .map((l, at) => ({ l, at }))
    .sort((a, b) => a.l.dayNo - b.l.dayNo || a.at - b.at)
    .map(({ l }) =>
      kind === "WORKOUT"
        ? {
            dayNo: l.dayNo,
            exerciseId: l.thingId,
            sets: number(l.sets),
            reps: words(l.reps),
            weight: words(l.weight),
            minutes: number(l.minutes),
            restSeconds: number(l.restSeconds),
            note: words(l.note),
          }
        : {
            dayNo: l.dayNo,
            mealId: l.thingId,
            slot: l.slot,
            amount: words(l.amount),
            note: words(l.note),
          },
    );
}

/** The last day of a plan of so many weeks, both ends counted. */
export const endOfWeeks = (startsOn: string, weeks: number | null): string =>
  weeks === null || !startsOn ? "" : addDaysIso(startsOn, weeks * 7 - 1);

// ---------- Refusals ----------

const REFUSALS: [start: string, ar: string][] = [
  ["An exercise already has", "يوجد تمرين بهذا الاسم."],
  ["A meal already has", "توجد وجبة بهذا الاسم."],
  ["A template already has", "يوجد قالب بهذا الاسم."],
  [
    "The member already has a running plan",
    "للعضو خطة جارية من هذا النوع. افتحها أو استبدلها.",
  ],
  ["This plan has ended", "هذه الخطة منتهية ولا تُعدّل."],
  ["The plan ends before", "تاريخ النهاية قبل البداية."],
  ["This template is turned off", "هذا القالب موقوف."],
  ["Write the plan's goal", "اكتب هدف الخطة."],
  ["Write a note for the member", "اكتب ملاحظة للعضو."],
  ["Write the plan's last day", "اكتب آخر يوم في الخطة."],
  ["Add at least one line", "أضف سطراً واحداً على الأقل."],
  ["A plan holds at most", "عدد السطور أكبر من الحد، وهو 150."],
  ["This member's plans are not yours", "هذا العضو ليس من أعضائك."],
  ["Writing this member's plans", "تعديل خطط هذا العضو ليس ضمن دورك."],
  ["Restore the archived package", "الباقة مؤرشفة. أعدها أولاً."],
  ["The dates must be calendar dates", "تاريخ البداية بعد تاريخ النهاية."],
  ["Missing column", "ينقص الملف عمود إلزامي. نزّل النموذج وقارنه به."],
  ["Unknown columns", "في الملف أعمدة غير معروفة. نزّل النموذج وقارنه به."],
  ["No data rows", "الملف بلا صفوف."],
  ["At most", "عدد الصفوف أكبر من الحد، وهو 3000 في الملف الواحد."],
  ["CSV could not be read", "تعذرت قراءة الملف. احفظه بصيغة CSV من جديد."],
];

export function fitnessError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  if (!isArabic) return reason.message;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  if (known) return known[1];
  const off = / is turned off$/.exec(reason.message);
  return off
    ? `${reason.message.slice(0, off.index)}: موقوف في المكتبة.`
    : reason.message;
}

// ---------- From another page to this one ----------

export type FitnessVisit =
  { open: string } | { kind: Kind; member: { id: string; fullName: string } };
let visit: FitnessVisit | null = null;

/** Opens the page on one plan, or on a new plan for a member. */
export function goToFitness(where: FitnessVisit): void {
  visit = where;
  window.location.hash = "#/fitness";
}

/** Taken once, so the next time the page opens it starts at the list. */
export function takeFitnessVisit(): FitnessVisit | null {
  const taken = visit;
  visit = null;
  return taken;
}

// ---------- Import ----------

// The server names each mistake in English; here in Arabic. Column names stay as the file writes them.
const IMPORT_PROBLEMS: [pattern: RegExp, ar: string][] = [
  [/^required, 2 to 120 characters$/, "مطلوب، من حرفين إلى 120 حرفاً"],
  [/^at most (\d+) characters$/, "$1 حرفاً على الأكثر"],
  [/^a number from 0 to (\d+)$/, "رقم من 0 إلى $1"],
  [/^the same name twice in this file$/, "الاسم مكرر في الملف"],
  [/^one of .+$/, "قيمة غير معروفة. استخدم كلمات النموذج"],
  [/^starts with https:\/\/$/, "يبدأ الرابط بـ https://"],
];
export function importProblem(message: string, isArabic: boolean): string {
  const known = isArabic && IMPORT_PROBLEMS.find(([pattern]) => pattern.test(message));
  return known ? message.replace(known[0], known[1]) : message;
}
