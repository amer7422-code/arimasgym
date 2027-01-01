import { type BadgeTone } from '../../shared/ui/StatusBadge';
import { formatCurrency } from '../../shared/formatters';

// HR-PAYROLL-05: monthly payroll types and words, shared by the payroll page, the payroll settings and "حضوري".

export type PayrollStatus = 'CALCULATED' | 'REVIEWED' | 'APPROVED' | 'CLOSED';
export type PayrollLineKind = 'ALLOWANCE' | 'BONUS' | 'DEDUCTION' | 'ADJUSTMENT' | 'ABSENCE' | 'UNPAID_LEAVE' | 'COMMISSION' | 'ADVANCE' | 'OVERTIME';
export type PayrollMethod = 'CASH' | 'BANK_TRANSFER' | 'MOBILE_WALLET';
export type PayrollSettings = {
  dayDivisor: 'THIRTY' | 'MONTH_DAYS';
  cashSource: 'OUTSIDE_DRAWER' | 'OPEN_DRAWER';
  deductUnpaidLeave: boolean;
  deductAbsence: boolean;
  staffSeePayslips: boolean;
  referenceRequired: boolean;
  reviewerMayApprove: boolean;
  updatedAt: string;
};
export type PayrollLine = {
  id: string; kind: PayrollLineKind; auto: boolean; label: string; days: number | null; amount: string; reason: string | null;
  waived: boolean; waiveReason: string | null; createdAt: string;
};
export type PayrollSlip = {
  id: string; employeeProfileId: string; employeeNo: number; fullName: string; employeeUserId: string | null; contractVersionId: string;
  monthlySalary: string; dayRate: string; contractDays: number; basePay: string; additions: string; deductions: string; net: string;
  paid: boolean; paidAt: string | null; paidByName: string | null; paymentMethod: PayrollMethod | 'CARD' | null; paymentReference: string | null;
  fromDrawer: boolean; lines: PayrollLine[];
};
export type PayrollExcludedReason = 'NO_APPROVED_SALARY' | 'NO_SALARY_AMOUNT' | 'NOT_MONTHLY' | 'OTHER_CURRENCY';
export type PayrollExcluded = {
  employeeProfileId: string; employeeNo: number; fullName: string; reason: PayrollExcludedReason;
  employmentPeriodId: string; employmentStartsOn: string; contractId: string | null;
};
export type PayrollSummary = {
  id: string; branchId: string; branchName: string; year: number; month: number; currency: string; status: PayrollStatus;
  dayDivisor: 'THIRTY' | 'MONTH_DAYS'; total: string; slipCount: number; unpaidCount: number;
  calculatedByName: string | null; calculatedAt: string; reviewedByName: string | null; reviewedAt: string | null;
  approvedByName: string | null; approvedAt: string | null; closedAt: string | null; returnNote: string | null;
};
export type PayrollActions = { calculate: boolean; editLines: boolean; review: boolean; returnToCalculation: boolean; approve: boolean; pay: boolean; blocked: string[] };
export type PayrollPeriod = PayrollSummary & { monthDays: number; monthEnded: boolean; excluded: PayrollExcluded[]; slips: PayrollSlip[]; actions: PayrollActions };
export type MyPayslip = PayrollSlip & { periodId: string; branchName: string; year: number; month: number; currency: string; status: PayrollStatus };
export type MyPayroll = { visible: boolean; year: number; slips: MyPayslip[] };

type Words = { ar: string; en: string };

export const PAYROLL_STATUS_LABELS: Record<PayrollStatus, Words & { tone: BadgeTone }> = {
  CALCULATED: { ar: 'محسوبة، تنتظر المراجعة', en: 'Calculated, waiting for review', tone: 'warning' },
  REVIEWED: { ar: 'مراجَعة، تنتظر الاعتماد', en: 'Reviewed, waiting for approval', tone: 'info' },
  APPROVED: { ar: 'معتمدة، تنتظر الصرف', en: 'Approved, waiting for payment', tone: 'info' },
  CLOSED: { ar: 'مغلقة، صُرفت كلها', en: 'Closed, all paid', tone: 'success' },
};

export const PAYROLL_LINE_LABELS: Record<PayrollLineKind, Words> = {
  ALLOWANCE: { ar: 'بدل', en: 'Allowance' },
  BONUS: { ar: 'مكافأة', en: 'Bonus' },
  DEDUCTION: { ar: 'خصم', en: 'Deduction' },
  ADJUSTMENT: { ar: 'تسوية', en: 'Adjustment' },
  ABSENCE: { ar: 'غياب دون إجازة', en: 'Absence without leave' },
  UNPAID_LEAVE: { ar: 'إجازة بدون أجر', en: 'Unpaid leave' },
  // COMM-01: negative when more was taken back than earned.
  COMMISSION: { ar: 'عمولة', en: 'Commission' },
  // ADV-01: what was already paid before the salary.
  ADVANCE: { ar: 'سلفة من الراتب', en: 'Salary advance' },
  // PAY-EXTRAS-01: what a manager approved of the time after a shift.
  OVERTIME: { ar: 'عمل إضافي', en: 'Overtime' },
};

export const PAYROLL_METHOD_LABELS: Record<PayrollMethod | 'CARD', Words> = {
  CASH: { ar: 'نقدي', en: 'Cash' },
  BANK_TRANSFER: { ar: 'تحويل بنكي', en: 'Bank transfer' },
  MOBILE_WALLET: { ar: 'محفظة إلكترونية', en: 'Mobile wallet' },
  CARD: { ar: 'بطاقة', en: 'Card' },
};

export const PAYROLL_EXCLUDED_LABELS: Record<PayrollExcludedReason, Words> = {
  NO_APPROVED_SALARY: { ar: 'لا يوجد راتب شهري معتمد في عقده', en: 'No approved monthly salary in the contract' },
  NO_SALARY_AMOUNT: { ar: 'العقد المعتمد بلا مبلغ راتب', en: 'The approved contract has no salary amount' },
  NOT_MONTHLY: { ar: 'الأجر في العقد ليس شهريا', en: 'The contract pay is not monthly' },
  OTHER_CURRENCY: { ar: 'عملة العقد غير عملة الفرع', en: 'The contract currency is not the branch currency' },
};

export const PAYROLL_BLOCKED_LABELS: Record<string, Words> = {
  OWN_CALCULATION: { ar: 'أنت من حسب هذا الشهر، فيراجعه أو يعتمده غيرك.', en: 'You calculated this month, so someone else reviews or approves it.' },
  OWN_REVIEW: { ar: 'أنت من راجع هذا الشهر، فيعتمده غيرك (يمكن تغيير ذلك من إعدادات الرواتب).', en: 'You reviewed this month, so someone else approves it (this can be changed in payroll settings).' },
  OWN_PAYSLIP: { ar: 'قسيمتك ضمن هذا الشهر، فيراجعه ويعتمده غيرك.', en: 'Your own payslip is in this month, so someone else reviews and approves it.' },
  MONTH_NOT_ENDED: { ar: 'يُعتمد الشهر بعد انتهاء آخر يوم فيه.', en: 'A month is approved after its last day.' },
};

export function monthName(month: number, isArabic: boolean): string {
  return new Intl.DateTimeFormat(isArabic ? 'ar' : 'en', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, month - 1, 1)));
}

export function moneyText(amount: string, currency: string): string {
  return formatCurrency(amount, currency);
}

export const AMOUNT_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;
export const SIGNED_AMOUNT_PATTERN = /^-?\d{1,10}(\.\d{1,2})?$/;
