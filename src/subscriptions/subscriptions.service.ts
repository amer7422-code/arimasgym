import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Subscription } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, canAccessBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { addDays, daysBetween, fromDbDate, isDateString, todayIn, toDbDate } from '../common/dates';
import { fmt, toMoney } from '../common/money';
import { ACCOUNTS, LedgerService } from '../finance/ledger.service';
import { InvoicesService } from '../finance/invoices.service';
import { PrismaService } from '../prisma/prisma.service';
import { subscriptionState } from './state';
import type { PlanResponse, SubscriptionCancelResponse, SubscriptionResponse, SubscriptionSaleResponse } from './subscriptions.response';
import type { CreatePlanDto, SellSubscriptionDto, UpdatePlanDto } from './subscriptions.dto';

function planView(p: Prisma.PlanGetPayload<{ include: { allowedBranches: true } }>): PlanResponse {
  return {
    id: p.id,
    branchId: p.branchId,
    name: p.name,
    durationDays: p.durationDays,
    sessions: p.sessions,
    price: fmt(p.price),
    currency: p.currency,
    access: p.access,
    allowedBranchIds: p.allowedBranches.map((b) => b.branchId),
    maxFreezeDays: p.maxFreezeDays,
    isActive: p.isActive,
  };
}

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
    private readonly invoices: InvoicesService,
  ) {}

  // ---------- Plans ----------

  async listPlans(staff: StaffContext, branchId?: string, includeInactive = false): Promise<PlanResponse[]> {
    if (branchId) assertBranch(staff, branchId);
    const plans = await this.prisma.plan.findMany({
      where: {
        ...(branchId
          ? { OR: [{ branchId: null }, { branchId }] }
          : staff.branchScope.kind === 'all'
            ? {}
            : { OR: [{ branchId: null }, { branchId: { in: staff.branchScope.branchIds } }] }),
        ...(includeInactive ? {} : { isActive: true }),
      },
      include: { allowedBranches: true },
      orderBy: [{ price: 'asc' }, { name: 'asc' }],
    });
    return plans.map(planView);
  }

  async createPlan(dto: CreatePlanDto): Promise<PlanResponse> {
    const allowed = [...new Set(dto.allowedBranchIds ?? [])];
    if (dto.access === 'SELECTED_BRANCHES' && allowed.length === 0) throw new BadRequestException('SELECTED_BRANCHES needs allowedBranchIds');
    if (dto.access !== 'SELECTED_BRANCHES' && allowed.length > 0) throw new BadRequestException('allowedBranchIds is only for SELECTED_BRANCHES');
    const branchIds = [...allowed, ...(dto.branchId ? [dto.branchId] : [])];
    if (branchIds.length > 0) {
      const found = await this.prisma.branch.count({ where: { id: { in: [...new Set(branchIds)] } } });
      if (found !== new Set(branchIds).size) throw new BadRequestException('Unknown branch');
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        const plan = await tx.plan.create({
          data: {
            branchId: dto.branchId ?? null,
            name: dto.name.trim(),
            durationDays: dto.durationDays,
            sessions: dto.sessions ?? null,
            price: toMoney(dto.price),
            currency: dto.currency ?? 'SDG',
            access: dto.access,
            maxFreezeDays: dto.maxFreezeDays ?? 30,
            allowedBranches: { create: allowed.map((branchId) => ({ branchId })) },
          },
          include: { allowedBranches: true },
        });
        await this.audit.record({ action: 'PLAN_CREATED', entity: 'plan', entityId: plan.id, branchId: plan.branchId, data: planView(plan) as unknown as Prisma.InputJsonObject }, tx);
        return planView(plan);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('A plan with this name already exists');
      throw error;
    }
  }

  async updatePlan(id: string, dto: UpdatePlanDto): Promise<PlanResponse> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.plan.findUnique({ where: { id }, include: { allowedBranches: true } });
      if (!before) throw new NotFoundException();
      const after = await tx.plan.update({
        where: { id },
        data: { name: dto.name, price: dto.price ? toMoney(dto.price) : undefined, isActive: dto.isActive, maxFreezeDays: dto.maxFreezeDays },
        include: { allowedBranches: true },
      });
      await this.audit.record({
        action: 'PLAN_UPDATED',
        entity: 'plan',
        entityId: id,
        branchId: after.branchId ?? before.branchId,
        data: { before: planView(before) as unknown as Prisma.InputJsonObject, after: planView(after) as unknown as Prisma.InputJsonObject },
      }, tx);
      return planView(after);
    });
  }

  // ---------- Subscriptions ----------

  // Sale posts the charge to the member's account: Dr receivables, Cr revenue.
  // Payment is a separate step, so a sale can be paid now, later or in parts.
  async sell(staff: StaffContext, dto: SellSubscriptionDto): Promise<SubscriptionSaleResponse> {
    assertBranch(staff, dto.branchId);
    return this.prisma.$transaction(async (tx) => {
      // Serialize all subscription lifecycle writes per member.
      await this.lockMember(tx, dto.memberId);
      const [member, plan, branch] = await Promise.all([
        tx.member.findUnique({ where: { id: dto.memberId } }),
        tx.plan.findUnique({ where: { id: dto.planId }, include: { allowedBranches: true } }),
        tx.branch.findUnique({ where: { id: dto.branchId } }),
      ]);
      if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException('Member not found');
      if (member.status !== 'ACTIVE') throw new ConflictException('Member is not active');
      if (!plan?.isActive || (plan.branchId && plan.branchId !== dto.branchId)) throw new BadRequestException('Plan is not sold at this branch');
      if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
      if (plan.currency !== branch.currency) throw new BadRequestException('Plan currency differs from the branch currency');

      const price = dto.price ? toMoney(dto.price) : plan.price;
      if (price.greaterThan(plan.price)) throw new BadRequestException('price cannot exceed the plan price');
      if (price.lessThan(plan.price) && !hasPermission(staff, 'discount.apply', dto.branchId)) throw new ForbiddenException('Discounts need discount.apply');

      const today = todayIn(branch.timezone);
      let startDate = dto.startDate ?? today;
      if (!isDateString(startDate)) throw new BadRequestException('startDate is not a valid date');
      const frozen = await tx.subscription.findFirst({
        where: { memberId: member.id, status: 'FROZEN' },
        select: { id: true },
      });
      if (frozen) throw new ConflictException('Unfreeze or cancel the current subscription before selling another one');

      if (!dto.startDate) {
        // One POST /subscriptions operation handles both first sale and renewal.
        // An omitted start date schedules renewal for the day after the latest
        // non-cancelled current/future subscription ends.
        const latest = await tx.subscription.findFirst({
          where: { memberId: member.id, status: { not: 'CANCELLED' }, endDate: { gte: toDbDate(today) } },
          orderBy: { endDate: 'desc' },
        });
        if (latest) startDate = addDays(fromDbDate(latest.endDate), 1);
      }
      if (startDate < addDays(today, -31)) throw new BadRequestException('startDate is too far in the past');
      const endDate = addDays(startDate, plan.durationDays - 1);
      const overlap = await tx.subscription.findFirst({
        where: {
          memberId: member.id,
          status: { not: 'CANCELLED' },
          startDate: { lte: toDbDate(endDate) },
          endDate: { gte: toDbDate(startDate) },
        },
        select: { id: true },
      });
      if (overlap) throw new ConflictException('Subscription dates overlap an existing non-cancelled subscription');
      const allowedBranchIds =
        plan.access === 'HOME_BRANCH' ? [member.homeBranchId] : plan.access === 'SELECTED_BRANCHES' ? plan.allowedBranches.map((b) => b.branchId) : [];

      const sub = await tx.subscription.create({
        data: {
          memberId: member.id,
          planId: plan.id,
          soldAtBranchId: branch.id,
          startDate: toDbDate(startDate),
          endDate: toDbDate(endDate),
          listPrice: plan.price,
          price,
          currency: plan.currency,
          access: plan.access,
          allowedBranchIds,
          remainingSessions: plan.sessions,
          maxFreezeDays: plan.maxFreezeDays,
          createdById: staff.userId,
        },
      });
      if (price.greaterThan(0)) {
        const saleEntryId = await this.ledger.post(tx, {
          branchId: branch.id,
          currency: plan.currency,
          sourceType: 'SUBSCRIPTION_SALE',
          sourceId: sub.id,
          memo: `${plan.name} for member ${member.memberNo}`,
          createdById: staff.userId,
          lines: [
            { account: ACCOUNTS.RECEIVABLES, memberId: member.id, debit: price },
            { account: ACCOUNTS.MEMBERSHIP_REVENUE, credit: price },
          ],
        });
        await this.invoices.issueSubscriptionInvoice(tx, {
          branchId: branch.id,
          branchCode: branch.code,
          memberId: member.id,
          memberNo: member.memberNo,
          subscriptionId: sub.id,
          planName: plan.name,
          currency: plan.currency,
          issueDate: today,
          listPrice: plan.price,
          price,
          journalEntryId: saleEntryId,
          createdById: staff.userId,
        });
      }
      await this.audit.record(
        {
          action: 'SUBSCRIPTION_SOLD',
          entity: 'subscription',
          entityId: sub.id,
          branchId: branch.id,
          data: { memberId: member.id, planId: plan.id, price: fmt(price), listPrice: fmt(plan.price), startDate, endDate },
        },
        tx,
      );
      return { ...this.view(sub, today), balance: fmt(await this.ledger.memberBalance(member.id, plan.currency, tx)), balanceCurrency: plan.currency };
    });
  }

  async get(staff: StaffContext, id: string): Promise<SubscriptionResponse> {
    const { sub, tz } = await this.load(staff, id);
    return this.view(sub, todayIn(tz));
  }

  async freeze(staff: StaffContext, id: string, reason?: string): Promise<SubscriptionResponse> {
    const { sub, tz } = await this.load(staff, id);
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockMember(tx, sub.memberId);
      const current = await tx.subscription.findUnique({ where: { id } });
      if (!current) throw new NotFoundException();
      const today = todayIn(tz);
      const state = subscriptionState(current, today);
      if (state !== 'ACTIVE') throw new ConflictException(`Only an active subscription can be frozen (it is ${state})`);
      if (current.frozenDaysUsed >= current.maxFreezeDays) throw new ConflictException('No freeze days left on this subscription');

      // Freezing extends the current end date on unfreeze. Do not allow it to
      // move into a later subscription that has already been sold.
      const later = await tx.subscription.findFirst({
        where: { memberId: current.memberId, id: { not: id }, status: { not: 'CANCELLED' }, endDate: { gt: current.endDate } },
        select: { id: true },
      });
      if (later) throw new ConflictException('Cannot freeze while a later subscription is already scheduled');

      const changed = await tx.subscription.updateMany({ where: { id, status: 'ACTIVE' }, data: { status: 'FROZEN' } });
      if (changed.count !== 1) throw new ConflictException('Subscription changed meanwhile');
      await tx.subscriptionFreeze.create({ data: { subscriptionId: id, startDate: toDbDate(today), reason, createdById: staff.userId } });
      await this.audit.record({ action: 'SUBSCRIPTION_FROZEN', entity: 'subscription', entityId: id, branchId: current.soldAtBranchId, data: { reason } }, tx);
      return tx.subscription.findUniqueOrThrow({ where: { id } });
    });
    return this.view(updated, todayIn(tz));
  }

  // The end date moves by the frozen days, capped at the subscription's remaining allowance.
  async unfreeze(staff: StaffContext, id: string): Promise<SubscriptionResponse> {
    const { sub, tz } = await this.load(staff, id);
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockMember(tx, sub.memberId);
      const current = await tx.subscription.findUnique({ where: { id } });
      if (!current || current.status !== 'FROZEN') throw new ConflictException('Subscription is not frozen');
      const today = todayIn(tz);
      const open = await tx.subscriptionFreeze.findFirst({ where: { subscriptionId: id, endDate: null }, orderBy: { createdAt: 'desc' } });
      const frozenDays = open ? Math.max(0, daysBetween(fromDbDate(open.startDate), today)) : 0;
      const credited = Math.min(frozenDays, Math.max(0, current.maxFreezeDays - current.frozenDaysUsed));
      const proposedEndDate = addDays(fromDbDate(current.endDate), credited);
      const overlap = await tx.subscription.findFirst({
        where: {
          memberId: current.memberId,
          id: { not: id },
          status: { not: 'CANCELLED' },
          startDate: { lte: toDbDate(proposedEndDate) },
          endDate: { gte: current.endDate },
        },
        select: { id: true },
      });
      if (overlap) throw new ConflictException('Unfreezing would overlap another subscription; cancel or reschedule it first');
      if (open) await tx.subscriptionFreeze.update({ where: { id: open.id }, data: { endDate: toDbDate(today) } });
      const changed = await tx.subscription.updateMany({
        where: { id, status: 'FROZEN' },
        data: {
          status: 'ACTIVE',
          frozenDaysUsed: { increment: credited },
          endDate: toDbDate(proposedEndDate),
        },
      });
      if (changed.count !== 1) throw new ConflictException('Subscription changed meanwhile');
      await this.audit.record(
        { action: 'SUBSCRIPTION_UNFROZEN', entity: 'subscription', entityId: id, branchId: current.soldAtBranchId, data: { frozenDays, credited } },
        tx,
      );
      return tx.subscription.findUniqueOrThrow({ where: { id } });
    });
    return this.view(updated, todayIn(tz));
  }

  // Cancelling reverses the sale charge. Money already paid stays as member credit
  // and is returned through a refund, so cash and the ledger stay traceable.
  async cancel(staff: StaffContext, id: string, reason: string): Promise<SubscriptionCancelResponse> {
    const { sub, tz } = await this.load(staff, id);
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockMember(tx, sub.memberId);
      const current = await tx.subscription.findUnique({ where: { id } });
      if (!current || current.status === 'CANCELLED') throw new ConflictException('Subscription is already cancelled');
      const changed = await tx.subscription.updateMany({
        where: { id, status: { not: 'CANCELLED' } },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
      if (changed.count !== 1) throw new ConflictException('Subscription changed meanwhile');
      const creditNote = await this.invoices.creditSubscription(tx, { subscriptionId: id, reason, createdById: staff.userId });
      if (!creditNote) {
        const sale = await tx.journalEntry.findFirst({ where: { sourceType: 'SUBSCRIPTION_SALE', sourceId: id, reversedBy: { is: null } } });
        if (sale) await this.ledger.reverse(tx, sale.id, 'SUBSCRIPTION_CANCEL', staff.userId, `cancel: ${reason}`);
      }
      await this.audit.record({ action: 'SUBSCRIPTION_CANCELLED', entity: 'subscription', entityId: id, branchId: current.soldAtBranchId, data: { reason } }, tx);
      return tx.subscription.findUniqueOrThrow({ where: { id } });
    });
    return { ...this.view(updated, todayIn(tz)), balance: fmt(await this.ledger.memberBalance(sub.memberId, sub.currency)), balanceCurrency: sub.currency };
  }

  private async lockMember(tx: Prisma.TransactionClient, memberId: string): Promise<void> {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "members" WHERE "id" = CAST(${memberId} AS uuid) FOR UPDATE`);
  }

  private async load(staff: StaffContext, id: string) {
    const sub = await this.prisma.subscription.findUnique({
      where: { id },
      include: { member: { select: { homeBranchId: true, homeBranch: { select: { timezone: true } } } } },
    });
    if (!sub || !canAccessBranch(staff, sub.member.homeBranchId)) throw new NotFoundException();
    return { sub, tz: sub.member.homeBranch.timezone };
  }

  private view(sub: Subscription, today: string): SubscriptionResponse {
    return {
      id: sub.id,
      memberId: sub.memberId,
      planId: sub.planId,
      soldAtBranchId: sub.soldAtBranchId,
      startDate: fromDbDate(sub.startDate),
      endDate: fromDbDate(sub.endDate),
      state: subscriptionState(sub, today),
      listPrice: fmt(sub.listPrice),
      price: fmt(sub.price),
      currency: sub.currency,
      access: sub.access,
      allowedBranchIds: sub.allowedBranchIds,
      remainingSessions: sub.remainingSessions,
      frozenDaysUsed: sub.frozenDaysUsed,
      maxFreezeDays: sub.maxFreezeDays,
    };
  }
}
