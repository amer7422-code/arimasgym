import { useEffect, useState } from "react";
import { ApiError, apiRequest } from "../../api/client";
import { formatDate } from "../../shared/formatters";
import type { StatusBadgeProps } from "../../shared/ui/Controls";
import { query, type PlanEmployee } from "../hr/hrShared";
import { csvText } from "../hr/staffScreensShared";

// HR-PEOPLE-09: the shapes of the /hr/openings, applicants, documents, warnings, courses, training, announcements and
// my-records routes, with the words the staff affairs screens share. Shapes follow docs/openapi.json.

export type Classification =
  "TRAINER" | "SALES" | "ADMIN" | "TEAM_LEAD" | "OTHER";
export type Person = { id: string; name: string | null };
export type EmployeeName = { employeeProfileId: string; fullName: string };
export type FileInfo = {
  fileName: string;
  contentType: string;
  byteSize: number;
};
export type FileContent = FileInfo & { dataBase64: string };
export type FileToSend = {
  name: string;
  contentType: string;
  dataBase64: string;
};
export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};

export type Stage =
  "NEW" | "INTERVIEW" | "OFFER" | "HIRED" | "REJECTED" | "WITHDRAWN";
export type Opening = {
  id: string;
  branchId: string;
  title: string;
  classification: Classification | null;
  positions: number;
  description: string | null;
  closesOn: string | null;
  status: "OPEN" | "CLOSED";
  createdAt: string;
  stages: Record<Stage, number>;
};
export type ApplicantRow = {
  id: string;
  openingId: string;
  openingTitle: string;
  branchId: string;
  fullName: string;
  phone: string;
  email: string | null;
  source: string | null;
  note: string | null;
  stage: Stage;
  interviewAt: string | null;
  rating: number | null;
  cv: FileInfo | null;
  employeeProfileId: string | null;
  createdAt: string;
  stageChangedAt: string;
};
export type Applicant = ApplicantRow & {
  history: {
    id: string;
    fromStage: Stage | null;
    toStage: Stage;
    note: string | null;
    by: Person;
    at: string;
  }[];
  actions: { edit: boolean; hire: boolean; createEmployeeFile: boolean };
};

export type DocumentType = {
  id: string;
  nameAr: string;
  nameEn: string;
  isRequired: boolean;
  hasExpiry: boolean;
  isActive: boolean;
};
export type DocumentState = "VALID" | "EXPIRING" | "EXPIRED";
export type StaffDocument = {
  id: string;
  employeeProfileId: string;
  type: { id: string; nameAr: string; nameEn: string };
  issuedOn: string | null;
  expiresOn: string | null;
  state: DocumentState;
  note: string | null;
  file: FileInfo | null;
  createdBy: Person;
  createdAt: string;
};
export type DocumentsRow = {
  employee: PlanEmployee;
  documents: StaffDocument[];
  attention: { missing: string[]; expiring: string[]; expired: string[] };
};
export type DocumentsOverview = {
  branchId: string;
  today: string;
  types: DocumentType[];
  rows: DocumentsRow[];
};

export type WarningLevel = "VERBAL" | "WRITTEN" | "FINAL";
export type Warning = {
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
  counts: boolean;
  issuedBy: Person;
  issuedAt: string;
  acknowledgedAt: string | null;
  employeeReply: string | null;
  withdrawnBy: Person | null;
  withdrawnAt: string | null;
  withdrawnReason: string | null;
  canWithdraw: boolean;
};

export type Course = {
  id: string;
  name: string;
  description: string | null;
  link: string | null;
  validMonths: number | null;
  isActive: boolean;
};
export type TrainingState =
  "ASSIGNED" | "OVERDUE" | "REPORTED" | "COMPLETED" | "LAPSED" | "CANCELLED";
export type Assignment = {
  id: string;
  course: { id: string; name: string; link: string | null };
  employee: EmployeeName;
  branchId: string;
  dueOn: string | null;
  state: TrainingState;
  assignedBy: Person;
  assignedAt: string;
  reportedAt: string | null;
  completedOn: string | null;
  score: number | null;
  note: string | null;
  validUntil: string | null;
  canDecide: boolean;
};

export type Announcement = {
  id: string;
  branch: { id: string; name: string } | null;
  title: string;
  body: string;
  audience: Classification[];
  mustRead: boolean;
  endsOn: string | null;
  status: "PUBLISHED" | "ARCHIVED";
  createdBy: Person;
  createdAt: string;
  readers: { read: number; total: number };
  canArchive: boolean;
};
export type AnnouncementReader = {
  userId: string;
  name: string | null;
  readAt: string | null;
};

export type MyRecords = {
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
  warnings: Omit<Warning, "canWithdraw" | "withdrawnBy">[];
  training: Omit<Assignment, "canDecide">[];
  documents: Pick<
    StaffDocument,
    "id" | "type" | "issuedOn" | "expiresOn" | "state"
  >[];
  waiting: { announcements: number; warnings: number; training: number };
};

// ---------- Words ----------

type Words = { ar: string; en: string; tone: StatusBadgeProps["tone"] };

export const STAGES: Record<Stage, Words> = {
  NEW: { ar: "جديد", en: "New", tone: "info" },
  INTERVIEW: { ar: "مقابلة", en: "Interview", tone: "warning" },
  OFFER: { ar: "عرض عمل", en: "Offer", tone: "warning" },
  HIRED: { ar: "عُيّن", en: "Hired", tone: "success" },
  REJECTED: { ar: "لم يُقبل", en: "Not accepted", tone: "danger" },
  WITHDRAWN: { ar: "انسحب", en: "Withdrew", tone: "neutral" },
};
export const STAGE_KEYS = Object.keys(STAGES) as Stage[];
/** Hiring has its own button, so it is not a stage to pick. */
export const MOVABLE = STAGE_KEYS.filter((key) => key !== "HIRED");

export const DOCUMENT_STATES: Record<DocumentState, Words> = {
  VALID: { ar: "سارٍ", en: "Valid", tone: "success" },
  EXPIRING: { ar: "ينتهي قريباً", en: "Ends soon", tone: "warning" },
  EXPIRED: { ar: "انتهى", en: "Ended", tone: "danger" },
};

export const LEVELS: Record<WarningLevel, Words> = {
  VERBAL: { ar: "إنذار شفهي", en: "Verbal warning", tone: "warning" },
  WRITTEN: { ar: "إنذار كتابي", en: "Written warning", tone: "warning" },
  FINAL: { ar: "إنذار نهائي", en: "Final warning", tone: "danger" },
};
export const LEVEL_KEYS = Object.keys(LEVELS) as WarningLevel[];

export const TRAINING_STATES: Record<TrainingState, Words> = {
  ASSIGNED: { ar: "لم يُنهِه بعد", en: "To do", tone: "info" },
  OVERDUE: { ar: "متأخر", en: "Late", tone: "danger" },
  REPORTED: { ar: "ينتظر التأكيد", en: "To confirm", tone: "warning" },
  COMPLETED: { ar: "أُنهي", en: "Finished", tone: "success" },
  LAPSED: { ar: "انتهت صلاحيته", en: "Certificate ended", tone: "warning" },
  CANCELLED: { ar: "أُلغي", en: "Cancelled", tone: "neutral" },
};

export function warningState(row: {
  status: "ISSUED" | "WITHDRAWN";
  counts: boolean;
  acknowledgedAt: string | null;
}): Words {
  if (row.status === "WITHDRAWN")
    return { ar: "سُحب", en: "Withdrawn", tone: "neutral" };
  if (!row.counts)
    return { ar: "انتهت مدته", en: "No longer counts", tone: "neutral" };
  return row.acknowledgedAt
    ? { ar: "اطّلع عليه", en: "Seen", tone: "success" }
    : { ar: "لم يطّلع عليه", en: "Not seen yet", tone: "warning" };
}

export const say = (
  words: { ar: string; en: string },
  isArabic: boolean,
): string => (isArabic ? words.ar : words.en);

export const typeName = (
  type: { nameAr: string; nameEn: string },
  isArabic: boolean,
): string => (isArabic ? type.nameAr : type.nameEn);

/** A calendar day, the same in every time zone. */
export function dayText(day: string | null, isArabic: boolean): string {
  if (!day) return "—";
  return formatDate(`${day}T00:00:00Z`, isArabic ? "ar-EG" : "en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function momentText(at: string, isArabic: boolean): string {
  return formatDate(at, isArabic ? "ar-EG" : "en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ---------- Files ----------

export const FILE_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";
export const FILE_MAX_BYTES = 3_000_000;

/** Why a file cannot be sent, or null when it can. The server checks it again. */
export function fileProblem(
  file: { type: string; size: number },
  isArabic: boolean,
): string | null {
  if (!FILE_ACCEPT.split(",").includes(file.type))
    return isArabic
      ? "اختر ملف PDF أو صورة JPEG أو PNG أو WebP."
      : "Choose a PDF, JPEG, PNG or WebP file.";
  if (file.size > FILE_MAX_BYTES)
    return isArabic
      ? "الملف أكبر من 3 ميغابايت."
      : "The file is larger than 3 MB.";
  return null;
}

export function readFile(file: File): Promise<FileToSend> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The file could not be read"));
    reader.onload = () => {
      const text = String(reader.result);
      resolve({
        name: file.name,
        contentType: file.type,
        dataBase64: text.slice(text.indexOf(",") + 1),
      });
    };
    reader.readAsDataURL(file);
  });
}

/** Saves a file the server sent. It is downloaded, not opened inside the app, so nothing in it runs here. */
export async function downloadFile(path: string): Promise<void> {
  const file = await apiRequest<FileContent>(path);
  const raw = atob(file.dataBase64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  const url = URL.createObjectURL(
    new Blob([bytes], { type: file.contentType }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = file.fileName;
  link.click();
  URL.revokeObjectURL(url);
}

/** The papers of the branch's staff: one line for each paper, and one for each required paper that is missing. */
export function documentsCsv(
  overview: DocumentsOverview,
  isArabic: boolean,
): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return csvText(
    [
      p("الموظف", "Employee"),
      p("المستند", "Document"),
      p("تاريخ الإصدار", "Issued on"),
      p("تاريخ الانتهاء", "Ends on"),
      p("الحالة", "Status"),
    ],
    overview.rows.flatMap((row) => [
      ...row.documents.map((d) => [
        row.employee.fullName,
        typeName(d.type, isArabic),
        d.issuedOn ?? "",
        d.expiresOn ?? "",
        say(DOCUMENT_STATES[d.state], isArabic),
      ]),
      ...row.attention.missing.flatMap((id) => {
        const type = overview.types.find((t) => t.id === id);
        return type
          ? [
              [
                row.employee.fullName,
                typeName(type, isArabic),
                "",
                "",
                p("ناقص", "Missing"),
              ],
            ]
          : [];
      }),
    ]),
  );
}

/** Everybody who works at the branch today, for a form; null until they load. */
export function useBranchStaff(
  path: "/hr/warnings/staff" | "/hr/training/staff",
  branchId: string,
  enabled: boolean,
): PlanEmployee[] | null {
  const [staff, setStaff] = useState<PlanEmployee[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setStaff(null);
    apiRequest<PlanEmployee[]>(`${path}${query({ branchId })}`)
      .then((answer) => {
        if (active) setStaff(answer);
      })
      .catch(() => {
        // The form then says there is nobody to choose, and the server refuses a wrong name anyway.
        if (active) setStaff([]);
      });
    return () => {
      active = false;
    };
  }, [path, branchId, enabled]);
  return staff;
}

// ---------- Refusals ----------

// The refusals a person can meet in daily work, in Arabic. Anything else shows as the server wrote it.
const REFUSALS: [start: string, ar: string][] = [
  ["This phone number already applied", "هذا الرقم متقدم لهذه الوظيفة من قبل."],
  ["This vacancy is closed", "هذه الوظيفة مغلقة. أعد فتحها أولاً."],
  ["The closing day has", "تاريخ إغلاق الوظيفة مضى."],
  ["Write the applicant's e-mail", "اكتب بريد المتقدم."],
  ["Write where the applicant", "اكتب من أين عرف المتقدم بالوظيفة."],
  ["Add the applicant's CV", "أضف السيرة الذاتية."],
  ["This applicant is already hired", "عُيّن هذا المتقدم من قبل."],
  ["This account has no employee file", "ليس لهذا الحساب ملف موظف في الفرع."],
  ["Add the file of the document", "أضف ملف المستند."],
  ["Write the last day of this document", "اكتب تاريخ انتهاء المستند."],
  ["The last day comes after", "تاريخ الانتهاء قبل تاريخ الإصدار."],
  ["The day of issue is in the future", "تاريخ الإصدار في المستقبل."],
  ["A document type already has", "يوجد نوع مستند بهذا الاسم."],
  ["A course already has", "توجد دورة بهذا الاسم."],
  ["Nobody issues a warning", "لا أحد يصدر إنذاراً لنفسه."],
  ["Nobody withdraws", "لا أحد يسحب إنذاره."],
  ["The day it happened is", "تاريخ الواقعة في المستقبل."],
  ["The last day it counts has", "مدة الإنذار انتهت قبل اليوم."],
  ["Write what the employee has to do", "اكتب المطلوب من الموظف."],
  ["Write the last day the warning", "اكتب آخر يوم يسري فيه الإنذار."],
  ["The employee does not work", "الموظف لا يعمل في هذا الفرع اليوم."],
  ["Somebody else confirms", "شخص آخر يؤكد تدريبك."],
  ["This training is already", "تغيّرت حالة هذا التدريب قبل قليل."],
  ["The day of completion is", "تاريخ الإنهاء في المستقبل."],
  ["The last day to finish has", "آخر موعد للإنهاء مضى."],
  ["The last day has already", "آخر يوم للإعلان مضى."],
  [
    "Organization-wide changes need",
    "الإعلان لكل الفروع يحتاج الصلاحية في كل الفروع.",
  ],
  ["The file is larger", "الملف أكبر من 3 ميغابايت."],
  ["The file content does not match", "محتوى الملف لا يطابق نوعه."],
  ["You already confirmed", "أكدت اطلاعك على هذا الإنذار من قبل."],
];

export function peopleError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}

// ---------- From an applicant to the add-staff page ----------

export type HireHandoff = {
  applicantId: string;
  fullName: string;
  phone: string;
  email: string | null;
  title: string;
  /** The vacancy's; a trainer's vacancy starts the page on the trainer role. */
  classification: Classification | null;
  branchId: string;
};
let handoff: HireHandoff | null = null;

/** Opens the add-staff page with the applicant's details; saving there marks the applicant as hired. */
export function startHire(applicant: HireHandoff): void {
  handoff = applicant;
  window.location.hash = "#/system/users/new";
}

/** Taken once, so the next time the page opens it is empty again. */
export function takeHire(): HireHandoff | null {
  const taken = handoff;
  handoff = null;
  return taken;
}
