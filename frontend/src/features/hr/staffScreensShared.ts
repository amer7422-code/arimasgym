import type { AttendanceEvent, AttendanceLeave, DayStatus, LeaveBalance, LeaveRequest, LeaveType, PlanEmployee, PlannedShift } from './hrShared';
import type { MyPayslip } from './payrollShared';

// HR-SCREENS-06: types and helpers for the employee file, the staff reports, the trainer workspace and their
// switches. Shapes follow docs/openapi.json and src/hr/staff-screens.service.ts.

export type StaffScreenSettings = {
  tabEmployment: boolean;
  tabContracts: boolean;
  tabAttendance: boolean;
  tabShifts: boolean;
  tabLeaves: boolean;
  tabPayslips: boolean;
  tabChangeLog: boolean;
  reportHeadcount: boolean;
  reportAttendance: boolean;
  reportLeaves: boolean;
  reportPayrollCost: boolean;
  trainerWorkspace: boolean;
};

export type FileSection<T> = { hidden: boolean; data: T | null };
export type AttendanceSummary = { days: number; present: number; absent: number; onLeave: number; lateDays: number; lateMinutes: number; earlyLeaveDays: number; workedMinutes: number };
export type FileAttendanceRow = { branchId: string; workDate: string; shift: PlannedShift | null; status: DayStatus; leave: AttendanceLeave | null; firstIn: string | null; lastOut: string | null; lateMinutes: number; earlyLeaveMinutes: number; overtimeMinutes: number; workedMinutes: number; events: AttendanceEvent[] };
export type FilePlacement = { id: string; branchId: string; branchName: string; title: string | null; isPrimary: boolean; startsOn: string; endsOn: string | null };
export type FileContractVersion = { id: string; version: number; status: string; startsOn: string; endsOn: string | null; employmentType: string; compensationAmount?: string | null; compensationCurrency?: string | null; compensationFrequency?: string | null; submittedById: string | null; submittedAt: string | null; approvedAt: string | null };
export type FileContract = { id: string; contractNumber: string; contractType: string; status: string; currentVersion: number; versions: FileContractVersion[] };

export type EmployeeFile = {
  employee: {
    id: string;
    employeeNo: number;
    fullName: string;
    userId: string | null;
    account: { phone: string; email: string | null; status: string; gender: 'MALE' | 'FEMALE' | null; classifications: string[]; hasPhoto: boolean } | null;
    teams: { id: string; name: string; branchId: string; isLead: boolean }[];
    current: { branchId: string; branchName: string; title: string | null; isPrimary: boolean; startsOn: string }[];
    startedOn: string | null;
  };
  can: { editAccount: boolean; manageEmployment: boolean; approveContracts: boolean; submitContracts: boolean; readCompensation: boolean };
  employment: FileSection<{ periods: { id: string; startsOn: string; endsOn: string | null; placements: FilePlacement[] }[] }>;
  contracts: FileSection<{ contracts: FileContract[] }>;
  attendance: FileSection<{ from: string; to: string; rows: FileAttendanceRow[]; summary: AttendanceSummary }>;
  shifts: FileSection<{ from: string; to: string; shifts: PlannedShift[] }>;
  leaves: FileSection<{ year: number; types: LeaveType[]; balances: LeaveBalance[]; requests: LeaveRequest[] }>;
  payslips: FileSection<{ slips: MyPayslip[] }>;
  changeLog: FileSection<{ entries: { id: string; action: string; entity: string; actorName: string | null; branchId: string | null; at: string }[] }>;
};

export type HeadcountReport = {
  branchId: string; year: number; month: number; total: number; withLogin: number; activeLogin: number; disabledLogin: number;
  classifications: Record<'TRAINER' | 'SALES' | 'ADMIN' | 'TEAM_LEAD' | 'OTHER', number>;
  teams: { id: string; name: string; members: number }[];
  joined: { employeeProfileId: string; fullName: string; startsOn: string }[];
  left: { employeeProfileId: string; fullName: string; endsOn: string }[];
};
export type AttendanceReport = { branchId: string; year: number; month: number; rows: { employee: PlanEmployee; summary: AttendanceSummary; corrections: number }[] };
export type PayrollCostReport = {
  branchId: string; currency: string; year: number;
  months: { periodId: string; month: number; status: string; slips: number; paid: number; basePay: string; additions: string; deductions: string; net: string }[];
  totals: { basePay: string; additions: string; deductions: string; net: string };
};
export type TrainerWorkspace = {
  today: string;
  members: { subscriptionId: string; memberId: string; memberNo: number; memberName: string; planName: string; branchName: string; status: string; endDate: string; remainingSessions: number | null; preferredTime: string | null; trainerNote: string | null; expiringSoon: boolean }[];
  todayRows: FileAttendanceRow[];
  onLeaveToday: boolean;
};

type Words = { ar: string; en: string };

export const FILE_TAB_SETTINGS: { key: keyof StaffScreenSettings; label: Words }[] = [
  { key: 'tabEmployment', label: { ar: 'التوظيف والتنقل', en: 'Employment and transfers' } },
  { key: 'tabContracts', label: { ar: 'العقد والراتب', en: 'Contract and salary' } },
  { key: 'tabAttendance', label: { ar: 'الحضور', en: 'Attendance' } },
  { key: 'tabShifts', label: { ar: 'الورديات', en: 'Shifts' } },
  { key: 'tabLeaves', label: { ar: 'الإجازات', en: 'Leave' } },
  { key: 'tabPayslips', label: { ar: 'قسائم الراتب', en: 'Payslips' } },
  { key: 'tabChangeLog', label: { ar: 'سجل التعديلات', en: 'Change log' } },
];

export const REPORT_SETTINGS: { key: keyof StaffScreenSettings; label: Words }[] = [
  { key: 'reportHeadcount', label: { ar: 'عدد الموظفين', en: 'Headcount' } },
  { key: 'reportAttendance', label: { ar: 'الحضور الشهري', en: 'Monthly attendance' } },
  { key: 'reportLeaves', label: { ar: 'استخدام الإجازات', en: 'Leave usage' } },
  { key: 'reportPayrollCost', label: { ar: 'تكلفة الرواتب', en: 'Payroll cost' } },
];

export const CLASSIFICATION_LABELS: Record<string, Words> = {
  TRAINER: { ar: 'مدرب', en: 'Trainer' },
  SALES: { ar: 'مبيعات', en: 'Sales' },
  ADMIN: { ar: 'إداري', en: 'Admin' },
  TEAM_LEAD: { ar: 'قائد فريق', en: 'Team lead' },
  OTHER: { ar: 'أخرى', en: 'Other' },
};

export const CONTRACT_VERSION_LABELS: Record<string, Words> = {
  DRAFT: { ar: 'مسودة', en: 'Draft' },
  UNDER_REVIEW: { ar: 'بانتظار الاعتماد', en: 'Waiting for approval' },
  APPROVED: { ar: 'معتمد', en: 'Approved' },
  SUPERSEDED: { ar: 'استُبدل', en: 'Replaced' },
  EXPIRED: { ar: 'انتهى', en: 'Ended' },
  REJECTED: { ar: 'مرفوض', en: 'Rejected' },
};

// Audit actions in plain words; anything else shows as it is.
export const CHANGE_LOG_LABELS: Record<string, Words> = {
  HR_EMPLOYEE_CREATED: { ar: 'أُنشئ ملف الموظف', en: 'Employee file created' },
  HR_EMPLOYEE_UPDATED: { ar: 'عُدّل ملف الموظف', en: 'Employee file changed' },
  HR_EMPLOYMENT_TRANSFERRED: { ar: 'نُقل إلى فرع آخر', en: 'Moved to another branch' },
  HR_EMPLOYMENT_PLACEMENT_CREATED: { ar: 'أُضيف مكان عمل', en: 'Workplace added' },
  HR_EMPLOYMENT_PLACEMENT_CLOSED: { ar: 'انتهى مكان عمل', en: 'Workplace ended' },
  HR_EMPLOYMENT_PERIOD_CREATED: { ar: 'بدأت فترة توظيف', en: 'Employment started' },
  HR_EMPLOYMENT_PERIOD_CLOSED: { ar: 'انتهت فترة التوظيف', en: 'Employment ended' },
};

export function words(label: Words | undefined, isArabic: boolean, fallback: string): string {
  if (!label) return fallback;
  return isArabic ? label.ar : label.en;
}

export const EMPLOYEE_FILE_PREFIX = '#/hr/employees/';
export function employeeFileHash(employeeProfileId: string): string {
  return `${EMPLOYEE_FILE_PREFIX}${encodeURIComponent(employeeProfileId)}`;
}

function csvCell(value: string | number): string {
  const text = String(value);
  // A leading = + - @ would run as a formula in a spreadsheet, so such a cell starts with an apostrophe.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** A CSV file text with a byte order mark, so spreadsheet programs read Arabic names correctly. */
export function csvText(header: (string | number)[], rows: (string | number)[][]): string {
  return `\uFEFF${[header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')}`;
}
