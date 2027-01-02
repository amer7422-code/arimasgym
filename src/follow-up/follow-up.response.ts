import type {
  ContactChannel,
  ContactResult,
  FollowUpStep,
  FunnelCount,
  Situation,
  Tally,
} from "./follow-up.rules";

// FOLLOW-UP-01.

export interface FollowUpPerson {
  id: string;
  name: string;
}

export interface FollowUpTemplateResponse {
  id: string;
  situation: Situation;
  title: string;
  body: string;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
}
export interface FollowUpTemplatesResponse {
  // Only the ones in use, for a reader who does not write them.
  templates: FollowUpTemplateResponse[];
  actions: { manage: boolean };
}

export interface FollowUpSequenceResponse {
  id: string;
  branchId: string | null;
  branchName: string | null;
  name: string;
  audience: "LEAD" | "MEMBER";
  starts: "MANUAL" | "NEW_LEAD";
  steps: FollowUpStep[];
  isActive: boolean;
  // How many people are going through it now.
  running: number;
  updatedAt: string;
}
export interface FollowUpSequencesResponse {
  sequences: FollowUpSequenceResponse[];
  actions: { manage: boolean };
}

export interface FollowUpRunResponse {
  id: string;
  sequence: { id: string; name: string };
  kind: "LEAD" | "MEMBER";
  person: { id: string; name: string; memberNo: number | null };
  assignedTo: FollowUpPerson | null;
  status: "RUNNING" | "FINISHED" | "STOPPED";
  stopReason: "SUBSCRIBED" | "CONVERTED" | "LOST" | "STAFF" | "MERGED" | null;
  // The step it waits for, from 1, and how many there are.
  step: number;
  steps: number;
  // Null once it has ended, or when its follow-up was closed by hand.
  dueAt: string | null;
  channel: ContactChannel | null;
  // What the step says to do, and the ready text it uses.
  note: string | null;
  templateId: string | null;
  startedAt: string;
  // Null for one that a new lead started by itself.
  byItself: boolean;
  endedAt: string | null;
}
export interface FollowUpRunsResponse {
  runs: FollowUpRunResponse[];
}

export interface FollowUpSettingsResponse {
  branchId: string;
  graceDays: number;
  goalPercent: number | null;
  actions: { manage: boolean };
}

export interface ContactLogRow {
  id: string;
  kind: "LEAD" | "MEMBER";
  person: { id: string; name: string; memberNo: number | null };
  // Null for what was recorded before the channel and the result were.
  channel: ContactChannel | null;
  result: ContactResult | null;
  note: string | null;
  staff: FollowUpPerson | null;
  at: string;
  // The day it was planned for; null for a contact that nobody had planned.
  dueAt: string | null;
}
export interface ContactLogResponse {
  items: ContactLogRow[];
  total: number;
  page: number;
  pageSize: number;
  // Of everything the filters find, not of this page.
  summary: {
    withResult: number;
    reached: number;
    results: { result: ContactResult; count: number }[];
  };
  // Who can be chosen; empty for a reader who sees their own only.
  staff: FollowUpPerson[];
}

export interface OnTimeRow {
  // Null for what nobody was given.
  staff: FollowUpPerson | null;
  leads: Tally;
  members: Tally;
  // Null while nothing has come due.
  percent: number | null;
}
export interface OnTimeResponse {
  branchId: string;
  from: string;
  // Never after today.
  to: string;
  graceDays: number;
  goalPercent: number | null;
  total: Tally;
  percent: number | null;
  rows: OnTimeRow[];
  // True for a reader who sees their own row only.
  ownOnly: boolean;
}

export interface StageFunnelResponse extends FunnelCount {
  branchId: string;
  from: string;
  to: string;
}
