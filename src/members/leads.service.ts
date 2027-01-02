import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { loadScreenLayout } from '../screen-layouts/screen-layouts';
import { Prisma, WhatsappConsentKind, WhatsappConsentSource, WhatsappConsentStatus, type Lead } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { normalizePhone } from '../auth/identity';
import { assertBranch, canAccessBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import { pageResult, pageWindow } from '../common/pagination';
import { todayIn } from '../common/dates';
import { inviteCodePng } from '../whatsapp/member-code';
import { inviteAllowance, loadReferralSettings, newInviteCode } from './referrals';
import { checkInviteRules, loadInvitePolicy, normalizeNationalId, passExpiry, type InviteRuleResult } from './invite-policy';
import type { ConvertLeadDto, CreateLeadDto, FollowUpDto, InviteAllowanceQueryDto, InviteOverrideDecisionDto, InviteOverrideRequestDto, ListLeadsDto, UpdateLeadDto } from './members.dto';
import { ASSIGNEE, assertLeadStaff, assigneeWhere, checkNewAssignee, withAssignee } from './lead-assign.service';
import { assertContactFields } from '../follow-up/contact-fields';
import { nextForLead, startForNewLead, stopRuns } from '../follow-up/follow-up-runs';
import { reachesLead } from '../follow-up/follow-up.rules';
import { MembersService } from './members.service';
import type { InviteAllowanceResponse, InviteCardResponse, InviteOverrideRequestResponse, LeadConversionResponse, LeadPageResponse, LeadResponse, LeadWithFollowUpsResponse } from './leads.response';

// SUB-INVITES-02: how one invitation is written: as staff asked, as an override request, or as a request a manager
// approved (with the rules it passes and the requester as the one who recorded it).
interface WriteOptions {
  request?: string;
  approved?: { rules: string[]; reason: string; requestId: string; approvedById: string };
  createdById?: string;
}
type WriteResult = { lead: Lead } | { request: InviteOverrideRequestResponse };

type RequestRow = Prisma.InviteOverrideRequestGetPayload<{ include: { referredBy: { select: { fullName: true; memberNo: true } } } }>;

function requestView(row: RequestRow): InviteOverrideRequestResponse {
  return {
    id: row.id, branchId: row.branchId, status: row.status as InviteOverrideRequestResponse['status'],
    guestName: row.guestName, guestPhone: row.guestPhone,
    referredBy: { id: row.referredByMemberId, fullName: row.referredBy.fullName, memberNo: row.referredBy.memberNo },
    rules: row.rules, message: row.message, reason: row.reason,
    requestedById: row.requestedById, requestedAt: row.requestedAt.toISOString(),
    decidedById: row.decidedById, decidedAt: row.decidedAt?.toISOString() ?? null, decisionNote: row.decisionNote, leadId: row.leadId,
  };
}

@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly members: MembersService,
    private readonly outbox: OutboxService,
  ) {}

  async create(staff: StaffContext, dto: CreateLeadDto): Promise<LeadResponse> {
    const result = await this.prisma.$transaction((tx) => this.write(tx, staff, dto, {}));
    if (!('lead' in result)) throw new ConflictException('The invitation was not saved');
    return result.lead;
  }

  // SUB-INVITES-02: staff without lead.invite.override send the invitation a limit stopped for a manager's approval.
  async requestOverride(staff: StaffContext, dto: InviteOverrideRequestDto): Promise<InviteOverrideRequestResponse> {
    if (!dto.invite.referredByMemberId) throw new BadRequestException('Only an invitation of a friend can wait for an override');
    const result = await this.prisma.$transaction((tx) => this.write(tx, staff, dto.invite, { request: dto.reason }));
    if (!('request' in result)) throw new ConflictException('No limit stops this invitation: save it without a request');
    return result.request;
  }

  // A holder of lead.invite.override at the request's branch approves it: the invitation is saved then, recorded by
  // the requester. Nobody decides their own request.
  async decideOverride(staff: StaffContext, id: string, approve: boolean, dto: InviteOverrideDecisionDto): Promise<InviteOverrideRequestResponse> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "invite_override_requests" WHERE "id" = CAST(${id} AS uuid) FOR UPDATE`);
      const row = await tx.inviteOverrideRequest.findUnique({ where: { id }, include: { referredBy: { select: { fullName: true, memberNo: true } } } });
      if (!row || !canAccessBranch(staff, row.branchId)) throw new NotFoundException('The override request was not found');
      if (!hasPermission(staff, 'lead.invite.override', row.branchId)) throw new ForbiddenException('Only a user with lead.invite.override decides override requests');
      if (row.status !== 'PENDING') throw new ConflictException('This request was already decided');
      if (row.requestedById === staff.userId) throw new ForbiddenException('Nobody decides their own override request');
      const note = dto.note?.trim() || null;
      let leadId: string | null = null;
      if (approve) {
        const result = await this.write(tx, staff, row.invite as unknown as CreateLeadDto, {
          approved: { rules: row.rules, reason: row.reason, requestId: row.id, approvedById: staff.userId },
          createdById: row.requestedById,
        });
        if (!('lead' in result)) throw new ConflictException('The invitation was not saved');
        leadId = result.lead.id;
      } else if (!note || note.length < 3) {
        throw new BadRequestException('Write why the request is rejected');
      }
      const saved = await tx.inviteOverrideRequest.update({
        where: { id }, data: { status: approve ? 'APPROVED' : 'REJECTED', decidedById: staff.userId, decidedAt: new Date(), decisionNote: note, leadId },
        include: { referredBy: { select: { fullName: true, memberNo: true } } },
      });
      await this.audit.record({
        action: approve ? 'INVITE_OVERRIDE_APPROVED' : 'INVITE_OVERRIDE_REJECTED', entity: 'invite_override_request', entityId: id, branchId: row.branchId,
        data: { rules: row.rules, leadId, note },
      }, tx);
      return requestView(saved);
    });
  }

  // The requester withdraws a request still waiting.
  async withdrawOverride(staff: StaffContext, id: string): Promise<InviteOverrideRequestResponse> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "invite_override_requests" WHERE "id" = CAST(${id} AS uuid) FOR UPDATE`);
      const row = await tx.inviteOverrideRequest.findUnique({ where: { id }, select: { requestedById: true, status: true, branchId: true } });
      if (!row || row.requestedById !== staff.userId) throw new NotFoundException('The override request was not found');
      if (row.status !== 'PENDING') throw new ConflictException('This request was already decided');
      const saved = await tx.inviteOverrideRequest.update({
        where: { id }, data: { status: 'CANCELLED', decidedById: staff.userId, decidedAt: new Date() },
        include: { referredBy: { select: { fullName: true, memberNo: true } } },
      });
      await this.audit.record({ action: 'INVITE_OVERRIDE_WITHDRAWN', entity: 'invite_override_request', entityId: id, branchId: row.branchId }, tx);
      return requestView(saved);
    });
  }

  private async write(tx: Prisma.TransactionClient, staff: StaffContext, dto: CreateLeadDto, opts: WriteOptions): Promise<WriteResult> {
    assertBranch(staff, dto.branchId);
    const phone = normalizePhone(dto.phone);
    if (!phone) throw new BadRequestException('phone must be in international format, e.g. +249912345678');
    {
      // UI-KIT-02: the leads screen's own form (not an invitation, which has its own screen) must fill what the
      // club made required in Settings.
      if (!dto.referredByMemberId) {
        const layout = await loadScreenLayout(tx, 'leads');
        const missing: string[] = [];
        if (layout.fields.source === 'REQUIRED' && !dto.source?.trim()) missing.push('source is required on the leads screen');
        if (layout.fields.nextFollowUpAt === 'REQUIRED' && !dto.nextFollowUpAt) missing.push('nextFollowUpAt is required on the leads screen');
        if (layout.fields.assignedTo === 'REQUIRED' && !dto.assignedToId) missing.push('assignedToId is required on the leads screen');
        if (missing.length > 0) throw new BadRequestException(missing);
      }
      // LEADS-02. An invitation a manager approved keeps the staff member its requester was allowed to choose.
      if (dto.assignedToId) {
        if (opts.approved) await assertLeadStaff(tx, dto.branchId, dto.assignedToId);
        else await checkNewAssignee(tx, staff, dto.branchId, dto.assignedToId);
      }
      // REF-001: an invited friend uses one invitation of the inviter's current subscription and gets a one-visit pass.
      let invite: { code: string | null; expiresAt: Date | null; subscriptionId: string } | null = null;
      let override: InviteRuleResult = { overridden: [], overrideReason: null };
      const nationalId = normalizeNationalId(dto.nationalId);
      if (dto.referredByMemberId) {
        const settings = await loadReferralSettings(tx);
        if (!settings.enabled) throw new BadRequestException('Invite a friend is turned off in the settings');
        // Serialises invitations by the same member, so two at once cannot both take the last one.
        await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "members" WHERE "id" = CAST(${dto.referredByMemberId} AS uuid) FOR UPDATE`);
        const inviter = await tx.member.findUnique({ where: { id: dto.referredByMemberId }, select: { homeBranchId: true, phone: true, status: true } });
        if (!inviter || !canAccessBranch(staff, inviter.homeBranchId)) throw new BadRequestException('The inviting member was not found');
        if (inviter.status !== 'ACTIVE') throw new BadRequestException('The inviting member is not active');
        if (inviter.phone === phone) throw new BadRequestException('A member cannot invite themselves');
        if (await tx.member.findUnique({ where: { phone }, select: { id: true } })) throw new ConflictException('This friend is already a member');
        const branch = await tx.branch.findUniqueOrThrow({ where: { id: dto.branchId }, select: { timezone: true } });
        const today = todayIn(branch.timezone);
        const allowance = await inviteAllowance(tx, dto.referredByMemberId, today);
        if (!allowance.subscriptionId) throw new BadRequestException('The inviting member has no current subscription');
        if (allowance.total === 0) throw new BadRequestException("The inviting member's package gives no invitations");
        if (allowance.remaining === 0) throw new BadRequestException('The inviting member has used all invitations of the current subscription');
        // SUB-INVITES-01: the invitation policy's limits, then the pass as it says (on by default).
        const policy = await loadInvitePolicy(tx);
        override = await checkInviteRules(tx, staff, policy, {
          branchId: dto.branchId, timeZone: branch.timezone, today, phone, nationalId,
          confirmNationalId: dto.confirmNationalId, overrideReason: dto.overrideReason,
          mode: opts.request !== undefined ? { request: opts.request } : opts.approved ? { approved: { rules: opts.approved.rules, reason: opts.approved.reason } } : undefined,
        });
        if (override.request) {
          const created = await tx.inviteOverrideRequest.create({
            data: {
              branchId: dto.branchId, referredByMemberId: dto.referredByMemberId, guestName: dto.fullName.trim(), guestPhone: phone,
              invite: { ...dto } as unknown as Prisma.InputJsonValue, rules: override.request.rules, message: override.request.message,
              reason: (opts.request ?? '').trim(), requestedById: staff.userId,
            },
            include: { referredBy: { select: { fullName: true, memberNo: true } } },
          });
          await this.audit.record({
            action: 'INVITE_OVERRIDE_REQUESTED', entity: 'invite_override_request', entityId: created.id, branchId: created.branchId,
            data: { rules: created.rules, referredByMemberId: created.referredByMemberId },
          }, tx);
          return { request: requestView(created) };
        }
        invite = policy.passEnabled
          ? { code: newInviteCode(), expiresAt: passExpiry(policy, today, branch.timezone), subscriptionId: allowance.subscriptionId }
          : { code: null, expiresAt: null, subscriptionId: allowance.subscriptionId };
      }
      const lead = await tx.lead.create({
        data: {
          branchId: dto.branchId,
          referredByMemberId: dto.referredByMemberId ?? null,
          nationalId,
          inviteCode: invite?.code ?? null,
          inviteExpiresAt: invite?.expiresAt ?? null,
          inviteSubscriptionId: invite?.subscriptionId ?? null,
          fullName: dto.fullName.trim(),
          phone,
          source: dto.source,
          nextFollowUpAt: dto.nextFollowUpAt ? new Date(dto.nextFollowUpAt) : null,
          notes: dto.notes,
          assignedToId: dto.assignedToId ?? null,
          createdById: opts.createdById ?? staff.userId,
        },
      });
      await this.audit.record({
        action: 'LEAD_CREATED', entity: 'lead', entityId: lead.id, branchId: lead.branchId,
        ...(lead.referredByMemberId || lead.assignedToId ? { data: {
          ...(lead.assignedToId ? { assignedToId: lead.assignedToId } : {}),
          ...(lead.referredByMemberId ? { referredByMemberId: lead.referredByMemberId, inviteSubscriptionId: lead.inviteSubscriptionId, inviteExpiresAt: lead.inviteExpiresAt?.toISOString() ?? null } : {}),
          ...(override.overridden.length ? { overridden: override.overridden, overrideReason: override.overrideReason } : {}),
          ...(opts.approved ? { overrideRequestId: opts.approved.requestId, approvedById: opts.approved.approvedById } : {}),
        } } : {}),
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'crm.lead.created', aggregateType: 'lead', aggregateId: lead.id,
        branchId: lead.branchId, payload: { leadId: lead.id, branchId: lead.branchId, status: lead.status, referredByMemberId: lead.referredByMemberId },
      });
      if (lead.referredByMemberId) {
        // SUB-INVITES-02: the guest's agreement to WhatsApp, as staff recorded it. A stop the guest sent is kept.
        if (dto.whatsappConsent) await this.recordGuestConsent(tx, staff, phone, lead.id);
        await this.outbox.append(tx, {
          eventType: 'crm.lead.invite_created', aggregateType: 'lead', aggregateId: lead.id,
          branchId: lead.branchId, payload: { leadId: lead.id, memberId: lead.referredByMemberId },
        });
      }
      // FOLLOW-UP-01: the steps of a new lead start by themselves, unless staff chose the first date.
      if (!lead.nextFollowUpAt && (await startForNewLead(tx, this.audit, lead))) {
        return { lead: await tx.lead.findUniqueOrThrow({ where: { id: lead.id } }) };
      }
      return { lead };
    }
  }

  private async recordGuestConsent(tx: Prisma.TransactionClient, staff: StaffContext, phone: string, leadId: string): Promise<void> {
    const existing = await tx.whatsappConsent.findUnique({ where: { phone_kind: { phone, kind: WhatsappConsentKind.SERVICE } }, select: { status: true, source: true } });
    if (existing?.status === WhatsappConsentStatus.GRANTED) return;
    if (existing?.source === WhatsappConsentSource.STOP_WORD) return;
    const row = await tx.whatsappConsent.upsert({
      where: { phone_kind: { phone, kind: WhatsappConsentKind.SERVICE } },
      create: { phone, kind: WhatsappConsentKind.SERVICE, status: WhatsappConsentStatus.GRANTED, source: WhatsappConsentSource.STAFF, note: 'Invitation', recordedById: staff.userId },
      update: { status: WhatsappConsentStatus.GRANTED, source: WhatsappConsentSource.STAFF, note: 'Invitation', recordedById: staff.userId, recordedAt: new Date() },
    });
    await this.audit.record({ action: 'WHATSAPP_CONSENT_CHANGED', entity: 'whatsapp_consent', entityId: row.id, data: { status: 'GRANTED', kind: 'SERVICE', leadId, via: 'invitation' } }, tx);
  }

  // SRV-02 (owner decision 7): a walk-in who books a service is recorded as a lead, inside the booking's transaction.
  // An open lead with the same phone at the branch is reused. A phone that belongs to a member is refused, so the
  // booking is made for the member instead.
  async findOrCreateWalkIn(tx: Prisma.TransactionClient, staff: StaffContext, input: { branchId: string; fullName: string; phone: string }): Promise<{ id: string; fullName: string; phone: string }> {
    assertBranch(staff, input.branchId);
    const phone = normalizePhone(input.phone);
    if (!phone) throw new BadRequestException('phone must be in international format, e.g. +249912345678');
    if (await tx.member.findUnique({ where: { phone }, select: { id: true } })) {
      throw new ConflictException('This phone belongs to a member: book for the member');
    }
    const existing = await tx.lead.findFirst({
      where: { branchId: input.branchId, phone, convertedMemberId: null, status: { notIn: ['CONVERTED', 'LOST'] } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, fullName: true, phone: true },
    });
    if (existing) return existing;
    const lead = await tx.lead.create({
      data: { branchId: input.branchId, fullName: input.fullName.trim(), phone, source: 'service booking', createdById: staff.userId },
      select: { id: true, fullName: true, phone: true, branchId: true, status: true },
    });
    await this.audit.record({ action: 'LEAD_CREATED', entity: 'lead', entityId: lead.id, branchId: lead.branchId, data: { source: 'service booking' } }, tx);
    await this.outbox.append(tx, {
      eventType: 'crm.lead.created', aggregateType: 'lead', aggregateId: lead.id,
      branchId: lead.branchId, payload: { leadId: lead.id, branchId: lead.branchId, status: lead.status, referredByMemberId: null },
    });
    return { id: lead.id, fullName: lead.fullName, phone: lead.phone };
  }

  // REF-001: what the invite screen shows before a member invites: on or off, and the invitations left today.
  async inviteAllowance(staff: StaffContext, dto: InviteAllowanceQueryDto): Promise<InviteAllowanceResponse> {
    assertBranch(staff, dto.branchId);
    const [settings, branch, member] = await Promise.all([
      loadReferralSettings(this.prisma),
      this.prisma.branch.findUnique({ where: { id: dto.branchId }, select: { timezone: true } }),
      this.prisma.member.findUnique({ where: { id: dto.memberId }, select: { homeBranchId: true } }),
    ]);
    if (!branch) throw new NotFoundException('Branch not found');
    if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException('Member not found');
    const allowance = await inviteAllowance(this.prisma, dto.memberId, todayIn(branch.timezone));
    const policy = await loadInvitePolicy(this.prisma);
    return {
      enabled: settings.enabled, validDays: settings.validDays, rewardDays: settings.rewardDays, ...allowance,
      passEnabled: policy.passEnabled, validUnit: policy.validUnit,
    };
  }

  // REF-001: the friend's pass as a picture (QR code on top, barcode under it), to send or show at the door.
  async inviteCard(staff: StaffContext, id: string): Promise<InviteCardResponse> {
    const lead = await this.load(staff, id);
    if (!lead.inviteCode || !lead.inviteExpiresAt) throw new NotFoundException('This lead has no invitation pass');
    const png = await inviteCodePng(lead.inviteCode);
    return {
      code: lead.inviteCode,
      expiresAt: lead.inviteExpiresAt.toISOString(),
      usedAt: lead.inviteUsedAt?.toISOString() ?? null,
      image: `data:image/png;base64,${png.toString('base64')}`,
    };
  }

  async list(staff: StaffContext, dto: ListLeadsDto): Promise<LeadPageResponse> {
    if (dto.branchId) assertBranch(staff, dto.branchId);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const where: Prisma.LeadWhereInput = {
      ...(dto.branchId ? { branchId: dto.branchId } : staff.branchScope.kind === 'all' ? {} : { branchId: { in: staff.branchScope.branchIds } }),
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.due === 'true' ? { nextFollowUpAt: { lte: new Date() }, status: { in: ['NEW', 'CONTACTED', 'TRIAL'] } } : {}),
      // LEADS-01.
      ...(dto.search?.trim() ? { OR: [{ fullName: { contains: dto.search.trim(), mode: 'insensitive' } }, { phone: { contains: dto.search.trim() } }] } : {}),
      ...assigneeWhere(dto.assignedTo),
    };
    const [total, items] = await Promise.all([
      this.prisma.lead.count({ where }),
      this.prisma.lead.findMany({
        where,
        orderBy: [{ nextFollowUpAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
        skip,
        take,
        include: { followUps: { orderBy: { createdAt: 'desc' }, take: 5 }, referredBy: { select: { fullName: true, memberNo: true } }, ...ASSIGNEE },
      }),
    ]);
    return pageResult(items.map(withAssignee), total, page, pageSize);
  }

  private async load(staff: StaffContext, id: string) {
    const lead = await this.prisma.lead.findUnique({ where: { id } });
    if (!lead || !canAccessBranch(staff, lead.branchId)) throw new NotFoundException();
    return lead;
  }

  async update(staff: StaffContext, id: string, dto: UpdateLeadDto): Promise<LeadResponse> {
    return this.prisma.$transaction(async (tx) => {
      const lead = await tx.lead.findUnique({ where: { id } });
      if (!lead || !canAccessBranch(staff, lead.branchId)) throw new NotFoundException();
      if (lead.status === 'CONVERTED') throw new ConflictException('Lead is already converted');
      const updated = await tx.lead.update({
        where: { id },
        data: { status: dto.status, notes: dto.notes, nextFollowUpAt: dto.nextFollowUpAt ? new Date(dto.nextFollowUpAt) : undefined },
      });
      const changedFieldNames = Object.keys(dto);
      await this.audit.record({
        action: 'LEAD_UPDATED',
        entity: 'lead',
        entityId: id,
        branchId: lead.branchId,
        data: { before: { status: lead.status, nextFollowUpAt: lead.nextFollowUpAt?.toISOString() ?? null }, after: { status: updated.status, nextFollowUpAt: updated.nextFollowUpAt?.toISOString() ?? null }, changed: changedFieldNames },
      }, tx);
      if (changedFieldNames.length > 0) {
        await this.outbox.append(tx, {
          eventType: 'crm.lead.updated', aggregateType: 'lead', aggregateId: id,
          branchId: lead.branchId,
          payload: { leadId: id, branchId: lead.branchId, previousStatus: lead.status, status: updated.status, changedFieldNames },
        });
      }
      if (updated.status === 'LOST' && lead.status !== 'LOST') await stopRuns(tx, this.audit, { leadId: id }, 'LOST', staff.userId);
      return updated;
    });
  }

  async followUp(staff: StaffContext, id: string, dto: FollowUpDto): Promise<LeadWithFollowUpsResponse> {
    return this.prisma.$transaction(async (tx) => {
      const lead = await tx.lead.findUnique({ where: { id } });
      if (!lead || !canAccessBranch(staff, lead.branchId)) throw new NotFoundException();
      if (lead.status === 'CONVERTED' || lead.status === 'LOST') throw new ConflictException('Lead is closed');
      await assertContactFields(tx, { result: dto.result, note: dto.note });
      const now = new Date();
      // FOLLOW-UP-01: the date this contact was due is kept with it, so that it can be told whether it was made on time.
      const followUp = await tx.leadFollowUp.create({
        data: { leadId: id, note: dto.note ?? '', channel: dto.channel ?? null, result: dto.result ?? null, dueAt: lead.nextFollowUpAt, createdById: staff.userId, createdAt: now },
      });
      const nextFollowUpAt = await nextForLead(tx, this.audit, lead, dto.nextFollowUpAt ? new Date(dto.nextFollowUpAt) : null, now);
      const updated = await tx.lead.update({
        where: { id },
        data: { status: lead.status === 'NEW' && reachesLead(dto.result) ? 'CONTACTED' : lead.status, nextFollowUpAt },
      });
      await this.audit.record({
        action: 'LEAD_FOLLOW_UP_RECORDED',
        entity: 'lead_follow_up',
        entityId: followUp.id,
        branchId: lead.branchId,
        data: { leadId: id, previousStatus: lead.status, status: updated.status, nextFollowUpAt: updated.nextFollowUpAt?.toISOString() ?? null, channel: followUp.channel, result: followUp.result },
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'crm.lead.follow_up_recorded', aggregateType: 'lead', aggregateId: id,
        branchId: lead.branchId,
        payload: {
          leadId: id, followUpId: followUp.id, branchId: lead.branchId,
          previousStatus: lead.status, status: updated.status,
          nextFollowUpAt: updated.nextFollowUpAt?.toISOString() ?? null,
        },
      });
      return tx.lead.findUniqueOrThrow({ where: { id }, include: { followUps: { orderBy: { createdAt: 'desc' } } } });
    });
  }

  // Creates the member and closes the lead in one transaction.
  async convert(staff: StaffContext, id: string, dto: ConvertLeadDto): Promise<LeadConversionResponse> {
    const lead = await this.load(staff, id);
    if (lead.status === 'CONVERTED') throw new ConflictException('Lead is already converted');
    const member = await this.prisma.$transaction(async (tx) => {
      const created = await this.members.create(
        staff,
        { fullName: lead.fullName, phone: lead.phone, homeBranchId: dto.homeBranchId ?? lead.branchId, gender: dto.gender },
        tx,
        { skipInvitedLeadLink: true },
      );
      const closed = await tx.lead.updateMany({
        where: { id, status: { not: 'CONVERTED' } },
        data: { status: 'CONVERTED', convertedMemberId: created.id, nextFollowUpAt: null },
      });
      if (closed.count !== 1) throw new ConflictException('Lead is already converted');
      await stopRuns(tx, this.audit, { leadId: id }, 'CONVERTED', staff.userId);
      await this.audit.record({ action: 'LEAD_CONVERTED', entity: 'lead', entityId: id, branchId: lead.branchId, data: { memberId: created.id } }, tx);
      await this.outbox.append(tx, {
        eventType: 'crm.lead.converted', aggregateType: 'lead', aggregateId: id,
        branchId: lead.branchId, payload: { leadId: id, memberId: created.id, branchId: lead.branchId },
      });
      return created;
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A member with this phone already exists');
      }
      throw error;
    });
    return member;
  }
}
