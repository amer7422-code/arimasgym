// TRN-TEAM-01: the trainers of one branch, seen together. Dates are calendar days in the branch.
export interface TrainerDeskMember {
  id: string;
  memberNo: number;
  fullName: string;
}
export interface TrainerLoadRow {
  id: string;
  name: string;
  /** False when they are no longer an active trainer in this branch but still have members in it. */
  available: boolean;
  /** Active subscriptions in every branch: the number the capacity is compared with. */
  activeMembers: number;
  /** This branch's subscriptions, frozen and stopped ones included. */
  branchMembers: number;
  frozen: number;
  sessionsLeft: number;
  /** Ending within 7 days. */
  endingSoon: number;
}
export interface TrainerLoadResponse {
  branchId: string;
  /** The most members one trainer takes (subscription settings). */
  capacity: number;
  trainers: TrainerLoadRow[];
  /** Subscriptions with trainer sessions left and no trainer. */
  unassigned: number;
}
export interface TrainerMemberRow {
  subscriptionId: string;
  member: TrainerDeskMember;
  plan: string;
  status: "ACTIVE" | "FROZEN" | "CANCELLED" | "SUSPENDED";
  startDate: string;
  endDate: string;
  sessionsLeft: number | null;
  preferredTime: string | null;
  /** True when the settings lock a subscription made by a package change. */
  locked: boolean;
}
export interface TrainerMembersResponse {
  rows: TrainerMemberRow[];
  count: number;
  truncated: boolean;
}
export interface TrainerMoveResponse {
  moved: number;
  /** Asked for and not moved: ended, locked, or no longer with the trainer they were picked from. */
  skipped: number;
}
export interface TrainerSessionLogRow {
  id: string;
  at: string;
  date: string;
  member: TrainerDeskMember;
  plan: string;
  /** CHECK_IN: the door took it. TRAINING_COMPLETED: recorded by the desk or the trainer. */
  source: string;
  trainerId: string | null;
  trainerName: string | null;
  recordedByName: string | null;
  reversed: boolean;
}
export interface TrainerSessionLogResponse {
  from: string;
  to: string;
  rows: TrainerSessionLogRow[];
  count: number;
  truncated: boolean;
}
export interface TrainerCompareRow {
  trainerId: string | null;
  trainerName: string | null;
  /** Sessions that were not taken back. */
  sessions: number;
  takenBack: number;
  /** Different members in those sessions. */
  members: number;
  newSubscriptions: number;
  renewals: number;
}
export interface TrainerCompareResponse {
  from: string;
  to: string;
  // Off: no sale is marked as a renewal, so every sale counts as a new subscription.
  renewalsMarked: boolean;
  rows: TrainerCompareRow[];
}
