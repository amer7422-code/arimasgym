import type { StaffClassification } from "@prisma/client";
import type { PlanEmployee } from "../shifts.service";
import type {
  ApplicantStage,
  DocumentAttention,
  DocumentState,
  TrainingState,
  WarningLevel,
} from "./people.rules";

// HR-PEOPLE-09. Days are YYYY-MM-DD, moments are ISO date-times.
export interface PersonName {
  id: string;
  name: string | null;
}

export interface EmployeeName {
  employeeProfileId: string;
  fullName: string;
}

export interface HrFileInfo {
  fileName: string;
  contentType: string;
  byteSize: number;
}

export interface HrFileContent extends HrFileInfo {
  dataBase64: string;
}

export interface OpeningResponse {
  id: string;
  branchId: string;
  title: string;
  classification: StaffClassification | null;
  positions: number;
  description: string | null;
  closesOn: string | null;
  status: "OPEN" | "CLOSED";
  createdAt: string;
  /** How many applicants stand in each stage. */
  stages: Record<ApplicantStage, number>;
}

export interface ApplicantRow {
  id: string;
  openingId: string;
  openingTitle: string;
  branchId: string;
  fullName: string;
  phone: string;
  email: string | null;
  source: string | null;
  note: string | null;
  stage: ApplicantStage;
  interviewAt: string | null;
  rating: number | null;
  cv: HrFileInfo | null;
  employeeProfileId: string | null;
  createdAt: string;
  stageChangedAt: string;
}

export interface ApplicantResponse extends ApplicantRow {
  history: {
    id: string;
    fromStage: ApplicantStage | null;
    toStage: ApplicantStage;
    note: string | null;
    by: PersonName;
    at: string;
  }[];
  /** What the reader may do with them now. */
  actions: { edit: boolean; hire: boolean; createEmployeeFile: boolean };
}

export interface DocumentTypeResponse {
  id: string;
  nameAr: string;
  nameEn: string;
  isRequired: boolean;
  hasExpiry: boolean;
  isActive: boolean;
}

export interface DocumentResponse {
  id: string;
  employeeProfileId: string;
  type: { id: string; nameAr: string; nameEn: string };
  issuedOn: string | null;
  expiresOn: string | null;
  state: DocumentState;
  note: string | null;
  file: HrFileInfo | null;
  createdBy: PersonName;
  createdAt: string;
}

export interface DocumentsOverview {
  branchId: string;
  today: string;
  types: DocumentTypeResponse[];
  rows: {
    employee: PlanEmployee;
    documents: DocumentResponse[];
    attention: DocumentAttention;
  }[];
}

export interface WarningResponse {
  id: string;
  employee: EmployeeName;
  branchId: string;
  branchName: string;
  level: WarningLevel;
  happenedOn: string;
  reason: string;
  requiredAction: string | null;
  endsOn: string | null;
  status: "ISSUED" | "WITHDRAWN";
  /** Issued, and its last day has not passed. */
  counts: boolean;
  issuedBy: PersonName;
  issuedAt: string;
  acknowledgedAt: string | null;
  employeeReply: string | null;
  withdrawnBy: PersonName | null;
  withdrawnAt: string | null;
  withdrawnReason: string | null;
  canWithdraw: boolean;
}

export interface CourseResponse {
  id: string;
  name: string;
  description: string | null;
  link: string | null;
  validMonths: number | null;
  isActive: boolean;
}

export interface AssignmentResponse {
  id: string;
  course: { id: string; name: string; link: string | null };
  employee: EmployeeName;
  branchId: string;
  dueOn: string | null;
  state: TrainingState;
  assignedBy: PersonName;
  assignedAt: string;
  reportedAt: string | null;
  completedOn: string | null;
  score: number | null;
  note: string | null;
  validUntil: string | null;
  canDecide: boolean;
}

export interface AssignTrainingResponse {
  assigned: number;
  /** Already taking this course, so nothing new was made for them. */
  skipped: EmployeeName[];
}

export interface AnnouncementResponse {
  id: string;
  branch: { id: string; name: string } | null;
  title: string;
  body: string;
  audience: StaffClassification[];
  mustRead: boolean;
  endsOn: string | null;
  status: "PUBLISHED" | "ARCHIVED";
  createdBy: PersonName;
  createdAt: string;
  /** Over the staff the reader may see. */
  readers: { read: number; total: number };
  canArchive: boolean;
}

export interface AnnouncementReader {
  userId: string;
  name: string | null;
  readAt: string | null;
}

export interface MyRecordsResponse {
  /** Null when the account has no employee file; announcements reach it all the same. */
  employeeProfileId: string | null;
  today: string;
  announcements: {
    id: string;
    branchName: string | null;
    title: string;
    body: string;
    mustRead: boolean;
    createdAt: string;
    readAt: string | null;
  }[];
  warnings: Omit<WarningResponse, "canWithdraw" | "withdrawnBy">[];
  training: Omit<AssignmentResponse, "canDecide">[];
  documents: Pick<
    DocumentResponse,
    "id" | "type" | "issuedOn" | "expiresOn" | "state"
  >[];
  /** What still waits for this person: announcements they must read, warnings to acknowledge and late training. */
  waiting: { announcements: number; warnings: number; training: number };
}
