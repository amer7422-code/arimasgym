import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Subscription } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { assertBranch, canAccessBranch, hasPermission, scopeForPermissions, type StaffContext } from '../auth/staff-scope';
import { addDays, daysBetween, fromDbDate, isDateString, todayIn, toDbDate } from '../common/dates';
import { fmt, toMoney } from '../common/money';
import { ACCOUNTS, LedgerService } from '../finance/ledger.service';
import { InvoicesService } from '../finance/invoices.service';
import { PrismaService } from '../prisma/prisma.service';
import { pageResult, pageWindow } from '../common/pagination';
import { subscriptionState } from './state';
import type { PlanResponse, SubscriptionCancelResponse, SubscriptionRegisterResponse, SubscriptionResponse, SubscriptionSaleResponse } from './subscriptions.response';
import type { CreatePlanDto, SellSubscriptionDto, SubscriptionRegisterQueryDto, UpdatePlanDto } from './subscriptions.dto';

const PLAN_INCLUDE = { allowedBranches: true, branchPrices: true } as const;
type PlanWithBranches = Prisma.PlanGetPayload<{ include: typeof PLAN_INCLUDE }>;

function subscriptionFinancialBranchIds(staff: StaffContext, homeBranchId: string, soldAtBranchId: string): string[] | undefined | null {
  const scope = scopeForPermissions(staff, ['member.read', 'invoice.read']);
  if (scope.kind === 'all') return undefined;
  return scope.branchIds.includes(homeBranchId) && scope.branchIds.includes(soldAtBranchId) ? scope.branchIds : null;
}

function operationalSubscriptionView(view: SubscriptionResponse): SubscriptionResponse {
  const { listPrice: _listPrice, price: _price, currency: _currency, ...operationalView } = view;
  return operationalView;
}

// F-53: the list price at a branch: its own row, else the plan price when the currencies match.
export function listPriceAt(plan: PlanWithBranches, branch: { id: string; currency: string }): { price: Prisma.Decimal; currency: string } | null {
  if (plan.branchId && plan.branchId !== branch.id) return null;
  const own = plan.branchPrices.find((b) => b.branchId === branch.id);
  if (own) return { price: own.price, currency: own.currency };
  return plan.currency === branch.currency ? { price: plan.price, currency: plan.currency } : null;
}

function planView(p: PlanWithBranches, branch?: { id: string; currency: string }, includeFinancial = true, visibleFinancialBranches?: string[]): PlanResponse {
  const at = branch ? listPriceAt(p, branch) : null;
  return {
    id: p.id,
    branchId: p.branchId,
    name: p.name,
    durationDays: p.durationDays,
    sessions: p.sessions,
    ...(includeFinancial ? { price: fmt(p.price), currency: p.currency } : {}),
    access: p.access,
    allowedBranchIds: p.allowedBranches.map((b) => b.branchId),
    maxFreezeDays: p.maxFreezeDays,
    isActive: p.isActive,
    branchPrices: includeFinancial ? p.branchPrices.filter((b) => !visibleFinancialBranches || visibleFinancialBranches.includes(b.branchId)).map((b) => ({ branchId: b.branchId, price: fmt(b.price), currency: b.currency })).sort((a, b) => a.branchId.localeCompare(b.branchId)) : [],
    priceAtBranch: includeFinancial && branch && at ? { branchId: branch.id, price: fmt(at.price), currency: at.currency } : null,
  };
}

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
    private readonly invoices: InvoicesService,
    private readonly outbox: OutboxService,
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
      include: PLAN_INCLUDE,
      orderBy: [{ price: 'asc' }, { name: 'asc' }],
    });
    const branch = branchId ? await this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true, currency: true } }) : null;
    const financialScope = scopeForPermissions(staff, ['invoice.read']);
    const includeFinancial = financialScope.kind === 'all'
      ? true
      : Boolean(branchId && financialScope.branchIds.includes(branchId));
    const visibleFinancialBranches = financialScope.kind === 'all' ? undefined : financialScope.branchIds;
    return plans.map((plan) => planView(plan, branch ?? undefined, includeFinancial, visibleFinancialBranches));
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
          include: PLAN_INCLUDE,
        });
        await this.audit.record({ action: 'PLAN_CREATED', entity: 'plan', entityId: plan.id, branchId: plan.branchId, data: planView(plan) as unknown as Prisma.InputJsonObject }, tx);
        await this.outbox.append(tx, {
          eventType: 'membership.plan.created', aggregateType: 'plan', aggregateId: plan.id,
          branchId: plan.branchId,
          payload: { planId: plan.id, branchId: plan.branchId, plan: planView(plan) as unknown as Prisma.InputJsonObject },
        });
        return planView(plan);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('A plan with this name already exists');
      throw error;
    }
  }

  async updatePlan(id: string, dto: UpdatePlanDto): Promise<PlanResponse> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.plan.findUnique({ where: { id }, include: PLAN_INCLUDE });
      if (!before) throw new NotFoundException();
      const after = await tx.plan.update({
        where: { id },
        data: { name: dto.name, price: dto.price ? toMoney(dto.price) : undefined, isActive: dto.isActive, maxFreezeDays: dto.maxFreezeDays },
        include: PLAN_INCLUDE,
      });
      await this.audit.record({
        action: 'PLAN_UPDATED',
        entity: 'plan',
        entityId: id,
        branchId: after.branchId ?? before.branchId,
        data: { before: planView(before) as unknown as Prisma.InputJsonObject, after: planView(after) as unknown as Prisma.InputJsonObject },
      }, tx);
      const beforeView = planView(before);
      const afterView = planView(after);
      const changedFieldNames = (['name', 'price', 'isActive', 'maxFreezeDays'] as const)
        .filter((field) => beforeView[field] !== afterView[field]);
      if (changedFieldNames.length > 0) {
        await this.outbox.append(tx, {
          eventType: 'membership.plan.updated', aggregateType: 'plan', aggregateId: id,
          branchId: after.branchId ?? before.branchId,
          payload: { planId: id, branchId: after.branchId ?? before.branchId, changedFieldNames, plan: afterView as unknown as Prisma.InputJsonObject },
        });
      }
      return planView(after);
    });
  }

  // F-53: set or change the list price of an organization-wide plan at one branch, in that branch's currency.
  async setBranchPrice(staff: StaffContext, planId: string, branchId: string, price: string): Promise<PlanResponse> {
    assertBranch(staff, branchId);
    return this.prisma.$transaction(async (tx) => {
      const [plan, branch] = await Promise.all([
        tx.plan.findUnique({ where: { id: planId }, include: PLAN_INCLUDE }),
        tx.branch.findUnique({ where: { id: branchId }, select: { id: true, currency: true } }),
      ]);
      if (!plan || !branch) throw new NotFoundException();
      if (plan.branchId) throw new BadRequestException('Only plans sold at every branch take branch prices; edit this branch plan instead');
      const before = plan.branchPrices.find((b) => b.branchId === branchId);
      const amount = toMoney(price);
      await tx.planBranchPrice.upsert({
        where: { planId_branchId: { planId, branchId } },
        create: { planId, branchId, price: amount, currency: branch.currency },
        update: { price: amount, currency: branch.currency },
      });
      await this.audit.record({
        action: 'PLAN_BRANCH_PRICE_SET',
        entity: 'plan',
        entityId: planId,
        branchId,
        data: { before: before ? { price: fmt(before.price), currency: before.currency } : null, after: { price: fmt(amount), currency: branch.currency } },
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'membership.plan.branch_price_set', aggregateType: 'plan', aggregateId: planId,
        branchId, currency: branch.currency,
        payload: {
          planId, branchId, price: fmt(amount), currency: branch.currency,
          previousPrice: before ? fmt(before.price) : null,
        },
      });
      const after = await tx.plan.findUniqueOrThrow({ where: { id: planId }, include: PLAN_INCLUDE });
      return planView(after, branch);
    });
  }

  // F-53: back to the plan price at this branch (only sellable there if the currencies match).
  async removeBranchPrice(staff: StaffContext, planId: string, branchId: string): Promise<void> {
    assertBranch(staff, branchId);
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.planBranchPrice.findUnique({ where: { planId_branchId: { planId, branchId } } });
      if (!row) throw new NotFoundException();
      await tx.planBranchPrice.delete({ where: { planId_branchId: { planId, branchId } } });
      await this.audit.record({ action: 'PLAN_BRANCH_PRICE_REMOVED', entity: 'plan', entityId: planId, branchId, data: { price: fmt(row.price), currency: row.currency } }, tx);
      await this.outbox.append(tx, {
        eventType: 'membership.plan.branch_price_removed', aggregateType: 'plan', aggregateId: planId,
        branchId, currency: row.currency,
        payload: { planId, branchId, removedPrice: fmt(row.price), currency: row.currency },
      });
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
        tx.plan.findUnique({ where: { id: dto.planId }, include: PLAN_INCLUDE }),
        tx.branch.findUnique({ where: { id: dto.branchId } }),
      ]);
      if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException('Member not found');
      if (member.status !== 'ACTIVE') throw new ConflictException('Member is not active');
      if (!plan?.isActive || (plan.branchId && plan.branchId !== dto.branchId)) throw new BadRequestException('Plan is not sold at this branch');
      if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
      // F-53: the branch's own list price, or the plan price when the currencies match.
      const list = listPriceAt(plan, branch);
      if (!list) throw new BadRequestException('Plan has no price in this branch currency');
      const listPrice = list.price;
      const currency = list.currency;

      const price = dto.price ? toMoney(dto.price) : listPrice;
      if (price.greaterThan(listPrice)) throw new BadRequestException('price cannot exceed the plan price');
      if (price.lessThan(listPrice) && !hasPermission(staff, 'discount.apply', dto.branchId)) throw new ForbiddenException('Discounts need discount.apply');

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
          listPrice,
          price,
          currency,
          access: plan.access,
          allowedBranchIds,
          remainingSessions: plan.sessions,
          maxFreezeDays: plan.maxFreezeDays,
          createdById: staff.userId,
        },
      });
      let invoiceId: string | null = null;
      if (price.greaterThan(0)) {
        const saleEntryId = await this.ledger.post(tx, {
          branchId: branch.id,
          currency,
          sourceType: 'SUBSCRIPTION_SALE',
          sourceId: sub.id,
          memo: `${plan.name} for member ${member.memberNo}`,
          createdById: staff.userId,
          lines: [
            { account: ACCOUNTS.RECEIVABLES, memberId: member.id, debit: price },
            { account: ACCOUNTS.MEMBERSHIP_REVENUE, credit: price },
          ],
        });
        const invoice = await this.invoices.issueSubscriptionInvoice(tx, {
          branchId: branch.id,
          branchCode: branch.code,
          memberId: member.id,
          memberNo: member.memberNo,
          subscriptionId: sub.id,
          planName: plan.name,
          currency,
          issueDate: today,
          listPrice,
          price,
          journalEntryId: saleEntryId,
          createdById: staff.userId,
        });
        invoiceId = invoice?.id ?? null;
      }
      await this.audit.record(
        {
          action: 'SUBSCRIPTION_SOLD',
          entity: 'subscription',
          entityId: sub.id,
          branchId: branch.id,
          data: { memberId: member.id, planId: plan.id, price: fmt(price), listPrice: fmt(listPrice), startDate, endDate },
        },
        tx,
      );
      await this.outbox.append(tx, {
        eventType: 'membership.subscription.sold', aggregateType: 'subscription', aggregateId: sub.id,
        branchId: branch.id, currency,
        payload: { subscriptionId: sub.id, memberId: member.id, branchId: branch.id, invoiceId, amount: fmt(price), currency },
      });
      const view = this.view(sub, today);
      const financialBranchIds = subscriptionFinancialBranchIds(staff, member.homeBranchId, branch.id);
      if (financialBranchIds === null) return operationalSubscriptionView(view);
      return { ...view, balance: fmt(await this.ledger.memberBalance(member.id, currency, tx, financialBranchIds)), balanceCurrency: currency };
    });
  }

  async listRegister(staff: StaffContext, dto: SubscriptionRegisterQueryDto): Promise<SubscriptionRegisterResponse> {
    // Endpoint guard narrows staff.branchScope to member.read; this assertion
    // independently prevents callers from selecting another member-owning branch.
    assertBranch(staff, dto.branchId);
    const branch = await this.prisma.branch.findUnique({ where: { id: dto.branchId }, select: { id: true } });
    if (!branch) throw new NotFoundException('Branch not found');

    const ranges = [
      ['startDateFrom', 'startDateTo', dto.startDateFrom, dto.startDateTo],
      ['endDateFrom', 'endDateTo', dto.endDateFrom, dto.endDateTo],
    ] as const;
    for (const [fromName, toName, from, to] of ranges) {
      if (from && !isDateString(from)) throw new BadRequestException(`${fromName} must be a valid YYYY-MM-DD date`);
      if (to && !isDateString(to)) throw new BadRequestException(`${toName} must be a valid YYYY-MM-DD date`);
      if (from && to && from > to) throw new BadRequestException(`${fromName} must not be after ${toName}`);
    }

    const { page, pageSize, skip, take } = pageWindow(dto);
    const q = dto.q?.trim();
    const phoneQuery = q?.replace(/[\s\-()]/g, '');
    const where: Prisma.SubscriptionWhereInput = {
      member: { homeBranchId: dto.branchId },
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.planId ? { planId: dto.planId } : {}),
      ...(dto.startDateFrom || dto.startDateTo
        ? { startDate: { ...(dto.startDateFrom ? { gte: toDbDate(dto.startDateFrom) } : {}), ...(dto.startDateTo ? { lte: toDbDate(dto.startDateTo) } : {}) } }
        : {}),
      ...(dto.endDateFrom || dto.endDateTo
        ? { endDate: { ...(dto.endDateFrom ? { gte: toDbDate(dto.endDateFrom) } : {}), ...(dto.endDateTo ? { lte: toDbDate(dto.endDateTo) } : {}) } }
        : {}),
      ...(q
        ? { member: { homeBranchId: dto.branchId, OR: [
            { fullName: { contains: q, mode: 'insensitive' } },
            ...(phoneQuery ? [{ phone: { contains: phoneQuery } }] : []),
            ...(/^\d{1,9}$/.test(q) ? [{ memberNo: Number(q) }] : []),
          ] } }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.subscription.count({ where }),
      this.prisma.subscription.findMany({
        where,
        select: {
          id: true, soldAtBranchId: true, startDate: true, endDate: true, status: true,
          price: true, currency: true, remainingSessions: true, frozenDaysUsed: true,
          maxFreezeDays: true, createdAt: true,
          member: { select: {
            id: true, memberNo: true, fullName: true, homeBranchId: true,
            homeBranch: { select: { timezone: true } },
          } },
          plan: { select: { id: true, name: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take,
      }),
    ]);

    const items = rows.map((sub) => {
      const financialBranches = subscriptionFinancialBranchIds(staff, sub.member.homeBranchId, sub.soldAtBranchId);
      const canReadFinancials = financialBranches === undefined || financialBranches.length > 0;
      return {
        id: sub.id,
        member: { id: sub.member.id, memberNo: sub.member.memberNo, fullName: sub.member.fullName },
        plan: sub.plan,
        soldAtBranchId: sub.soldAtBranchId,
        startDate: fromDbDate(sub.startDate),
        endDate: fromDbDate(sub.endDate),
        status: sub.status,
        state: subscriptionState(sub, todayIn(sub.member.homeBranch.timezone)),
        ...(canReadFinancials ? { price: fmt(sub.price), currency: sub.currency } : {}),
        remainingSessions: sub.remainingSessions,
        frozenDaysUsed: sub.frozenDaysUsed,
        maxFreezeDays: sub.maxFreezeDays,
        createdAt: sub.createdAt.toISOString(),
      };
    });
    return pageResult(items, total, page, pageSize);
  }

  async get(staff: StaffContext, id: string): Promise<SubscriptionResponse> {
    const { sub, tz } = await this.load(staff, id);
    const view = this.view(sub, todayIn(tz));
    return subscriptionFinancialBranchIds(staff, sub.member.homeBranchId, sub.soldAtBranchId) === null ? operationalSubscriptionView(view) : view;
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
      await this.outbox.append(tx, {
        eventType: 'membership.subscription.frozen', aggregateType: 'subscription', aggregateId: id,
        branchId: current.soldAtBranchId,
        payload: { subscriptionId: id, memberId: current.memberId, branchId: current.soldAtBranchId, startDate: fromDbDate(current.startDate), endDate: fromDbDate(current.endDate) },
      });
      return tx.subscription.findUniqueOrThrow({ where: { id } });
    });
    const view = this.view(updated, todayIn(tz));
    return subscriptionFinancialBranchIds(staff, sub.member.homeBranchId, updated.soldAtBranchId) === null ? operationalSubscriptionView(view) : view;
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
      await this.outbox.append(tx, {
        eventType: 'membership.subscription.unfrozen', aggregateType: 'subscription', aggregateId: id,
        branchId: current.soldAtBranchId,
        payload: { subscriptionId: id, memberId: current.memberId, branchId: current.soldAtBranchId, effectiveEndDate: proposedEndDate, creditedDays: credited },
      });
      return tx.subscription.findUniqueOrThrow({ where: { id } });
    });
    const view = this.view(updated, todayIn(tz));
    return subscriptionFinancialBranchIds(staff, sub.member.homeBranchId, updated.soldAtBranchId) === null ? operationalSubscriptionView(view) : view;
  }

  // Cancelling reverses the sale charge. Money already paid stays as member credit
  // and is returned through a refund, so cash and the ledger stay traceable.
  async cancel(staff: StaffContext, id: string, reason: string): Promise<SubscriptionCancelResponse> {
    const { sub, tz } = await this.load(staff, id);
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockMember(tx, sub.memberId);
      const current = await tx.subscription.findUnique({ where: { id } });
      if (!current || current.status === 'CANCELLED') throw new ConflictException('Subscription is already cancelled');
      const cancelledAt = new Date();
      const changed = await tx.subscription.updateMany({
        where: { id, status: { not: 'CANCELLED' } },
        data: { status: 'CANCELLED', cancelledAt },
      });
      if (changed.count !== 1) throw new ConflictException('Subscription changed meanwhile');
      const creditNote = await this.invoices.creditSubscription(tx, { subscriptionId: id, reason, createdById: staff.userId });
      if (!creditNote) {
        const sale = await tx.journalEntry.findFirst({ where: { sourceType: 'SUBSCRIPTION_SALE', sourceId: id, reversedBy: { is: null } } });
        if (sale) await this.ledger.reverse(tx, sale.id, 'SUBSCRIPTION_CANCEL', staff.userId, `cancel: ${reason}`);
      }
      await this.audit.record({ action: 'SUBSCRIPTION_CANCELLED', entity: 'subscription', entityId: id, branchId: current.soldAtBranchId, data: { reason } }, tx);
      await this.outbox.append(tx, {
        eventType: 'membership.subscription.cancelled', aggregateType: 'subscription', aggregateId: id,
        branchId: current.soldAtBranchId,
        payload: { subscriptionId: id, memberId: current.memberId, branchId: current.soldAtBranchId, cancelledAt: cancelledAt.toISOString() },
      });
      return tx.subscription.findUniqueOrThrow({ where: { id } });
    });
    const view = this.view(updated, todayIn(tz));
    const financialBranchIds = subscriptionFinancialBranchIds(staff, sub.member.homeBranchId, updated.soldAtBranchId);
    if (financialBranchIds === null) return operationalSubscriptionView(view);
    return { ...view, balance: fmt(await this.ledger.memberBalance(sub.memberId, sub.currency, this.prisma, financialBranchIds)), balanceCurrency: sub.currency };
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
