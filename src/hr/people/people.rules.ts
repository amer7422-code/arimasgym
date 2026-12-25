import { addDays, isDateString } from "../../common/dates";

// HR-PEOPLE-09: the rules of hiring, staff documents and training that need no database, so tests read them directly.

export const HR_FILE_MAX_BYTES = 3_000_000;
export const HR_FILE_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export type HrFileType = (typeof HR_FILE_TYPES)[number];

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function hasSignature(bytes: Buffer, contentType: HrFileType): boolean {
  const starts = (...first: number[]) =>
    bytes.length > first.length &&
    bytes.subarray(0, first.length).equals(Buffer.from(first));
  switch (contentType) {
    case "application/pdf":
      return starts(0x25, 0x50, 0x44, 0x46, 0x2d);
    case "image/jpeg":
      return starts(0xff, 0xd8, 0xff);
    case "image/png":
      return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "image/webp":
      return (
        bytes.length > 12 &&
        bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
        bytes.subarray(8, 12).toString("latin1") === "WEBP"
      );
  }
}

export type HrFileCheck =
  | { ok: true; bytes: Buffer; contentType: HrFileType; fileName: string }
  | { ok: false; reason: string };

// The declared type must match the file's own signature, so a renamed file of another kind is refused.
export function decodeHrFile(input: {
  name: string;
  contentType: string;
  dataBase64: string;
}): HrFileCheck {
  const type = HR_FILE_TYPES.find((t) => t === input.contentType);
  if (!type)
    return { ok: false, reason: "The file must be a PDF, JPEG, PNG or WebP" };
  const data = input.dataBase64;
  if (data.length === 0 || data.length % 4 !== 0 || !BASE64.test(data))
    return { ok: false, reason: "The file data must be base64" };
  const bytes = Buffer.from(data, "base64");
  if (bytes.length > HR_FILE_MAX_BYTES)
    return { ok: false, reason: "The file is larger than 3 MB" };
  if (!hasSignature(bytes, type))
    return {
      ok: false,
      reason: "The file content does not match its declared type",
    };
  // Only a plain name is kept: no folders and no control characters.
  const plain =
    [...(input.name.split(/[\\/]/).pop() ?? "")]
      .filter((c) => c >= " " && c !== "\u007f")
      .join("")
      .trim()
      .slice(0, 160) || "file";
  return { ok: true, bytes, contentType: type, fileName: plain };
}

// ---------- Applicants ----------

export const APPLICANT_STAGES = [
  "NEW",
  "INTERVIEW",
  "OFFER",
  "HIRED",
  "REJECTED",
  "WITHDRAWN",
] as const;
export type ApplicantStage = (typeof APPLICANT_STAGES)[number];
// Hiring has its own step, so it is not a stage somebody simply picks.
export const MOVABLE_STAGES = [
  "NEW",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
  "WITHDRAWN",
] as const;
export type MovableStage = (typeof MOVABLE_STAGES)[number];

export function canMoveApplicant(from: string, to: MovableStage): boolean {
  return from !== "HIRED" && from !== to;
}

// ---------- Documents ----------

export const DOCUMENT_SOON_DAYS = 30;
export type DocumentState = "VALID" | "EXPIRING" | "EXPIRED";

export function documentState(
  expiresOn: string | null,
  today: string,
): DocumentState {
  if (expiresOn === null) return "VALID";
  if (expiresOn < today) return "EXPIRED";
  return expiresOn <= addDays(today, DOCUMENT_SOON_DAYS) ? "EXPIRING" : "VALID";
}

export interface DocumentFact {
  typeId: string;
  expiresOn: string | null;
}

export interface DocumentAttention {
  missing: string[];
  expiring: string[];
  expired: string[];
}

// What one employee still owes the file. Of several documents of one kind the one that lasts longest counts, so a
// renewed card silences the old one.
export function documentAttention(
  documents: readonly DocumentFact[],
  types: readonly { id: string; isRequired: boolean }[],
  today: string,
): DocumentAttention {
  const out: DocumentAttention = { missing: [], expiring: [], expired: [] };
  for (const type of types) {
    const own = documents.filter((d) => d.typeId === type.id);
    if (own.length === 0) {
      if (type.isRequired) out.missing.push(type.id);
      continue;
    }
    const states = own.map((d) => documentState(d.expiresOn, today));
    if (states.includes("VALID")) continue;
    if (states.includes("EXPIRING")) out.expiring.push(type.id);
    else out.expired.push(type.id);
  }
  return out;
}

// ---------- Training ----------

// The same day some months later; the 31st becomes the month's last day.
export function addMonths(day: string, months: number): string {
  if (!isDateString(day)) throw new Error("addMonths needs a calendar date");
  const [year, month, date] = day.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const index = year * 12 + (month - 1) + months;
  const y = Math.floor(index / 12);
  const m = index - y * 12;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(date, last)))
    .toISOString()
    .slice(0, 10);
}

export type TrainingState =
  "ASSIGNED" | "OVERDUE" | "REPORTED" | "COMPLETED" | "LAPSED" | "CANCELLED";

export function trainingState(
  row: {
    status: string;
    dueOn: string | null;
    reportedAt: Date | null;
    validUntil: string | null;
  },
  today: string,
): TrainingState {
  if (row.status === "CANCELLED") return "CANCELLED";
  if (row.status === "COMPLETED")
    return row.validUntil !== null && row.validUntil < today
      ? "LAPSED"
      : "COMPLETED";
  if (row.reportedAt !== null) return "REPORTED";
  return row.dueOn !== null && row.dueOn < today ? "OVERDUE" : "ASSIGNED";
}

// ---------- Warnings ----------

export const WARNING_LEVELS = ["VERBAL", "WRITTEN", "FINAL"] as const;
export type WarningLevel = (typeof WARNING_LEVELS)[number];

// A warning counts until its last day, or for good when it has none.
export function warningCounts(
  row: { status: string; endsOn: string | null },
  today: string,
): boolean {
  return (
    row.status === "ISSUED" && (row.endsOn === null || row.endsOn >= today)
  );
}
