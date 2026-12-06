import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { normalizePhone } from '../auth/identity';
import { assertBranch, canAccessBranch, type StaffContext } from '../auth/staff-scope';
import { fromDbDate, todayIn, toDbDate } from '../common/dates';
import { fmt } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';
import { pageWindow } from '../common/pagination';
import { subscriptionState } from '../subscriptions/state';
import type { CreateMemberDto, SearchMembersDto, UpdateMemberDto } from './members.dto';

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

// A member is managed by staff of the member's home branch. Cross-branch use is
// governed by the subscription's branch access, checked at the door.
@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(staff: StaffContext, dto: CreateMemberDto, db?: Prisma.TransactionClient) {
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
      return member;
    };
    try {
      return db ? await createWithAudit(db) : await this.prisma.$transaction(createWithAudit);
    } catch (error) {
      if (uniqueViolation(error)) throw new ConflictException('A member with this phone already exists');
      throw error;
    }
  }

  async search(staff: StaffContext, dto: SearchMembersDto) {
    if (dto.branchId) assertBranch(staff, dto.branchId);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const q = dto.q?.trim();
    const where: Prisma.MemberWhereInput = {
      ...(dto.status ? { status: dto.status } : {}),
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
  async get(staff: StaffContext, id: string) {
    const member = await this.prisma.member.findUnique({
      where: { id },
      include: {
        homeBranch: { select: { code: true, name: true, timezone: true, currency: true } },
        subscriptions: { include: { plan: { select: { name: true } } }, orderBy: { startDate: 'desc' } },
      },
    });
    if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException();
    const today = todayIn(member.homeBranch.timezone);
    const statement = await this.statement(staff, member.id);
    const balances = new Map<string, string>();
    for (const line of statement) balances.set(line.currency, line.balance);
    const balancesByCurrency = [...balances.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, balance]) => ({ currency, balance }));
    const balance = balances.get(member.homeBranch.currency) ?? '0.00';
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
      homeBranch: { code: member.homeBranch.code, name: member.homeBranch.name, currency: member.homeBranch.currency },
      balance: fmt(balance),
      balanceCurrency: member.homeBranch.currency,
      balancesByCurrency,
      subscriptions: member.subscriptions.map((s) => ({
        id: s.id,
        planName: s.plan.name,
        startDate: fromDbDate(s.startDate),
        endDate: fromDbDate(s.endDate),
        state: subscriptionState(s, today),
        price: fmt(s.price),
        access: s.access,
        remainingSessions: s.remainingSessions,
      })),
      createdAt: member.createdAt,
    };
  }

  async update(staff: StaffContext, id: string, dto: UpdateMemberDto) {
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
      });
    } catch (error) {
      if (uniqueViolation(error)) throw new ConflictException('A member with this phone already exists');
      throw error;
    }
    return this.get(staff, id);
  }

  // Moving the home branch keeps the same member, number, history and balance.
  async transfer(staff: StaffContext, id: string, homeBranchId: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "members" WHERE "id" = CAST(${id} AS uuid) FOR UPDATE`);
      const member = await tx.member.findUnique({ where: { id }, select: { homeBranchId: true } });
      if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException();
      assertBranch(staff, homeBranchId);
      if (member.homeBranchId === homeBranchId) throw new BadRequestException('Member already belongs to this branch');
      const target = await tx.branch.findUnique({ where: { id: homeBranchId }, select: { isActive: true, timezone: true } });
      if (!target?.isActive) throw new BadRequestException('Unknown or inactive branch');
      await tx.member.update({ where: { id }, data: { homeBranchId } });
      const movedSubscriptions = await tx.subscription.updateMany({
        where: {
          memberId: id,
          access: 'HOME_BRANCH',
          status: { not: 'CANCELLED' },
          OR: [{ endDate: { gte: toDbDate(todayIn(target.timezone)) } }, { status: 'FROZEN' }],
        },
        data: { allowedBranchIds: [homeBranchId] },
      });
      await this.audit.record({
        action: 'MEMBER_TRANSFERRED',
        entity: 'member',
        entityId: id,
        branchId: homeBranchId,
        data: { from: member.homeBranchId, to: homeBranchId, updatedHomeBranchSubscriptions: movedSubscriptions.count },
      }, tx);
    });
    return this.get(staff, id);
  }

  async statement(staff: StaffContext, id: string) {
    const member = await this.prisma.member.findUnique({ where: { id }, select: { homeBranchId: true } });
    if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException();
    const lines = await this.prisma.journalLine.findMany({
      where: {
        memberId: id,
        accountCode: '1100',
        ...(staff.branchScope.kind === 'all' ? {} : { entry: { is: { branchId: { in: staff.branchScope.branchIds } } } }),
      },
      include: { entry: { select: { branchId: true, branch: { select: { code: true } }, postedAt: true, sourceType: true, sourceId: true, memo: true, currency: true } } },
      orderBy: [{ entry: { postedAt: 'asc' } }, { entry: { id: 'asc' } }, { id: 'asc' }],
    });
    const runningByCurrency = new Map<string, Prisma.Decimal>();
    return lines.map((l) => {
      const running = (runningByCurrency.get(l.entry.currency) ?? new Prisma.Decimal(0)).plus(l.debit).minus(l.credit);
      runningByCurrency.set(l.entry.currency, running);
      return {
        branchId: l.entry.branchId,
        branchCode: l.entry.branch.code,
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
