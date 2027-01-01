import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { PaginationDto } from "../common/pagination";
import {
  FITNESS_KINDS,
  MAX_DAYS,
  MAX_ITEMS,
  MEAL_SLOTS,
  MUSCLE_GROUPS,
  type FitnessKind,
  type MealSlot,
  type MuscleGroup,
} from "./fitness.rules";

const clean = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
// An empty box means "nothing", so a form can clear what it wrote before.
const cleanOrNull = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() || null : value;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const LINK = /^https:\/\/[^\s]+$/;
const given = (_: object, value: unknown) => value !== undefined;
const filled = (_: object, value: unknown) =>
  value !== undefined && value !== null;

// FIT-PLANS-01.

// ---------- Library ----------

export class CreateExerciseDto {
  @IsString() @Transform(clean) @Length(2, 120) name!: string;
  @IsIn(MUSCLE_GROUPS) muscleGroup!: MuscleGroup;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(80)
  equipment?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(2000)
  instructions?: string | null;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @MaxLength(500)
  @Matches(LINK, { message: "videoUrl must start with https://" })
  videoUrl?: string | null;
}

export class UpdateExerciseDto {
  @ValidateIf(given)
  @IsString()
  @Transform(clean)
  @Length(2, 120)
  name?: string;
  @ValidateIf(given) @IsIn(MUSCLE_GROUPS) muscleGroup?: MuscleGroup;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(80)
  equipment?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(2000)
  instructions?: string | null;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @MaxLength(500)
  @Matches(LINK, { message: "videoUrl must start with https://" })
  videoUrl?: string | null;
  @ValidateIf(given) @IsBoolean() isActive?: boolean;
}

export class CreateMealDto {
  @IsString() @Transform(clean) @Length(2, 120) name!: string;
  @IsIn(MEAL_SLOTS) slot!: MealSlot;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(2000)
  ingredients?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(2000)
  preparation?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(200)
  allergens?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(5000) calories?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(500) proteinG?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(1000) carbsG?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(500) fatG?: number | null;
}

export class UpdateMealDto {
  @ValidateIf(given)
  @IsString()
  @Transform(clean)
  @Length(2, 120)
  name?: string;
  @ValidateIf(given) @IsIn(MEAL_SLOTS) slot?: MealSlot;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(2000)
  ingredients?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(2000)
  preparation?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(200)
  allergens?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(5000) calories?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(500) proteinG?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(1000) carbsG?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(500) fatG?: number | null;
  @ValidateIf(given) @IsBoolean() isActive?: boolean;
}

// ---------- Lines, templates and plans ----------

export class FitnessLineDto {
  @IsInt() @Min(1) @Max(MAX_DAYS) dayNo!: number;
  @IsOptional() @IsUUID() exerciseId?: string | null;
  @IsOptional() @IsUUID() mealId?: string | null;
  @IsOptional() @IsIn(MEAL_SLOTS) slot?: MealSlot | null;
  @IsOptional() @IsInt() @Min(1) @Max(50) sets?: number | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(20)
  reps?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(30)
  weight?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(600) minutes?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(3600) restSeconds?: number | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(60)
  amount?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(300)
  note?: string | null;
}

export class ListTemplatesDto {
  @IsOptional() @IsIn(FITNESS_KINDS) kind?: FitnessKind;
}

export class UpdateFitnessTemplateDto {
  @IsString() @Transform(clean) @Length(2, 120) name!: string;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(160)
  goal?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(2000)
  note?: string | null;
  @IsInt() @Min(1) @Max(MAX_DAYS) days!: number;
  @IsOptional() @IsInt() @Min(1) @Max(52) weeks?: number | null;
  @ValidateIf(given) @IsBoolean() isActive?: boolean;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => FitnessLineDto)
  lines!: FitnessLineDto[];
}

export class CreateFitnessTemplateDto extends UpdateFitnessTemplateDto {
  @IsIn(FITNESS_KINDS) kind!: FitnessKind;
}

export class UpdateFitnessPlanDto {
  @IsString() @Transform(clean) @Length(2, 120) name!: string;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(160)
  goal?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(2000)
  note?: string | null;
  @IsInt() @Min(1) @Max(MAX_DAYS) days!: number;
  @IsISO8601({ strict: true }) @Matches(DAY) startsOn!: string;
  @ValidateIf(filled)
  @IsISO8601({ strict: true })
  @Matches(DAY)
  endsOn?: string | null;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => FitnessLineDto)
  lines!: FitnessLineDto[];
}

export class CreateFitnessPlanDto extends UpdateFitnessPlanDto {
  @IsUUID() memberId!: string;
  @IsIn(FITNESS_KINDS) kind!: FitnessKind;
  @IsOptional() @IsUUID() templateId?: string | null;
  // The member's running plan of this kind ends now. Without it a second plan is refused.
  @IsOptional() @IsBoolean() replace?: boolean;
}

export const PLAN_VIEWS = ["active", "ending", "ended"] as const;
export type PlanView = (typeof PLAN_VIEWS)[number];

export class ListFitnessPlansDto extends PaginationDto {
  @IsUUID() branchId!: string;
  @IsIn(FITNESS_KINDS) kind!: FitnessKind;
  @IsOptional() @IsIn(PLAN_VIEWS) view?: PlanView;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(100) q?: string;
  // FIT-PLANS-02: the days the plan was written on, both ends counted, in the branch's time.
  @IsOptional() @IsISO8601({ strict: true }) @Matches(DAY) from?: string;
  @IsOptional() @IsISO8601({ strict: true }) @Matches(DAY) to?: string;
  // Meal plans: calories a day. A plan whose meals have no figures is left out once either is given.
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(20000) minCalories?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(20000) maxCalories?: number;
  // Workout plans: whether some exercise has a video link.
  @IsOptional() @IsIn(["yes", "no"]) video?: "yes" | "no";
}

export class FitnessPlanFiguresDto {
  @IsUUID() branchId!: string;
  @IsIn(FITNESS_KINDS) kind!: FitnessKind;
  @IsOptional() @Type(() => Number) @IsIn([7, 30, 90]) days?: number;
}

export class ImportFitnessLibraryDto {
  @IsIn(FITNESS_KINDS) kind!: FitnessKind;
  @IsBoolean() dryRun!: boolean;
  // The CSV file's content as text (UTF-8). Columns: library-import.ts.
  @IsString() @MaxLength(4_000_000) csv!: string;
}

export class MembersWithoutPlanDto extends PaginationDto {
  @IsUUID() branchId!: string;
  @IsIn(FITNESS_KINDS) kind!: FitnessKind;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(100) q?: string;
}

export class SetPackageTemplatesDto {
  @ValidateIf(filled) @IsUUID() workoutTemplateId!: string | null;
  @ValidateIf(filled) @IsUUID() mealTemplateId!: string | null;
}
