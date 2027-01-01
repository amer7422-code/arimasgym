import type { TargetBonusState } from "./target-bonus";
import type { TargetCounts, TargetStatus } from "./targets.rules";

// TARGETS-01. Amounts are strings with two decimals, as everywhere.

export interface TargetPart {
  amount: string;
  count: number;
}

export interface TargetProgress {
  status: TargetStatus;
  // Whole percent, never rounded up: 100 means reached.
  percent: number;
  remaining: string;
  // What an even pace would have sold by the end of yesterday.
  expected: string;
  // What each day left has to sell; null once reached, or when no day is left.
  perDay: string | null;
}

export interface TargetRow {
  // Null is the branch itself.
  seller: { id: string; name: string | null } | null;
  // False for somebody who cannot sell here any more: their target can be taken off, not raised for a new month.
  sells: boolean;
  target: {
    id: string;
    amount: string;
    counts: TargetCounts;
    // SALES-TEAM-01: null without a bonus, and for a reader who may not see bonuses.
    bonus: string | null;
    note: string | null;
    updatedAt: string;
  } | null;
  currency: string;
  sold: {
    total: string;
    // What the target counts; every sale when there is no target.
    counted: string;
    subscriptions: TargetPart;
    shop: TargetPart;
    services: TargetPart;
    // Counted sales in another currency, never added up.
    others: { currency: string; amount: string }[];
  };
  // Null without a target.
  progress: TargetProgress | null;
  // SALES-TEAM-01: null without a bonus, and for a reader who may not see bonuses.
  bonus: {
    state: TargetBonusState;
    // Reached, but there is no employee file to pay it through.
    noEmployeeFile: boolean;
  } | null;
  // The month before, to help write the next target.
  previous: { target: string | null; sold: string };
}

export interface TargetsResponse {
  branchId: string;
  branchName: string;
  currency: string;
  month: string;
  today: string;
  daysInMonth: number;
  // Today included; 0 for a month that is over.
  daysLeft: number;
  // Null when the caller may not see the branch's target.
  branch: TargetRow | null;
  // Null for somebody who does not sell here and has no target or sales.
  mine: TargetRow | null;
  // Everybody's, only with target.read or target.manage.
  sellers: TargetRow[];
  // The sellers' targets together, beside the branch's; null when the caller does not see them.
  sellersTarget: string | null;
  can: {
    // Write this month's targets.
    manage: boolean;
    // The month before has targets that this one does not.
    copy: boolean;
    seeSellers: boolean;
    seeBonuses: boolean;
  };
}

export interface TargetHistoryMonth {
  month: string;
  currency: string;
  target: string | null;
  counts: TargetCounts;
  sold: string;
  percent: number | null;
  status: TargetStatus | null;
}

export interface TargetHistoryResponse {
  branchId: string;
  sellerId: string | null;
  // The oldest first.
  months: TargetHistoryMonth[];
}

export interface CopyTargetsResponse {
  copied: number;
  // Left out: they have a target already, do not sell here any more, or the branch's currency changed.
  skipped: number;
}
