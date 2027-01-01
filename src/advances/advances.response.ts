import type {
  AdvanceMethod,
  AdvanceProblem,
  AdvanceStatus,
} from "./advances.rules";

interface Person {
  id: string;
  name: string | null;
}

export interface AdvanceSettingsResponse {
  branchId: string;
  currency: string;
  enabled: boolean;
  maxPercent: string;
  maxPerMonth: number;
  fromDay: number;
  untilDay: number;
  staffMayAsk: boolean;
  reasonRequired: boolean;
  referenceRequired: boolean;
}

export interface AdvanceOptionsResponse extends AdvanceSettingsResponse {
  today: string;
  drawerOpen: boolean;
  /** What the reader records is approved at once, except their own. */
  approves: boolean;
}

export interface AdvanceResponse {
  id: string;
  branchId: string;
  branchName: string;
  employee: { id: string; name: string };
  /** YYYY-MM: the month whose salary it is taken from. */
  month: string;
  amount: string;
  currency: string;
  reason: string | null;
  status: AdvanceStatus;
  /** Its month ended before it was paid, so it can only be rejected or withdrawn. */
  expired: boolean;
  requestedBy: Person;
  requestedAt: string;
  decidedBy: Person | null;
  decidedAt: string | null;
  decisionNote: string | null;
  method: AdvanceMethod | null;
  reference: string | null;
  paidBy: Person | null;
  paidAt: string | null;
  returnMethod: AdvanceMethod | null;
  returnReason: string | null;
  returnedBy: Person | null;
  returnedAt: string | null;
  /** The payslip that takes it: none yet, one of a month not approved yet, or one of an approved month. */
  payslip: { month: string; approved: boolean } | null;
  actions: {
    approve: boolean;
    reject: boolean;
    withdraw: boolean;
    pay: boolean;
    return: boolean;
  };
}

interface CountAndAmount {
  count: number;
  amount: string;
}

export interface AdvancePageResponse {
  items: AdvanceResponse[];
  total: number;
  page: number;
  pageSize: number;
  currency: string;
  /** Requests of this month that wait, whatever the filters. */
  waiting: CountAndAmount;
  toPay: CountAndAmount;
  /** Paid in this month. */
  paid: CountAndAmount;
  /** Paid in any month and not taken from an approved payslip yet: what the staff owe now. */
  owed: CountAndAmount;
}

/** For the form that records an advance for somebody. */
export interface AdvancePersonResponse {
  employeeProfileId: string;
  name: string;
  /** What they can still take this month. Null for a reader who may not see payroll: it gives the salary away. */
  available: string | null;
  problem: AdvanceProblem | null;
}

export interface MyAdvancesResponse {
  /** Null when the person has no employee file, or no branch pays them this month. */
  branch: { id: string; name: string; currency: string } | null;
  month: string;
  enabled: boolean;
  staffMayAsk: boolean;
  reasonRequired: boolean;
  maxPercent: string;
  maxPerMonth: number;
  fromDay: number;
  untilDay: number;
  limit: string;
  available: string;
  problem: AdvanceProblem | null;
  /** The last ones first, whatever the month. */
  items: AdvanceResponse[];
}
