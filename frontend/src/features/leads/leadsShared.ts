import { ApiError } from '../../api/client';
import type { BadgeTone } from '../../shared/ui/StatusBadge';

// LEADS-01: what the leads list, the stages, the calendar and the report share.

export type LeadStatus = 'NEW' | 'CONTACTED' | 'TRIAL' | 'CONVERTED' | 'LOST';
export const OPEN_STAGES: LeadStatus[] = ['NEW', 'CONTACTED', 'TRIAL'];

export type Lead = {
  id: string;
  fullName: string;
  phone: string;
  source: string | null;
  status: LeadStatus;
  nextFollowUpAt: string | null;
  convertedMemberId?: string | null;
  // SUB-INVITES-01: who invited the friend, and the pass.
  referredBy?: { fullName: string; memberNo: number } | null;
  inviteCode?: string | null;
  inviteExpiresAt?: string | null;
  inviteUsedAt?: string | null;
  // SUB-INVITES-02: the guest's rating of the visit.
  ratingScore?: number | null;
  ratingComment?: string | null;
  // LEADS-02: who looks after the lead.
  assignedToId?: string | null;
  assignedTo?: { id: string; name: string } | null;
};

export type LeadStaffMember = { id: string; name: string; eligible: boolean; open: number; overdue: number };
export type LeadStaff = { canAssign: boolean; unassigned: number; staff: LeadStaffMember[] };

/** LEADS-02: who the reader may choose for a lead: everyone who works on leads here with lead.assign, otherwise oneself. */
export function assigneeChoices(staff: LeadStaff, me: string | undefined): LeadStaffMember[] {
  return staff.staff.filter((one) => one.eligible && (staff.canAssign || one.id === me));
}

export const LEAD_TONES: Record<LeadStatus, BadgeTone> = { NEW: 'info', CONTACTED: 'warning', TRIAL: 'info', CONVERTED: 'success', LOST: 'neutral' };

export function leadStatusLabels(isArabic: boolean): Record<LeadStatus, string> {
  return {
    NEW: isArabic ? 'جديد' : 'New',
    CONTACTED: isArabic ? 'تم التواصل' : 'Contacted',
    TRIAL: isArabic ? 'تجربة' : 'Trial',
    CONVERTED: isArabic ? 'أصبح عضواً' : 'Converted',
    LOST: isArabic ? 'مفقود' : 'Lost',
  };
}

export function messageFor(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

/** The part of a whole as a percentage with no decimals; an empty whole is 0. */
export const percent = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/** The month before or after, as YYYY-MM. */
export function shiftMonth(month: string, by: number): string {
  const [year = 1970, number = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

/** Every day of a month as YYYY-MM-DD, and how many empty places come before the first in a week that starts on Monday. */
export function monthDays(month: string): { days: string[]; blanks: number } {
  const [year = 1970, number = 1] = month.split('-').map(Number);
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return {
    days: Array.from({ length: count }, (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`),
    blanks: (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7,
  };
}
