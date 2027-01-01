import type {
  AllowanceState,
  AllowanceStatus,
  OvertimeState,
} from "./pay-extras.rules";

interface Person {
  id: string;
  name: string | null;
}

/** The payslip that pays it: one of a month not approved yet, or one of an approved month. */
interface PayslipMonth {
  month: string;
  approved: boolean;
}

export interface PayExtraSettingsResponse {
  branchId: string;
  currency: string;
  overtimeEnabled: boolean;
  dayPercent: string;
  nightPercent: string;
  nightFromMinute: number;
  nightUntilMinute: number;
  minMinutes: number;
  hoursPerDay: string;
  withAllowances: boolean;
  allowancesEnabled: boolean;
  /** Shift templates in use at the branch that allow overtime: without one, no overtime is counted. */
  templatesWithOvertime: number;
}

export interface OvertimeResponse {
  /** The decision, or null while it waits. */
  id: string | null;
  /** Null when the plan no longer holds the shift of a decision. */
  shiftId: string | null;
  branchId: string;
  branchName: string;
  /** The branch's own clock, for the two times below. */
  timeZone: string;
  employee: { id: string; name: string };
  workDate: string;
  shiftName: string;
  /** The end of the shift and the last clock-out. */
  from: string;
  to: string;
  state: OvertimeState;
  /** What the attendance counted: now while it waits, and at the decision afterwards. */
  minutes: number;
  approvedMinutes: number;
  /** The approved minutes by time of day; all of them while it waits. */
  dayMinutes: number;
  nightMinutes: number;
  dayPercent: string;
  nightPercent: string;
  decidedBy: Person | null;
  decidedAt: string | null;
  note: string | null;
  /** The attendance was corrected after the decision. */
  changed: boolean;
  payslip: PayslipMonth | null;
  /** What the payslip pays for it; only for a reader of payroll. */
  amount: string | null;
  actions: { decide: boolean; undo: boolean };
}

export interface OvertimeMonthResponse {
  /** YYYY-MM */
  month: string;
  currency: string;
  enabled: boolean;
  templatesWithOvertime: number;
  items: OvertimeResponse[];
  waiting: { count: number; minutes: number };
  approved: { count: number; minutes: number };
  rejected: { count: number };
  /** Waiting in the month before, which the payroll is about to pay. */
  waitingBefore: number;
}

export interface AllowanceResponse {
  id: string;
  branchId: string;
  employee: { id: string; name: string };
  name: string;
  amount: string;
  currency: string;
  /** YYYY-MM: the first and the last month paid. */
  startsMonth: string;
  endsMonth: string | null;
  status: AllowanceStatus;
  /** Where it stands this month. */
  state: AllowanceState;
  requestedBy: Person;
  requestedAt: string;
  decidedBy: Person | null;
  decidedAt: string | null;
  decisionNote: string | null;
  stoppedBy: Person | null;
  stoppedAt: string | null;
  actions: {
    approve: boolean;
    reject: boolean;
    withdraw: boolean;
    stop: boolean;
  };
}

export interface AllowancesResponse {
  month: string;
  currency: string;
  enabled: boolean;
  items: AllowanceResponse[];
  waiting: number;
  /** What the allowances of this month come to, for everybody at the branch. */
  monthTotal: string;
}

/** For the form that writes an allowance. */
export interface AllowancePersonResponse {
  employeeProfileId: string;
  name: string;
}

export interface MyPayExtrasResponse {
  month: string;
  /** Null when the person has no employee file, or no branch pays them this month. */
  branch: { id: string; name: string; currency: string } | null;
  overtimeEnabled: boolean;
  allowancesEnabled: boolean;
  overtime: OvertimeResponse[];
  waitingMinutes: number;
  approvedMinutes: number;
  /** Their approved allowances that are not over. */
  allowances: {
    id: string;
    name: string;
    amount: string;
    currency: string;
    startsMonth: string;
    endsMonth: string | null;
  }[];
}
