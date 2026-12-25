import type { PageResult } from "../common/pagination";
import type {
  CalorieBand,
  DayTotal,
  FitnessKind,
  FitnessPlanState,
} from "./fitness.rules";

// FIT-PLANS-01.
export interface PersonName {
  id: string;
  name: string | null;
}

export interface ExerciseResponse {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string | null;
  instructions: string | null;
  videoUrl: string | null;
  isActive: boolean;
}

export interface MealResponse {
  id: string;
  name: string;
  slot: string;
  ingredients: string | null;
  preparation: string | null;
  allergens: string | null;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  isActive: boolean;
}

// One line of a template or a plan with what the library says about it, so a phone can show it without another call.
export interface FitnessLineResponse {
  dayNo: number;
  exerciseId: string | null;
  mealId: string | null;
  name: string;
  slot: string | null;
  sets: number | null;
  reps: string | null;
  weight: string | null;
  minutes: number | null;
  restSeconds: number | null;
  amount: string | null;
  note: string | null;
  exercise: ExerciseResponse | null;
  meal: MealResponse | null;
}

export interface FitnessTemplateSummary {
  id: string;
  kind: FitnessKind;
  name: string;
  goal: string | null;
  days: number;
  weeks: number | null;
  isActive: boolean;
  lineCount: number;
  // How many packages give this template on a sale.
  packageCount: number;
  createdBy: PersonName;
  // FIT-PLANS-02: calories a day, over the days whose meals have figures. Null for workouts and when none has.
  dailyCalories: number | null;
}

export interface FitnessTemplateResponse extends FitnessTemplateSummary {
  note: string | null;
  lines: FitnessLineResponse[];
  totals: DayTotal[];
}

export interface FitnessPlanSummary {
  id: string;
  kind: FitnessKind;
  name: string;
  goal: string | null;
  days: number;
  startsOn: string;
  endsOn: string | null;
  state: FitnessPlanState;
  lineCount: number;
  member: { id: string; memberNo: number; fullName: string };
  createdBy: PersonName;
  createdAt: string;
  // A sale of a package gave this plan.
  fromPackage: boolean;
  endedAt: string | null;
}

export interface FitnessPlanResponse extends FitnessPlanSummary {
  note: string | null;
  endedBy: PersonName | null;
  canManage: boolean;
  lines: FitnessLineResponse[];
  totals: DayTotal[];
}

export interface FitnessPlanRow extends FitnessPlanSummary {
  // FIT-PLANS-02: calories a day, as in FitnessTemplateSummary.
  dailyCalories: number | null;
}
export type FitnessPlanPageResponse = PageResult<FitnessPlanRow>;

// FIT-PLANS-02: the figures over the plans of one kind that the caller may see at a branch.
export interface FitnessPlanFiguresResponse {
  kind: FitnessKind;
  // How many days, today included, `written`, `fromPackage` and `writers` count.
  days: number;
  running: number;
  writtenThisWeek: number;
  // Members with a running subscription, and those of them with a running plan of this kind.
  subscribedMembers: number;
  membersWithPlan: number;
  averageDailyCalories: number | null;
  // Running workout plans with at least one exercise that has a video link.
  withVideo: number;
  written: number;
  fromPackage: number;
  writers: (PersonName & { count: number })[];
  // What the most running plans hold.
  most: { name: string; count: number }[];
  calorieBands: CalorieBand[];
  months: { month: string; count: number }[];
}

export interface ImportFitnessRowError {
  row: number;
  field: string;
  message: string;
}
export interface ImportFitnessLibraryResponse {
  dryRun: boolean;
  ok: boolean;
  imported: number;
  summary: { rows: number; alreadyThere: number };
  errors: ImportFitnessRowError[];
}

export interface MemberWithoutPlan {
  id: string;
  memberNo: number;
  fullName: string;
  planName: string;
  endDate: string;
  trainerName: string | null;
}
export type MembersWithoutPlanPageResponse = PageResult<MemberWithoutPlan>;

export interface MemberFitnessPlansResponse {
  memberId: string;
  canManage: boolean;
  plans: FitnessPlanSummary[];
}

export interface PackageTemplateChoice {
  id: string;
  name: string;
  days: number;
  weeks: number | null;
  isActive: boolean;
}

export interface PackageFitnessTemplatesResponse {
  planId: string;
  // Whether a sale gives them to the member (Settings, package policy).
  assignOnSale: boolean;
  workout: PackageTemplateChoice | null;
  meal: PackageTemplateChoice | null;
}

// What the member app shows: the member's own plans, without who wrote them.
export interface MemberAppFitnessPlan {
  id: string;
  kind: FitnessKind;
  name: string;
  goal: string | null;
  note: string | null;
  days: number;
  startsOn: string;
  endsOn: string | null;
  state: FitnessPlanState;
  lines: FitnessLineResponse[];
  totals: DayTotal[];
}
