import { type BadgeTone } from '../../shared/ui/StatusBadge';
import { ApiError } from '../../api/client';

// HR-SHIFTS-03: types and helpers shared by the shift and attendance screens. Shapes follow docs/openapi.json.

export type ShiftKind = 'STRICT' | 'FLEXIBLE';

export type ShiftTemplate = {
  id: string;
  branchId: string;
  name: string;
  color: string;
  startMinute: number;
  endMinute: number;
  breakMinutes: number;
  kind: ShiftKind;
  overtimeAllowed: boolean;
  weekdays: number[];
  archived: boolean;
  overnight: boolean;
  shiftMinutes: number;
  weeklyMinutesPerPerson: number;
  assignedCount: number;
};

export type PlanEmployee = { employeeProfileId: string; employeeNo: number; fullName: string; userId: string | null; hasPhoto: boolean; title: string | null };

export type PlannedShift = {
  id: string;
  employeeProfileId: string;
  branchId: string;
  templateId: string | null;
  workDate: string;
  name: string;
  color: string;
  startsAt: string;
  endsAt: string;
  breakMinutes: number;
  kind: ShiftKind;
  overtimeAllowed: boolean;
};

// HR-LEAVES-04: one day of approved leave, at any branch of the person.
export type LeaveDay = { requestId: string; employeeProfileId: string; branchId: string; date: string; typeName: string; color: string; paid: boolean };
export type ShiftPlan = { branchId: string; timeZone: string; weekStartsOn: number; from: string; to: string; employees: PlanEmployee[]; shifts: PlannedShift[]; templates: ShiftTemplate[]; leaves: LeaveDay[] };
export type ShiftWriteResult = { created: number; removed: number };
// permitMaxMinutes and permitsPerMonth: null means no limit. swapNoticeHours: how long before the shift a swap is asked for.
export type AttendanceSettings = { branchId: string; lateGraceMinutes: number; earlyLeaveGraceMinutes: number; weekStartsOn: number; permitMaxMinutes: number | null; permitsPerMonth: number | null; swapNoticeHours: number };

export type AttendanceEventType = 'IN' | 'OUT';
export type AttendanceSource = 'MANUAL' | 'QR' | 'CORRECTION' | 'IMPORT';
export type AttendanceEvent = { id: string; type: AttendanceEventType; occurredAt: string; source: AttendanceSource };
export type DayStatus = 'SCHEDULED' | 'NOT_IN_YET' | 'ABSENT' | 'OPEN' | 'NO_CHECKOUT' | 'NO_CHECKIN' | 'PRESENT' | 'ON_LEAVE';
// SHIFT-SWAP-01: an approved permit in the day. Its time is not counted as late or as leaving early.
export type PermitKind = 'LATE' | 'EARLY' | 'OUT';
export type PermitMark = { id: string; kind: PermitKind; fromAt: string; toAt: string };
export type AttendanceLeave = { requestId: string; typeName: string; color: string; paid: boolean };

export type AttendanceDay = {
  employee: PlanEmployee;
  workDate: string;
  shift: PlannedShift | null;
  status: DayStatus;
  leave: AttendanceLeave | null;
  permits: PermitMark[];
  firstIn: string | null;
  lastOut: string | null;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  workedMinutes: number;
  events: AttendanceEvent[];
};

export type AttendanceStats = { rows: number; present: number; absent: number; late: number; earlyLeave: number; overtime: number; open: number; onLeave: number; pendingCorrections: number };
export type AttendanceDaily = { branchId: string; timeZone: string; from: string; to: string; lateGraceMinutes: number; earlyLeaveGraceMinutes: number; employees: PlanEmployee[]; rows: AttendanceDay[]; stats: AttendanceStats };
export type MyAttendance = { employeeProfileId: string; fullName: string; rows: (Omit<AttendanceDay, 'employee'> & { branchId: string })[] };
export type StaffCode = { code: string; expiresAt: string; fullName: string; qrSvg: string };
export type StaffScanResult = { employeeProfileId: string; fullName: string; type: AttendanceEventType; occurredAt: string; duplicate: boolean };

export type CorrectionAction = 'ADD' | 'MOVE' | 'VOID';
export type CorrectionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type AttendanceCorrection = {
  id: string;
  branchId: string;
  employeeProfileId: string;
  employeeName: string;
  action: CorrectionAction;
  eventId: string | null;
  eventType: AttendanceEventType | null;
  eventAt: string | null;
  type: AttendanceEventType | null;
  occurredAt: string | null;
  reason: string;
  status: CorrectionStatus;
  requestedById: string;
  requestedByName: string | null;
  decidedById: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
};

export const SHIFT_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#64748b'] as const;

// 0 = Sunday ... 6 = Saturday, as the server counts weekdays.
const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function weekdayName(day: number, isArabic: boolean): string {
  return (isArabic ? WEEKDAYS_AR : WEEKDAYS_EN)[((day % 7) + 7) % 7] ?? '';
}

/** Weekdays in display order, starting on the club's first day of the week. */
export function orderedWeekdays(weekStartsOn: number): number[] {
  return Array.from({ length: 7 }, (_, i) => (weekStartsOn + i) % 7);
}

export function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError || error instanceof Error ? error.message : fallback;
}

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** 450 -> "07:30". */
export function minuteToClock(minute: number): string {
  return `${pad2(Math.floor(minute / 60))}:${pad2(minute % 60)}`;
}

/** "07:30" -> 450, or null. */
export function clockToMinute(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** 135 -> "2h 15m" (Arabic: "2 س 15 د"). */
export function durationText(minutes: number, isArabic: boolean): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return isArabic ? `${m} د` : `${m}m`;
  if (m === 0) return isArabic ? `${h} س` : `${h}h`;
  return isArabic ? `${h} س ${m} د` : `${h}h ${m}m`;
}

/** A calendar date string (YYYY-MM-DD) of a Date, read in the browser's own clock. */
export function isoDay(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Days are calendar strings; the arithmetic runs in UTC so no daylight change moves them. */
export function addDaysIso(day: string, count: number): string {
  const time = Date.parse(`${day}T00:00:00Z`) + count * 86_400_000;
  return new Date(time).toISOString().slice(0, 10);
}

export function weekdayOfIso(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

/** The first day of the week that holds `day`. */
export function weekStart(day: string, weekStartsOn: number): string {
  const back = (weekdayOfIso(day) - weekStartsOn + 7) % 7;
  return addDaysIso(day, -back);
}

export function daysFrom(start: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDaysIso(start, i));
}

export function query(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') search.set(key, value);
  const text = search.toString();
  return text ? `?${text}` : '';
}

/** A fresh Idempotency-Key for a write that the server may see twice. */
export function newIdempotencyKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export const STATUS_LABELS: Record<DayStatus, { ar: string; en: string; tone: BadgeTone }> = {
  SCHEDULED: { ar: 'لم تبدأ', en: 'Not started', tone: 'neutral' },
  NOT_IN_YET: { ar: 'لم يحضر بعد', en: 'Not in yet', tone: 'warning' },
  ABSENT: { ar: 'غائب', en: 'Absent', tone: 'danger' },
  OPEN: { ar: 'في الدوام', en: 'On shift', tone: 'info' },
  NO_CHECKOUT: { ar: 'بلا انصراف', en: 'No clock-out', tone: 'warning' },
  NO_CHECKIN: { ar: 'بلا حضور', en: 'No clock-in', tone: 'warning' },
  PRESENT: { ar: 'حاضر', en: 'Present', tone: 'success' },
  ON_LEAVE: { ar: 'في إجازة', en: 'On leave', tone: 'info' },
};

// HR-LEAVES-04: leave types, requests and yearly balances. Shapes follow docs/openapi.json.
export type LeaveType = { id: string; name: string; color: string; paid: boolean; yearlyDays: number | null; archived: boolean };
export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type LeaveRequest = {
  id: string;
  branchId: string;
  branchName: string;
  employeeProfileId: string;
  employeeName: string;
  employeeUserId: string | null;
  leaveTypeId: string;
  typeName: string;
  color: string;
  startsOn: string;
  endsOn: string;
  days: number;
  paid: boolean;
  reason: string;
  status: LeaveStatus;
  requestedById: string;
  requestedByName: string | null;
  decidedById: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  cancelledById: string | null;
  cancelledByName: string | null;
  cancelledAt: string | null;
  createdAt: string;
};
export type LeaveBalance = { leaveTypeId: string; allowance: number | null; custom: boolean; used: number; pending: number; remaining: number | null };
export type LeaveBalances = { branchId: string; year: number; types: LeaveType[]; rows: { employee: PlanEmployee; balances: LeaveBalance[] }[] };
export type MyLeaves = { employeeProfileId: string; fullName: string; year: number; types: LeaveType[]; balances: LeaveBalance[]; requests: LeaveRequest[]; branches: { id: string; name: string }[] };

export const LEAVE_STATUS_LABELS: Record<LeaveStatus, { ar: string; en: string; tone: BadgeTone }> = {
  PENDING: { ar: 'بانتظار القرار', en: 'Waiting', tone: 'warning' },
  APPROVED: { ar: 'معتمدة', en: 'Approved', tone: 'success' },
  REJECTED: { ar: 'مرفوضة', en: 'Refused', tone: 'danger' },
  CANCELLED: { ar: 'ملغاة', en: 'Cancelled', tone: 'neutral' },
};

/** Whole calendar days from start to end, both included; 0 when the range is wrong. */
export function leaveDayCount(startsOn: string, endsOn: string): number {
  if (!startsOn || !endsOn || endsOn < startsOn) return 0;
  return Math.round((Date.parse(`${endsOn}T00:00:00Z`) - Date.parse(`${startsOn}T00:00:00Z`)) / 86_400_000) + 1;
}

export const SOURCE_LABELS: Record<AttendanceSource, { ar: string; en: string }> = {
  MANUAL: { ar: 'يدوي', en: 'Manual' },
  QR: { ar: 'رمز QR', en: 'QR code' },
  CORRECTION: { ar: 'تصحيح', en: 'Correction' },
  IMPORT: { ar: 'استيراد', en: 'Import' },
};
