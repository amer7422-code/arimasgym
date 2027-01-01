import { randomInt } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuditService } from '../audit/audit.service';
import type { OutboxService } from '../events/outbox.service';
import { addDays, fromDbDate, todayIn, toDbDate } from '../common/dates';
import { stopRuns } from '../follow-up/follow-up-runs';

// REF-001: invite a friend. The inviter's current subscription grants the invitations (copied from the package at
// sale). The friend is a lead with a one-visit pass, shown as a QR code and a barcode of the code below. When the
// friend's first paid subscription is sold, the inviter gets the reward days on their latest subscription.

// INV- and eight letters or digits without the look-alikes I, O, 0 and 1, so the code can be read out or typed.
export const INVITE_CODE_PATTERN = /^INV-[A-HJ-NP-Z2-9]{8}$/;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function newInviteCode(): string {
  let code = '';
  for (let i = 0; i < 8; i += 1) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `INV-${code}`;
}

export interface ReferralSettings {
  enabled: boolean;
  validDays: number;
  rewardDays: number;
}

export async function loadReferralSettings(db: Prisma.TransactionClient): Promise<ReferralSettings> {
  const row = await db.subscriptionSettings.findUnique({
    where: { id: 1 },
    select: { inviteFriendEnabled: true, inviteValidDays: true, referralRewardDays: true },
  });
  return { enabled: row?.inviteFriendEnabled ?? false, validDays: row?.inviteValidDays ?? 7, rewardDays: row?.referralRewardDays ?? 7 };
}

export interface InviteAllowance {
  subscriptionId: string | null;
  total: number;
  used: number;
  remaining: number;
}

// The subscription that gives invitations today: active (not frozen or stopped) and running today.
export async function inviteAllowance(db: Prisma.TransactionClient, memberId: string, today: string): Promise<InviteAllowance> {
  const sub = await db.subscription.findFirst({
    where: { memberId, status: 'ACTIVE', startDate: { lte: toDbDate(today) }, endDate: { gte: toDbDate(today) } },
    orderBy: [{ endDate: 'desc' }, { id: 'asc' }],
    select: { id: true, guestPassesTotal: true },
  });
  if (!sub) return { subscriptionId: null, total: 0, used: 0, remaining: 0 };
  const used = await db.lead.count({ where: { inviteSubscriptionId: sub.id } });
  return { subscriptionId: sub.id, total: sub.guestPassesTotal, used, remaining: Math.max(0, sub.guestPassesTotal - used) };
}

// A friend who registers through the add-member form or quick registration, not through "convert lead", is still
// the invited lead: the newest open invited lead with the same phone is closed as converted to the new member.
export async function linkInvitedLead(
  tx: Prisma.TransactionClient,
  member: { id: string; phone: string | null },
  audit: AuditService,
  outbox: OutboxService,
): Promise<void> {
  // MEM-ADD-005: a member saved without a phone cannot be matched this way (an invite code still links them).
  if (!member.phone) return;
  const lead = await tx.lead.findFirst({
    where: { phone: member.phone, referredByMemberId: { not: null }, convertedMemberId: null, status: { not: 'CONVERTED' } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, branchId: true },
  });
  if (!lead) return;
  await closeInvitedLead(tx, lead, member.id, { matchedByPhone: true }, audit, outbox);
}

// MEM-ADD-005: the invite code the new member brings to the add-member screen. Checked before the member is saved,
// so a wrong code stops the save instead of being dropped. An expired or used one-visit pass still links: the code
// proves who invited the friend, and the reward follows the friend's first paid subscription.
export async function findInvitedLeadByCode(tx: Prisma.TransactionClient, code: string): Promise<{ id: string; branchId: string }> {
  const lead = await tx.lead.findUnique({
    where: { inviteCode: code.trim().toUpperCase() },
    select: { id: true, branchId: true, referredByMemberId: true, convertedMemberId: true },
  });
  if (!lead || !lead.referredByMemberId) throw new BadRequestException('This invite code was not found');
  if (lead.convertedMemberId) throw new BadRequestException('This invite code already belongs to a member');
  return { id: lead.id, branchId: lead.branchId };
}

export async function linkInvitedLeadByCode(
  tx: Prisma.TransactionClient,
  lead: { id: string; branchId: string },
  memberId: string,
  audit: AuditService,
  outbox: OutboxService,
): Promise<void> {
  const linked = await closeInvitedLead(tx, lead, memberId, { matchedByInviteCode: true }, audit, outbox);
  if (!linked) throw new BadRequestException('This invite code already belongs to a member');
}

async function closeInvitedLead(
  tx: Prisma.TransactionClient,
  lead: { id: string; branchId: string },
  memberId: string,
  how: Record<string, boolean>,
  audit: AuditService,
  outbox: OutboxService,
): Promise<boolean> {
  const closed = await tx.lead.updateMany({
    where: { id: lead.id, convertedMemberId: null },
    data: { status: 'CONVERTED', convertedMemberId: memberId, nextFollowUpAt: null },
  });
  if (closed.count !== 1) return false;
  await stopRuns(tx, audit, { leadId: lead.id }, 'CONVERTED');
  await audit.record({ action: 'LEAD_CONVERTED', entity: 'lead', entityId: lead.id, branchId: lead.branchId, data: { memberId, ...how } }, tx);
  await outbox.append(tx, {
    eventType: 'crm.lead.converted', aggregateType: 'lead', aggregateId: lead.id,
    branchId: lead.branchId, payload: { leadId: lead.id, memberId, branchId: lead.branchId },
  });
  return true;
}

// Called by every subscription sale, inside its transaction. Grants the inviter's reward once, on the friend's
// first paid subscription, by extending the inviter's latest running or upcoming subscription.
export async function grantReferralReward(
  tx: Prisma.TransactionClient,
  sale: { memberId: string; subscriptionId: string; price: Prisma.Decimal },
  audit: AuditService,
  outbox: OutboxService,
): Promise<void> {
  if (!sale.price.greaterThan(0)) return;
  const lead = await tx.lead.findFirst({
    where: { convertedMemberId: sale.memberId, referredByMemberId: { not: null }, rewardGrantedAt: null },
    select: { id: true, referredByMemberId: true },
  });
  if (!lead?.referredByMemberId) return;
  const settings = await loadReferralSettings(tx);
  if (!settings.enabled || settings.rewardDays === 0) return;
  const earlierPaid = await tx.subscription.count({
    where: { memberId: sale.memberId, id: { not: sale.subscriptionId }, status: { not: 'CANCELLED' }, price: { gt: 0 } },
  });
  if (earlierPaid > 0) return;

  const inviterId = lead.referredByMemberId;
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "members" WHERE "id" = CAST(${inviterId} AS uuid) FOR UPDATE`);
  const inviter = await tx.member.findUnique({
    where: { id: inviterId },
    select: { homeBranchId: true, homeBranch: { select: { timezone: true } } },
  });
  if (!inviter) return;
  const today = todayIn(inviter.homeBranch.timezone);
  // The latest one, so a renewal that starts after it never overlaps the extended dates.
  const target = await tx.subscription.findFirst({
    where: { memberId: inviterId, status: { not: 'CANCELLED' }, endDate: { gte: toDbDate(today) } },
    orderBy: [{ endDate: 'desc' }, { id: 'asc' }],
    select: { id: true, status: true, endDate: true },
  });
  if (!target || target.status !== 'ACTIVE') {
    await audit.record({
      action: 'REFERRAL_REWARD_SKIPPED', entity: 'lead', entityId: lead.id, branchId: inviter.homeBranchId,
      data: { inviterId, friendMemberId: sale.memberId, reason: target ? `subscription is ${target.status}` : 'no current subscription' },
    }, tx);
    return;
  }
  const claimed = await tx.lead.updateMany({
    where: { id: lead.id, rewardGrantedAt: null },
    data: { rewardGrantedAt: new Date(), rewardDays: settings.rewardDays, rewardSubscriptionId: target.id },
  });
  if (claimed.count !== 1) return;
  const previousEndDate = fromDbDate(target.endDate);
  const endDate = addDays(previousEndDate, settings.rewardDays);
  await tx.subscription.update({ where: { id: target.id }, data: { endDate: toDbDate(endDate) } });
  await audit.record({
    action: 'REFERRAL_REWARD_GRANTED', entity: 'subscription', entityId: target.id, branchId: inviter.homeBranchId,
    data: { leadId: lead.id, inviterId, friendMemberId: sale.memberId, friendSubscriptionId: sale.subscriptionId, days: settings.rewardDays, previousEndDate, endDate },
  }, tx);
  await outbox.append(tx, {
    eventType: 'membership.referral_reward.granted', aggregateType: 'subscription', aggregateId: target.id,
    branchId: inviter.homeBranchId,
    payload: { subscriptionId: target.id, memberId: inviterId, leadId: lead.id, friendMemberId: sale.memberId, days: settings.rewardDays, previousEndDate, endDate },
  });
}
