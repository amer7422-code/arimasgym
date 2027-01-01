// APPROVALS-01: one place for every request in the system that waits for someone's approval.

export const APPROVAL_TYPES = [
  'SUBSCRIPTION_TRANSFER',
  'SUBSCRIPTION_CANCEL',
  'LEAVE',
  'ATTENDANCE_CORRECTION',
  'CONTRACT',
  'PAYROLL',
  // SUB-INVITES-02: an invitation a limit stopped, waiting for a holder of lead.invite.override.
  'INVITE_OVERRIDE',
  // EXP-01: an expense above its branch's limit, waiting for a holder of expense.approve.
  'EXPENSE',
  // SHIFT-SWAP-01: a swap both people agreed on, and a permit to arrive late, leave early or go out.
  'SHIFT_SWAP',
  'TIME_PERMIT',
  // ACC-02: a manual journal, waiting for a holder of accounting.journal.approve.
  'JOURNAL',
  // ADV-01: a salary advance, waiting for a holder of advance.approve.
  'SALARY_ADVANCE',
  // PAY-EXTRAS-01: overtime the attendance counted, waiting for a holder of overtime.approve. While it waits its id is the
  // shift's, because nothing is written until somebody decides.
  'OVERTIME',
  // PAY-EXTRAS-01: a fixed allowance, waiting for a holder of allowance.approve.
  'ALLOWANCE',
] as const;
export type ApprovalType = (typeof APPROVAL_TYPES)[number];

export const APPROVAL_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

/** Where the request is decided in full: the member's profile, the employee's file, or an HR screen. */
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

export interface ApprovalItem {
  /** The request's own id; the actions go to that type's own routes. */
  id: string;
  type: ApprovalType;
  status: ApprovalStatus;
  /** For two-step requests: the step the request waits at (FIRST or FINAL). Payroll: REVIEW or APPROVE. */
  step: 'FIRST' | 'FINAL' | 'REVIEW' | 'APPROVE' | null;
  /** Who the request is about: the member or the employee. */
  subject: string;
  /** What is asked: the package, the leave type and dates, the period. */
  detail: string | null;
  reason: string | null;
  requestedBy: { id: string; name: string | null } | null;
  requestedAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  branchId: string | null;
  branchName: string | null;
  /** A cancel request's estimate, in the subscription's currency. */
  amounts: { credit: string; fee: string; currency: string } | null;
  link: ApprovalLink;
  /** What this staff member may do from the center. Contracts and payroll are decided on their own screens. */
  actions: { approve: boolean; reject: boolean; withdraw: boolean };
  /** A reject needs a written note for this type. */
  rejectNeedsNote: boolean;
}

export interface ApprovalsResponse {
  items: ApprovalItem[];
  /** Requests waiting for this staff member's decision, per type, whatever the tab. */
  pending: Record<ApprovalType, number>;
  pendingTotal: number;
  /** The types this staff member can see, for the type filter. */
  types: ApprovalType[];
  /** Each type shows its 200 newest requests; true when a type had more. */
  truncated: boolean;
}
