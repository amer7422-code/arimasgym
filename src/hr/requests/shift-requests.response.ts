import type { PermitKind } from "../permits";
import type { PlannedShiftResponse } from "../shifts.service";
import type {
  Obstacle,
  PermitRights,
  PermitStatus,
  SwapKind,
  SwapProblem,
  SwapRights,
  SwapStatus,
} from "./shift-request-rules";

// SHIFT-SWAP-01: what the /hr/shift-requests, /hr/shift-swaps and /hr/time-permits routes answer.

export interface RequestPerson {
  employeeProfileId: string;
  fullName: string;
  userId: string | null;
}

/** A shift as it was when it was asked about. */
export interface RequestShift {
  name: string;
  workDate: string;
  startsAt: string;
  endsAt: string;
}

export interface SwapResponse {
  id: string;
  branchId: string;
  branchName: string;
  timeZone: string;
  kind: SwapKind;
  status: SwapStatus;
  problem: SwapProblem | null;
  requester: RequestPerson;
  colleague: RequestPerson;
  shift: RequestShift;
  // null when the colleague only covers the shift.
  colleagueShift: RequestShift | null;
  reason: string | null;
  answeredAt: string | null;
  answerNote: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  cancelledAt: string | null;
  createdAt: string;
  can: SwapRights;
}

export interface PermitResponse {
  id: string;
  branchId: string;
  branchName: string;
  timeZone: string;
  kind: PermitKind;
  status: PermitStatus;
  employee: RequestPerson;
  shift: RequestShift;
  fromAt: string;
  toAt: string;
  minutes: number;
  reason: string | null;
  requestedByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  cancelledByName: string | null;
  cancelledAt: string | null;
  createdAt: string;
  can: PermitRights;
}

export interface MyShift extends PlannedShiftResponse {
  // The day is an approved leave.
  onLeave: boolean;
  // An open swap this shift is part of.
  openSwapId: string | null;
  permits: {
    id: string;
    kind: PermitKind;
    status: "PENDING" | "APPROVED";
    fromAt: string;
    toAt: string;
  }[];
}

export interface MyShiftBranch {
  id: string;
  name: string;
  timeZone: string;
  permitMaxMinutes: number | null;
  permitsPerMonth: number | null;
  // Waiting and approved ones of this month.
  permitsThisMonth: number;
  swapNoticeHours: number;
}

export interface MyShiftRequestsResponse {
  employeeProfileId: string;
  fullName: string;
  branches: MyShiftBranch[];
  // The last 7 days and the next 28.
  shifts: MyShift[];
  // What a colleague asked of the caller and still waits.
  asked: SwapResponse[];
  swaps: SwapResponse[];
  permits: PermitResponse[];
}

export interface SwapColleague {
  employeeProfileId: string;
  fullName: string;
  title: string | null;
  // Why they cannot cover the shift as it is; null when they can.
  obstacle: Obstacle | null;
  // Their shifts that both can exchange.
  shifts: PlannedShiftResponse[];
}

export interface SwapColleaguesResponse {
  shiftId: string;
  colleagues: SwapColleague[];
}

export interface ShiftRequestsResponse {
  branchId: string;
  // Which of the two lists the caller decides, and therefore sees.
  approvesSwaps: boolean;
  approvesPermits: boolean;
  swaps: SwapResponse[];
  permits: PermitResponse[];
}
