import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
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
import { checkEligibility, type EligibilitySettings } from './eligibility';
import type { CreateMemberDto, SearchMembersDto, UpdateMemberDto } from './members.dto';
import type { MemberDetailResponse, MemberListItem, MemberPageResponse, MemberStatementLine } from './members.response';

export const MEMBER_LIST_SELECT = {
  id: true,
  memberNo: true,
  fullName: true,
  phone: true,
  status: true,
  homeBranchId: true,
  homeBranch: { select: { code: true, name: true } },
} as const;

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

  async create(staff: StaffContext, dto: CreateMemberDto, db?: Prisma.TransactionClient): Promise<MemberListItem> {
    assertBranch(staff, dto.homeBranchId);
    if (!hasPermission(staff, 'member.write', dto.homeBranchId)) throw new ForbiddenException('Creating a member needs member.write');
    const phone = phoneOrThrow(dto.phone);
    const identity = identityPair(dto.identityType, dto.identityNumber);
    const hasContactData = Boolean(dto.emergencyContactName?.trim() || dto.emergencyContactPhone?.trim() || dto.guardianName?.trim() || dto.guardianPhone?.trim() || dto.guardianRelation?.trim());
    if (hasContactData && !hasPermission(staff, 'member.contact.manage', dto.homeBranchId)) {
      throw new ForbiddenException('Recording guardian or emergency contact details needs member.contact.manage');
    }
    const createWithAudit = async (tx: Prisma.TransactionClient) => {
      const branch = await tx.branch.findUnique({ where: { id: dto.homeBranchId }, select: { isActive: true, timezone: true } });
      if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
      const configured = await tx.subscriptionSettings.findUnique({ where: { id: 1 } });
      const settings: EligibilitySettings = {
        requireIdentity: configured?.requireIdentity ?? false,
        requireGuardianForMinors: configured?.requireGuardianForMinors ?? false,
        ptRequiresGymMembership: configured?.ptRequiresGymMembership ?? false,
        ptMinAge: configured?.ptMinAge ?? 16,
        ptPlanTypeIds: configured?.ptPlanTypeIds ?? [],
      };
      const registrationIssues = checkEligibility(settings, {
        gender: dto.gender ?? null,
        birthDate: dto.birthDate?.slice(0, 10) ?? null,
        hasIdentity: Boolean(identity.identityNumber),
        hasGuardian: Boolean(dto.guardianName?.trim() && dto.guardianPhone?.trim()),
        hasGymMembership: false,
      }, null, todayIn(branch.timezone));
      const hardIssues = registrationIssues.filter((issue) => !issue.overridable);
      if (hardIssues.length) throw new BadRequestException(hardIssues.map((issue) => issue.message).join('; '));
      const identityIssues = registrationIssues.filter((issue) => issue.code === 'IDENTITY_REQUIRED');
      if (identityIssues.length) {
        if (!hasPermission(staff, 'member.identity.override', dto.homeBranchId)) throw new ForbiddenException('An identity document is required');
        if (!dto.overrideReason?.trim()) throw new BadRequestException('Write the reason for the identity requirement override');
      }
      const member = await tx.member.create({
        data: {
          fullName: dto.fullName.trim(),
          phone,
          homeBranchId: dto.homeBranchId,
          gender: dto.gender,
          birthDate: dto.birthDate ? toDbDate(dto.birthDate.slice(0, 10)) : undefined,
          emergencyContactName: dto.emergencyContactName,
          emergencyContactPhone: dto.emergencyContactPhone ? phoneOrThrow(dto.emergencyContactPhone, 'emergencyContactPhone') : undefined,
          notes: dto.notes,
          ...identity,
          guardianName: dto.guardianName?.trim() || undefined,
          guardianPhone: dto.guardianPhone ? phoneOrThrow(dto.guardianPhone, 'guardianPhone') : undefined,
          guardianRelation: dto.guardianRelation?.trim() || undefined,
        },
        select: MEMBER_LIST_SELECT,
      });
      await this.audit.record({
        action: 'MEMBER_CREATED', entity: 'member', entityId: member.id, branchId: dto.homeBranchId,
        ...(identityIssues.length ? { data: { overridden: ['IDENTITY_REQUIRED'], overrideReason: dto.overrideReason!.trim() } } : {}),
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

  async search(staff: StaffContext, dto: SearchMembersDto): Promise<MemberPageResponse> {
    if (dto.branchId) assertBranch(staff, dto.branchId);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const q = dto.q?.trim();
    const where: Prisma.MemberWhereInput = {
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
      this.prisma.member.findMany({ where, select: MEMBER_LIST_SELECT, orderBy: { memberNo: 'desc' }, skip, take }),
    ]);
    return { total, page, pageSize, items };
  }

  // Outside scope looks the same as not found, so ids cannot be probed.
  async get(staff: StaffContext, id: string): Promise<MemberDetailResponse> {
    const member = await this.prisma.member.findUnique({
      where: { id },
      include: {
        homeBranch: { select: { code: true, name: true, timezone: true, currency: true } },
        subscriptions: { include: { plan: { select: { name: true } } }, orderBy: { startDate: 'desc' } },
      },
    });
    if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException();
    const today = todayIn(member.homeBranch.timezone);
    const canReadFinancials = hasPermission(staff, 'member.finance.read', member.homeBranchId);
    const canReadIdentity = hasPermission(staff, 'member.identity.read', member.homeBranchId);
    const canReadContacts = hasPermission(staff, 'member.contact.read', member.homeBranchId)
      || hasPermission(staff, 'member.contact.manage', member.homeBranchId);
    const balance = canReadFinancials ? await this.ledger.memberBalance(member.id, member.homeBranch.currency) : null;
    return {
      id: member.id,
      memberNo: member.memberNo,
      fullName: member.fullName,
      phone: member.phone,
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
      status: member.status,
      notes: member.notes,
      homeBranchId: member.homeBranchId,
      homeBranch: { code: member.homeBranch.code, name: member.homeBranch.name, currency: member.homeBranch.currency },
      ...(canReadFinancials ? { balance: fmt(balance!), balanceCurrency: member.homeBranch.currency } : {}),
      subscriptions: member.subscriptions.map((s) => ({
        id: s.id,
        planName: s.plan.name,
        startDate: fromDbDate(s.startDate),
        endDate: fromDbDate(s.endDate),
        state: subscriptionState(s, today),
        ...(canReadFinancials ? { price: fmt(s.price), currency: s.currency } : {}),
        access: s.access,
        remainingSessions: s.remainingSessions,
      })),
      createdAt: member.createdAt,
    };
  }

  async update(staff: StaffContext, id: string, dto: UpdateMemberDto): Promise<MemberDetailResponse> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const before = await tx.member.findUnique({
          where: { id },
          select: {
            homeBranchId: true, birthDate: true, identityType: true, identityNumber: true,
            guardianName: true, guardianPhone: true, homeBranch: { select: { timezone: true } },
          },
        });
        if (!before || !canAccessBranch(staff, before.homeBranchId)) throw new NotFoundException();
        const contactFieldsChanged = dto.emergencyContactName !== undefined || dto.emergencyContactPhone !== undefined
          || dto.guardianName !== undefined || dto.guardianPhone !== undefined || dto.guardianRelation !== undefined;
        if (contactFieldsChanged && !hasPermission(staff, 'member.contact.manage', before.homeBranchId)) {
          throw new ForbiddenException('Changing guardian or emergency contact details needs member.contact.manage');
        }
        const registrationFieldsChanged = dto.identityType !== undefined || dto.identityNumber !== undefined
          || dto.birthDate !== undefined || dto.guardianName !== undefined || dto.guardianPhone !== undefined;
        if (registrationFieldsChanged) {
          const settings = await tx.subscriptionSettings.findUnique({
            where: { id: 1 }, select: { requireIdentity: true, requireGuardianForMinors: true },
          });
          const nextIdentityType = dto.identityType === undefined ? before.identityType : dto.identityType;
          const nextIdentityNumber = dto.identityNumber === undefined ? before.identityNumber : dto.identityNumber;
          if (settings?.requireIdentity && !(nextIdentityType && nextIdentityNumber?.trim())) {
            throw new BadRequestException('An identity document is required');
          }
          if (settings?.requireGuardianForMinors) {
            const birthDate = dto.birthDate?.slice(0, 10) ?? (before.birthDate ? fromDbDate(before.birthDate) : null);
            const guardianName = dto.guardianName === undefined ? before.guardianName : dto.guardianName.trim() || null;
            const guardianPhone = dto.guardianPhone === undefined ? before.guardianPhone : dto.guardianPhone.trim() || null;
            const hasGuardian = Boolean(guardianName?.trim() && guardianPhone?.trim());
            const age = birthDate ? (() => {
              const [by, bm, bd] = birthDate.split('-').map(Number);
              const [y, m, d] = todayIn(before.homeBranch.timezone).split('-').map(Number);
              return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
            })() : null;
            if (!hasGuardian && (age === null || age < 18)) {
              throw new BadRequestException(age === null ? 'Enter the birth date or a guardian\'s name and phone' : 'A member under 18 needs a guardian\'s name and phone');
            }
          }
        }
        await tx.member.update({
          where: { id },
          data: {
            fullName: dto.fullName?.trim(),
            phone: dto.phone ? phoneOrThrow(dto.phone) : undefined,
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
  async transfer(staff: StaffContext, id: string, homeBranchId: string): Promise<MemberDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const member = await tx.member.findUnique({ where: { id }, select: { homeBranchId: true } });
      if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException();
      assertBranch(staff, homeBranchId);
      const target = await tx.branch.findUnique({ where: { id: homeBranchId }, select: { isActive: true } });
      if (!target?.isActive) throw new BadRequestException('Unknown or inactive branch');
      await tx.member.update({ where: { id }, data: { homeBranchId } });
      await this.audit.record({
        action: 'MEMBER_TRANSFERRED',
        entity: 'member',
        entityId: id,
        branchId: homeBranchId,
        data: { from: member.homeBranchId, to: homeBranchId },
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
