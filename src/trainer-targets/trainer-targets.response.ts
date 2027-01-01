import type { TargetStatus } from "../targets/targets.rules";

// TRN-TARGETS-01. Amounts are strings with two decimals, as everywhere.

/**
 * RUNNING: the month is not over. MISSED: it is, without reaching the target. WAITING: reached, and not on a payslip yet.
 * DRAFT: on the payslip of a month that is not approved. APPROVED: on an approved one. LEFT_OUT: taken off the payslip with
 * a reason.
 */
export type TrainerBonusState =
  "RUNNING" | "MISSED" | "WAITING" | "DRAFT" | "APPROVED" | "LEFT_OUT";

export interface TrainerTargetProgress {
  status: TargetStatus;
  // Whole percent of the part that is furthest from its target, never rounded up: 100 means that all of it is reached.
  percent: number;
  sessionsPercent: number;
  // Of the subscriptions that ended, how many percent were renewed; null without a renewal target or while none has ended.
  renewalShare: number | null;
  renewalReached: boolean | null;
  // Sessions still to give.
  remaining: number;
  // What an even pace would have given by the end of yesterday.
  expected: number;
  // What each day left has to give, with one decimal; null once reached, or when no day is left.
  perDay: number | null;
}

export interface TrainerTargetRow {
  trainer: { id: string; name: string | null };
  // False for somebody who is no trainer here any more: their target can be taken off, not changed.
  trains: boolean;
  target: {
    id: string;
    sessions: number;
    renewalPercent: number | null;
    // Null without a bonus, and for a reader who may not see bonuses.
    bonus: string | null;
    currency: string;
    note: string | null;
    updatedAt: string;
  } | null;
  done: {
    sessions: number;
    ended: number;
    renewed: number;
    // Whole percent, never rounded up; null while nobody's subscription has ended.
    renewalShare: number | null;
  };
  // Null without a target.
  progress: TrainerTargetProgress | null;
  // Null without a bonus, and for a reader who may not see bonuses.
  bonus: {
    state: TrainerBonusState;
    // Reached, but there is no employee file to pay it through.
    noEmployeeFile: boolean;
  } | null;
  // The month before, to help write the next target.
  previous: {
    sessions: number;
    renewalShare: number | null;
    target: number | null;
  };
}

export interface TrainerTargetsResponse {
  branchId: string;
  branchName: string;
  currency: string;
  month: string;
  today: string;
  daysInMonth: number;
  // Today included; 0 for a month that is over.
  daysLeft: number;
  // Null for somebody who is no trainer here and has no target or session in the month.
  mine: TrainerTargetRow | null;
  // Everybody's, only with trainer.target.read or trainer.target.manage.
  trainers: TrainerTargetRow[];
  // Who has a target, the best first. Empty for a trainer until the settings show it to trainers. It never says a bonus.
  ranking: {
    rank: number;
    trainer: { id: string; name: string | null };
    percent: number;
    sessions: number;
    reached: boolean;
  }[];
  can: {
    // Write this month's targets.
    manage: boolean;
    // The month before has targets that this one does not.
    copy: boolean;
    seeAll: boolean;
    seeBonuses: boolean;
  };
}

export interface TrainerTargetHistoryResponse {
  branchId: string;
  trainerId: string;
  // The oldest first.
  months: {
    month: string;
    target: number | null;
    renewalPercent: number | null;
    sessions: number;
    renewalShare: number | null;
    percent: number | null;
    status: TargetStatus | null;
  }[];
}

export interface CopyTrainerTargetsResponse {
  copied: number;
  // Left out: they have a target already, are no trainers here any more, or are the caller.
  skipped: number;
}
