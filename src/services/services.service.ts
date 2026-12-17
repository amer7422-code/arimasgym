import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Gender, type ServiceKind } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, assertOrganizationLevel, canAccessBranch, type StaffContext } from '../auth/staff-scope';
import { fmt, toMoney } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';
import { readServiceLayout, writeServiceLayout, type ServiceLayout } from './service-layout';
import type {
  CreateServiceCategoryDto, CreateServiceDto, ServicesQueryDto, SetPlanServicesDto, UpdateServiceCategoryDto, UpdateServiceDto, UpdateServiceSettingsDto,
} from './services.dto';

// SRV-01 (owner approval 2026-12-17): the services catalog, its categories, prices per branch, the services a package
// includes for free, and the on/off switch with the service form layout. Scope rules (PKG-02 D7): organization-wide
// services and the categories are the owner's; a branch service is managed by a holder of service.manage at that
// branch. An organization-wide package includes only organization-wide services; a branch package also its own
// branch's services, so a member never holds a balance their branch cannot honour.

const SERVICE_INCLUDE = { category: { select: { id: true, name: true, color: true } }, branchPrices: true } as const;
type ServiceRow = Prisma.ServiceGetPayload<{ include: typeof SERVICE_INCLUDE }>;

export interface ServiceSettingsResponse {
  enabled: boolean;
  layout: ServiceLayout;
}

export interface ServiceCategoryResponse {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
  isActive: boolean;
  activeServices: number;
}

export interface ServiceResponse {
  id: string;
  branchId: string | null;
  categoryId: string | null;
  category: { id: string; name: string; color: string } | null;
  name: string;
  kind: ServiceKind;
  description: string | null;
  slotIntervalMinutes: number;
  sessionMinutes: number | null;
  // What the member sees: the session length, or the interval when none is set.
  effectiveSessionMinutes: number;
  bufferMinutes: number;
  capacity: number;
  freezeDays: number | null;
  price: string;
  currency: string;
  image: string | null;
  eligibleGender: Gender | null;
  isActive: boolean;
  bookable: boolean;
  showInQuickActions: boolean;
  showInApp: boolean;
  sortOrder: number;
  branchPrices: { branchId: string; price: string; currency: string }[];
  // The price at the branch asked about, or null when the service has no price in that branch's currency.
  priceAtBranch: { branchId: string; price: string; currency: string } | null;
  // Active packages that include it.
  includedInPlans: number;
}

export interface ServicesSummaryResponse {
  enabled: boolean;
  activeServices: number;
  inactiveServices: number;
  activeCategories: number;
  plansWithServices: number;
  quickActions: { id: string; name: string; price: string | null; currency: string | null }[];
}

export interface PlanServicesResponse {
  planId: string;
  services: { serviceId: string; name: string; kind: ServiceKind; quantity: number; isActive: boolean }[];
}

// F-53 style: the branch's own price, else the service price when the currencies match.
export function servicePriceAt(service: Pick<ServiceRow, 'branchId' | 'price' | 'currency' | 'branchPrices'>, branch: { id: string; currency: string }): { price: Prisma.Decimal; currency: string } | null {
  if (service.branchId && service.branchId !== branch.id) return null;
  const own = service.branchPrices.find((b) => b.branchId === branch.id);
  if (own) return { price: own.price, currency: own.currency };
  return service.currency === branch.currency ? { price: service.price, currency: service.currency } : null;
}

function view(s: ServiceRow, includedInPlans: number, branch?: { id: string; currency: string }): ServiceResponse {
  const at = branch ? servicePriceAt(s, branch) : null;
  return {
    id: s.id,
    branchId: s.branchId,
    categoryId: s.categoryId,
    category: s.category ? { id: s.category.id, name: s.category.name, color: s.category.color } : null,
    name: s.name,
    kind: s.kind,
    description: s.description,
    slotIntervalMinutes: s.slotIntervalMinutes,
    sessionMinutes: s.sessionMinutes,
    effectiveSessionMinutes: s.sessionMinutes ?? s.slotIntervalMinutes,
    bufferMinutes: s.bufferMinutes,
    capacity: s.capacity,
    freezeDays: s.freezeDays,
    price: fmt(s.price),
    currency: s.currency,
    image: s.image,
    eligibleGender: s.eligibleGender,
    isActive: s.isActive,
    bookable: s.bookable,
    showInQuickActions: s.showInQuickActions,
    showInApp: s.showInApp,
    sortOrder: s.sortOrder,
    branchPrices: s.branchPrices.map((b) => ({ branchId: b.branchId, price: fmt(b.price), currency: b.currency })).sort((a, b) => a.branchId.localeCompare(b.branchId)),
    priceAtBranch: branch && at ? { branchId: branch.id, price: fmt(at.price), currency: at.currency } : null,
    includedInPlans,
  };
}

function isUnique(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

@Injectable()
export class ServicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------- Settings ----------

  async settings(db: Prisma.TransactionClient | PrismaService = this.prisma): Promise<ServiceSettingsResponse> {
    const row = await db.serviceSettings.findUnique({ where: { id: 1 } });
    return { enabled: row?.enabled ?? false, layout: readServiceLayout(row?.formLayout ?? {}) };
  }

  async updateSettings(actor: StaffContext, dto: UpdateServiceSettingsDto): Promise<ServiceSettingsResponse> {
    let layout: ServiceLayout | undefined;
    if (dto.formLayout !== undefined) {
      try {
        layout = writeServiceLayout(dto.formLayout);
      } catch (error) {
        if (error instanceof RangeError) throw new BadRequestException(error.message);
        throw error;
      }
    }
    return this.prisma.$transaction(async (tx) => {
      const before = await this.settings(tx);
      const json = (layout ?? before.layout) as unknown as Prisma.InputJsonObject;
      await tx.serviceSettings.upsert({
        where: { id: 1 },
        create: { id: 1, enabled: dto.enabled ?? before.enabled, formLayout: json, updatedById: actor.userId },
        update: { enabled: dto.enabled, formLayout: layout ? json : undefined, updatedById: actor.userId },
      });
      const after = await this.settings(tx);
      await this.audit.record({
        action: 'SERVICE_SETTINGS_UPDATED',
        entity: 'service_settings',
        entityId: '1',
        data: { before: before as unknown as Prisma.InputJsonObject, after: after as unknown as Prisma.InputJsonObject },
      }, tx);
      return after;
    });
  }

  // Writes that set services up or use them need services turned on. Reading, and reversing a use, do not.
  async assertEnabled(db: Prisma.TransactionClient | PrismaService = this.prisma): Promise<ServiceLayout> {
    const settings = await this.settings(db);
    if (!settings.enabled) throw new ConflictException('Services are turned off. Turn them on in Settings first');
    return settings.layout;
  }

  // ---------- Categories ----------

  async listCategories(includeInactive: boolean): Promise<ServiceCategoryResponse[]> {
    const rows = await this.prisma.serviceCategory.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { services: { where: { isActive: true } } } } },
    });
    return rows.map((c) => ({ id: c.id, name: c.name, color: c.color, sortOrder: c.sortOrder, isActive: c.isActive, activeServices: c._count.services }));
  }

  async createCategory(actor: StaffContext, dto: CreateServiceCategoryDto): Promise<ServiceCategoryResponse> {
    assertOrganizationLevel(actor, 'service.manage');
    await this.assertEnabled();
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.serviceCategory.create({ data: { name: dto.name, color: dto.color, sortOrder: dto.sortOrder ?? 0 } });
        await this.audit.record({ action: 'SERVICE_CATEGORY_CREATED', entity: 'service_category', entityId: row.id, data: { name: row.name, color: row.color } }, tx);
        return { id: row.id, name: row.name, color: row.color, sortOrder: row.sortOrder, isActive: row.isActive, activeServices: 0 };
      });
    } catch (error) {
      if (isUnique(error)) throw new ConflictException('A category with this name already exists');
      throw error;
    }
  }

  async updateCategory(actor: StaffContext, id: string, dto: UpdateServiceCategoryDto): Promise<ServiceCategoryResponse> {
    assertOrganizationLevel(actor, 'service.manage');
    await this.assertEnabled();
    try {
      return await this.prisma.$transaction(async (tx) => {
        const before = await tx.serviceCategory.findUnique({ where: { id } });
        if (!before) throw new NotFoundException('Category not found');
        const row = await tx.serviceCategory.update({
          where: { id },
          data: { name: dto.name, color: dto.color, sortOrder: dto.sortOrder, isActive: dto.isActive },
          include: { _count: { select: { services: { where: { isActive: true } } } } },
        });
        await this.audit.record({
          action: 'SERVICE_CATEGORY_UPDATED', entity: 'service_category', entityId: id,
          data: { before: { name: before.name, color: before.color, sortOrder: before.sortOrder, isActive: before.isActive }, after: { name: row.name, color: row.color, sortOrder: row.sortOrder, isActive: row.isActive } },
        }, tx);
        return { id: row.id, name: row.name, color: row.color, sortOrder: row.sortOrder, isActive: row.isActive, activeServices: row._count.services };
      });
    } catch (error) {
      if (isUnique(error)) throw new ConflictException('A category with this name already exists');
      throw error;
    }
  }

  // ---------- Services ----------

  // Organization-wide services are the owner's (D7); a branch service needs service.manage at its branch, which the
  // guard has already narrowed the scope to.
  private assertCanManage(actor: StaffContext, branchId: string | null): void {
    if (branchId === null) {
      if (!actor.roles.includes('OWNER')) throw new ForbiddenException('Only an owner can manage services for every branch');
      return;
    }
    assertBranch(actor, branchId);
  }

  private async planCounts(db: Prisma.TransactionClient | PrismaService, serviceIds: string[]): Promise<Map<string, number>> {
    if (serviceIds.length === 0) return new Map();
    const rows = await db.planServiceInclusion.groupBy({
      by: ['serviceId'],
      where: { serviceId: { in: serviceIds }, plan: { isActive: true, archivedAt: null } },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.serviceId, r._count._all]));
  }

  async list(actor: StaffContext, q: ServicesQueryDto): Promise<ServiceResponse[]> {
    assertBranch(actor, q.branchId);
    const branch = await this.prisma.branch.findUnique({ where: { id: q.branchId }, select: { id: true, currency: true } });
    if (!branch) throw new NotFoundException('Branch not found');
    const status = q.status ?? 'active';
    const rows = await this.prisma.service.findMany({
      where: {
        OR: [{ branchId: null }, { branchId: q.branchId }],
        ...(status === 'all' ? {} : { isActive: status === 'active' }),
        ...(q.categoryId ? { categoryId: q.categoryId } : {}),
        ...(q.search ? { name: { contains: q.search, mode: 'insensitive' as const } } : {}),
      },
      include: SERVICE_INCLUDE,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    const counts = await this.planCounts(this.prisma, rows.map((r) => r.id));
    return rows.map((r) => view(r, counts.get(r.id) ?? 0, branch));
  }

  async summary(actor: StaffContext, branchId: string): Promise<ServicesSummaryResponse> {
    assertBranch(actor, branchId);
    const [settings, branch, services, activeCategories, plansWithServices] = await Promise.all([
      this.settings(),
      this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true, currency: true } }),
      this.prisma.service.findMany({ where: { OR: [{ branchId: null }, { branchId }] }, include: SERVICE_INCLUDE, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.serviceCategory.count({ where: { isActive: true } }),
      this.prisma.plan.count({ where: { isActive: true, archivedAt: null, OR: [{ branchId: null }, { branchId }], serviceInclusions: { some: {} } } }),
    ]);
    if (!branch) throw new NotFoundException('Branch not found');
    const active = services.filter((s) => s.isActive);
    return {
      enabled: settings.enabled,
      activeServices: active.length,
      inactiveServices: services.length - active.length,
      activeCategories,
      plansWithServices,
      quickActions: active.filter((s) => s.showInQuickActions).map((s) => {
        const at = servicePriceAt(s, branch);
        return { id: s.id, name: s.name, price: at ? fmt(at.price) : null, currency: at?.currency ?? null };
      }),
    };
  }

  async get(actor: StaffContext, id: string, branchId?: string): Promise<ServiceResponse> {
    const row = await this.prisma.service.findUnique({ where: { id }, include: SERVICE_INCLUDE });
    if (!row || (row.branchId !== null && !canAccessBranch(actor, row.branchId))) throw new NotFoundException('Service not found');
    let branch: { id: string; currency: string } | undefined;
    if (branchId) {
      assertBranch(actor, branchId);
      branch = (await this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true, currency: true } })) ?? undefined;
    }
    const counts = await this.planCounts(this.prisma, [id]);
    return view(row, counts.get(id) ?? 0, branch);
  }

  // A field the owner made required must have a value; a kind decides whether freeze days are set.
  private checkLayout(layout: ServiceLayout, values: { categoryId?: string | null; description?: string | null; image?: string | null }): void {
    const missing: string[] = [];
    if (layout.fields.category === 'REQUIRED' && !values.categoryId) missing.push('categoryId');
    if (layout.fields.description === 'REQUIRED' && !values.description) missing.push('description');
    if (layout.fields.image === 'REQUIRED' && !values.image) missing.push('image');
    if (missing.length) throw new BadRequestException(`Required by the services settings: ${missing.join(', ')}`);
  }

  private async checkCategory(db: Prisma.TransactionClient, categoryId: string | null | undefined): Promise<void> {
    if (!categoryId) return;
    const category = await db.serviceCategory.findUnique({ where: { id: categoryId }, select: { isActive: true } });
    if (!category?.isActive) throw new BadRequestException('Choose an active category');
  }

  async create(actor: StaffContext, dto: CreateServiceDto): Promise<ServiceResponse> {
    const branchId = dto.branchId ?? null;
    this.assertCanManage(actor, branchId);
    const kind = dto.kind ?? 'SESSION';
    if (kind === 'FREEZE_DAYS' && !dto.freezeDays) throw new BadRequestException('An extra freeze days service needs freezeDays');
    if (kind !== 'FREEZE_DAYS' && dto.freezeDays) throw new BadRequestException('freezeDays is only for an extra freeze days service');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const layout = await this.assertEnabled(tx);
        this.checkLayout(layout, dto);
        await this.checkCategory(tx, dto.categoryId);
        let currency = dto.currency ?? 'SDG';
        if (branchId) {
          const branch = await tx.branch.findUnique({ where: { id: branchId }, select: { currency: true, isActive: true } });
          if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
          if (dto.currency && dto.currency !== branch.currency) throw new BadRequestException('A branch service is priced in its branch currency');
          currency = branch.currency;
        }
        const row = await tx.service.create({
          data: {
            branchId,
            categoryId: dto.categoryId ?? null,
            name: dto.name,
            kind,
            description: dto.description || null,
            slotIntervalMinutes: dto.slotIntervalMinutes ?? 60,
            sessionMinutes: dto.sessionMinutes ?? null,
            bufferMinutes: dto.bufferMinutes ?? 0,
            capacity: dto.capacity ?? 1,
            freezeDays: kind === 'FREEZE_DAYS' ? dto.freezeDays! : null,
            price: toMoney(dto.price),
            currency,
            image: dto.image ?? null,
            eligibleGender: dto.eligibleGender ?? null,
            isActive: dto.isActive ?? true,
            bookable: dto.bookable ?? kind === 'SESSION',
            showInQuickActions: dto.showInQuickActions ?? false,
            showInApp: dto.showInApp ?? false,
            sortOrder: dto.sortOrder ?? 0,
            createdById: actor.userId,
          },
          include: SERVICE_INCLUDE,
        });
        const out = view(row, 0);
        await this.audit.record({ action: 'SERVICE_CREATED', entity: 'service', entityId: row.id, branchId: row.branchId, data: { ...out, image: out.image ? 'set' : null } as unknown as Prisma.InputJsonObject }, tx);
        return out;
      });
    } catch (error) {
      if (isUnique(error)) throw new ConflictException('A service with this name already exists');
      throw error;
    }
  }

  private async lockService(tx: Prisma.TransactionClient, id: string): Promise<void> {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "services" WHERE "id" = CAST(${id} AS uuid) FOR UPDATE`);
  }

  async update(actor: StaffContext, id: string, dto: UpdateServiceDto): Promise<ServiceResponse> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockService(tx, id);
        const before = await tx.service.findUnique({ where: { id }, include: SERVICE_INCLUDE });
        if (!before || (before.branchId !== null && !canAccessBranch(actor, before.branchId) && !actor.roles.includes('OWNER'))) throw new NotFoundException('Service not found');
        this.assertCanManage(actor, before.branchId);
        const layout = await this.assertEnabled(tx);
        const merged = {
          categoryId: dto.categoryId === undefined ? before.categoryId : dto.categoryId,
          description: dto.description === undefined ? before.description : dto.description,
          image: dto.image === undefined ? before.image : dto.image,
        };
        this.checkLayout(layout, merged);
        if (dto.categoryId) await this.checkCategory(tx, dto.categoryId);
        const kind = dto.kind ?? before.kind;
        const freezeDays = dto.freezeDays === undefined ? before.freezeDays : dto.freezeDays;
        if (kind === 'FREEZE_DAYS' && !freezeDays) throw new BadRequestException('An extra freeze days service needs freezeDays');
        // PKG-02 §4.4: a service an active package includes cannot be turned off; take it out of the packages first.
        if (dto.isActive === false && before.isActive) {
          const plans = await tx.plan.findMany({ where: { isActive: true, archivedAt: null, serviceInclusions: { some: { serviceId: id } } }, select: { name: true } });
          if (plans.length) throw new ConflictException(`Remove this service from these active packages first: ${plans.map((p) => p.name).join('، ')}`);
        }
        const row = await tx.service.update({
          where: { id },
          data: {
            name: dto.name,
            kind: dto.kind,
            categoryId: dto.categoryId,
            description: dto.description === undefined ? undefined : dto.description || null,
            slotIntervalMinutes: dto.slotIntervalMinutes,
            sessionMinutes: dto.sessionMinutes,
            bufferMinutes: dto.bufferMinutes,
            capacity: dto.capacity,
            freezeDays: kind === 'FREEZE_DAYS' ? freezeDays : null,
            price: dto.price ? toMoney(dto.price) : undefined,
            image: dto.image,
            eligibleGender: dto.eligibleGender,
            isActive: dto.isActive,
            bookable: dto.bookable,
            showInQuickActions: dto.showInQuickActions,
            showInApp: dto.showInApp,
            sortOrder: dto.sortOrder,
          },
          include: SERVICE_INCLUDE,
        });
        const counts = await this.planCounts(tx, [id]);
        const beforeView = view(before, 0);
        const afterView = view(row, counts.get(id) ?? 0);
        const changed = (Object.keys(afterView) as (keyof ServiceResponse)[])
          .filter((k) => !['branchPrices', 'category', 'priceAtBranch', 'includedInPlans', 'image'].includes(k) && beforeView[k] !== afterView[k]);
        if (before.image !== row.image) changed.push('image');
        await this.audit.record({
          action: 'SERVICE_UPDATED', entity: 'service', entityId: id, branchId: row.branchId,
          data: { changed, before: Object.fromEntries(changed.filter((k) => k !== 'image').map((k) => [k, beforeView[k] as Prisma.InputJsonValue])), after: Object.fromEntries(changed.filter((k) => k !== 'image').map((k) => [k, afterView[k] as Prisma.InputJsonValue])) },
        }, tx);
        return afterView;
      });
    } catch (error) {
      if (isUnique(error)) throw new ConflictException('A service with this name already exists');
      throw error;
    }
  }

  // The price of an organization-wide service at one branch, in that branch's currency (owner only).
  async setBranchPrice(actor: StaffContext, id: string, branchId: string, price: string): Promise<ServiceResponse> {
    if (!actor.roles.includes('OWNER')) throw new ForbiddenException('Only an owner can set branch prices');
    return this.prisma.$transaction(async (tx) => {
      await this.assertEnabled(tx);
      await this.lockService(tx, id);
      const service = await tx.service.findUnique({ where: { id }, select: { branchId: true } });
      if (!service) throw new NotFoundException('Service not found');
      if (service.branchId !== null) throw new BadRequestException('A branch service has one price; edit the service instead');
      const branch = await tx.branch.findUnique({ where: { id: branchId }, select: { id: true, currency: true } });
      if (!branch) throw new NotFoundException('Branch not found');
      await tx.serviceBranchPrice.upsert({
        where: { serviceId_branchId: { serviceId: id, branchId } },
        create: { serviceId: id, branchId, price: toMoney(price), currency: branch.currency },
        update: { price: toMoney(price), currency: branch.currency },
      });
      await this.audit.record({ action: 'SERVICE_BRANCH_PRICE_SET', entity: 'service', entityId: id, branchId, data: { price, currency: branch.currency } }, tx);
      const row = await tx.service.findUniqueOrThrow({ where: { id }, include: SERVICE_INCLUDE });
      const counts = await this.planCounts(tx, [id]);
      return view(row, counts.get(id) ?? 0, branch);
    });
  }

  async removeBranchPrice(actor: StaffContext, id: string, branchId: string): Promise<void> {
    if (!actor.roles.includes('OWNER')) throw new ForbiddenException('Only an owner can set branch prices');
    await this.prisma.$transaction(async (tx) => {
      await this.assertEnabled(tx);
      const removed = await tx.serviceBranchPrice.deleteMany({ where: { serviceId: id, branchId } });
      if (removed.count === 0) throw new NotFoundException('No price for this branch');
      await this.audit.record({ action: 'SERVICE_BRANCH_PRICE_REMOVED', entity: 'service', entityId: id, branchId }, tx);
    });
  }

  // ---------- Services included in packages ----------

  async planServices(actor: StaffContext, planId: string): Promise<PlanServicesResponse> {
    const plan = await this.prisma.plan.findUnique({
      where: { id: planId },
      select: { id: true, branchId: true, serviceInclusions: { include: { service: { select: { name: true, kind: true, isActive: true } } } } },
    });
    if (!plan || (plan.branchId !== null && !canAccessBranch(actor, plan.branchId))) throw new NotFoundException('Plan not found');
    return {
      planId,
      services: plan.serviceInclusions
        .map((i) => ({ serviceId: i.serviceId, name: i.service.name, kind: i.service.kind, quantity: i.quantity, isActive: i.service.isActive }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  // Replaces the list. The same rules as editing the package (owner decision 2026-12-14): an owner for
  // organization-wide packages, otherwise plan.manage at the package's branch.
  async setPlanServices(actor: StaffContext, planId: string, dto: SetPlanServicesDto): Promise<PlanServicesResponse> {
    const ids = dto.services.map((s) => s.serviceId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('A service appears twice');
    await this.prisma.$transaction(async (tx) => {
      await this.assertEnabled(tx);
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "plans" WHERE "id" = CAST(${planId} AS uuid) FOR UPDATE`);
      const plan = await tx.plan.findUnique({ where: { id: planId }, select: { id: true, branchId: true, archivedAt: true, serviceInclusions: true } });
      if (!plan) throw new NotFoundException('Plan not found');
      if (!actor.roles.includes('OWNER')) {
        if (plan.branchId === null) throw new ForbiddenException('Only an owner can manage organization-wide plans');
        assertBranch(actor, plan.branchId);
      }
      if (plan.archivedAt) throw new ConflictException('Restore the archived package before editing it');
      const services = ids.length ? await tx.service.findMany({ where: { id: { in: ids } }, select: { id: true, branchId: true, isActive: true, name: true } }) : [];
      for (const id of ids) {
        const service = services.find((s) => s.id === id);
        if (!service) throw new BadRequestException('Unknown service');
        if (!service.isActive) throw new BadRequestException(`${service.name} is turned off`);
        if (service.branchId !== null && service.branchId !== plan.branchId) {
          throw new BadRequestException(plan.branchId === null
            ? `${service.name} belongs to one branch; a package for every branch can include only services for every branch`
            : `${service.name} belongs to another branch`);
        }
      }
      await tx.planServiceInclusion.deleteMany({ where: { planId } });
      if (dto.services.length) await tx.planServiceInclusion.createMany({ data: dto.services.map((s) => ({ planId, serviceId: s.serviceId, quantity: s.quantity })) });
      await this.audit.record({
        action: 'PLAN_SERVICES_SET', entity: 'plan', entityId: planId, branchId: plan.branchId,
        data: {
          before: plan.serviceInclusions.map((i) => ({ serviceId: i.serviceId, quantity: i.quantity })),
          after: dto.services.map((s) => ({ serviceId: s.serviceId, quantity: s.quantity })),
        },
      }, tx);
    });
    return this.planServices(actor, planId);
  }
}
