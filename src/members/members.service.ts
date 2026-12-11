import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { normalizePhone } from '../auth/identity';
import { assertBranch, canAccessBranch, scopeForPermissions, type StaffContext } from '../auth/staff-scope';
import { fromDbDate, todayIn, toDbDate } from '../common/dates';
import { fmt } from '../common/money';
import { LedgerService } from '../finance/ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import { pageWindow } from '../common/pagination';
import { subscriptionState } from '../subscriptions/state';
import type { CreateMemberDto, SearchMembersDto, UpdateMemberDto } from './members.dto';
import type { MemberDetailResponse, MemberListItem, MemberPageResponse, MemberStatementLine } from './members.response';

export const MEMBER_LIST_SELECT = {
  id: true,
  memberNo: true,
  fullName: true,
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
    const phone = phoneOrThrow(dto.phone);
    const createWithAudit = async (tx: Prisma.TransactionClient) => {
      const branch = await tx.branch.findUnique({ where: { id: dto.homeBranchId }, select: { isActive: true } });
      if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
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
        },
        select: MEMBER_LIST_SELECT,
      });
      await this.audit.record({ action: 'MEMBER_CREATED', entity: 'member', entityId: member.id, branchId: dto.homeBranchId }, tx);
      await this.outbox.append(tx, {
        eventType: 'member.created', aggregateType: 'member', aggregateId: member.id,
        branchId: dto.homeBranchId, payload: { memberId: member.id, branchId: dto.homeBranchId, memberNo: member.memberNo },
      });
      return member;
    };
    try {
      return db ? await createWithAudit(db) : await this.prisma.$transaction(createWithAudit);
    } catch (error) {
      if (uniqueViolation(error)) throw new ConflictException('A member with this phone already exists');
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
    const financialScope = scopeForPermissions(staff, ['member.read', 'invoice.read']);
    const canReadHomeFinancials = financialScope.kind === 'all' || financialScope.branchIds.includes(member.homeBranchId);
    const visibleFinancialBranches = financialScope.kind === 'all' ? undefined : financialScope.branchIds;
    const balance = canReadHomeFinancials ? await this.ledger.memberBalance(member.id, member.homeBranch.currency, this.prisma, visibleFinancialBranches) : undefined;
    return {
      id: member.id,
      memberNo: member.memberNo,
      fullName: member.fullName,
      phone: member.phone,
      gender: member.gender,
      birthDate: member.birthDate ? fromDbDate(member.birthDate) : null,
      emergencyContactName: member.emergencyContactName,
      emergencyContactPhone: member.emergencyContactPhone,
      status: member.status,
      notes: member.notes,
      homeBranchId: member.homeBranchId,
      homeBranch: { code: member.homeBranch.code, name: member.homeBranch.name, ...(canReadHomeFinancials ? { currency: member.homeBranch.currency } : {}) },
      ...(balance !== undefined ? { balance: fmt(balance), balanceCurrency: member.homeBranch.currency } : {}),
      subscriptions: member.subscriptions.map((s) => ({
        id: s.id,
        planName: s.plan.name,
        startDate: fromDbDate(s.startDate),
        endDate: fromDbDate(s.endDate),
        state: subscriptionState(s, today),
        ...((financialScope.kind === 'all' || (financialScope.branchIds.includes(member.homeBranchId) && financialScope.branchIds.includes(s.soldAtBranchId))) ? { price: fmt(s.price), currency: s.currency } : {}),
        access: s.access,
        remainingSessions: s.remainingSessions,
      })),
      createdAt: member.createdAt,
    };
  }

  async update(staff: StaffContext, id: string, dto: UpdateMemberDto): Promise<MemberDetailResponse> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const before = await tx.member.findUnique({ where: { id }, select: { homeBranchId: true } });
        if (!before || !canAccessBranch(staff, before.homeBranchId)) throw new NotFoundException();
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
      if (uniqueViolation(error)) throw new ConflictException('A member with this phone already exists');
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
