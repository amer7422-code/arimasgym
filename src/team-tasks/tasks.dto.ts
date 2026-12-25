import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { PaginationDto } from "../common/pagination";
import {
  MAX_STEPS,
  NEXT_STATUSES,
  TASK_PRIORITIES,
  TASK_REPEATS,
  type NextStatus,
  type TaskPriority,
  type TaskRepeat,
} from "./tasks.rules";

const clean = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
// An empty box means "nothing", so a form can clear what it wrote before.
const cleanOrNull = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() || null : value;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID =
  "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const given = (_: object, value: unknown) => value !== undefined;
const filled = (_: object, value: unknown) =>
  value !== undefined && value !== null;

// TASKS-01.

export class CreateTaskDto {
  @IsUUID() branchId!: string;
  @IsString() @Transform(clean) @Length(3, 160) title!: string;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(2000)
  details?: string | null;
  @ValidateIf(given) @IsIn(TASK_PRIORITIES) priority?: TaskPriority;
  // Left out, whoever takes it does it.
  @ValidateIf(filled) @IsUUID() assignedToId?: string | null;
  @ValidateIf(filled) @Matches(DAY) dueOn?: string | null;
  @ValidateIf(given) @IsIn(TASK_REPEATS) repeat?: TaskRepeat;
  @ValidateIf(given)
  @IsArray()
  @ArrayMaxSize(MAX_STEPS)
  @IsString({ each: true })
  @Length(1, 160, { each: true })
  steps?: string[];
  // What it is about: a member, or a complaint or suggestion.
  @ValidateIf(filled) @IsUUID() memberId?: string | null;
  @ValidateIf(filled) @IsUUID() feedbackId?: string | null;
}

export class TaskStepDto {
  // A step that is there already keeps its tick; without an id it is a new one.
  @ValidateIf(filled) @IsUUID() id?: string | null;
  @IsString() @Transform(clean) @Length(1, 160) title!: string;
}

export class UpdateTaskDto {
  @ValidateIf(given)
  @IsString()
  @Transform(clean)
  @Length(3, 160)
  title?: string;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(2000)
  details?: string | null;
  @ValidateIf(given) @IsIn(TASK_PRIORITIES) priority?: TaskPriority;
  @ValidateIf(filled) @Matches(DAY) dueOn?: string | null;
  @ValidateIf(given) @IsIn(TASK_REPEATS) repeat?: TaskRepeat;
  // The whole list in its order; a step left out is taken off.
  @ValidateIf(given)
  @IsArray()
  @ArrayMaxSize(MAX_STEPS)
  @ArrayUnique((step: TaskStepDto) => step.id ?? step)
  @ValidateNested({ each: true })
  @Type(() => TaskStepDto)
  steps?: TaskStepDto[];
}

export class AssignTaskDto {
  // Null leaves it to whoever takes it.
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  assignedToId!: string | null;
}

export class TaskNoteDto {
  @IsString() @Transform(clean) @Length(2, 2000) note!: string;
}

export class TaskStatusDto {
  @IsIn(NEXT_STATUSES) status!: NextStatus;
  // Why, when cancelling; otherwise anything worth keeping.
  @IsOptional()
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(2000)
  note?: string | null;
}

export class TickStepDto {
  @IsBoolean() done!: boolean;
}

export const TASK_VIEWS = ["mine", "team", "open", "closed", "all"] as const;
export type TaskView = (typeof TASK_VIEWS)[number];
export const TASK_DUE = ["overdue", "today", "week"] as const;
export type TaskDue = (typeof TASK_DUE)[number];

export class ListTasksDto extends PaginationDto {
  @IsUUID() branchId!: string;
  // mine (open and given to the caller, the default), team (open and nobody has them), open, closed, or all.
  @IsOptional() @IsIn(TASK_VIEWS) view?: TaskView;
  @IsOptional() @IsIn(TASK_PRIORITIES) priority?: TaskPriority;
  // A staff member, or "none" for the tasks nobody has.
  @IsOptional() @Matches(new RegExp(`^(none|${UUID})$`)) assignedTo?: string;
  // Open ones past their day, due today, or due in the seven days that start today.
  @IsOptional() @IsIn(TASK_DUE) due?: TaskDue;
  // "1" keeps only the ones that repeat.
  @IsOptional() @IsIn(["1"]) repeating?: "1";
  @IsOptional() @IsUUID() memberId?: string;
  @IsOptional() @IsUUID() feedbackId?: string;
  // Its number, or part of its words.
  @IsOptional() @IsString() @Transform(clean) @MaxLength(80) q?: string;
}

export class TaskBranchDto {
  @IsUUID() branchId!: string;
}
