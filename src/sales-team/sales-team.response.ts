import type { PageResult } from "../common/pagination";
import type { TargetStatus } from "../targets/targets.rules";

// SALES-TEAM-01. Amounts are strings with two decimals, as everywhere. A figure that the reader may not see is null, and
// sees says which those are, so a screen never mistakes one for a zero.

export interface SalesPerson {
  id: string;
  name: string | null;
}

export interface SalesTeamRow {
  person: SalesPerson;
  // False for somebody who cannot sell here any more.
  sells: boolean;
  // How far the target is. Null without one.
  target: { status: TargetStatus; percent: number } | null;
  // What was sold, as the target counts it, beside the target.
  sales: { sold: string; target: string | null; currency: string } | null;
  // Calls, messages and visits made in the month, with leads and with members.
  contacts: { total: number; reached: number } | null;
  // Of the follow-ups that were due, how many were made on their day. Null percent: none was due.
  onTime: { percent: number | null; late: number; missed: number } | null;
  // Open now, and turned into members in the month.
  leads: { open: number; converted: number } | null;
  // Finished in the month, and past their day.
  tasks: { done: number; overdue: number } | null;
  // The average of the month's review once it is shared.
  review: number | null;
}

/** The figures of everybody that the reader may see. One's own are all shown. */
export interface SalesTeamSees {
  sales: boolean;
  contacts: boolean;
  onTime: boolean;
  leads: boolean;
  tasks: boolean;
  review: boolean;
  attendance: boolean;
}

export interface SalesTeamResponse {
  branchId: string;
  branchName: string;
  month: string;
  today: string;
  // Today included; 0 for a month that is over.
  daysLeft: number;
  // Everybody's, only with sales.team.read.
  rows: SalesTeamRow[];
  // Null for somebody who does not sell here and has nothing in the month.
  mine: SalesTeamRow | null;
  // Who has a target, the best first, in percent alone. Empty for a seller until the settings show it to sellers.
  ranking: {
    rank: number;
    person: SalesPerson;
    percent: number;
    reached: boolean;
  }[];
  sees: SalesTeamSees;
  can: { team: boolean; handover: boolean };
}

export interface SalesCardResponse {
  branchId: string;
  month: string;
  today: string;
  daysLeft: number;
  own: boolean;
  row: SalesTeamRow;
  // Their place among everybody who has a target; null without one, or while the ranking is not shown to the reader.
  place: { rank: number; of: number } | null;
  // Null without an employee file or a shift in the month, and for a reader who may not see it.
  attendance: {
    days: number;
    present: number;
    absent: number;
    onLeave: number;
    lateDays: number;
    lateMinutes: number;
  } | null;
  sees: SalesTeamSees;
}

// ---------- Handing customers over ----------

export interface HandoverHolder {
  person: SalesPerson;
  // False for somebody who cannot sell here any more: their customers wait for somebody else.
  sells: boolean;
  // Everything but the cancelled ones, and how many members they belong to.
  subscriptions: number;
  members: number;
  openLeads: number;
  openFollowUps: number;
}

export interface HandoverOptionsResponse {
  branchId: string;
  // Who has something to hand over, the ones who do not sell here any more first.
  holders: HandoverHolder[];
  receivers: {
    person: SalesPerson;
    takesLeads: boolean;
    takesFollowUps: boolean;
  }[];
}

export interface HandoverRow {
  id: string;
  from: SalesPerson;
  to: SalesPerson;
  reason: string;
  subscriptions: number;
  leads: number;
  followUps: number;
  by: SalesPerson;
  at: string;
}

export interface HandOverResponse {
  // One for each person who took something.
  handovers: HandoverRow[];
}

export type HandoverListResponse = PageResult<HandoverRow>;
