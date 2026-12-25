import { StaffClassification } from "@prisma/client";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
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
import { PaginationDto } from "../../common/pagination";
import {
  APPLICANT_STAGES,
  HR_FILE_TYPES,
  MOVABLE_STAGES,
  WARNING_LEVELS,
  type ApplicantStage,
  type MovableStage,
  type WarningLevel,
} from "./people.rules";

const clean = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
// An empty box means "nothing", so a form can clear what it wrote before.
const cleanOrNull = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() || null : value;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const PHONE = /^\+?[0-9 ()-]{6,40}$/;
const given = (_: object, value: unknown) => value !== undefined;
const filled = (_: object, value: unknown) =>
  value !== undefined && value !== null;

// HR-PEOPLE-09.
export class HrFileDto {
  @IsString() @Transform(clean) @Length(1, 200) name!: string;
  @IsIn(HR_FILE_TYPES) contentType!: string;
  // 3 MB of bytes are 4 million characters.
  @IsString() @MaxLength(4_000_004) dataBase64!: string;
}

export class PeopleBranchDto {
  @IsUUID() branchId!: string;
}

// ---------- Hiring ----------

export class ListOpeningsDto extends PeopleBranchDto {
  @IsOptional() @IsIn(["OPEN", "CLOSED"]) status?: "OPEN" | "CLOSED";
}

export class CreateOpeningDto extends PeopleBranchDto {
  @IsString() @Transform(clean) @Length(2, 120) title!: string;
  @IsOptional()
  @IsEnum(StaffClassification)
  classification?: StaffClassification | null;
  @IsInt() @Min(1) @Max(99) positions!: number;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(2000)
  description?: string | null;
  @IsOptional()
  @Matches(DAY, { message: "closesOn must be YYYY-MM-DD" })
  closesOn?: string | null;
}

export class UpdateOpeningDto {
  @ValidateIf(given)
  @IsString()
  @Transform(clean)
  @Length(2, 120)
  title?: string;
  @IsOptional()
  @IsEnum(StaffClassification)
  classification?: StaffClassification | null;
  @ValidateIf(given) @IsInt() @Min(1) @Max(99) positions?: number;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(2000)
  description?: string | null;
  @IsOptional()
  @Matches(DAY, { message: "closesOn must be YYYY-MM-DD" })
  closesOn?: string | null;
  @ValidateIf(given) @IsIn(["OPEN", "CLOSED"]) status?: "OPEN" | "CLOSED";
}

export class ListApplicantsDto extends PaginationDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsUUID() openingId?: string;
  @IsOptional() @IsIn(APPLICANT_STAGES) stage?: ApplicantStage;
  // Name or phone.
  @IsOptional() @IsString() @Transform(clean) @MaxLength(100) q?: string;
}

export class CreateApplicantDto {
  @IsUUID() openingId!: string;
  @IsString() @Transform(clean) @Length(2, 120) fullName!: string;
  @IsString() @Transform(clean) @Matches(PHONE) phone!: string;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsEmail()
  @MaxLength(160)
  email?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(80)
  source?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(1000)
  note?: string | null;
  @IsOptional() @ValidateNested() @Type(() => HrFileDto) cv?: HrFileDto;
}

export class UpdateApplicantDto {
  @ValidateIf(given)
  @IsString()
  @Transform(clean)
  @Length(2, 120)
  fullName?: string;
  @ValidateIf(given)
  @IsString()
  @Transform(clean)
  @Matches(PHONE)
  phone?: string;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsEmail()
  @MaxLength(160)
  email?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(80)
  source?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(1000)
  note?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(5) rating?: number | null;
}

// file null takes the CV away.
export class SetApplicantCvDto {
  @ValidateIf(filled)
  @ValidateNested()
  @Type(() => HrFileDto)
  file!: HrFileDto | null;
}

export class MoveApplicantDto {
  @IsIn(MOVABLE_STAGES) stage!: MovableStage;
  // Only with INTERVIEW.
  @IsOptional() @IsISO8601({ strict: true }) interviewAt?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(500)
  note?: string | null;
}

// Either the login account just made for them, or a title and first day for an employee file without a login.
export class HireApplicantDto {
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsString() @Transform(clean) @Length(2, 120) title?: string;
  @IsOptional()
  @Matches(DAY, { message: "startsOn must be YYYY-MM-DD" })
  startsOn?: string;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(500)
  note?: string | null;
}

// ---------- Documents ----------

export class CreateDocumentTypeDto {
  @IsString() @Transform(clean) @Length(2, 80) nameAr!: string;
  @IsString() @Transform(clean) @Length(2, 80) nameEn!: string;
  @IsBoolean() isRequired!: boolean;
  @IsBoolean() hasExpiry!: boolean;
}

export class UpdateDocumentTypeDto {
  @ValidateIf(given)
  @IsString()
  @Transform(clean)
  @Length(2, 80)
  nameAr?: string;
  @ValidateIf(given)
  @IsString()
  @Transform(clean)
  @Length(2, 80)
  nameEn?: string;
  @ValidateIf(given) @IsBoolean() isRequired?: boolean;
  @ValidateIf(given) @IsBoolean() hasExpiry?: boolean;
  @ValidateIf(given) @IsBoolean() isActive?: boolean;
}

export class AddDocumentDto {
  @IsUUID() employeeProfileId!: string;
  @IsUUID() typeId!: string;
  @IsOptional()
  @Matches(DAY, { message: "issuedOn must be YYYY-MM-DD" })
  issuedOn?: string | null;
  @IsOptional()
  @Matches(DAY, { message: "expiresOn must be YYYY-MM-DD" })
  expiresOn?: string | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(500)
  note?: string | null;
  @IsOptional() @ValidateNested() @Type(() => HrFileDto) file?: HrFileDto;
}

export class RemoveDocumentDto {
  @IsString() @Transform(clean) @Length(3, 300) reason!: string;
}

// ---------- Warnings ----------

export class ListWarningsDto extends PaginationDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsUUID() employeeProfileId?: string;
  // '1' keeps only the ones that still count.
  @IsOptional() @IsIn(["1"]) counting?: "1";
}

export class IssueWarningDto extends PeopleBranchDto {
  @IsUUID() employeeProfileId!: string;
  @IsIn(WARNING_LEVELS) level!: WarningLevel;
  @Matches(DAY, { message: "happenedOn must be YYYY-MM-DD" })
  happenedOn!: string;
  @IsString() @Transform(clean) @Length(5, 1000) reason!: string;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(1000)
  requiredAction?: string | null;
  // The last day it counts; without it, it counts for good.
  @IsOptional()
  @Matches(DAY, { message: "endsOn must be YYYY-MM-DD" })
  endsOn?: string | null;
}

export class WithdrawWarningDto {
  @IsString() @Transform(clean) @Length(3, 500) reason!: string;
}

export class AcknowledgeWarningDto {
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(1000)
  reply?: string | null;
}

// ---------- Training ----------

const LINK = /^https:\/\/[^\s]+$/;

export class CreateCourseDto {
  @IsString() @Transform(clean) @Length(2, 120) name!: string;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(1000)
  description?: string | null;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @MaxLength(500)
  @Matches(LINK, { message: "link must start with https://" })
  link?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(120) validMonths?: number | null;
}

export class UpdateCourseDto {
  @ValidateIf(given)
  @IsString()
  @Transform(clean)
  @Length(2, 120)
  name?: string;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(1000)
  description?: string | null;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @MaxLength(500)
  @Matches(LINK, { message: "link must start with https://" })
  link?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(120) validMonths?: number | null;
  @ValidateIf(given) @IsBoolean() isActive?: boolean;
}

export class ListAssignmentsDto extends PaginationDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsUUID() courseId?: string;
  @IsOptional()
  @IsIn(["OPEN", "REPORTED", "COMPLETED"])
  show?: "OPEN" | "REPORTED" | "COMPLETED";
}

export class AssignTrainingDto extends PeopleBranchDto {
  @IsUUID() courseId!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  employeeProfileIds!: string[];
  @IsOptional()
  @Matches(DAY, { message: "dueOn must be YYYY-MM-DD" })
  dueOn?: string | null;
}

export class CompleteTrainingDto {
  @Matches(DAY, { message: "completedOn must be YYYY-MM-DD" })
  completedOn!: string;
  @IsOptional() @IsInt() @Min(0) @Max(100) score?: number | null;
  @IsOptional()
  @IsString()
  @Transform(cleanOrNull)
  @MaxLength(500)
  note?: string | null;
}

// ---------- Announcements ----------

export class ListAnnouncementsDto extends PaginationDto {
  @IsUUID() branchId!: string;
}

export class PublishAnnouncementDto {
  // Left out or null: every branch, which needs the permission for all branches.
  @IsOptional() @IsUUID() branchId?: string | null;
  @IsString() @Transform(clean) @Length(3, 160) title!: string;
  @IsString() @Transform(clean) @Length(3, 4000) body!: string;
  // Empty: everybody.
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsEnum(StaffClassification, { each: true })
  audience!: StaffClassification[];
  @IsBoolean() mustRead!: boolean;
  @IsOptional()
  @Matches(DAY, { message: "endsOn must be YYYY-MM-DD" })
  endsOn?: string | null;
}
