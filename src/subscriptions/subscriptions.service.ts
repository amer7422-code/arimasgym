import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Subscription } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { assertBranch, canAccessBranch, hasPermission, scopeForPermissions, type StaffContext } from '../auth/staff-scope';
import { addDays, daysBetween, fromDbDate, isDateString, localMidnightUtc, todayIn, toDbDate } from '../common/dates';
import { fmt, toMoney } from '../common/money';
import { ACCOUNTS, LedgerService } from '../finance/ledger.service';
import { InvoicesService } from '../finance/invoices.service';
import { PrismaService } from '../prisma/prisma.service';
import { validateWeek, type OpeningInterval } from '../org/branch-schedule';
import { pageResult, pageWindow } from '../common/pagination';
import { subscriptionState } from './state';
import { discountFloor, fmtPercent, staffAtBranch, trainerAtBranch } from './sale-rules';
import { checkEligibility, enforceEligibility, loadRuleSettings } from '../enrollment/eligibility';
import { activeRate, awardInvitePoints, awardSalePoints, expireMemberPoints, lockMemberPoints, pointsValue, readPointsSettings, returnDiscountPoints, reverseSalePoints, spendPoints } from '../members/points';
import { grantReferralReward } from '../members/referrals';
import { stopRuns } from '../follow-up/follow-up-runs';
import { takeCoupon } from '../offers/coupon.store';
import { copyServiceBalances } from '../services/balances';
import { assignPackageTemplates } from '../fitness/package-templates';
import { assessCancel, readCancelSettings } from './cancel-rules';
import { daysSinceLastEnd, isRenewalSale, isReturningMember, pastSubscriptions, readRenewSettings, returningPriceFor } from './renew-rules';
import { readPlanPolicy, sameTypeWhere } from './plan-policy';
import { readFinancialReasons, reasonFor } from './financial-reasons';
import { readStartSettings, startDateProblem, startsOnFirstVisitByDefault, WAITING_FOR_FIRST_VISIT, waitingWindow } from './start-rules';
import {
  dueNowRemaining, instalmentStates, minFirstPayment, openInstalments, paidOnSubscription, readInstalmentSettings, rescheduleProblem,
  scheduleProblem, storedInstalments, type ScheduleRow,
} from './instalment-rules';
import type { CancelQuoteResponse, CancelRefundSuggestion, ExpiringSubscriptionsResponse, FreezeRulesResponse, InstalmentScheduleResponse, InstalmentsSummaryResponse, PlanResponse, RenewalsSummaryResponse, SaleQuoteResponse, SubscriptionCancelResponse, SubscriptionRegisterResponse, SubscriptionResponse, SubscriptionSaleResponse } from './subscriptions.response';
import { visitDaysProblem, type VisitDaysPeriod } from '../entitlements/visit-days';
import type { CancelDto, CreatePlanDto, EditSubscriptionDto, ExpiringSubscriptionsQueryDto, FreezeDto, RescheduleInstalmentsDto, SaleQuoteQueryDto, SellSubscriptionDto, SubscriptionRegisterQueryDto, UpdatePlanDto, UpdateSellerDto } from './subscriptions.dto';

// SRV-01: the services a package includes are shown with it.
const PLAN_INCLUDE = {
  allowedBranches: true, branchPrices: true, type: true,
  serviceInclusions: { include: { service: { select: { name: true } } } },
} as const;
// MEM-ADD-003: the expiring list reads at most this many subscriptions of one branch per request.
const EXPIRING_SCAN_LIMIT = 2000;
type PlanWithBranches = Prisma.PlanGetPayload<{ include: typeof PLAN_INCLUDE }>;

// SUB-CHANGE-01: what a package change passes to the sale of the new subscription.
export interface ChangeSale {
  fromSubscriptionId: string;
  credit: Prisma.Decimal;
  // KEEP_END: the list price for the days to the current end date, and that end date.
  listPrice?: Prisma.Decimal;
  endDate?: string;
  changeCount: number;
}

// F-53: the list price at a branch: its own row, else the plan price when the currencies match.
export function listPriceAt(plan: Pick<PlanWithBranches, 'branchId' | 'branchPrices' | 'price' | 'currency'>, branch: { id: string; currency: string }): { price: Prisma.Decimal; currency: string } | null {
  if (plan.branchId && plan.branchId !== branch.id) return null;
  const own = plan.branchPrices.find((b) => b.branchId === branch.id);
  if (own) return { price: own.price, currency: own.currency };
  return plan.currency === branch.currency ? { price: plan.price, currency: plan.currency } : null;
}

function planView(p: PlanWithBranches, branch?: { id: string; currency: string }): PlanResponse {
  const at = branch ? listPriceAt(p, branch) : null;
  return {
    id: p.id,
    branchId: p.branchId,
    typeId: p.typeId,
    typeName: p.type?.name ?? null,
    archivedAt: p.archivedAt?.toISOString() ?? null,
    showInApp: p.showInApp,
    name: p.name,
    durationDays: p.durationDays,
    sessions: p.sessions,
    price: fmt(p.price),
    currency: p.currency,
    access: p.access,
    allowedBranchIds: p.allowedBranches.map((b) => b.branchId),
    maxFreezeDays: p.maxFreezeDays,
    trainerSessions: p.trainerSessions,
    trainerSessionDeductionMode: p.trainerSessionDeductionMode,
    attendanceDays: p.attendanceDays,
    attendanceDaysEnabled: p.attendanceDaysEnabled,
    attendanceDaysEnforced: p.attendanceDaysEnforced,
    attendanceTimesEnabled: p.attendanceTimesEnabled,
    attendanceTimesEnforced: p.attendanceTimesEnforced,
    accessWindows: p.accessWindows,
    visitDaysLimit: p.visitDaysLimit,
    visitDaysPeriod: p.visitDaysPeriod as PlanResponse['visitDaysPeriod'],
    maxDiscountPercent: p.maxDiscountPercent === null ? null : fmtPercent(p.maxDiscountPercent),
    changeUpgradeDays: p.changeUpgradeDays,
    changeDowngradeDays: p.changeDowngradeDays,
    guardianRequired: p.guardianRequired,
    guestPasses: p.guestPasses,
    points: p.points,
    returningPrice: p.returningPrice === null ? null : fmt(p.returningPrice),
    firstVisitPolicy: p.firstVisitPolicy as PlanResponse['firstVisitPolicy'],
    instalmentMinFirstType: p.instalmentMinFirstType as PlanResponse['instalmentMinFirstType'],
    instalmentMinFirstValue: p.instalmentMinFirstValue === null ? null : fmt(p.instalmentMinFirstValue),
    isActive: p.isActive,
    branchPrices: p.branchPrices.map((b) => ({ branchId: b.branchId, price: fmt(b.price), currency: b.currency })).sort((a, b) => a.branchId.localeCompare(b.branchId)),
    priceAtBranch: branch && at ? { branchId: branch.id, price: fmt(at.price), currency: at.currency } : null,
    includedServices: p.serviceInclusions
      .map((i) => ({ serviceId: i.serviceId, name: i.service.name, quantity: i.quantity }))
      .sort((a, b) => a.name.localeCompare(b.name)),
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
    return plans.map((plan) => planView(plan, branch ?? undefined));
  }

  // Who may change a plan (owner decision 2026-12-14). The guard has already checked plan.manage and
  // narrowed the branch scope to the branches where the caller holds it.
  // - An OWNER manages organization-wide plans and every branch's plans.
  // - Anyone else manages only plans owned by a branch in their scope, sold to that branch's own members
  //   (HOME_BRANCH access): organization-wide plans, multi-branch access and branch prices are OWNER-only.
  private assertCanManagePlan(staff: StaffContext, planBranchId: string | null): void {
    if (staff.roles.includes('OWNER')) return;
    if (planBranchId === null) throw new ForbiddenException('Only an owner can manage organization-wide plans');
    assertBranch(staff, planBranchId);
  }

  private validateAttendancePolicy(input: {
    attendanceDays?: number[]; attendanceDaysEnabled?: boolean; attendanceDaysEnforced?: boolean;
    attendanceTimesEnabled?: boolean; attendanceTimesEnforced?: boolean; accessWindows?: unknown;
  }): void {
    const days = input.attendanceDays ?? [];
    if (new Set(days).size !== days.length) throw new BadRequestException('Attendance days must be unique');
    if (input.attendanceDaysEnforced && (!input.attendanceDaysEnabled || days.length === 0)) throw new BadRequestException('Choose attendance days before enforcing the schedule');
    const rawWindows = Array.isArray(input.accessWindows) ? input.accessWindows : [];
    if (input.attendanceTimesEnforced && (!input.attendanceTimesEnabled || rawWindows.length === 0)) throw new BadRequestException('Add time windows before enforcing the schedule');
    for (const value of rawWindows) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Invalid attendance time window');
      const w = value as Record<string, unknown>;
      if (!Number.isInteger(w.weekday) || Number(w.weekday) < 0 || Number(w.weekday) > 6 || !Number.isInteger(w.openMinute) || Number(w.openMinute) < 0 || Number(w.openMinute) > 1439 || !Number.isInteger(w.closeMinute) || Number(w.closeMinute) < 1 || Number(w.closeMinute) > 1440) {
        throw new BadRequestException('Invalid attendance time window');
      }
    }
    if (rawWindows.length > 0) {
      const problem = validateWeek(rawWindows as OpeningInterval[]);
      if (problem) throw new BadRequestException(problem);
    }
  }

  async createPlan(staff: StaffContext, dto: CreatePlanDto): Promise<PlanResponse> {
    this.assertCanManagePlan(staff, dto.branchId ?? null);
    this.validateAttendancePolicy(dto);
    assertVisitDays(dto.visitDaysLimit ?? null, dto.visitDaysPeriod ?? null, dto.durationDays);
    assertReturningPrice(toMoney(dto.price), dto.returningPrice ? toMoney(dto.returningPrice) : null);
    assertPlanMinFirst(dto.instalmentMinFirstType ?? null, dto.instalmentMinFirstValue ?? null);
    if (!staff.roles.includes('OWNER') && dto.access !== 'HOME_BRANCH') {
      throw new ForbiddenException('Only an owner can create plans that give access to other branches');
    }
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
        if (dto.typeId) {
          const type = await tx.planType.findUnique({ where: { id: dto.typeId }, select: { isActive: true } });
          if (!type || !type.isActive) throw new BadRequestException('Choose an active package type');
        }
        const plan = await tx.plan.create({
          data: {
            branchId: dto.branchId ?? null,
            typeId: dto.typeId ?? null,
            showInApp: dto.showInApp ?? false,
            name: dto.name.trim(),
            durationDays: dto.durationDays,
            sessions: dto.sessions ?? null,
            trainerSessions: dto.trainerSessions ?? null,
            trainerSessionDeductionMode: dto.trainerSessionDeductionMode ?? 'ON_TRAINING_COMPLETION',
            attendanceDays: dto.attendanceDays ?? [],
            attendanceDaysEnabled: dto.attendanceDaysEnabled ?? false,
            attendanceDaysEnforced: dto.attendanceDaysEnforced ?? false,
            attendanceTimesEnabled: dto.attendanceTimesEnabled ?? false,
            attendanceTimesEnforced: dto.attendanceTimesEnforced ?? false,
            ...(dto.accessWindows ? { accessWindows: dto.accessWindows as Prisma.InputJsonValue } : {}),
            visitDaysLimit: dto.visitDaysLimit ?? null,
            visitDaysPeriod: dto.visitDaysPeriod ?? null,
            price: toMoney(dto.price),
            currency: dto.currency ?? 'SDG',
            access: dto.access,
            // SUB-FREEZE-01: a package created without a freeze limit starts with the one in the settings.
            maxFreezeDays: dto.maxFreezeDays ?? (await this.freezeRuleRow(tx)).freezeDefaultMaxDays,
            maxDiscountPercent: dto.maxDiscountPercent === undefined || dto.maxDiscountPercent === null ? null : new Prisma.Decimal(dto.maxDiscountPercent),
            guardianRequired: dto.guardianRequired ?? false,
            guestPasses: dto.guestPasses ?? 0,
            points: dto.points ?? 0,
            returningPrice: dto.returningPrice ? toMoney(dto.returningPrice) : null,
            firstVisitPolicy: dto.firstVisitPolicy ?? 'INHERIT',
            instalmentMinFirstType: dto.instalmentMinFirstType ?? null,
            instalmentMinFirstValue: dto.instalmentMinFirstValue ? toMoney(dto.instalmentMinFirstValue) : null,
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

  async updatePlan(staff: StaffContext, id: string, dto: UpdatePlanDto): Promise<PlanResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockPlan(tx, id);
      const before = await tx.plan.findUnique({ where: { id }, include: PLAN_INCLUDE });
      if (!before) throw new NotFoundException();
      // A plan's owning branch never changes, so checking it here covers the update below.
      this.assertCanManagePlan(staff, before.branchId);
      if (before.archivedAt) throw new ConflictException('Restore the archived package before editing it');
      this.validateAttendancePolicy({ attendanceDays: dto.attendanceDays ?? before.attendanceDays, attendanceDaysEnabled: dto.attendanceDaysEnabled ?? before.attendanceDaysEnabled, attendanceDaysEnforced: dto.attendanceDaysEnforced ?? before.attendanceDaysEnforced, attendanceTimesEnabled: dto.attendanceTimesEnabled ?? before.attendanceTimesEnabled, attendanceTimesEnforced: dto.attendanceTimesEnforced ?? before.attendanceTimesEnforced, accessWindows: dto.accessWindows ?? before.accessWindows });
      if (dto.visitDaysLimit !== undefined || dto.visitDaysPeriod !== undefined) {
        assertVisitDays(
          dto.visitDaysLimit === undefined ? before.visitDaysLimit : dto.visitDaysLimit,
          dto.visitDaysPeriod === undefined ? (before.visitDaysPeriod as VisitDaysPeriod | null) : dto.visitDaysPeriod,
          before.durationDays,
        );
      }
      assertReturningPrice(
        dto.price ? toMoney(dto.price) : before.price,
        dto.returningPrice === undefined ? before.returningPrice : dto.returningPrice === null ? null : toMoney(dto.returningPrice),
      );
      const minFirstType = dto.instalmentMinFirstType === undefined ? before.instalmentMinFirstType : dto.instalmentMinFirstType;
      const minFirstValue = dto.instalmentMinFirstValue === undefined ? (before.instalmentMinFirstValue === null ? null : fmt(before.instalmentMinFirstValue)) : dto.instalmentMinFirstValue;
      assertPlanMinFirst(minFirstType, minFirstValue);
      if (dto.typeId) {
        const type = await tx.planType.findUnique({ where: { id: dto.typeId }, select: { isActive: true } });
        if (!type || !type.isActive) throw new BadRequestException('Choose an active package type');
      }
      const after = await tx.plan.update({
        where: { id },
        data: {
          name: dto.name, price: dto.price ? toMoney(dto.price) : undefined, isActive: dto.isActive, typeId: dto.typeId, showInApp: dto.showInApp, maxFreezeDays: dto.maxFreezeDays,
          maxDiscountPercent: dto.maxDiscountPercent === undefined ? undefined : dto.maxDiscountPercent === null ? null : new Prisma.Decimal(dto.maxDiscountPercent),
          guardianRequired: dto.guardianRequired,
          guestPasses: dto.guestPasses,
          points: dto.points,
          returningPrice: dto.returningPrice === undefined ? undefined : dto.returningPrice === null ? null : toMoney(dto.returningPrice),
          firstVisitPolicy: dto.firstVisitPolicy,
          instalmentMinFirstType: dto.instalmentMinFirstType,
          instalmentMinFirstValue: dto.instalmentMinFirstValue === undefined ? undefined : dto.instalmentMinFirstValue === null ? null : toMoney(dto.instalmentMinFirstValue),
          trainerSessions: dto.trainerSessions,
          trainerSessionDeductionMode: dto.trainerSessionDeductionMode,
          attendanceDays: dto.attendanceDays,
          attendanceDaysEnabled: dto.attendanceDaysEnabled,
          attendanceDaysEnforced: dto.attendanceDaysEnforced,
          attendanceTimesEnabled: dto.attendanceTimesEnabled,
          attendanceTimesEnforced: dto.attendanceTimesEnforced,
          ...(dto.accessWindows !== undefined ? { accessWindows: dto.accessWindows as Prisma.InputJsonValue } : {}),
          visitDaysLimit: dto.visitDaysLimit,
          visitDaysPeriod: dto.visitDaysPeriod,
        },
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
      const changedFieldNames = (['name', 'price', 'isActive', 'typeId', 'showInApp', 'maxFreezeDays', 'maxDiscountPercent', 'trainerSessions', 'trainerSessionDeductionMode', 'attendanceDays', 'attendanceDaysEnabled', 'attendanceDaysEnforced', 'attendanceTimesEnabled', 'attendanceTimesEnforced', 'accessWindows', 'visitDaysLimit', 'visitDaysPeriod', 'guardianRequired', 'guestPasses', 'points', 'returningPrice', 'firstVisitPolicy', 'instalmentMinFirstType', 'instalmentMinFirstValue'] as const)
        .filter((field) => JSON.stringify(beforeView[field]) !== JSON.stringify(afterView[field]));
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

  // Serialize plan lifecycle transitions with edits. Under READ COMMITTED, the
  // following read sees the committed row state after a competing lock holder exits.
  private async lockPlan(tx: Prisma.TransactionClient, planId: string): Promise<void> {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "plans" WHERE "id" = CAST(${planId} AS uuid) FOR UPDATE`);
  }

  private assertOwner(staff: StaffContext): void {
    if (!staff.roles.includes('OWNER')) throw new ForbiddenException('Only the owner can manage package types and archive packages');
  }

  async listPlanTypes(staff: StaffContext) {
    if (!hasPermission(staff, 'plan.manage')) throw new ForbiddenException('Missing plan.manage permission');
    return this.prisma.planType.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  }

  async createPlanType(staff: StaffContext, dto: { name: string; sortOrder?: number }) {
    this.assertOwner(staff);
    if (dto.name.trim().length < 2) throw new BadRequestException('Package type name must contain at least 2 characters');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const type = await tx.planType.create({ data: { name: dto.name.trim(), sortOrder: dto.sortOrder ?? 0 } });
        await this.audit.record({ action: 'PLAN_TYPE_CREATED', entity: 'plan_type', entityId: type.id, actorUserId: staff.userId, actorRoles: staff.roles, data: type as unknown as Prisma.InputJsonObject }, tx);
        return type;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('A package type with this name already exists');
      throw error;
    }
  }

  async updatePlanType(staff: StaffContext, id: string, dto: { name?: string; sortOrder?: number; isActive?: boolean }) {
    this.assertOwner(staff);
    if (dto.name !== undefined && dto.name.trim().length < 2) throw new BadRequestException('Package type name must contain at least 2 characters');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const before = await tx.planType.findUnique({ where: { id } });
        if (!before) throw new NotFoundException('Package type not found');
        const after = await tx.planType.update({ where: { id }, data: { name: dto.name?.trim(), sortOrder: dto.sortOrder, isActive: dto.isActive } });
        await this.audit.record({ action: 'PLAN_TYPE_UPDATED', entity: 'plan_type', entityId: id, actorUserId: staff.userId, actorRoles: staff.roles, data: { before: before as unknown as Prisma.InputJsonObject, after: after as unknown as Prisma.InputJsonObject } }, tx);
        return after;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('A package type with this name already exists');
      throw error;
    }
  }

  async archivePlan(staff: StaffContext, id: string): Promise<PlanResponse> {
    this.assertOwner(staff);
    return this.prisma.$transaction(async (tx) => {
      await this.lockPlan(tx, id);
      const before = await tx.plan.findUnique({ where: { id }, include: PLAN_INCLUDE });
      if (!before) throw new NotFoundException('Package not found');
      if (before.archivedAt) throw new ConflictException('Package is already archived');
      const after = await tx.plan.update({
        where: { id },
        data: { isActive: false, archivedAt: new Date(), archivedById: staff.userId, archivedWasActive: before.isActive },
        include: PLAN_INCLUDE,
      });
      await this.audit.record({ action: 'PLAN_ARCHIVED', entity: 'plan', entityId: id, branchId: after.branchId, actorUserId: staff.userId, data: { before: planView(before) as unknown as Prisma.InputJsonObject, after: planView(after) as unknown as Prisma.InputJsonObject } }, tx);
      await this.outbox.append(tx, { eventType: 'membership.plan.archived', aggregateType: 'plan', aggregateId: id, branchId: after.branchId, payload: { planId: id, archivedAt: after.archivedAt?.toISOString() ?? null } });
      return planView(after);
    });
  }

  async unarchivePlan(staff: StaffContext, id: string): Promise<PlanResponse> {
    this.assertOwner(staff);
    return this.prisma.$transaction(async (tx) => {
      await this.lockPlan(tx, id);
      const before = await tx.plan.findUnique({ where: { id }, include: PLAN_INCLUDE });
      if (!before) throw new NotFoundException('Package not found');
      if (!before.archivedAt) throw new ConflictException('Package is not archived');
      const after = await tx.plan.update({
        where: { id },
        data: { isActive: before.archivedWasActive ?? true, archivedAt: null, archivedById: null, archivedWasActive: null },
        include: PLAN_INCLUDE,
      });
      await this.audit.record({ action: 'PLAN_UNARCHIVED', entity: 'plan', entityId: id, branchId: after.branchId, actorUserId: staff.userId, data: { before: planView(before) as unknown as Prisma.InputJsonObject, after: planView(after) as unknown as Prisma.InputJsonObject } }, tx);
      await this.outbox.append(tx, { eventType: 'membership.plan.unarchived', aggregateType: 'plan', aggregateId: id, branchId: after.branchId, payload: { planId: id } });
      return planView(after);
    });
  }

  async planStats(
    staff: StaffContext,
    branchId: string,
    options: { period?: 'all' | 'today' | '7d' | '30d' | '90d' | 'custom'; dataScope?: 'currentBranch' | 'accessibleBranches'; periodFrom?: string; periodTo?: string } = {},
  ) {
    if (!hasPermission(staff, 'plan.manage', branchId)) throw new ForbiddenException('Missing plan.manage permission');
    assertBranch(staff, branchId);
    const selectedBranch = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true, timezone: true } });
    if (!selectedBranch) throw new NotFoundException('Branch not found');

    const period = options.period ?? 'all';
    const dataScope = options.dataScope ?? 'currentBranch';
    if (!['all', 'today', '7d', '30d', '90d', 'custom'].includes(period)) throw new BadRequestException('Invalid statistics period');
    if (!['currentBranch', 'accessibleBranches'].includes(dataScope)) throw new BadRequestException('Invalid statistics data scope');
    if (period === 'custom' && (!options.periodFrom || !options.periodTo)) throw new BadRequestException('Custom period needs periodFrom and periodTo');
    if (options.periodFrom && !isDateString(options.periodFrom)) throw new BadRequestException('periodFrom must be a valid YYYY-MM-DD date');
    if (options.periodTo && !isDateString(options.periodTo)) throw new BadRequestException('periodTo must be a valid YYYY-MM-DD date');
    if (period === 'custom' && options.periodFrom! > options.periodTo!) throw new BadRequestException('periodFrom must not be after periodTo');

    const branches = dataScope === 'accessibleBranches'
      ? await this.prisma.branch.findMany({
          where: staff.branchScope.kind === 'all' ? {} : { id: { in: staff.branchScope.branchIds } },
          select: { id: true, timezone: true },
          orderBy: { id: 'asc' },
        })
      : [selectedBranch];
    const branchIds = branches.map((branch) => branch.id);
    const plans = await this.prisma.plan.findMany({
      where: { OR: [{ branchId: null }, { branchId: { in: branchIds } }] },
      include: { type: { select: { name: true } } },
      orderBy: [{ name: 'asc' }],
    });

    const metrics = new Map(plans.map((plan) => [plan.id, {
      sold: 0n, active: 0n, activeMembers: 0n, remainingSessions: 0n, hasUnlimitedSessions: false,
    }]));
    if (plans.length > 0) {
      const planIds = plans.map((plan) => Prisma.sql`CAST(${plan.id} AS uuid)`);
      for (const branch of branches) {
        const today = todayIn(branch.timezone);
        const from = period === 'today' ? today
          : period === '7d' ? addDays(today, -6)
          : period === '30d' ? addDays(today, -29)
          : period === '90d' ? addDays(today, -89)
          : period === 'custom' ? options.periodFrom!
          : null;
        const to = period === 'custom' ? options.periodTo! : today;
        const periodClause = from
          ? Prisma.sql`AND "created_at" >= ${localMidnightUtc(from, branch.timezone)} AND "created_at" < ${localMidnightUtc(addDays(to, 1), branch.timezone)}`
          : Prisma.empty;
        const rows = await this.prisma.$queryRaw<Array<{
          plan_id: string; sold: bigint; active: bigint; active_members: bigint; remaining_sessions: bigint | null;
        }>>(Prisma.sql`
          SELECT
            "plan_id"::text AS plan_id,
            COUNT(*) AS sold,
            COUNT(*) FILTER (WHERE "status" = 'ACTIVE' AND "start_date" <= CAST(${toDbDate(today)} AS date) AND "end_date" >= CAST(${toDbDate(today)} AS date)) AS active,
            COUNT(DISTINCT "member_id") FILTER (WHERE "status" = 'ACTIVE' AND "start_date" <= CAST(${toDbDate(today)} AS date) AND "end_date" >= CAST(${toDbDate(today)} AS date)) AS active_members,
            CASE WHEN COUNT(*) FILTER (WHERE "status" = 'ACTIVE' AND "start_date" <= CAST(${toDbDate(today)} AS date) AND "end_date" >= CAST(${toDbDate(today)} AS date) AND "remaining_sessions" IS NULL) > 0
              THEN NULL
              ELSE COALESCE(SUM("remaining_sessions") FILTER (WHERE "status" = 'ACTIVE' AND "start_date" <= CAST(${toDbDate(today)} AS date) AND "end_date" >= CAST(${toDbDate(today)} AS date)), 0)
            END AS remaining_sessions
          FROM "subscriptions"
          WHERE "plan_id" IN (${Prisma.join(planIds)})
            AND "sold_at_branch_id" = CAST(${branch.id} AS uuid)
            ${periodClause}
          GROUP BY "plan_id"
        `);
        for (const row of rows) {
          const aggregate = metrics.get(row.plan_id);
          if (!aggregate) continue;
          aggregate.sold += row.sold;
          aggregate.active += row.active;
          aggregate.activeMembers += row.active_members;
          if (row.remaining_sessions === null) aggregate.hasUnlimitedSessions = true;
          else aggregate.remainingSessions += row.remaining_sessions;
        }
      }
    }

    const capacityPlanIds = plans
      .filter((plan) => plan.maxSales !== null && (plan.branchId !== null || staff.branchScope.kind === 'all'))
      .map((plan) => plan.id);
    const capacityCounts = capacityPlanIds.length > 0
      ? await this.prisma.subscription.groupBy({
          by: ['planId'],
          where: {
            planId: { in: capacityPlanIds },
            status: { not: 'CANCELLED' },
            ...(staff.branchScope.kind === 'all' ? {} : { soldAtBranchId: { in: branchIds } }),
          },
          _count: { _all: true },
        })
      : [];
    const capacityByPlan = new Map(capacityCounts.map((row) => [row.planId, row._count._all]));

    const items = plans.map((plan) => {
      const aggregate = metrics.get(plan.id)!;
      const seatsLeftAvailable = plan.maxSales === null || plan.branchId !== null || staff.branchScope.kind === 'all';
      const totalNonCancelled = capacityByPlan.get(plan.id);
      return {
        planId: plan.id, name: plan.name, typeName: plan.type?.name ?? null,
        sold: Number(aggregate.sold), active: Number(aggregate.active), activeMembers: Number(aggregate.activeMembers),
        remainingSessions: aggregate.hasUnlimitedSessions ? null : Number(aggregate.remainingSessions),
        seatsLeft: plan.maxSales === null || totalNonCancelled === undefined ? null : Math.max(0, plan.maxSales - totalNonCancelled),
        seatsLeftAvailable,
      };
    });
    return {
      branchId,
      branchIds,
      period,
      dataScope,
      totalPlans: plans.length,
      activePlanCount: plans.filter((plan) => plan.isActive && !plan.archivedAt).length,
      inactivePlanCount: plans.filter((plan) => !plan.isActive && !plan.archivedAt).length,
      archivedCount: plans.filter((plan) => plan.archivedAt !== null).length,
      inAppCount: plans.filter((plan) => plan.showInApp && plan.isActive && !plan.archivedAt).length,
      items,
    };
  }

  // F-53: set or change the list price of an organization-wide plan at one branch, in that branch's currency.
  async setBranchPrice(staff: StaffContext, planId: string, branchId: string, price: string): Promise<PlanResponse> {
    // Branch prices belong to organization-wide plans, which only an OWNER manages.
    this.assertCanManagePlan(staff, null);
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
    this.assertCanManagePlan(staff, null);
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
  // MEM-ADD-001: `db` lets the add-member flow sell inside its own transaction; `extra` carries what that flow
  // records about the sale and the requirement override it already checked.
  async sell(
    staff: StaffContext,
    dto: SellSubscriptionDto,
    db?: Prisma.TransactionClient,
    extra: { overrideReason?: string; rulesChecked?: boolean; change?: ChangeSale } = {},
  ): Promise<SubscriptionSaleResponse> {
    assertBranch(staff, dto.branchId);
    const run = async (tx: Prisma.TransactionClient): Promise<SubscriptionSaleResponse> => {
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
      // SUB-CHANGE-01: a package change may sell at a list price for fewer days, lowered by the credit it carries.
      const change = extra.change;
      const listPrice = change?.listPrice ?? list.price;
      const currency = list.currency;
      const credit = change?.credit ?? new Prisma.Decimal(0);
      // SUB-RENEW-01: a renewal of the same package type, and a returning customer's price. A package change is neither.
      const renew = change ? null : await readRenewSettings(tx);
      const past = renew && (renew.autoTag || renew.returningDays > 0) ? await pastSubscriptions(tx, member.id) : [];
      const isRenewal = renew ? isRenewalSale(renew, plan, past) : false;
      const isReturning = renew ? isReturningMember(renew, past, todayIn(branch.timezone)) : false;
      const returningPrice = isReturning ? returningPriceFor(plan, list) : null;
      // What staff may sell at without discount.apply: the returning price for a returning customer, else the list price.
      const basePrice = returningPrice ?? listPrice;

      // SUB-POINTS-01: the price staff quote, before any points come off it.
      const quoted = dto.price ? toMoney(dto.price) : Prisma.Decimal.max(0, basePrice.minus(credit));
      if (quoted.greaterThan(listPrice)) throw new BadRequestException('price cannot exceed the plan price');
      // The credit of a change is not a discount; only what staff take off beyond it is.
      const charged = Prisma.Decimal.min(listPrice, quoted.plus(credit));
      if (charged.lessThan(basePrice) && !hasPermission(staff, 'discount.apply', dto.branchId)) throw new ForbiddenException('Discounts need discount.apply');
      // MEM-ADD-001: the plan's discount cap; discount.unlimited goes past it. For a returning customer it counts from the returning price.
      const discountAboveCap = plan.maxDiscountPercent !== null && charged.lessThan(discountFloor(basePrice, plan.maxDiscountPercent));
      if (discountAboveCap && !hasPermission(staff, 'discount.unlimited', dto.branchId)) {
        throw new ForbiddenException(`The discount is above this plan's limit of ${fmtPercent(plan.maxDiscountPercent!)}%`);
      }
      // SUB-REASONS-01: the discount reason, as the reasons section asks.
      const discounted = charged.lessThan(basePrice);
      const discountRule = discounted ? reasonFor((await readFinancialReasons(tx)).discountReasonMode, dto.discountReason) : { reason: null, problem: null };
      if (discountRule.problem) throw new BadRequestException('A reason is required for the discount');
      // SMALL-01: a coupon, off the price staff quote. It is not a staff discount either: the rules above count the
      // price before it, and discountAmount does not hold it.
      if (dto.couponCode && change) throw new BadRequestException('A package change cannot use a coupon');
      const coupon = dto.couponCode
        ? await takeCoupon(tx, {
          code: dto.couponCode, memberId: member.id, today: todayIn(branch.timezone), planId: plan.id, branchId: branch.id, currency, price: quoted, discounted,
        })
        : null;
      const afterCoupon = coupon ? quoted.minus(coupon.discount) : quoted;
      // SUB-POINTS-01: points off the price at the active rate of the sale's currency, with member.points.redeem.
      // They are not a staff discount: the discount rules above count the price before them.
      let pointsUsed = 0;
      let pointsDiscount = new Prisma.Decimal(0);
      if (dto.pointsUsed) {
        if (change) throw new BadRequestException('A package change cannot use points');
        if (!hasPermission(staff, 'member.points.redeem', member.homeBranchId)) throw new ForbiddenException('Using points needs member.points.redeem');
        const pointsSettings = await readPointsSettings(tx);
        if (!pointsSettings.enabled) throw new ConflictException('Rewards and points are turned off');
        const rate = await activeRate(tx, currency);
        if (!rate) throw new ConflictException(`No points rate for ${currency}`);
        pointsDiscount = pointsValue(dto.pointsUsed, rate);
        if (!pointsDiscount.greaterThan(0)) throw new BadRequestException('Too few points for any discount');
        if (pointsDiscount.greaterThan(afterCoupon)) throw new BadRequestException('The points are worth more than the price');
        await lockMemberPoints(tx, member.id);
        await expireMemberPoints(tx, member.id, member.homeBranchId, todayIn(branch.timezone));
        const fresh = await tx.member.findUnique({ where: { id: member.id }, select: { pointsBalance: true } });
        if ((fresh?.pointsBalance ?? 0) < dto.pointsUsed) throw new ConflictException('The member does not have that many points');
        pointsUsed = dto.pointsUsed;
      }
      const price = afterCoupon.minus(pointsDiscount);
      const sellerId = dto.sellerId ?? staff.userId;
      if (dto.sellerId && !(await staffAtBranch(tx, dto.sellerId, branch.id))) throw new BadRequestException('The seller is not active staff at this branch');
      if (dto.trainerId && !(await trainerAtBranch(tx, dto.trainerId, branch.id))) throw new BadRequestException('The trainer is not an active trainer at this branch');

      const today = todayIn(branch.timezone);
      let startDate = dto.startDate ?? today;
      if (!isDateString(startDate)) throw new BadRequestException('startDate is not a valid date');
      // SUB-PLANS-01: with the package policy's overlapByType, only subscriptions of this package's type count here.
      const planPolicy = await readPlanPolicy(tx);
      const sameType = sameTypeWhere(planPolicy, plan.typeId);
      const frozen = await tx.subscription.findFirst({
        where: { memberId: member.id, status: 'FROZEN', ...sameType },
        select: { id: true },
      });
      if (frozen) throw new ConflictException('Unfreeze or cancel the current subscription before selling another one');

      if (!dto.startDate) {
        // One POST /subscriptions operation handles both first sale and renewal.
        // An omitted start date schedules renewal for the day after the latest
        // non-cancelled current/future subscription ends.
        const latest = await tx.subscription.findFirst({
          where: { memberId: member.id, status: { not: 'CANCELLED' }, endDate: { gte: toDbDate(today) }, ...sameType },
          orderBy: { endDate: 'desc' },
        });
        if (latest) startDate = addDays(fromDbDate(latest.endDate), 1);
      }
      if (startDate < addDays(today, -31)) throw new BadRequestException('startDate is too far in the past');
      // SUB-START-01: the start limits of the settings (a package change keeps the dates it carries), and a start on
      // the member's first attendance. Staff with subscription.start.override sell past the limits.
      const startRules = await readStartSettings(tx);
      const startProblem = change ? null : startDateProblem(startRules, startDate, today, dto.startDate !== undefined);
      if (startProblem && !hasPermission(staff, 'subscription.start.override', dto.branchId)) throw new BadRequestException(startProblem);
      if (dto.startOnFirstVisit && (change || startDate < today)) throw new BadRequestException('Only a subscription that starts today or later can wait for the first attendance');
      // The chosen start stays the planned start until the first attendance; the seller's choice wins over the
      // package's policy, which follows the settings' default unless the package says otherwise.
      const waitForFirstVisit = !change && startDate >= today && (dto.startOnFirstVisit ?? startsOnFirstVisitByDefault(startRules, plan));
      const waiting = waitForFirstVisit ? waitingWindow(startDate, plan.durationDays, startRules.waitDays) : null;
      const endDate = waiting?.endDate ?? change?.endDate ?? addDays(startDate, plan.durationDays - 1);
      if (endDate < startDate) throw new BadRequestException('The subscription ends before it starts');
      const overlap = await tx.subscription.findFirst({
        where: {
          memberId: member.id,
          status: { not: 'CANCELLED' },
          startDate: { lte: toDbDate(endDate) },
          endDate: { gte: toDbDate(startDate) },
          ...sameType,
        },
        select: { id: true },
      });
      if (overlap) {
        throw new ConflictException(planPolicy.overlapByType
          ? 'Subscription dates overlap an existing subscription of the same package type'
          : 'Subscription dates overlap an existing non-cancelled subscription');
      }

      // A sale from the member's profile follows the same registration rules as the add-member form:
      // identity, guardian for minors, the plan's age and gender, and personal training.
      let overrideReason = extra.overrideReason;
      let overridden: string[] = [];
      if (!extra.rulesChecked) {
        const settings = await loadRuleSettings(tx);
        const personalTraining = plan.typeId !== null && settings.ptPlanTypeIds.includes(plan.typeId);
        const gymMembership = settings.ptRequiresGymMembership && personalTraining
          ? await tx.subscription.findFirst({
              where: {
                memberId: member.id,
                status: { not: 'CANCELLED' },
                startDate: { lte: toDbDate(startDate) },
                endDate: { gte: toDbDate(startDate) },
                plan: { OR: [{ typeId: null }, { typeId: { notIn: settings.ptPlanTypeIds } }] },
              },
              select: { id: true },
            })
          : null;
        const issues = checkEligibility(settings, {
          gender: member.gender,
          birthDate: member.birthDate ? fromDbDate(member.birthDate) : null,
          hasIdentity: Boolean(member.identityType && member.identityNumber),
          hasGuardian: Boolean(member.guardianName && member.guardianPhone),
          hasGymMembership: gymMembership !== null,
        }, plan, startDate);
        const reason = dto.overrideReason?.trim() || undefined;
        overridden = enforceEligibility(issues, hasPermission(staff, 'member.identity.override', dto.branchId), reason).map((i) => i.code);
        if (overridden.length) overrideReason = reason;
      }
      // SUB-INST-01: a sale on instalments, while the settings turn it on. The parts add up to the price; the
      // first falls due today and is at least the minimum first payment.
      let instalmentRows: ScheduleRow[] = [];
      if (dto.instalments) {
        if (change) throw new BadRequestException('A package change cannot be sold on instalments');
        const instalmentSettings = await readInstalmentSettings(tx);
        if (!instalmentSettings.enabled) throw new BadRequestException('Instalments are turned off in the subscription settings');
        if (!hasPermission(staff, 'subscription.instalment.sell', dto.branchId)) throw new ForbiddenException('Selling on instalments needs subscription.instalment.sell');
        instalmentRows = dto.instalments.map((row) => ({ dueDate: row.dueDate, amount: toMoney(row.amount) }));
        const problem = scheduleProblem(instalmentRows, price, instalmentSettings, minFirstPayment(instalmentSettings, plan, price), today);
        if (problem) throw new BadRequestException(problem);
      }
      const allowedBranchIds =
        plan.access === 'HOME_BRANCH' ? [member.homeBranchId] : plan.access === 'SELECTED_BRANCHES' ? plan.allowedBranches.map((b) => b.branchId) : [];
      // SUB-POINTS-01: a sale while another subscription still runs or waits is a renewal for the points; the days
      // left on it decide whether it earns.
      const running = change ? null : await tx.subscription.findFirst({
        where: { memberId: member.id, status: { not: 'CANCELLED' }, endDate: { gte: toDbDate(today) }, ...sameType },
        orderBy: { endDate: 'desc' },
        select: { endDate: true },
      });
      const renewalDaysLeft = running ? daysBetween(today, fromDbDate(running.endDate)) : null;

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
          remainingTrainerSessions: plan.trainerSessions,
          trainerSessionDeductionMode: plan.trainerSessionDeductionMode,
          attendanceDays: plan.attendanceDays,
          attendanceDaysEnabled: plan.attendanceDaysEnabled,
          attendanceDaysEnforced: plan.attendanceDaysEnforced,
          attendanceTimesEnabled: plan.attendanceTimesEnabled,
          attendanceTimesEnforced: plan.attendanceTimesEnforced,
          accessWindows: plan.accessWindows ?? undefined,
          visitDaysLimit: plan.visitDaysLimit,
          visitDaysPeriod: plan.visitDaysPeriod,
          maxFreezeDays: plan.maxFreezeDays,
          guestPassesTotal: plan.guestPasses,
          createdById: staff.userId,
          sellerId,
          trainerId: dto.trainerId ?? null,
          source: dto.source?.trim() || null,
          preferredTime: dto.preferredTime ?? null,
          trainerNote: dto.trainerNote?.trim() || null,
          changeCount: change?.changeCount ?? 0,
          isRenewal,
          isReturning,
          awaitingFirstVisit: waiting !== null,
          plannedStartDate: waiting ? toDbDate(startDate) : null,
          firstVisitBy: waiting ? toDbDate(waiting.firstVisitBy) : null,
          runDays: waiting ? plan.durationDays : null,
          firstVisitLapse: waiting ? startRules.lapse : null,
          discountReason: discountRule.reason,
          // SUB-REASONS-02: what staff took off, kept for the reasons and fees report.
          discountAmount: discounted ? basePrice.minus(charged) : new Prisma.Decimal(0),
          pointsUsed,
          pointsDiscount,
          couponId: coupon?.id ?? null,
          couponCode: coupon?.code ?? null,
          couponDiscount: coupon?.discount ?? new Prisma.Decimal(0),
        },
      });
      // SRV-01: the services the package includes become this subscription's own balances.
      await copyServiceBalances(tx, plan.id, sub.id);
      // FIT-PLANS-01: the package's workout and meal templates become the member's plans, when the owner turned it on.
      await assignPackageTemplates(tx, {
        packageId: plan.id, subscriptionId: sub.id, memberId: member.id, branchId: member.homeBranchId, startsOn: startDate, today, staffId: staff.userId,
      });
      if (pointsUsed > 0) {
        await spendPoints(tx, {
          memberId: member.id, branchId: member.homeBranchId, kind: 'DISCOUNT', points: pointsUsed, today, subscriptionId: sub.id,
          reason: `${fmt(pointsDiscount)} ${currency}`, createdById: staff.userId,
        });
      }
      if (instalmentRows.length > 0) {
        await tx.subscriptionInstalment.createMany({
          data: instalmentRows.map((row, i) => ({ subscriptionId: sub.id, seq: i + 1, dueDate: toDbDate(row.dueDate), amount: row.amount, createdById: staff.userId })),
        });
      }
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
          data: {
            memberId: member.id, planId: plan.id, price: fmt(price), listPrice: fmt(listPrice), startDate, endDate,
            sellerId, trainerId: dto.trainerId ?? null, source: dto.source?.trim() || null,
            ...(discountAboveCap ? { discountAboveCap: true } : {}),
            ...(discountRule.reason ? { discountReason: discountRule.reason } : {}),
            ...(pointsUsed > 0 ? { pointsUsed, pointsDiscount: fmt(pointsDiscount) } : {}),
            ...(coupon ? { couponCode: coupon.code, couponDiscount: fmt(coupon.discount) } : {}),
            ...(overrideReason ? { overrideReason } : {}),
            ...(overridden.length ? { overridden } : {}),
            ...(change ? { changeCredit: fmt(credit), changedFromSubscriptionId: change.fromSubscriptionId } : {}),
            ...(instalmentRows.length ? { instalments: instalmentRows.map((row) => ({ dueDate: row.dueDate, amount: fmt(row.amount) })) } : {}),
          },
        },
        tx,
      );
      // A package change sends its own event (membership.subscription.changed), and is not a friend's first sale.
      if (!change) {
        await this.outbox.append(tx, {
          eventType: 'membership.subscription.sold', aggregateType: 'subscription', aggregateId: sub.id,
          branchId: branch.id, currency,
          payload: { subscriptionId: sub.id, memberId: member.id, branchId: branch.id, invoiceId, amount: fmt(price), currency },
        });
        // REF-001: the friend's first paid subscription gives the inviter their free days.
        await grantReferralReward(tx, { memberId: member.id, subscriptionId: sub.id, price }, this.audit, this.outbox);
        // FOLLOW-UP-01: nobody is called again to subscribe once they have.
        await stopRuns(tx, this.audit, { memberId: member.id }, 'SUBSCRIBED', staff.userId);
        // SUB-POINTS-01: the package's points, when the rewards section is on.
        await awardSalePoints(tx, {
          memberId: member.id, branchId: member.homeBranchId, subscriptionId: sub.id, planPoints: plan.points, price, today,
          createdById: staff.userId, renewalDaysLeft,
        });
        // SUB-POINTS-01: the inviter's points for a friend's first paid subscription, when that switch is on.
        const invite = await awardInvitePoints(tx, { memberId: member.id, subscriptionId: sub.id, price, createdById: staff.userId });
        if (invite) {
          await this.audit.record({
            action: 'MEMBER_POINTS_INVITE_EARNED', entity: 'member', entityId: invite.inviterId, branchId: branch.id,
            data: { friendMemberId: member.id, friendSubscriptionId: sub.id, points: invite.points },
          }, tx);
        }
      }
      return { ...this.view(sub, today), balance: fmt(await this.ledger.memberBalance(member.id, currency, tx)), balanceCurrency: currency };
    };
    return db ? run(db) : this.prisma.$transaction(run);
  }

  async registerStats(staff: StaffContext, dto: SubscriptionRegisterQueryDto) {
    assertBranch(staff, dto.branchId);
    const selectedBranch = await this.prisma.branch.findUnique({ where: { id: dto.branchId }, select: { id: true, timezone: true } });
    if (!selectedBranch) throw new NotFoundException('Branch not found');

    const ranges = [
      ['startDateFrom', dto.startDateFrom, dto.startDateTo],
      ['endDateFrom', dto.endDateFrom, dto.endDateTo],
    ] as const;
    for (const [name, from, to] of ranges) {
      if (from && !isDateString(from)) throw new BadRequestException(`${name} must be a valid YYYY-MM-DD date`);
      if (to && !isDateString(to)) throw new BadRequestException(`${name.replace('From', 'To')} must be a valid YYYY-MM-DD date`);
      if (from && to && from > to) throw new BadRequestException(`${name} must not be after its end date`);
    }

    const period = dto.period ?? 'all';
    const dataScope = dto.dataScope ?? 'currentBranch';
    if (!['all', 'today', '7d', '30d', '90d', 'custom'].includes(period)) throw new BadRequestException('Invalid statistics period');
    if (!['currentBranch', 'accessibleBranches'].includes(dataScope)) throw new BadRequestException('Invalid statistics data scope');
    if (period === 'custom' && (!dto.periodFrom || !dto.periodTo)) {
      throw new BadRequestException('Custom period needs periodFrom and periodTo');
    }
    if (dto.periodFrom && !isDateString(dto.periodFrom)) throw new BadRequestException('periodFrom must be a valid YYYY-MM-DD date');
    if (dto.periodTo && !isDateString(dto.periodTo)) throw new BadRequestException('periodTo must be a valid YYYY-MM-DD date');
    if (period === 'custom' && dto.periodFrom! > dto.periodTo!) throw new BadRequestException('periodFrom must not be after periodTo');

    const branches = dataScope === 'accessibleBranches'
      ? await this.prisma.branch.findMany({
          where: staff.branchScope.kind === 'all' ? {} : { id: { in: staff.branchScope.branchIds } },
          select: { id: true, timezone: true },
          orderBy: { id: 'asc' },
        })
      : [selectedBranch];

    const q = dto.q?.trim();
    const phoneQuery = q?.replace(/[\s\-()]/g, '');
    // SUB-RENEW-01: renewals and sales to returning customers are counted apart from new subscriptions.
    const totals = { total: 0, active: 0, upcoming: 0, frozen: 0, expired: 0, cancelled: 0, renewals: 0, returning: 0 };
    for (const branch of branches) {
      const today = todayIn(branch.timezone);
      const from = period === 'today' ? today
        : period === '7d' ? addDays(today, -6)
        : period === '30d' ? addDays(today, -29)
        : period === '90d' ? addDays(today, -89)
        : period === 'custom' ? dto.periodFrom!
        : null;
      const to = period === 'custom' ? dto.periodTo! : today;
      const createdAt = from ? {
        gte: localMidnightUtc(from, branch.timezone),
        lt: localMidnightUtc(addDays(to, 1), branch.timezone),
      } : undefined;
      const where: Prisma.SubscriptionWhereInput = {
        member: { homeBranchId: branch.id },
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.planId ? { planId: dto.planId } : {}),
        ...(dto.startDateFrom || dto.startDateTo
          ? { startDate: { ...(dto.startDateFrom ? { gte: toDbDate(dto.startDateFrom) } : {}), ...(dto.startDateTo ? { lte: toDbDate(dto.startDateTo) } : {}) } }
          : {}),
        ...(dto.endDateFrom || dto.endDateTo
          ? { endDate: { ...(dto.endDateFrom ? { gte: toDbDate(dto.endDateFrom) } : {}), ...(dto.endDateTo ? { lte: toDbDate(dto.endDateTo) } : {}) } }
          : {}),
        ...(createdAt ? { createdAt } : {}),
        ...(q ? { member: { homeBranchId: branch.id, OR: [
          { fullName: { contains: q, mode: 'insensitive' } },
          ...(phoneQuery ? [{ phone: { contains: phoneQuery } }] : []),
          ...(/^\d{1,9}$/.test(q) ? [{ memberNo: Number(q) }] : []),
        ] } } : {}),
      };
      const count = (extra: Prisma.SubscriptionWhereInput = {}) =>
        this.prisma.subscription.count({ where: { AND: [where, extra] } });
      const [total, cancelled, expired, frozen, upcoming, active, renewals, returning] = await Promise.all([
        count(),
        count({ status: 'CANCELLED' }),
        count({ status: { not: 'CANCELLED' }, endDate: { lt: toDbDate(today) } }),
        count({ status: 'FROZEN', endDate: { gte: toDbDate(today) } }),
        count({ status: 'ACTIVE', startDate: { gt: toDbDate(today) }, endDate: { gte: toDbDate(today) } }),
        count({ status: 'ACTIVE', startDate: { lte: toDbDate(today) }, endDate: { gte: toDbDate(today) } }),
        count({ isRenewal: true }),
        count({ isReturning: true }),
      ]);
      totals.renewals += renewals;
      totals.returning += returning;
      totals.total += total;
      totals.cancelled += cancelled;
      totals.expired += expired;
      totals.frozen += frozen;
      totals.upcoming += upcoming;
      totals.active += active;
    }
    return { branchId: dto.branchId, branchIds: branches.map((branch) => branch.id), period, dataScope, ...totals };
  }

  // Read-only register: staff may see subscriptions only for members managed by
  // the selected home branch. Sale origin is metadata, never the privacy boundary.
  async listRegister(staff: StaffContext, dto: SubscriptionRegisterQueryDto): Promise<SubscriptionRegisterResponse> {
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
    const financialScope = scopeForPermissions(staff, ['member.read', 'invoice.read']);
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
      const canReadFinancials = financialScope.kind === 'all' ||
        (financialScope.branchIds.includes(sub.member.homeBranchId) &&
          financialScope.branchIds.includes(sub.soldAtBranchId));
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
    return this.view(sub, todayIn(tz));
  }

  async freeze(staff: StaffContext, id: string, dto: FreezeDto = {}): Promise<SubscriptionResponse> {
    const reason = dto.reason?.trim() || undefined;
    const overrideReason = dto.overrideReason?.trim() || undefined;
    const { sub, tz } = await this.load(staff, id);
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockMember(tx, sub.memberId);
      const current = await tx.subscription.findUnique({ where: { id } });
      if (!current) throw new NotFoundException();
      const today = todayIn(tz);
      const state = subscriptionState(current, today);
      if (state !== 'ACTIVE') throw new ConflictException(`Only an active subscription can be frozen (it is ${state})`);
      if (current.awaitingFirstVisit) throw new ConflictException(WAITING_FOR_FIRST_VISIT);
      if (current.frozenDaysUsed >= current.maxFreezeDays) throw new ConflictException('No freeze days left on this subscription');
      // MEM-ADD-003: a freeze can start on an earlier day the member did not come.
      const startDate = dto.startDate ?? today;
      if (startDate !== today) {
        if (!isDateString(startDate)) throw new BadRequestException('startDate is not a valid date');
        if (startDate > today) throw new BadRequestException('A freeze cannot start in the future');
        if (!hasPermission(staff, 'subscription.freeze.backdate', sub.member.homeBranchId)) throw new ForbiddenException('Starting a freeze in the past needs subscription.freeze.backdate');
        const { freezeBackdateMaxDays } = await this.actionSettings(tx);
        if (daysBetween(startDate, today) > freezeBackdateMaxDays) throw new BadRequestException(`A freeze can start at most ${freezeBackdateMaxDays} days back`);
        if (startDate < fromDbDate(current.startDate)) throw new BadRequestException('A freeze cannot start before the subscription');
        const [entered, overlapping] = await Promise.all([
          tx.accessDecision.count({ where: { memberId: current.memberId, result: 'ALLOWED', decidedAt: { gte: localMidnightUtc(startDate, tz) } } }),
          tx.subscriptionFreeze.count({ where: { subscriptionId: id, endDate: { gt: toDbDate(startDate) } } }),
        ]);
        if (entered > 0) throw new ConflictException('The member entered the club since that day');
        if (overlapping > 0) throw new ConflictException('An earlier freeze covers that day');
      }

      // SUB-FREEZE-01: the freeze rules of the subscription settings. Each one is off until the owner sets it.
      const rules = await this.freezeRules(tx);
      if ((rules.reasonMode === 'REQUIRED' || (startDate !== today && rules.backdateReasonRequired)) && (!reason || reason.length < 2)) {
        throw new BadRequestException('A freeze reason is required');
      }
      // subscription.freeze.override passes the count, last-days and minimum rules with a written reason.
      const canOverride = hasPermission(staff, 'subscription.freeze.override', sub.member.homeBranchId);
      const overridden: string[] = [];
      const refuse = (rule: string, message: string) => {
        if (canOverride && overrideReason) { overridden.push(rule); return; }
        throw new ConflictException(canOverride ? `${message}. Write an override reason to freeze anyway` : message);
      };
      if (rules.maxCount > 0) {
        const count = await tx.subscriptionFreeze.count({ where: { subscriptionId: id } });
        if (count >= rules.maxCount) refuse('maxCount', `This subscription was frozen ${count} times, the most the settings allow`);
      }
      if (rules.blockLastDays > 0 && daysBetween(startDate, fromDbDate(current.endDate)) < rules.blockLastDays) {
        refuse('blockLastDays', `A freeze cannot start in the last ${rules.blockLastDays} days of the subscription`);
      }
      if (rules.minDaysEnabled && current.maxFreezeDays - current.frozenDaysUsed < rules.minDays) {
        refuse('minDays', `Fewer freeze days are left than the minimum freeze of ${rules.minDays} days`);
      }

      // Freezing extends the current end date on unfreeze. Do not allow it to
      // move into a later subscription that has already been sold.
      const later = await tx.subscription.findFirst({
        where: { memberId: current.memberId, id: { not: id }, status: { not: 'CANCELLED' }, endDate: { gt: current.endDate } },
        select: { id: true },
      });
      if (later) throw new ConflictException('Cannot freeze while a later subscription is already scheduled');

      const changed = await tx.subscription.updateMany({ where: { id, status: 'ACTIVE' }, data: { status: 'FROZEN' } });
      if (changed.count !== 1) throw new ConflictException('Subscription changed meanwhile');
      await tx.subscriptionFreeze.create({ data: { subscriptionId: id, startDate: toDbDate(startDate), reason, createdById: staff.userId } });
      await this.audit.record({ action: 'SUBSCRIPTION_FROZEN', entity: 'subscription', entityId: id, branchId: current.soldAtBranchId, data: { reason, ...(startDate !== today ? { startDate, backdated: true } : {}), ...(overridden.length > 0 ? { overriddenRules: overridden, overrideReason } : {}) } }, tx);
      await this.outbox.append(tx, {
        eventType: 'membership.subscription.frozen', aggregateType: 'subscription', aggregateId: id,
        branchId: current.soldAtBranchId,
        payload: { subscriptionId: id, memberId: current.memberId, branchId: current.soldAtBranchId, startDate: fromDbDate(current.startDate), endDate: fromDbDate(current.endDate) },
      });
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
      const remaining = Math.max(0, current.maxFreezeDays - current.frozenDaysUsed);
      const credited = Math.min(frozenDays, remaining);
      // SUB-FREEZE-01: with a minimum freeze, an early unfreeze still counts the minimum against the allowance;
      // the end date moves by the actual days only.
      const rules = await this.freezeRules(tx);
      const charged = rules.minDaysEnabled ? Math.min(Math.max(frozenDays, rules.minDays), remaining) : credited;
      const proposedEndDate = addDays(fromDbDate(current.endDate), credited);
      const unfreezePolicy = await readPlanPolicy(tx);
      const unfreezeType = unfreezePolicy.overlapByType
        ? (await tx.plan.findUniqueOrThrow({ where: { id: current.planId }, select: { typeId: true } })).typeId
        : null;
      const overlap = await tx.subscription.findFirst({
        where: {
          memberId: current.memberId,
          id: { not: id },
          status: { not: 'CANCELLED' },
          startDate: { lte: toDbDate(proposedEndDate) },
          endDate: { gte: current.endDate },
          ...sameTypeWhere(unfreezePolicy, unfreezeType),
        },
        select: { id: true },
      });
      if (overlap) throw new ConflictException('Unfreezing would overlap another subscription; cancel or reschedule it first');
      if (open) await tx.subscriptionFreeze.update({ where: { id: open.id }, data: { endDate: toDbDate(today) } });
      const changed = await tx.subscription.updateMany({
        where: { id, status: 'FROZEN' },
        data: {
          status: 'ACTIVE',
          frozenDaysUsed: { increment: charged },
          endDate: toDbDate(proposedEndDate),
        },
      });
      if (changed.count !== 1) throw new ConflictException('Subscription changed meanwhile');
      await this.audit.record(
        { action: 'SUBSCRIPTION_UNFROZEN', entity: 'subscription', entityId: id, branchId: current.soldAtBranchId, data: { frozenDays, credited, ...(charged !== credited ? { charged } : {}) } },
        tx,
      );
      await this.outbox.append(tx, {
        eventType: 'membership.subscription.unfrozen', aggregateType: 'subscription', aggregateId: id,
        branchId: current.soldAtBranchId,
        payload: { subscriptionId: id, memberId: current.memberId, branchId: current.soldAtBranchId, effectiveEndDate: proposedEndDate, creditedDays: credited },
      });
      return tx.subscription.findUniqueOrThrow({ where: { id } });
    });
    return this.view(updated, todayIn(tz));
  }

  // SUB-CANCEL-01: what cancelling would credit back and charge, the rules it breaks, and the form's settings.
  async cancelQuote(staff: StaffContext, id: string): Promise<CancelQuoteResponse> {
    const { sub, tz } = await this.load(staff, id);
    if (sub.status === 'CANCELLED') throw new ConflictException('Subscription is already cancelled');
    const rules = await readCancelSettings(this.prisma);
    const plan = await this.prisma.plan.findUniqueOrThrow({ where: { id: sub.planId }, select: { sessions: true } });
    const assessed = await assessCancel(this.prisma, { ...sub, plan }, tz, rules);
    return {
      creditMode: rules.creditMode,
      credit: fmt(assessed.credit),
      fee: fmt(assessed.fee),
      currency: sub.currency,
      remainingDays: assessed.remainingDays,
      reasonMode: rules.reasonMode,
      reasons: rules.reasons,
      refundNow: rules.refundNow,
      breaks: assessed.breaks,
      canOverride: hasPermission(staff, 'subscription.cancel.override', sub.member.homeBranchId),
      needsApproval: rules.approvalRequired && !hasPermission(staff, 'subscription.cancel.approve', sub.member.homeBranchId),
    };
  }

  // Cancelling credits back what the settings say (the whole price by default) and charges any cancellation fee.
  // Money already paid stays as member credit and is returned through a refund, so cash and the ledger stay
  // traceable; while the settings offer it, the answer names the payments the credit can go back to now.
  async cancel(staff: StaffContext, id: string, dto: CancelDto): Promise<SubscriptionCancelResponse> {
    const { sub, tz } = await this.load(staff, id);
    const result = await this.prisma.$transaction(async (tx) => {
      // SUB-CANCEL-02: while cancellations need approval, only holders of the final approval cancel directly, and
      // not around a request that waits.
      const gate = await readCancelSettings(tx);
      if (gate.approvalRequired && !hasPermission(staff, 'subscription.cancel.approve', sub.member.homeBranchId)) {
        throw new ConflictException('Cancellations need approval in the subscription settings; send a cancel request');
      }
      await this.lockMember(tx, sub.memberId);
      const waiting = await tx.subscriptionCancelRequest.findFirst({ where: { subscriptionId: id, status: { in: ['PENDING_FIRST', 'PENDING_FINAL'] } }, select: { id: true } });
      if (waiting) throw new ConflictException('A cancel request for this subscription is waiting for approval');
      return this.cancelWithin(tx, staff, id, { memberId: sub.memberId, homeBranchId: sub.member.homeBranchId, tz }, dto, { preApproved: [], requestId: null });
    });
    return {
      ...this.view(result.updated, todayIn(tz)),
      balance: fmt(result.balance),
      balanceCurrency: sub.currency,
      credit: fmt(result.credit),
      fee: fmt(result.fee),
      overriddenRules: result.overridden,
      refund: result.refund,
    };
  }

  // The cancellation itself, inside the caller's transaction. The approval flow (SUB-CANCEL-02) runs it on the final
  // approval with the rules the requester already passed (preApproved) and the request it closes.
  async cancelWithin(
    tx: Prisma.TransactionClient,
    staff: StaffContext,
    id: string,
    sub: { memberId: string; homeBranchId: string; tz: string },
    dto: CancelDto,
    via: { preApproved: readonly string[]; requestId: string | null },
  ) {
    const tz = sub.tz;
    const reasonText = dto.reason?.trim() || undefined;
    const overrideReason = dto.overrideReason?.trim() || undefined;
    await this.lockMember(tx, sub.memberId);
    const current = await tx.subscription.findUnique({ where: { id }, include: { plan: { select: { sessions: true } }, member: { select: { memberNo: true } } } });
    if (!current || current.status === 'CANCELLED') throw new ConflictException('Subscription is already cancelled');
    const rules = await readCancelSettings(tx);
    if (rules.reasonMode === 'REQUIRED' && (!reasonText || reasonText.length < 2)) throw new BadRequestException('A reason for the cancellation is required');
    const reason = reasonText ?? 'إلغاء الاشتراك';
    const assessed = await assessCancel(tx, current, tz, rules);
    // Rules the requester already passed with the override stay passed on the approval.
    const breaks = assessed.breaks.filter((b) => !via.preApproved.includes(b.rule));
    if (breaks.length > 0) {
      if (!hasPermission(staff, 'subscription.cancel.override', sub.homeBranchId)) throw new ConflictException(breaks[0].message);
      if (!overrideReason) throw new ConflictException(`${breaks[0].message}. Write an override reason to cancel anyway`);
    }
    const cancelledAt = new Date();
    const changed = await tx.subscription.updateMany({
      where: { id, status: { not: 'CANCELLED' } },
      data: { status: 'CANCELLED', cancelledAt },
    });
    if (changed.count !== 1) throw new ConflictException('Subscription changed meanwhile');

    // The credit: the whole invoice line (as before this section), the unused part, or nothing.
    let credit = new Prisma.Decimal(0);
    let invoiceId: string | null = null;
    if (rules.creditMode === 'FULL') {
      const creditNote = await this.invoices.creditSubscription(tx, { subscriptionId: id, reason, createdById: staff.userId });
      if (creditNote) {
        credit = toMoney(creditNote.amount);
        invoiceId = creditNote.invoiceId;
      } else {
        const sale = await tx.journalEntry.findFirst({ where: { sourceType: 'SUBSCRIPTION_SALE', sourceId: id, reversedBy: { is: null } } });
        if (sale) {
          await this.ledger.reverse(tx, sale.id, 'SUBSCRIPTION_CANCEL', staff.userId, `cancel: ${reason}`);
          credit = current.price;
        }
      }
    } else if (assessed.credit.greaterThan(0)) {
      const creditNote = await this.invoices.creditSubscription(tx, { subscriptionId: id, reason, createdById: staff.userId, amount: assessed.credit });
      if (creditNote) {
        credit = toMoney(creditNote.amount);
        invoiceId = creditNote.invoiceId;
      } else {
        await this.ledger.post(tx, {
          branchId: current.soldAtBranchId,
          currency: current.currency,
          sourceType: 'SUBSCRIPTION_CANCEL_CREDIT',
          sourceId: id,
          memo: `Cancellation credit for member ${current.member.memberNo}: ${reason}`,
          createdById: staff.userId,
          lines: [
            { account: ACCOUNTS.MEMBERSHIP_REVENUE, debit: assessed.credit },
            { account: ACCOUNTS.RECEIVABLES, memberId: current.memberId, credit: assessed.credit },
          ],
        });
        credit = assessed.credit;
      }
    }
    if (!invoiceId) {
      const line = await tx.invoiceLine.findFirst({ where: { subscriptionId: id }, select: { invoiceId: true } });
      invoiceId = line?.invoiceId ?? null;
    }

    // The cancellation fee is charged to the member's account.
    const fee = assessed.fee;
    if (fee.greaterThan(0)) {
      await this.ledger.post(tx, {
        branchId: current.soldAtBranchId,
        currency: current.currency,
        sourceType: 'SUBSCRIPTION_CANCEL_FEE',
        sourceId: id,
        memo: `Cancellation fee for member ${current.member.memberNo}`,
        createdById: staff.userId,
        lines: [
          { account: ACCOUNTS.RECEIVABLES, memberId: current.memberId, debit: fee },
          { account: ACCOUNTS.MEMBERSHIP_REVENUE, credit: fee },
        ],
      });
    }

    const overridden = assessed.breaks.map((b) => b.rule);
    await this.audit.record({
      action: 'SUBSCRIPTION_CANCELLED', entity: 'subscription', entityId: id, branchId: current.soldAtBranchId,
      data: {
        reason, creditMode: rules.creditMode, credit: fmt(credit), fee: fmt(fee),
        ...(overridden.length ? { overrideReason, overridden } : {}),
        ...(via.requestId ? { requestId: via.requestId } : {}),
      },
    }, tx);
    await this.outbox.append(tx, {
      eventType: 'membership.subscription.cancelled', aggregateType: 'subscription', aggregateId: id,
      branchId: current.soldAtBranchId,
      payload: { subscriptionId: id, memberId: current.memberId, branchId: current.soldAtBranchId, cancelledAt: cancelledAt.toISOString() },
    });
    // SUB-POINTS-01: the points this sale earned and the member has not spent go back.
    const pointsBack = await reverseSalePoints(tx, { memberId: current.memberId, branchId: sub.homeBranchId, subscriptionId: id, today: todayIn(tz), createdById: staff.userId });
    if (pointsBack > 0) {
      await this.audit.record({
        action: 'MEMBER_POINTS_REVERSED', entity: 'subscription', entityId: id, branchId: sub.homeBranchId,
        data: { memberId: current.memberId, points: pointsBack },
      }, tx);
    }
    // SUB-POINTS-01: the points taken off this sale's price come back to the member.
    const pointsReturned = await returnDiscountPoints(tx, {
      memberId: current.memberId, branchId: sub.homeBranchId, subscriptionId: id, pointsUsed: current.pointsUsed, today: todayIn(tz), createdById: staff.userId,
    });
    if (pointsReturned > 0) {
      await this.audit.record({
        action: 'MEMBER_POINTS_RETURNED', entity: 'subscription', entityId: id, branchId: sub.homeBranchId,
        data: { memberId: current.memberId, points: pointsReturned },
      }, tx);
    }

    // What can go back now: the member's credit, at most what is left of the payments on this subscription.
    let refund: CancelRefundSuggestion | null = null;
    const balance = await this.ledger.memberBalance(current.memberId, current.currency, tx);
    if (rules.refundNow && invoiceId && balance.lessThan(0)) {
      let left = Prisma.Decimal.min(balance.negated(), credit);
      const allocations = await tx.paymentAllocation.findMany({ where: { invoiceId }, select: { paymentId: true }, distinct: ['paymentId'] });
      const payments = await tx.payment.findMany({
        where: { id: { in: allocations.map((a) => a.paymentId) }, kind: 'PAYMENT', memberId: current.memberId, posSaleId: null },
        include: { refunds: { select: { amount: true } }, allocations: { where: { reversedAt: null }, select: { amount: true } } },
        orderBy: [{ paidAt: 'desc' }, { id: 'desc' }],
      });
      const rows: CancelRefundSuggestion['payments'] = [];
      for (const payment of payments) {
        if (!left.greaterThan(0)) break;
        // As the payment's own refund counts it: the amount, less refunds and what still settles invoices.
        const refunded = payment.refunds.reduce((sum, r) => sum.plus(r.amount), new Prisma.Decimal(0));
        const allocated = payment.allocations.reduce((sum, a) => sum.plus(a.amount), new Prisma.Decimal(0));
        const open = payment.amount.minus(refunded).minus(allocated);
        if (!open.greaterThan(0)) continue;
        const amount = Prisma.Decimal.min(open, left);
        rows.push({ paymentId: payment.id, method: payment.method, amount: fmt(amount) });
        left = left.minus(amount);
      }
      const total = rows.reduce((sum, r) => sum.plus(toMoney(r.amount)), new Prisma.Decimal(0));
      if (total.greaterThan(0)) refund = { amount: fmt(total), currency: current.currency, payments: rows };
    }
    const updated = await tx.subscription.findUniqueOrThrow({ where: { id } });
    return { updated, credit, fee, overridden, refund, balance };
  }

  // ---------- MEM-ADD-003: subscription actions ----------

  // SUB-FREEZE-01: the freeze section of the subscription settings, with the release defaults if the row is missing.
  private async freezeRuleRow(db: Prisma.TransactionClient | PrismaService) {
    const s = await db.subscriptionSettings.findUnique({
      where: { id: 1 },
      select: {
        freezeDefaultMaxDays: true, freezeMinDaysEnabled: true, freezeMinDays: true, freezeMaxCount: true, freezeBlockLastDays: true,
        freezeReasonMode: true, freezeReasons: true, freezeBackdateReasonRequired: true, freezeBackdateMaxDays: true,
      },
    });
    return {
      freezeDefaultMaxDays: s?.freezeDefaultMaxDays ?? 30,
      freezeMinDaysEnabled: s?.freezeMinDaysEnabled ?? false,
      freezeMinDays: s?.freezeMinDays ?? 7,
      freezeMaxCount: s?.freezeMaxCount ?? 0,
      freezeBlockLastDays: s?.freezeBlockLastDays ?? 0,
      freezeReasonMode: s?.freezeReasonMode ?? 'OPTIONAL',
      freezeReasons: s?.freezeReasons ?? [],
      freezeBackdateReasonRequired: s?.freezeBackdateReasonRequired ?? false,
      freezeBackdateMaxDays: s?.freezeBackdateMaxDays ?? 7,
    };
  }

  async freezeRules(db: Prisma.TransactionClient | PrismaService = this.prisma): Promise<FreezeRulesResponse> {
    const s = await this.freezeRuleRow(db);
    const mode = s.freezeReasonMode;
    return {
      reasonMode: mode === 'HIDDEN' || mode === 'REQUIRED' ? mode : 'OPTIONAL',
      reasons: s.freezeReasons,
      backdateReasonRequired: s.freezeBackdateReasonRequired,
      backdateMaxDays: s.freezeBackdateMaxDays,
      minDaysEnabled: s.freezeMinDaysEnabled,
      minDays: s.freezeMinDays,
      maxCount: s.freezeMaxCount,
      blockLastDays: s.freezeBlockLastDays,
    };
  }

  private async actionSettings(db: Prisma.TransactionClient) {
    const s = await db.subscriptionSettings.findUnique({ where: { id: 1 }, select: { freezeBackdateMaxDays: true, expiringWindowDays: true } });
    return { freezeBackdateMaxDays: s?.freezeBackdateMaxDays ?? 7, expiringWindowDays: s?.expiringWindowDays ?? 7 };
  }

  // Trainer, source, preferences and note change freely. Moving the start date keeps the
  // length and is allowed only before the subscription was ever used or frozen.
  async edit(staff: StaffContext, id: string, dto: EditSubscriptionDto): Promise<SubscriptionResponse> {
    const { sub, tz } = await this.load(staff, id);
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockMember(tx, sub.memberId);
      const current = await tx.subscription.findUnique({ where: { id } });
      if (!current || current.status === 'CANCELLED') throw new ConflictException('A cancelled subscription cannot be edited');
      // SUB-CHANGE-01: the settings may lock a subscription made by a package change.
      if (current.changeCount > 0) {
        const lock = await tx.subscriptionSettings.findUnique({ where: { id: 1 }, select: { changeLockEdit: true } });
        if (lock?.changeLockEdit) throw new ConflictException('A subscription made by a package change cannot be edited (subscription settings)');
      }
      const today = todayIn(tz);
      const data: Prisma.SubscriptionUncheckedUpdateInput = {};
      const changes: Record<string, string | null> = {};

      if (dto.trainerId !== undefined) {
        if (dto.trainerId !== null && !(await trainerAtBranch(tx, dto.trainerId, current.soldAtBranchId))) {
          throw new BadRequestException('The trainer is not an active trainer at this branch');
        }
        data.trainerId = dto.trainerId;
        changes.trainerId = dto.trainerId;
      }
      if (dto.source !== undefined) {
        const source = dto.source.trim() || null;
        data.source = source;
        changes.source = source;
      }
      if (dto.preferredTime !== undefined) {
        data.preferredTime = dto.preferredTime;
        changes.preferredTime = dto.preferredTime;
      }
      if (dto.trainerNote !== undefined) data.trainerNote = dto.trainerNote.trim() || null;

      let moved: { from: string; to: string; endDate: string } | null = null;
      if (dto.startDate !== undefined && dto.startDate !== fromDbDate(current.startDate)) {
        if (!dto.reason) throw new BadRequestException('Moving the start date needs a reason');
        if (!isDateString(dto.startDate)) throw new BadRequestException('startDate is not a valid date');
        const state = subscriptionState(current, today);
        if (state !== 'UPCOMING' && state !== 'ACTIVE') throw new ConflictException(`The dates of a ${state.toLowerCase()} subscription cannot move`);
        if (dto.startDate < addDays(today, -31)) throw new BadRequestException('startDate is too far in the past');
        const [used, freezes] = await Promise.all([
          tx.accessDecision.count({ where: { subscriptionId: id, result: 'ALLOWED' } }),
          tx.subscriptionFreeze.count({ where: { subscriptionId: id } }),
        ]);
        if (used > 0) throw new ConflictException('The member already entered on this subscription; its dates cannot move');
        if (freezes > 0) throw new ConflictException('This subscription was frozen; its dates cannot move');
        const endDate = addDays(dto.startDate, daysBetween(fromDbDate(current.startDate), fromDbDate(current.endDate)));
        const movePolicy = await readPlanPolicy(tx);
        const moveType = movePolicy.overlapByType
          ? (await tx.plan.findUniqueOrThrow({ where: { id: current.planId }, select: { typeId: true } })).typeId
          : null;
        const overlap = await tx.subscription.findFirst({
          where: { memberId: current.memberId, id: { not: id }, status: { not: 'CANCELLED' }, startDate: { lte: toDbDate(endDate) }, endDate: { gte: toDbDate(dto.startDate) }, ...sameTypeWhere(movePolicy, moveType) },
          select: { id: true },
        });
        if (overlap) throw new ConflictException('The new dates overlap another subscription of this member');
        data.startDate = toDbDate(dto.startDate);
        data.endDate = toDbDate(endDate);
        moved = { from: fromDbDate(current.startDate), to: dto.startDate, endDate };
      }
      if (Object.keys(data).length === 0) return current;

      const after = await tx.subscription.update({ where: { id }, data });
      await this.audit.record({
        action: 'SUBSCRIPTION_EDITED', entity: 'subscription', entityId: id, branchId: current.soldAtBranchId,
        data: {
          ...changes,
          ...(dto.trainerNote !== undefined ? { trainerNoteChanged: true } : {}),
          ...(moved ? { startDateFrom: moved.from, startDateTo: moved.to, endDate: moved.endDate, reason: dto.reason ?? null } : {}),
        },
      }, tx);
      if (moved) {
        await this.outbox.append(tx, {
          eventType: 'membership.subscription.rescheduled', aggregateType: 'subscription', aggregateId: id,
          branchId: current.soldAtBranchId,
          payload: { subscriptionId: id, memberId: current.memberId, branchId: current.soldAtBranchId, startDate: moved.to, endDate: moved.endDate },
        });
      }
      return after;
    });
    return this.view(updated, todayIn(tz));
  }

  async updateSeller(staff: StaffContext, id: string, dto: UpdateSellerDto): Promise<SubscriptionResponse> {
    const { sub, tz } = await this.load(staff, id);
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockMember(tx, sub.memberId);
      const current = await tx.subscription.findUnique({ where: { id } });
      if (!current || current.status === 'CANCELLED') throw new ConflictException('A cancelled subscription cannot be changed');
      if (current.sellerId === dto.sellerId) return current;
      if (!(await staffAtBranch(tx, dto.sellerId, current.soldAtBranchId))) throw new BadRequestException('The seller is not active staff at this branch');
      const after = await tx.subscription.update({ where: { id }, data: { sellerId: dto.sellerId } });
      await this.audit.record({
        action: 'SUBSCRIPTION_SELLER_CHANGED', entity: 'subscription', entityId: id, branchId: current.soldAtBranchId,
        data: { from: current.sellerId, to: dto.sellerId, reason: dto.reason },
      }, tx);
      return after;
    });
    return this.view(updated, todayIn(tz));
  }

  // Suspending stops entry without moving the dates; the days pass. Resuming makes it active again.
  async suspend(staff: StaffContext, id: string, reason: string): Promise<SubscriptionResponse> {
    return this.setSuspended(staff, id, true, reason);
  }

  async resume(staff: StaffContext, id: string): Promise<SubscriptionResponse> {
    return this.setSuspended(staff, id, false);
  }

  private async setSuspended(staff: StaffContext, id: string, suspend: boolean, reason?: string): Promise<SubscriptionResponse> {
    const { sub, tz } = await this.load(staff, id);
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockMember(tx, sub.memberId);
      const current = await tx.subscription.findUnique({ where: { id } });
      if (!current) throw new NotFoundException();
      const state = subscriptionState(current, todayIn(tz));
      if (suspend && state !== 'ACTIVE' && state !== 'UPCOMING') throw new ConflictException(`Only an active or upcoming subscription can be suspended (it is ${state})`);
      if (!suspend && current.status !== 'SUSPENDED') throw new ConflictException('Subscription is not suspended');
      const changed = await tx.subscription.updateMany({
        where: { id, status: suspend ? 'ACTIVE' : 'SUSPENDED' },
        data: { status: suspend ? 'SUSPENDED' : 'ACTIVE' },
      });
      if (changed.count !== 1) throw new ConflictException('Subscription changed meanwhile');
      await this.audit.record({
        action: suspend ? 'SUBSCRIPTION_SUSPENDED' : 'SUBSCRIPTION_RESUMED', entity: 'subscription', entityId: id, branchId: current.soldAtBranchId,
        data: suspend ? { reason: reason ?? null } : {},
      }, tx);
      await this.outbox.append(tx, {
        eventType: suspend ? 'membership.subscription.suspended' : 'membership.subscription.resumed', aggregateType: 'subscription', aggregateId: id,
        branchId: current.soldAtBranchId,
        payload: { subscriptionId: id, memberId: current.memberId, branchId: current.soldAtBranchId },
      });
      return tx.subscription.findUniqueOrThrow({ where: { id } });
    });
    return this.view(updated, todayIn(tz));
  }

  // Subscriptions of the branch's members that end soon or ended lately, for calls and renewals.
  async listExpiring(staff: StaffContext, query: ExpiringSubscriptionsQueryDto): Promise<ExpiringSubscriptionsResponse> {
    assertBranch(staff, query.branchId);
    const branch = await this.prisma.branch.findUnique({ where: { id: query.branchId }, select: { timezone: true } });
    if (!branch) throw new NotFoundException('Branch not found');
    const settings = await this.actionSettings(this.prisma);
    const withinDays = query.withinDays ?? settings.expiringWindowDays;
    const expiredDays = query.expiredDays ?? 0;
    const today = todayIn(branch.timezone);
    const rows = await this.prisma.subscription.findMany({
      where: {
        member: { homeBranchId: query.branchId },
        status: { in: ['ACTIVE', 'FROZEN'] },
        endDate: { gte: toDbDate(addDays(today, -expiredDays)), lte: toDbDate(addDays(today, withinDays)) },
      },
      select: {
        id: true, memberId: true, startDate: true, endDate: true, status: true, sellerId: true, trainerId: true, remainingSessions: true,
        member: { select: { id: true, memberNo: true, fullName: true, phone: true } },
        plan: { select: { id: true, name: true } },
      },
      orderBy: [{ endDate: 'asc' }, { id: 'asc' }],
      take: EXPIRING_SCAN_LIMIT,
    });
    // A member who already holds a later subscription has renewed.
    const later = rows.length === 0 ? [] : await this.prisma.subscription.findMany({
      where: { memberId: { in: [...new Set(rows.map((r) => r.memberId))] }, status: { not: 'CANCELLED' }, endDate: { gt: toDbDate(today) } },
      select: { id: true, memberId: true, startDate: true },
    });
    const renewed = (r: (typeof rows)[number]) => later.some((l) => l.memberId === r.memberId && l.id !== r.id && l.startDate.getTime() > r.endDate.getTime());
    const all = rows
      .map((r) => ({
        subscriptionId: r.id,
        member: r.member,
        plan: r.plan,
        startDate: fromDbDate(r.startDate),
        endDate: fromDbDate(r.endDate),
        daysLeft: daysBetween(today, fromDbDate(r.endDate)),
        state: subscriptionState(r, today),
        remainingSessions: r.remainingSessions,
        sellerId: r.sellerId,
        trainerId: r.trainerId,
        renewed: renewed(r),
      }))
      .filter((r) => query.includeRenewed || !r.renewed);
    const { page, pageSize, skip, take } = pageWindow(query);
    return { ...pageResult(all.slice(skip, skip + take), all.length, page, pageSize), withinDays, expiredDays, truncated: rows.length === EXPIRING_SCAN_LIMIT };
  }

  // SUB-RENEW-01: what selling this package to this member would be: a renewal, a returning customer and their price.
  async saleQuote(staff: StaffContext, query: SaleQuoteQueryDto): Promise<SaleQuoteResponse> {
    assertBranch(staff, query.branchId);
    const [member, plan, branch] = await Promise.all([
      this.prisma.member.findUnique({ where: { id: query.memberId }, select: { id: true, homeBranchId: true } }),
      this.prisma.plan.findUnique({ where: { id: query.planId }, include: PLAN_INCLUDE }),
      this.prisma.branch.findUnique({ where: { id: query.branchId }, select: { id: true, currency: true, timezone: true } }),
    ]);
    if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException('Member not found');
    if (!plan || (plan.branchId && plan.branchId !== query.branchId)) throw new BadRequestException('Plan is not sold at this branch');
    if (!branch) throw new NotFoundException('Branch not found');
    const settings = await readRenewSettings(this.prisma);
    const past = await pastSubscriptions(this.prisma, member.id);
    const today = todayIn(branch.timezone);
    const list = listPriceAt(plan, branch);
    const returning = isReturningMember(settings, past, today);
    const returningPrice = returning && list ? returningPriceFor(plan, list) : null;
    const instalmentSettings = await readInstalmentSettings(this.prisma);
    const startRules = await readStartSettings(this.prisma);
    const basePrice = returningPrice ?? list?.price ?? null;
    return {
      renewal: isRenewalSale(settings, plan, past),
      returning,
      daysSinceLastEnd: daysSinceLastEnd(past, today),
      returningDays: settings.returningDays,
      listPrice: list ? fmt(list.price) : null,
      returningPrice: returningPrice ? fmt(returningPrice) : null,
      currency: list?.currency ?? null,
      instalments: instalmentSettings.enabled
        ? {
          allowed: hasPermission(staff, 'subscription.instalment.sell', query.branchId),
          maxCount: instalmentSettings.maxCount,
          intervalDays: instalmentSettings.intervalDays,
          minFirst: basePrice ? fmt(minFirstPayment(instalmentSettings, plan, basePrice)) : null,
          today,
        }
        : null,
      start: {
        firstVisit: startRules.firstVisit,
        firstVisitDefault: startsOnFirstVisitByDefault(startRules, plan),
        waitDays: startRules.waitDays,
        lapse: startRules.lapse,
        futureMaxDays: startRules.futureMaxDays,
        pastMaxDays: startRules.pastMaxDays,
        overrideAllowed: hasPermission(staff, 'subscription.start.override', query.branchId),
        today,
      },
    };
  }

  // SUB-RENEW-01: the dashboard card. It counts the subscriptions the renewal list shows by default, only while it is on.
  async renewalsSummary(staff: StaffContext, branchId: string): Promise<RenewalsSummaryResponse> {
    assertBranch(staff, branchId);
    const settings = await readRenewSettings(this.prisma);
    if (!settings.dashboardCard) return { cardEnabled: false, withinDays: settings.windowDays, dueCount: 0 };
    const due = await this.listExpiring(staff, { branchId, page: 1, pageSize: 1 });
    return { cardEnabled: true, withinDays: due.withinDays, dueCount: due.total };
  }

  // SUB-INST-01: the instalments of a sale on instalments and what the payments so far settle of each, oldest first.
  async instalmentSchedule(staff: StaffContext, id: string, db: Prisma.TransactionClient | PrismaService = this.prisma): Promise<InstalmentScheduleResponse> {
    const sub = await db.subscription.findUnique({
      where: { id },
      select: { id: true, status: true, price: true, currency: true, member: { select: { homeBranchId: true, homeBranch: { select: { timezone: true } } } } },
    });
    if (!sub || !canAccessBranch(staff, sub.member.homeBranchId)) throw new NotFoundException();
    const [rows, paid, settings] = await Promise.all([storedInstalments(db, id), paidOnSubscription(db, id), readInstalmentSettings(db)]);
    if (rows.length === 0) throw new NotFoundException('This subscription was not sold on instalments');
    const today = todayIn(sub.member.homeBranch.timezone);
    const states = instalmentStates(rows, paid, today);
    const total = rows.reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0));
    const remaining = states.reduce((sum, row) => sum.plus(row.remaining), new Prisma.Decimal(0));
    const closed = sub.status === 'CANCELLED';
    return {
      subscriptionId: sub.id,
      currency: sub.currency,
      total: fmt(total),
      paid: fmt(Prisma.Decimal.min(paid, total)),
      remaining: fmt(remaining),
      dueNow: fmt(closed ? new Prisma.Decimal(0) : dueNowRemaining(rows, paid, today)),
      closed,
      earlyPay: !settings.enabled || settings.earlyPay,
      canReschedule: !closed && remaining.greaterThan(0) && hasPermission(staff, 'subscription.instalment.reschedule', sub.member.homeBranchId),
      today,
      rows: states.map((row) => ({ seq: row.seq, dueDate: row.dueDate, amount: fmt(row.amount), paid: fmt(row.paid), remaining: fmt(row.remaining), state: row.state })),
    };
  }

  // SUB-INST-01: new dates and amounts for the instalments not yet paid. Paid instalments stay as they are.
  async rescheduleInstalments(staff: StaffContext, id: string, dto: RescheduleInstalmentsDto): Promise<InstalmentScheduleResponse> {
    return this.prisma.$transaction(async (tx) => {
      const sub = await tx.subscription.findUnique({ where: { id }, select: { id: true, memberId: true, status: true, member: { select: { homeBranchId: true, homeBranch: { select: { timezone: true } } } } } });
      if (!sub || !canAccessBranch(staff, sub.member.homeBranchId)) throw new NotFoundException();
      if (!hasPermission(staff, 'subscription.instalment.reschedule', sub.member.homeBranchId)) throw new ForbiddenException('Rescheduling instalments needs subscription.instalment.reschedule');
      await this.lockMember(tx, sub.memberId);
      if (sub.status === 'CANCELLED') throw new ConflictException('A cancelled subscription has nothing left to reschedule');
      const [stored, paid] = await Promise.all([storedInstalments(tx, id), paidOnSubscription(tx, id)]);
      if (stored.length === 0) throw new NotFoundException('This subscription was not sold on instalments');
      const today = todayIn(sub.member.homeBranch.timezone);
      const states = instalmentStates(stored, paid, today);
      const rows = dto.rows.map((row) => ({ dueDate: row.dueDate, amount: toMoney(row.amount) }));
      const problem = rescheduleProblem(states, rows, today);
      if (problem) throw new BadRequestException(problem);
      // SUB-REASONS-01: the reschedule reason, as the reasons section asks.
      const why = reasonFor((await readFinancialReasons(tx)).rescheduleReasonMode, dto.reason);
      if (why.problem) throw new BadRequestException('A reason is required to reschedule the instalments');
      const locked = states.filter((row) => row.state === 'PAID').length;
      await tx.subscriptionInstalment.deleteMany({ where: { subscriptionId: id, seq: { gt: locked } } });
      await tx.subscriptionInstalment.createMany({
        data: rows.map((row, i) => ({ subscriptionId: id, seq: locked + i + 1, dueDate: toDbDate(row.dueDate), amount: row.amount, createdById: staff.userId })),
      });
      await this.audit.record({
        action: 'SUBSCRIPTION_INSTALMENTS_RESCHEDULED',
        entity: 'subscription',
        entityId: id,
        branchId: sub.member.homeBranchId,
        data: {
          before: states.filter((row) => row.state !== 'PAID').map((row) => ({ dueDate: row.dueDate, amount: fmt(row.amount) })),
          after: rows.map((row) => ({ dueDate: row.dueDate, amount: fmt(row.amount) })),
          ...(why.reason ? { reason: why.reason } : {}),
        },
      }, tx);
      return this.instalmentSchedule(staff, id, tx);
    });
  }

  // SUB-INST-01: the dashboard warning bar. It counts the overdue instalments of the branch's members, only while it is on.
  async instalmentsSummary(staff: StaffContext, branchId: string): Promise<InstalmentsSummaryResponse> {
    assertBranch(staff, branchId);
    const settings = await readInstalmentSettings(this.prisma);
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { timezone: true, currency: true } });
    if (!branch) throw new NotFoundException('Branch not found');
    if (!settings.enabled || !settings.overdueBanner) return { bannerEnabled: false, overdueCount: 0, overdueMembers: 0, overdueAmount: '0.00', currency: branch.currency };
    const today = todayIn(branch.timezone);
    const { rows } = await openInstalments(this.prisma, { branchIds: [branchId], dueTo: addDays(today, -1), today: () => today });
    const own = rows.filter((row) => row.currency === branch.currency);
    return {
      bannerEnabled: true,
      overdueCount: own.length,
      overdueMembers: new Set(own.map((row) => row.memberId)).size,
      overdueAmount: fmt(own.reduce((sum, row) => sum.plus(row.remaining), new Prisma.Decimal(0))),
      currency: branch.currency,
    };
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
      remainingTrainerSessions: sub.remainingTrainerSessions,
      trainerSessionDeductionMode: sub.trainerSessionDeductionMode,
      attendanceDays: sub.attendanceDays,
      attendanceDaysEnabled: sub.attendanceDaysEnabled,
      attendanceDaysEnforced: sub.attendanceDaysEnforced,
      attendanceTimesEnabled: sub.attendanceTimesEnabled,
      attendanceTimesEnforced: sub.attendanceTimesEnforced,
      accessWindows: sub.accessWindows,
      visitDaysLimit: sub.visitDaysLimit,
      visitDaysPeriod: sub.visitDaysPeriod as SubscriptionResponse['visitDaysPeriod'],
      frozenDaysUsed: sub.frozenDaysUsed,
      sellerId: sub.sellerId,
      trainerId: sub.trainerId,
      source: sub.source,
      preferredTime: sub.preferredTime,
      trainerNote: sub.trainerNote,
      maxFreezeDays: sub.maxFreezeDays,
      isRenewal: sub.isRenewal,
      isReturning: sub.isReturning,
      awaitingFirstVisit: sub.awaitingFirstVisit,
      plannedStartDate: sub.plannedStartDate ? fromDbDate(sub.plannedStartDate) : null,
      firstVisitBy: sub.firstVisitBy ? fromDbDate(sub.firstVisitBy) : null,
      firstVisitLapse: sub.firstVisitLapse === 'START_LAST_DAY' || sub.firstVisitLapse === 'KEEP_ORIGINAL' ? sub.firstVisitLapse : null,
      firstVisitAt: sub.firstVisitAt?.toISOString() ?? null,
    };
  }
}

// PKG-DAYS-01: the attendance-day limit and its period go together, and the limit fits the period.
function assertVisitDays(limit: number | null, period: VisitDaysPeriod | null, durationDays: number): void {
  const problem = visitDaysProblem(limit, period, durationDays);
  if (problem) throw new BadRequestException(problem);
}

// SUB-RENEW-01: a returning-customer price is below the package price, or it would never apply.
// SUB-INST-01: a package's own minimum first payment is set whole (type and value) or not at all.
function assertPlanMinFirst(type: string | null, value: string | null): void {
  if ((type === null) !== (value === null)) throw new BadRequestException('Set both the type and the value of the minimum first payment, or neither');
  if (type === 'PERCENT' && value !== null && toMoney(value).greaterThan(100)) throw new BadRequestException('A percent minimum first payment is at most 100');
}

function assertReturningPrice(price: Prisma.Decimal, returningPrice: Prisma.Decimal | null): void {
  if (returningPrice && !returningPrice.lessThan(price)) throw new BadRequestException('The returning-customer price must be below the package price');
}
