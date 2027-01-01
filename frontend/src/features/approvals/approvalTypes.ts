// APPROVALS-01: what the approvals center lists, as the server sends it (GET /approvals).

export type ApprovalType = 'SUBSCRIPTION_TRANSFER' | 'SUBSCRIPTION_CANCEL' | 'LEAVE' | 'ATTENDANCE_CORRECTION' | 'CONTRACT' | 'PAYROLL' | 'INVITE_OVERRIDE' | 'EXPENSE' | 'SHIFT_SWAP' | 'TIME_PERMIT' | 'JOURNAL' | 'SALARY_ADVANCE' | 'OVERTIME' | 'ALLOWANCE';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export type ApprovalLink =
  | { kind: 'member'; memberId: string }
  | { kind: 'employee'; employeeProfileId: string }
  | { kind: 'leaves' }
  | { kind: 'attendance' }
  | { kind: 'payroll' }
  | { kind: 'leads' }
  | { kind: 'expenses' }
  | { kind: 'shiftRequests' }
  | { kind: 'accounting' }
  | { kind: 'advances' }
  | { kind: 'overtime' }
  | { kind: 'allowances' };

export type ApprovalItem = {
  id: string;
  type: ApprovalType;
  status: ApprovalStatus;
  step: 'FIRST' | 'FINAL' | 'REVIEW' | 'APPROVE' | null;
  subject: string;
  detail: string | null;
  reason: string | null;
  requestedBy: { id: string; name: string | null } | null;
  requestedAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  branchId: string | null;
  branchName: string | null;
  amounts: { credit: string; fee: string; currency: string } | null;
  link: ApprovalLink;
  actions: { approve: boolean; reject: boolean; withdraw: boolean };
  rejectNeedsNote: boolean;
};

export type ApprovalsResponse = {
  items: ApprovalItem[];
  pending: Record<ApprovalType, number>;
  pendingTotal: number;
  types: ApprovalType[];
  truncated: boolean;
};

export const APPROVAL_TYPE_ORDER: ApprovalType[] = ['SUBSCRIPTION_TRANSFER', 'SUBSCRIPTION_CANCEL', 'INVITE_OVERRIDE', 'EXPENSE', 'JOURNAL', 'LEAVE', 'SHIFT_SWAP', 'TIME_PERMIT', 'ATTENDANCE_CORRECTION', 'OVERTIME', 'CONTRACT', 'ALLOWANCE', 'SALARY_ADVANCE', 'PAYROLL'];

// Anyone holding one of these may open the center; the server shows each request only to those who may decide it.
export const APPROVAL_PERMISSIONS = [
  'subscription.transfer', 'subscription.transfer.approve_first', 'subscription.transfer.approve',
  'subscription.cancel', 'subscription.cancel.approve_first', 'subscription.cancel.approve',
  'hr.leaves.approve', 'hr.attendance.correct', 'hr.contracts.approve', 'hr.payroll.review', 'hr.payroll.approve',
  // SUB-INVITES-02: invitation override requests.
  'lead.invite.override',
  // EXP-01: expenses above their branch's limit.
  'expense.approve', 'expense.record',
  // ACC-02: manual journals.
  'accounting.journal.approve', 'accounting.journal.create',
  // SHIFT-SWAP-01: shift swaps and time permits.
  'hr.swaps.approve', 'hr.permits.approve',
  // ADV-01: salary advances.
  'advance.approve', 'advance.record',
  // PAY-EXTRAS-01: overtime and fixed allowances.
  'overtime.approve', 'allowance.approve', 'allowance.record',
] as const;

// The route each type's buttons call. Contracts and payroll are decided on their own screens.
export function actionPath(item: Pick<ApprovalItem, 'type' | 'id'>, action: 'approve' | 'reject' | 'withdraw'): string | null {
  const id = encodeURIComponent(item.id);
  switch (item.type) {
    case 'SUBSCRIPTION_TRANSFER': return `/subscriptions/transfer-requests/${id}/${action === 'withdraw' ? 'cancel' : action}`;
    case 'SUBSCRIPTION_CANCEL': return `/subscriptions/cancel-requests/${id}/${action}`;
    case 'LEAVE': return action === 'withdraw' ? null : `/hr/leaves/${id}/${action}`;
    case 'ATTENDANCE_CORRECTION': return action === 'withdraw' ? null : `/hr/attendance/corrections/${id}/${action}`;
    case 'INVITE_OVERRIDE': return `/leads/invite-override-requests/${id}/${action}`;
    case 'EXPENSE': return `/expenses/${id}/${action}`;
    case 'SALARY_ADVANCE': return `/advances/${id}/${action}`;
    case 'OVERTIME': return action === 'withdraw' ? null : `/overtime/shifts/${id}/${action}`;
    case 'ALLOWANCE': return `/allowances/${id}/${action}`;
    case 'JOURNAL': return `/accounting/journals/${id}/${action}`;
    case 'SHIFT_SWAP': return action === 'withdraw' ? null : `/hr/shift-swaps/${id}/${action}`;
    case 'TIME_PERMIT': return action === 'withdraw' ? null : `/hr/time-permits/${id}/${action}`;
    default: return null;
  }
}

// The screen that shows a request in full.
export function linkRoute(link: ApprovalLink): string {
  switch (link.kind) {
    case 'member': return `#/members/${encodeURIComponent(link.memberId)}`;
    case 'employee': return `#/hr/employees/${encodeURIComponent(link.employeeProfileId)}`;
    case 'leaves': return '#/hr/leaves';
    case 'attendance': return '#/hr/attendance';
    case 'payroll': return '#/hr/payroll';
    case 'leads': return '#/leads';
    case 'expenses': return '#/finance/expenses';
    case 'accounting': return '#/finance/accounting';
    case 'shiftRequests': return '#/hr/requests';
    case 'advances': return '#/advances';
    case 'overtime': return '#/hr/pay-extras';
    case 'allowances': return '#/hr/pay-extras/allowances';
  }
}

// Approving a transfer, a cancel, an expense or a journal needs an Idempotency-Key: a retry must not move, cancel, pay or
// post twice.
export function needsIdempotencyKey(item: Pick<ApprovalItem, 'type'>, action: 'approve' | 'reject' | 'withdraw'): boolean {
  return action === 'approve' && (item.type === 'SUBSCRIPTION_TRANSFER' || item.type === 'SUBSCRIPTION_CANCEL' || item.type === 'EXPENSE' || item.type === 'JOURNAL');
}
