import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { hasPermission, type StaffContext } from '../auth/staff-scope';
import { addDays, localMidnightUtc } from '../common/dates';

// SUB-INVITES-01: Subscription settings → 11. Invitation policy (owner approved the proposal and his reference
// pictures on 2026-12-24). The rules for a member's invitation of a friend: the pass, how often the same guest may be
// invited, how many invitations each staff member may record, and a national ID used before. Every rule starts off
// or at today's value. "Override invitation limits" (lead.invite.override) passes the guest and staff limits with a
// written reason.

export type InviteValidUnit = 'DAYS' | 'HOURS';
export type GuestInviteReset = 'CALENDAR_MONTH' | 'CALENDAR_YEAR' | 'NEVER';
export type StaffInvitePeriod = 'DAY' | 'WEEK' | 'MONTH';
export type NationalIdPolicy = 'ALLOW' | 'WARN' | 'BLOCK';

export interface InvitePolicy {
  passEnabled: boolean;
  validAmount: number;
  validUnit: InviteValidUnit;
  anyBranch: boolean;
  guestLimitEnabled: boolean;
  guestMax: number;
  guestReset: GuestInviteReset;
  staffLimitEnabled: boolean;
  staffMax: number;
  staffPeriod: StaffInvitePeriod;
  staffReinviteBlock: boolean;
  nationalIdPolicy: NationalIdPolicy;
  // SUB-INVITES-02: staff without the permission may send an override request instead of being stopped.
  overrideRequestsEnabled: boolean;
}

type Db = Pick<Prisma.TransactionClient, 'subscriptionSettings'>;

export async function loadInvitePolicy(db: Db): Promise<InvitePolicy> {
  const s = await db.subscriptionSettings.findUnique({
    where: { id: 1 },
    select: {
      invitePassEnabled: true, inviteValidDays: true, inviteValidUnit: true, inviteAnyBranch: true,
      guestInviteLimitEnabled: true, guestInviteMax: true, guestInviteReset: true,
      staffInviteLimitEnabled: true, staffInviteMax: true, staffInvitePeriod: true, staffReinviteBlock: true,
      inviteNationalIdPolicy: true, inviteOverrideRequestsEnabled: true,
    },
  });
  return {
    passEnabled: s?.invitePassEnabled ?? true,
    validAmount: s?.inviteValidDays ?? 7,
    validUnit: s?.inviteValidUnit === 'HOURS' ? 'HOURS' : 'DAYS',
    anyBranch: s?.inviteAnyBranch ?? false,
    guestLimitEnabled: s?.guestInviteLimitEnabled ?? false,
    guestMax: s?.guestInviteMax ?? 2,
    guestReset: (['CALENDAR_MONTH', 'CALENDAR_YEAR', 'NEVER'].includes(s?.guestInviteReset ?? '') ? s!.guestInviteReset : 'CALENDAR_MONTH') as GuestInviteReset,
    staffLimitEnabled: s?.staffInviteLimitEnabled ?? false,
    staffMax: s?.staffInviteMax ?? 10,
    staffPeriod: (['DAY', 'WEEK', 'MONTH'].includes(s?.staffInvitePeriod ?? '') ? s!.staffInvitePeriod : 'MONTH') as StaffInvitePeriod,
    staffReinviteBlock: s?.staffReinviteBlock ?? false,
    nationalIdPolicy: (['ALLOW', 'WARN', 'BLOCK'].includes(s?.inviteNationalIdPolicy ?? '') ? s!.inviteNationalIdPolicy : 'ALLOW') as NationalIdPolicy,
    overrideRequestsEnabled: s?.inviteOverrideRequestsEnabled ?? false,
  };
}

// When the pass ends: in days, through the end of the last day in the branch's time zone (as before); in hours,
// that many hours from now. The pass also ends at its first visit.
export function passExpiry(policy: Pick<InvitePolicy, 'validAmount' | 'validUnit'>, today: string, timeZone: string, now: Date = new Date()): Date {
  if (policy.validUnit === 'HOURS') return new Date(now.getTime() + policy.validAmount * 3600_000);
  return localMidnightUtc(addDays(today, policy.validAmount), timeZone);
}

// The start of a counting period in the branch's time zone, or null for no start (all time). Weeks start on
// Saturday, as the club's week does.
export function periodStart(kind: GuestInviteReset | StaffInvitePeriod, today: string, timeZone: string): Date | null {
  if (kind === 'NEVER') return null;
  if (kind === 'DAY') return localMidnightUtc(today, timeZone);
  if (kind === 'CALENDAR_MONTH' || kind === 'MONTH') return localMidnightUtc(`${today.slice(0, 8)}01`, timeZone);
  if (kind === 'CALENDAR_YEAR') return localMidnightUtc(`${today.slice(0, 5)}01-01`, timeZone);
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  return localMidnightUtc(addDays(today, -((weekday + 1) % 7)), timeZone);
}

export function normalizeNationalId(value: string | undefined | null): string | null {
  const text = (value ?? '').replace(/\s+/g, '').toUpperCase();
  return text.length > 0 ? text : null;
}

export interface InviteRuleInput {
  branchId: string;
  timeZone: string;
  today: string;
  phone: string;
  nationalId: string | null;
  confirmNationalId?: boolean;
  overrideReason?: string;
  // SUB-INVITES-02: request = staff ask for an override with this reason; approved = a manager approved a request
  // for these rules, so the limits are not counted again.
  mode?: { request: string } | { approved: { rules: string[]; reason: string } };
}

export interface InviteRuleResult {
  overridden: string[];
  overrideReason: string | null;
  // Set in request mode when a limit stops the invitation: what the request is for.
  request?: { rules: string[]; message: string };
}

// Checks one new invitation against the rules, inside the invitation's transaction. Returns the rules it passed by
// override, for the audit entry.
export async function checkInviteRules(
  tx: Prisma.TransactionClient,
  staff: StaffContext,
  policy: InvitePolicy,
  input: InviteRuleInput,
): Promise<InviteRuleResult> {
  const invited = { referredByMemberId: { not: null } } as const;
  const sameGuest: Prisma.LeadWhereInput = {
    OR: [{ phone: input.phone }, ...(input.nationalId ? [{ nationalId: input.nationalId }] : [])],
  };

  if (input.nationalId && policy.nationalIdPolicy !== 'ALLOW') {
    const [member, lead] = await Promise.all([
      tx.member.findFirst({ where: { identityType: 'NATIONAL_ID', identityNumber: input.nationalId }, select: { id: true } }),
      tx.lead.findFirst({ where: { ...invited, nationalId: input.nationalId }, select: { id: true } }),
    ]);
    if (member || lead) {
      if (policy.nationalIdPolicy === 'BLOCK') throw new ConflictException('This national ID was already used by a member or an earlier invitation');
      if (!input.confirmNationalId) throw new ConflictException('This national ID was already used by a member or an earlier invitation. Confirm to invite anyway');
    }
  }

  if (input.mode && 'approved' in input.mode) return { overridden: input.mode.approved.rules, overrideReason: input.mode.approved.reason };

  const breaks: { rule: string; message: string }[] = [];
  if (policy.guestLimitEnabled) {
    const from = periodStart(policy.guestReset, input.today, input.timeZone);
    const count = await tx.lead.count({ where: { ...invited, ...sameGuest, ...(from ? { createdAt: { gte: from } } : {}) } });
    if (count >= policy.guestMax) breaks.push({ rule: 'GUEST_LIMIT', message: `This guest was already invited ${count} times; the limit is ${policy.guestMax}` });
  }
  if (policy.staffLimitEnabled) {
    const from = periodStart(policy.staffPeriod, input.today, input.timeZone);
    const count = await tx.lead.count({ where: { ...invited, createdById: staff.userId, ...(from ? { createdAt: { gte: from } } : {}) } });
    if (count >= policy.staffMax) breaks.push({ rule: 'STAFF_LIMIT', message: `You have recorded ${count} invitations in this period; the limit is ${policy.staffMax}` });
  }
  if (policy.staffReinviteBlock) {
    const before = await tx.lead.findFirst({ where: { ...invited, ...sameGuest, createdById: staff.userId }, select: { id: true } });
    if (before) breaks.push({ rule: 'STAFF_REINVITE', message: 'You invited this guest before' });
  }
  const requested = input.mode && 'request' in input.mode ? input.mode.request.trim() : null;
  if (breaks.length === 0) {
    if (requested !== null) throw new ConflictException('No limit stops this invitation: save it without a request');
    return { overridden: [], overrideReason: null };
  }
  const reason = input.overrideReason?.trim() ?? '';
  if (!hasPermission(staff, 'lead.invite.override', input.branchId)) {
    if (!policy.overrideRequestsEnabled) throw new ConflictException(breaks[0].message);
    if (requested === null) throw new ConflictException(`${breaks[0].message}. Send an override request to a manager`);
    if (requested.length < 3) throw new BadRequestException('Write the reason for the override request');
    return { overridden: [], overrideReason: null, request: { rules: breaks.map((b) => b.rule), message: breaks.map((b) => b.message).join('; ').slice(0, 300) } };
  }
  if (requested !== null) throw new ConflictException('You may override this limit yourself: write an override reason and save');
  if (reason.length < 3) throw new ConflictException(`${breaks[0].message}. Write an override reason to invite anyway`);
  return { overridden: breaks.map((b) => b.rule), overrideReason: reason };
}
