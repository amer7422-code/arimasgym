import { BadRequestException } from "@nestjs/common";
import { parseCsv } from "../common/csv";
import type { ImportFitnessRowError } from "./fitness.response";
import {
  MEAL_SLOTS,
  MUSCLE_GROUPS,
  type FitnessKind,
  type MealSlot,
  type MuscleGroup,
} from "./fitness.rules";

// FIT-PLANS-02: exercises or meals from a CSV file, read apart from the database so it can be tested alone. Every row is
// checked first and one mistake keeps the whole file out. A name the library has already is left as it is and counted.

export const MAX_IMPORT_ROWS = 3000;
export const MEAL_COLUMNS = [
  "name",
  "time",
  "calories",
  "protein_g",
  "carbs_g",
  "fat_g",
  "contains",
  "ingredients",
  "preparation",
] as const;
export const EXERCISE_COLUMNS = [
  "name",
  "muscle",
  "equipment",
  "instructions",
  "video_url",
] as const;

// The words the screens show, beside the codes.
const SLOT_WORDS: Record<string, MealSlot> = {
  الإفطار: "BREAKFAST",
  إفطار: "BREAKFAST",
  فطور: "BREAKFAST",
  الغداء: "LUNCH",
  غداء: "LUNCH",
  العشاء: "DINNER",
  عشاء: "DINNER",
  "وجبة خفيفة": "SNACK",
  خفيفة: "SNACK",
  "أي وقت": "ANY",
  "any time": "ANY",
};
const MUSCLE_WORDS: Record<string, MuscleGroup> = {
  الصدر: "CHEST",
  صدر: "CHEST",
  الظهر: "BACK",
  ظهر: "BACK",
  الأكتاف: "SHOULDERS",
  أكتاف: "SHOULDERS",
  الذراعان: "ARMS",
  ذراع: "ARMS",
  الأرجل: "LEGS",
  أرجل: "LEGS",
  الأرداف: "GLUTES",
  أرداف: "GLUTES",
  "البطن والجذع": "CORE",
  بطن: "CORE",
  "الجسم كله": "FULL_BODY",
  "full body": "FULL_BODY",
  كارديو: "CARDIO",
  إطالة: "STRETCH",
  stretching: "STRETCH",
};

function choice<T extends string>(
  value: string,
  codes: readonly T[],
  words: Record<string, T>,
): T | undefined {
  return (
    codes.find((code) => code === value.toUpperCase()) ??
    words[value.toLowerCase()]
  );
}

export interface MealRow {
  name: string;
  slot: MealSlot;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  allergens: string | null;
  ingredients: string | null;
  preparation: string | null;
}
export interface ExerciseRow {
  name: string;
  muscleGroup: MuscleGroup;
  equipment: string | null;
  instructions: string | null;
  videoUrl: string | null;
}
export interface LibraryFile {
  rows: number;
  // In the library already, so nothing is done with them.
  known: number;
  meals: MealRow[];
  exercises: ExerciseRow[];
  errors: ImportFitnessRowError[];
}

export const nameKey = (name: string): string =>
  name.trim().replace(/\s+/g, " ").toLowerCase();

export function readLibraryFile(
  kind: FitnessKind,
  csv: string,
  inLibrary: ReadonlySet<string>,
): LibraryFile {
  let parsed;
  try {
    parsed = parseCsv(csv);
  } catch (error) {
    throw new BadRequestException(
      `CSV could not be read: ${(error as Error).message}`,
    );
  }
  const columns: readonly string[] =
    kind === "MEAL" ? MEAL_COLUMNS : EXERCISE_COLUMNS;
  const required = kind === "MEAL" ? ["name"] : ["name", "muscle"];
  for (const column of required)
    if (!parsed.headers.includes(column))
      throw new BadRequestException(`Missing column ${column}`);
  const unknown = parsed.headers.filter((h) => !columns.includes(h));
  if (unknown.length > 0)
    throw new BadRequestException(`Unknown columns: ${unknown.join(", ")}`);
  if (parsed.rows.length === 0) throw new BadRequestException("No data rows");
  if (parsed.rows.length > MAX_IMPORT_ROWS)
    throw new BadRequestException(`At most ${MAX_IMPORT_ROWS} rows per import`);

  const file: LibraryFile = {
    rows: parsed.rows.length,
    known: 0,
    meals: [],
    exercises: [],
    errors: [],
  };
  const seen = new Set<string>();
  parsed.rows.forEach((row, index) => {
    const err = (field: string, message: string) =>
      file.errors.push({ row: index + 1, field, message });
    const words = (field: string, limit: number): string | null => {
      const value = (row[field] ?? "").trim();
      if (value.length > limit) err(field, `at most ${limit} characters`);
      return value || null;
    };
    // Figures from another system often carry decimals; the library keeps whole numbers.
    const figure = (field: string, high: number): number | null => {
      const value = (row[field] ?? "").trim();
      if (!value) return null;
      const number = Number(value);
      if (!Number.isFinite(number) || number < 0 || number > high) {
        err(field, `a number from 0 to ${high}`);
        return null;
      }
      return Math.round(number);
    };

    const name = (row.name ?? "").trim();
    if (name.length < 2 || name.length > 120)
      err("name", "required, 2 to 120 characters");
    const key = nameKey(name);
    if (key && seen.has(key)) err("name", "the same name twice in this file");
    seen.add(key);
    const known = inLibrary.has(key);
    if (known) file.known += 1;

    if (kind === "MEAL") {
      const time = (row.time ?? "").trim();
      const slot = time ? choice(time, MEAL_SLOTS, SLOT_WORDS) : "ANY";
      if (!slot) err("time", `one of ${MEAL_SLOTS.join(", ")}`);
      const meal: MealRow = {
        name,
        slot: slot ?? "ANY",
        calories: figure("calories", 5000),
        proteinG: figure("protein_g", 500),
        carbsG: figure("carbs_g", 1000),
        fatG: figure("fat_g", 500),
        allergens: words("contains", 200),
        ingredients: words("ingredients", 2000),
        preparation: words("preparation", 2000),
      };
      if (!known) file.meals.push(meal);
      return;
    }
    const muscleGroup = choice(
      (row.muscle ?? "").trim(),
      MUSCLE_GROUPS,
      MUSCLE_WORDS,
    );
    if (!muscleGroup) err("muscle", `one of ${MUSCLE_GROUPS.join(", ")}`);
    const videoUrl = words("video_url", 500);
    if (videoUrl && !/^https:\/\/\S+$/.test(videoUrl))
      err("video_url", "starts with https://");
    const exercise: ExerciseRow = {
      name,
      muscleGroup: muscleGroup ?? "FULL_BODY",
      equipment: words("equipment", 80),
      instructions: words("instructions", 2000),
      videoUrl,
    };
    if (!known) file.exercises.push(exercise);
  });
  return file;
}
