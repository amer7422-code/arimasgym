import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type IdentityDocumentType } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { normalizePhone } from '../auth/identity';
import { assertBranch, canAccessBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { fromDbDate, todayIn, toDbDate } from '../common/dates';
import { fmt } from '../common/money';
import { LedgerService } from '../finance/ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import { pageWindow } from '../common/pagination';
import { subscriptionState } from '../subscriptions/state';
import { checkEligibility, enforceEligibility, loadRuleSettings } from '../enrollment/eligibility';
import { readActiveVisitDays } from '../entitlements/visit-days.store';
import { linkInvitedLead } from './referrals';
import type { CreateMemberDto, SearchMembersDto, UpdateMemberDto } from './members.dto';

// What MembersService.create takes: the quick-registration body, or the add-member form's member without a phone.
export type NewMemberInput = Omit<CreateMemberDto, 'phone'> & { phone?: string };
import type { MemberChangeEntry, MemberDetailResponse, MemberListItem, MemberPageResponse, MemberPhotoResponse, MemberStatementLine } from './members.response';

export const MEMBER_LIST_SELECT = {
  id: true,
  memberNo: true,
  fullName: true,
  phone: true,
  status: true,
  homeBranchId: true,
  homeBranch: { select: { code: true, name: true } },
} as const;

const MEMBER_REF = { id: true, memberNo: true, fullName: true } as const;

function phoneOrThrow(raw: string, field = 'phone'): string {
  const phone = normalizePhone(raw);
  if (!phone) throw new BadRequestException(`${field} must be in international format, e.g. +249912345678`);
  return phone;
}

function uniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

// MEM-ADD-001: which unique rule a P2002 broke. The identity index is a raw partial index, so its name shows
// in the error's target or message rather than as a field list.
function duplicateMessage(error: unknown): string {
  const known = error as Prisma.PrismaClientKnownRequestError;
  const text = `${JSON.stringify(known.meta ?? {})} ${known.message ?? ''}`;
  return text.includes('identity') ? 'A member with this identity document already exists' : 'A member with this phone already exists';
}

// Identity numbers are compared without spaces or dashes and in upper case, so the same card cannot be
// registered twice by typing it differently.
export function normalizeIdentityNumber(raw: string): string {
  return raw.replace(/[\s-]/g, '').toUpperCase();
}

function identityPair(type?: string | null, number?: string | null): { identityType?: IdentityDocumentType; identityNumber?: string } {
  const cleaned = number ? normalizeIdentityNumber(number) : '';
  if (!type && !cleaned) return {};
  if (!type || !cleaned) throw new BadRequestException('identityType and identityNumber go together');
  if (cleaned.length < 3) throw new BadRequestException('identityNumber is too short');
  return { identityType: type as IdentityDocumentType, identityNumber: cleaned };
}

// SMALL-01: a file closed by a merge is kept as it was.
const MERGED_FILE = 'This file was merged into another member; change that member instead';

// A member is managed by staff of the member's home branch. Cross-branch use is
// governed by the subscription's branch access, checked at the door.
@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
    private readonly outbox: OutboxService,
  ) {}

  // extra.rulesChecked: the add-member form has already applied the registration rules in its own transaction.
  // extra.skipInvitedLeadLink: "convert lead" closes its own lead, so no other invited lead is matched by phone.
  // MEM-ADD-005: the phone may be left out only by the add-member form, when the owner made it optional there.
  async create(
    staff: StaffContext,
    dto: NewMemberInput,
    db?: Prisma.TransactionClient,
    extra: { rulesChecked?: boolean; skipInvitedLeadLink?: boolean } = {},
  ): Promise<MemberListItem> {
    assertBranch(staff, dto.homeBranchId);
    const phone = dto.phone?.trim() ? phoneOrThrow(dto.phone) : null;
    if (!phone && !extra.rulesChecked) throw new BadRequestException('phone is required');
    const email = dto.email?.trim().toLowerCase() || undefined;
    const createWithAudit = async (tx: Prisma.TransactionClient) => {
      const branch = await tx.branch.findUnique({ where: { id: dto.homeBranchId }, select: { isActive: true, timezone: true } });
      if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
      // Quick registration and lead conversion follow the same identity and guardian rules as the add-member form.
      const overrideReason = dto.overrideReason?.trim() || undefined;
      let overridden: string[] = [];
      if (!extra.rulesChecked) {
        const issues = checkEligibility(await loadRuleSettings(tx), {
          gender: dto.gender ?? null,
          birthDate: dto.birthDate?.slice(0, 10) ?? null,
          hasIdentity: Boolean(dto.identityType && dto.identityNumber?.trim()),
          hasGuardian: Boolean(dto.guardianName?.trim() && dto.guardianPhone?.trim()),
          hasGymMembership: false,
          hasPhoto: Boolean(dto.photo),
          hasEmergencyContact: Boolean(dto.emergencyContactName?.trim() && dto.emergencyContactPhone?.trim()),
        }, null, todayIn(branch.timezone), { registration: true });
        overridden = enforceEligibility(issues, hasPermission(staff, 'member.identity.override', dto.homeBranchId), overrideReason).map((i) => i.code);
      }
      const member = await tx.member.create({
        data: {
          fullName: dto.fullName.trim(),
          phone,
          email,
          homeBranchId: dto.homeBranchId,
          gender: dto.gender,
          birthDate: dto.birthDate ? toDbDate(dto.birthDate.slice(0, 10)) : undefined,
          emergencyContactName: dto.emergencyContactName,
          emergencyContactPhone: dto.emergencyContactPhone ? phoneOrThrow(dto.emergencyContactPhone, 'emergencyContactPhone') : undefined,
          notes: dto.notes,
          ...identityPair(dto.identityType, dto.identityNumber),
          guardianName: dto.guardianName?.trim() || undefined,
          guardianPhone: dto.guardianPhone ? phoneOrThrow(dto.guardianPhone, 'guardianPhone') : undefined,
          guardianRelation: dto.guardianRelation?.trim() || undefined,
        },
        select: MEMBER_LIST_SELECT,
      });
      if (dto.photo) await tx.memberPhoto.create({ data: { memberId: member.id, image: dto.photo, updatedById: staff.userId } });
      // REF-001: an invited friend who registers directly still counts as the inviter's friend.
      if (!extra.skipInvitedLeadLink) await linkInvitedLead(tx, { id: member.id, phone }, this.audit, this.outbox);
      await this.audit.record({
        action: 'MEMBER_CREATED', entity: 'member', entityId: member.id, branchId: dto.homeBranchId,
        ...(overridden.length ? { data: { overridden, overrideReason: overrideReason ?? null } } : {}),
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'member.created', aggregateType: 'member', aggregateId: member.id,
        branchId: dto.homeBranchId, payload: { memberId: member.id, branchId: dto.homeBranchId, memberNo: member.memberNo },
      });
      return member;
    };
    try {
      return db ? await createWithAudit(db) : await this.prisma.$transaction(createWithAudit);
    } catch (error) {
      if (uniqueViolation(error)) throw new ConflictException(duplicateMessage(error));
      throw error;
    }
  }

  // ---------- MEM-ADD-004: photo ----------

  private async memberInScope(staff: StaffContext, id: string, db: Prisma.TransactionClient | PrismaService = this.prisma) {
    const member = await db.member.findUnique({ where: { id }, select: { id: true, homeBranchId: true } });
    if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException('Member not found');
    return member;
  }

  async getPhoto(staff: StaffContext, id: string): Promise<MemberPhotoResponse> {
    await this.memberInScope(staff, id);
    const photo = await this.prisma.memberPhoto.findUnique({ where: { memberId: id } });
    if (!photo) throw new NotFoundException('The member has no photo');
    return { image: photo.image, updatedAt: photo.updatedAt.toISOString() };
  }

  async setPhoto(staff: StaffContext, id: string, image: string): Promise<MemberPhotoResponse> {
    return this.prisma.$transaction(async (tx) => {
      const member = await this.memberInScope(staff, id, tx);
      const saved = await tx.memberPhoto.upsert({
        where: { memberId: id },
        create: { memberId: id, image, updatedById: staff.userId },
        update: { image, updatedById: staff.userId },
      });
      // The audit row says the photo changed; the picture itself is not copied there.
      await this.audit.record({ action: 'MEMBER_PHOTO_UPDATED', entity: 'member', entityId: id, branchId: member.homeBranchId }, tx);
      return { image: saved.image, updatedAt: saved.updatedAt.toISOString() };
    });
  }

  async removePhoto(staff: StaffContext, id: string): Promise<{ removed: boolean }> {
    return this.prisma.$transaction(async (tx) => {
      const member = await this.memberInScope(staff, id, tx);
      const removed = await tx.memberPhoto.deleteMany({ where: { memberId: id } });
      if (removed.count > 0) {
        await this.audit.record({ action: 'MEMBER_PHOTO_REMOVED', entity: 'member', entityId: id, branchId: member.homeBranchId }, tx);
      }
      return { removed: removed.count > 0 };
    });
  }

  async search(staff: StaffContext, dto: SearchMembersDto): Promise<MemberPageResponse> {
    if (dto.branchId) assertBranch(staff, dto.branchId);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const q = dto.q?.trim();
    const where: Prisma.MemberWhereInput = {
      ...(q && dto.includeMerged === 'true' ? {} : { mergedIntoId: null }),
      ...(dto.branchId
        ? { homeBranchId: dto.branchId }
        : staff.branchScope.kind === 'all'
          ? {}
          : { homeBranchId: { in: staff.branchScope.branchIds } }),
      ...(q
        ? {
            OR: [
              { fullName: { contains: q, mode: 'insensitive' } },
              { phone: { contains: q.replace(/[\s\-()]/g, '') } },
              ...(/^\d{1,9}$/.test(q) ? [{ memberNo: Number(q) }] : []),
            ],
          }
        : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.member.count({ where }),
      this.prisma.member.findMany({ where, select: { ...MEMBER_LIST_SELECT, mergedInto: { select: MEMBER_REF } }, orderBy: { memberNo: 'desc' }, skip, take }),
    ]);
    return { total, page, pageSize, items };
  }

  // Outside scope looks the same as not found, so ids cannot be probed.
  async get(staff: StaffContext, id: string): Promise<MemberDetailResponse> {
    const member = await this.prisma.member.findUnique({
      where: { id },
      include: {
        homeBranch: { select: { code: true, name: true, timezone: true, currency: true } },
        subscriptions: {
          include: {
            plan: { select: { name: true } },
            // SUB-TRANSFER-01: who a subscription went to, or came from.
            transferredOut: { select: { toMember: { select: { id: true, memberNo: true, fullName: true } } } },
            transferredIn: { select: { fromMember: { select: { id: true, memberNo: true, fullName: true } } } },
            // SUB-CHANGE-01: whether a package change made or closed this subscription.
            changedIn: { select: { direction: true } },
            _count: { select: { instalments: true } },
            changedOut: { select: { direction: true } },
            transferRequests: {
              where: { status: { in: ['PENDING_FIRST', 'PENDING_FINAL'] } },
              select: {
                id: true, status: true, reason: true, requestedById: true, requestedAt: true, firstApprovedById: true,
                toMember: { select: { id: true, memberNo: true, fullName: true } },
              },
              orderBy: { requestedAt: 'desc' },
              take: 1,
            },
            // SUB-CANCEL-02: the cancel request waiting for approval, if any.
            cancelRequests: {
              where: { status: { in: ['PENDING_FIRST', 'PENDING_FINAL'] } },
              select: {
                id: true, status: true, reason: true, requestedById: true, requestedAt: true, firstApprovedById: true,
                estimatedCredit: true, estimatedFee: true, currency: true,
              },
              orderBy: { requestedAt: 'desc' },
              take: 1,
            },
          },
          orderBy: { startDate: 'desc' },
        },
        photo: { select: { updatedAt: true } },
        mergedInto: { select: MEMBER_REF },
        mergedFrom: { select: MEMBER_REF, orderBy: { memberNo: 'asc' } },
      },
    });
    if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException();
    const today = todayIn(member.homeBranch.timezone);
    const visitDays = await readActiveVisitDays(this.prisma, member.subscriptions, today);
    const canReadFinancials = hasPermission(staff, 'member.finance.read', member.homeBranchId);
    const canReadIdentity = hasPermission(staff, 'member.identity.read', member.homeBranchId);
    const canReadContacts = hasPermission(staff, 'member.contact.read', member.homeBranchId);
    const balance = canReadFinancials ? await this.ledger.memberBalance(member.id, member.homeBranch.currency) : null;
    // SUB-CHANGE-01: the change history (when the settings show it), its indicator, and the edit lock.
    const changeSettings = await this.prisma.subscriptionSettings.findUnique({
      where: { id: 1 },
      select: { changeLockEdit: true, changeHistoryEnabled: true, changeHistoryThreshold: true },
    });
    const changeTotal = await this.prisma.subscriptionChange.count({ where: { memberId: member.id } });
    const threshold = changeSettings?.changeHistoryThreshold ?? 0;
    let changeHistory: MemberChangeEntry[] | null = null;
    if (changeSettings?.changeHistoryEnabled) {
      const rows = await this.prisma.subscriptionChange.findMany({ where: { memberId: member.id }, orderBy: { createdAt: 'desc' }, take: 50 });
      const planIds = [...new Set(rows.flatMap((r) => [r.fromPlanId, r.toPlanId]))];
      const plans = planIds.length > 0 ? await this.prisma.plan.findMany({ where: { id: { in: planIds } }, select: { id: true, name: true } }) : [];
      const name = (planId: string) => plans.find((p) => p.id === planId)?.name ?? '';
      changeHistory = rows.map((r) => ({
        id: r.id,
        direction: r.direction === 'DOWNGRADE' ? 'DOWNGRADE' as const : 'UPGRADE' as const,
        fromPlanName: name(r.fromPlanId),
        toPlanName: name(r.toPlanId),
        credit: canReadFinancials ? fmt(r.credit) : null,
        fee: canReadFinancials ? fmt(r.fee) : null,
        newPrice: canReadFinancials ? fmt(r.newPrice) : null,
        currency: r.currency,
        reason: r.reason,
        createdById: r.createdById,
        createdAt: r.createdAt.toISOString(),
      }));
    }
    return {
      id: member.id,
      memberNo: member.memberNo,
      fullName: member.fullName,
      phone: member.phone,
      email: canReadContacts ? member.email : null,
      gender: member.gender,
      birthDate: member.birthDate ? fromDbDate(member.birthDate) : null,
      emergencyContactName: canReadContacts ? member.emergencyContactName : null,
      emergencyContactPhone: canReadContacts ? member.emergencyContactPhone : null,
      identityType: member.identityType,
      identityNumber: canReadIdentity ? member.identityNumber : null,
      identityOnFile: member.identityNumber !== null,
      guardianName: canReadContacts ? member.guardianName : null,
      guardianPhone: canReadContacts ? member.guardianPhone : null,
      guardianRelation: canReadContacts ? member.guardianRelation : null,
      contactsHidden: !canReadContacts,
      hasPhoto: member.photo !== null,
      status: member.status,
      notes: member.notes,
      homeBranchId: member.homeBranchId,
      homeBranch: { code: member.homeBranch.code, name: member.homeBranch.name, currency: member.homeBranch.currency },
      ...(canReadFinancials ? { balance: fmt(balance!), balanceCurrency: member.homeBranch.currency } : {}),
      subscriptions: member.subscriptions.map((s) => ({
        id: s.id,
        planId: s.planId,
        planName: s.plan.name,
        startDate: fromDbDate(s.startDate),
        endDate: fromDbDate(s.endDate),
        state: subscriptionState(s, today),
        ...(canReadFinancials ? { price: fmt(s.price), currency: s.currency } : {}),
        access: s.access,
        remainingSessions: s.remainingSessions,
        remainingTrainerSessions: s.remainingTrainerSessions,
        visitDays: visitDays.get(s.id) ?? null,
        sellerId: s.sellerId,
        trainerId: s.trainerId,
        source: s.source,
        preferredTime: s.preferredTime,
        trainerNote: s.trainerNote,
        transferredTo: s.transferredOut?.toMember ?? null,
        transferredFrom: s.transferredIn?.fromMember ?? null,
        changeCount: s.changeCount,
        changedBy: s.changedIn ? (s.changedIn.direction === 'DOWNGRADE' ? 'DOWNGRADE' as const : 'UPGRADE' as const) : null,
        changedAway: s.changedOut ? (s.changedOut.direction === 'DOWNGRADE' ? 'DOWNGRADE' as const : 'UPGRADE' as const) : null,
        editLocked: Boolean(changeSettings?.changeLockEdit) && s.changeCount > 0,
        isRenewal: s.isRenewal,
        isReturning: s.isReturning,
        awaitingFirstVisit: s.awaitingFirstVisit,
        plannedStartDate: s.plannedStartDate ? fromDbDate(s.plannedStartDate) : null,
        firstVisitBy: s.firstVisitBy ? fromDbDate(s.firstVisitBy) : null,
        instalmentCount: s._count.instalments,
        couponCode: s.couponCode,
        pendingTransfer: s.transferRequests[0]
          ? {
            id: s.transferRequests[0].id,
            status: s.transferRequests[0].status === 'PENDING_FIRST' ? 'PENDING_FIRST' as const : 'PENDING_FINAL' as const,
            toMember: s.transferRequests[0].toMember,
            reason: s.transferRequests[0].reason,
            requestedById: s.transferRequests[0].requestedById,
            requestedAt: s.transferRequests[0].requestedAt.toISOString(),
            firstApprovedById: s.transferRequests[0].firstApprovedById,
          }
          : null,
        pendingCancel: s.cancelRequests[0]
          ? {
            id: s.cancelRequests[0].id,
            status: s.cancelRequests[0].status === 'PENDING_FIRST' ? 'PENDING_FIRST' as const : 'PENDING_FINAL' as const,
            reason: s.cancelRequests[0].reason,
            estimatedCredit: fmt(s.cancelRequests[0].estimatedCredit),
            estimatedFee: fmt(s.cancelRequests[0].estimatedFee),
            currency: s.cancelRequests[0].currency,
            requestedById: s.cancelRequests[0].requestedById,
            requestedAt: s.cancelRequests[0].requestedAt.toISOString(),
            firstApprovedById: s.cancelRequests[0].firstApprovedById,
          }
          : null,
      })),
      changeCount: changeTotal,
      changeIndicator: threshold > 0 && changeTotal >= threshold,
      changeHistory,
      mergedInto: member.mergedInto,
      mergedAt: member.mergedAt?.toISOString() ?? null,
      mergeReason: member.mergeReason,
      mergedFrom: member.mergedFrom,
      createdAt: member.createdAt,
    };
  }

  async update(staff: StaffContext, id: string, dto: UpdateMemberDto): Promise<MemberDetailResponse> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const before = await tx.member.findUnique({ where: { id }, select: { homeBranchId: true, mergedIntoId: true } });
        if (!before || !canAccessBranch(staff, before.homeBranchId)) throw new NotFoundException();
        if (before.mergedIntoId) throw new ConflictException(MERGED_FILE);
        await tx.member.update({
          where: { id },
          data: {
            fullName: dto.fullName?.trim(),
            phone: dto.phone ? phoneOrThrow(dto.phone) : undefined,
            // An empty string clears the email.
            email: dto.email === undefined ? undefined : dto.email.trim().toLowerCase() || null,
            gender: dto.gender,
            birthDate: dto.birthDate ? toDbDate(dto.birthDate.slice(0, 10)) : undefined,
            emergencyContactName: dto.emergencyContactName,
            emergencyContactPhone: dto.emergencyContactPhone ? phoneOrThrow(dto.emergencyContactPhone, 'emergencyContactPhone') : undefined,
            notes: dto.notes,
            status: dto.status,
            ...(dto.identityType !== undefined || dto.identityNumber !== undefined ? identityPair(dto.identityType, dto.identityNumber) : {}),
            guardianName: dto.guardianName === undefined ? undefined : dto.guardianName.trim() || null,
            guardianPhone: dto.guardianPhone === undefined ? undefined : dto.guardianPhone.trim() ? phoneOrThrow(dto.guardianPhone, 'guardianPhone') : null,
            guardianRelation: dto.guardianRelation === undefined ? undefined : dto.guardianRelation.trim() || null,
          },
        });
        await this.audit.record({
          action: 'MEMBER_UPDATED',
          entity: 'member',
          entityId: id,
          branchId: before.homeBranchId,
          data: { changed: Object.keys(dto) },
        }, tx);
        await this.outbox.append(tx, {
          eventType: 'member.updated', aggregateType: 'member', aggregateId: id,
          branchId: before.homeBranchId, payload: { memberId: id, branchId: before.homeBranchId, changedFieldNames: Object.keys(dto) },
        });
      });
    } catch (error) {
      if (uniqueViolation(error)) throw new ConflictException(duplicateMessage(error));
      throw error;
    }
    return this.get(staff, id);
  }

  // Moving the home branch keeps the same member, number, history and balance.
  // BR-LINK-01: a "home branch only" subscription was sold for the member's home branch, so a current or coming one
  // follows the member; without this the new branch's door refuses them. Selected-branch and all-branch subscriptions
  // keep their own branches, and price, dates and balances do not change.
  async transfer(staff: StaffContext, id: string, homeBranchId: string, moveSubscriptions = true): Promise<MemberDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "members" WHERE "id" = CAST(${id} AS uuid) FOR UPDATE`);
      const member = await tx.member.findUnique({ where: { id }, select: { homeBranchId: true, mergedIntoId: true } });
      if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException();
      if (member.mergedIntoId) throw new ConflictException(MERGED_FILE);
      assertBranch(staff, homeBranchId);
      const target = await tx.branch.findUnique({ where: { id: homeBranchId }, select: { isActive: true, timezone: true } });
      if (!target?.isActive) throw new BadRequestException('Unknown or inactive branch');
      await tx.member.update({ where: { id }, data: { homeBranchId } });
      const following = moveSubscriptions
        ? await tx.subscription.findMany({
            where: { memberId: id, access: 'HOME_BRANCH', status: { not: 'CANCELLED' }, endDate: { gte: toDbDate(todayIn(target.timezone)) }, NOT: { allowedBranchIds: { has: homeBranchId } } },
            select: { id: true },
          })
        : [];
      const movedSubscriptionIds = following.map((s) => s.id);
      if (movedSubscriptionIds.length > 0) {
        await tx.subscription.updateMany({ where: { id: { in: movedSubscriptionIds } }, data: { allowedBranchIds: { set: [homeBranchId] } } });
      }
      await this.audit.record({
        action: 'MEMBER_TRANSFERRED',
        entity: 'member',
        entityId: id,
        branchId: homeBranchId,
        data: { from: member.homeBranchId, to: homeBranchId, movedSubscriptionIds },
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'member.transferred', aggregateType: 'member', aggregateId: id,
        branchId: homeBranchId, payload: { memberId: id, fromBranchId: member.homeBranchId, toBranchId: homeBranchId },
      });
    });
    return this.get(staff, id);
  }

  async statement(staff: StaffContext, id: string): Promise<MemberStatementLine[]> {
    const member = await this.prisma.member.findUnique({ where: { id }, select: { homeBranchId: true } });
    if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException();
    const lines = await this.prisma.journalLine.findMany({
      where: {
        memberId: id,
        accountCode: '1100',
        ...(staff.branchScope.kind === 'all' ? {} : { entry: { is: { branchId: { in: staff.branchScope.branchIds } } } }),
      },
      include: { entry: { select: { branchId: true, postedAt: true, sourceType: true, sourceId: true, memo: true, currency: true } } },
      orderBy: { entry: { postedAt: 'asc' } },
    });
    const runningByCurrency = new Map<string, Prisma.Decimal>();
    return lines.map((l) => {
      const running = (runningByCurrency.get(l.entry.currency) ?? new Prisma.Decimal(0)).plus(l.debit).minus(l.credit);
      runningByCurrency.set(l.entry.currency, running);
      return {
        branchId: l.entry.branchId,
        postedAt: l.entry.postedAt,
        sourceType: l.entry.sourceType,
        sourceId: l.entry.sourceId,
        memo: l.entry.memo,
        charge: fmt(l.debit),
        credit: fmt(l.credit),
        balance: fmt(running),
        currency: l.entry.currency,
      };
    });
  }
}
