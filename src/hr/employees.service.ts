import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma as PrismaTypes } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import type { StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateEmployeeDto, CreateEmploymentPeriodDto, CreatePlacementDto, TransferPlacementDto, UpdateEmployeeDto } from './employees.dto';

type Db = PrismaTypes.TransactionClient;
const EMPLOYEE_SELECT = {
  id: true, employeeNo: true, fullName: true, userId: true, createdAt: true, updatedAt: true,
  employmentPeriods: { orderBy: { startsOn: 'desc' as const }, include: { placements: { orderBy: { startsOn: 'desc' as const } } } },
} as const;

function dateOnly(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException('Dates must use YYYY-MM-DD');
  const date = new Date(value + 'T00:00:00.000Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new BadRequestException('Invalid calendar date');
  return date;
}
function assertDates(start: Date, end: Date | null): void {
  if (end && end < start) throw new BadRequestException('End date must not precede start date');
}
function assertBranch(actor: StaffContext, branchId: string): void {
  if (actor.branchScope.kind !== 'all' && !actor.branchScope.branchIds.includes(branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
}
function requirePermission(actor: StaffContext, permission: string): void {
  if (!actor.permissions.has(permission as never)) throw new ForbiddenException();
}
function isEmploymentOverlapConstraint(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current && typeof current === 'object'; depth += 1) {
    const record = current as Record<string, unknown>;
    const meta = record.meta && typeof record.meta === 'object' ? record.meta as Record<string, unknown> : {};
    const details = [record.message, meta.database_error, meta.constraint, meta.cause]
      .filter((value): value is string => typeof value === 'string').join(' ');
    if (record.code === '23P01' || details.includes('23P01') ||
        details.includes('employment_periods_no_overlap') ||
        details.includes('employment_placements_primary_no_overlap')) return true;
    current = record.cause ?? meta.cause;
  }
  return false;
}

function safeEmployee<T extends { employmentPeriods: Array<{ placements: Array<{ branchId: string }> }> }>(row: T, actor: StaffContext): T {
  if (actor.branchScope.kind === 'all') return row;
  const allowed = new Set(actor.branchScope.branchIds);
  return { ...row, employmentPeriods: row.employmentPeriods.map(period => ({ ...period, placements: period.placements.filter(p => allowed.has(p.branchId)) })).filter(period => period.placements.length > 0) } as T;
}

@Injectable()
export class EmployeesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly outbox: OutboxService) {}

  async list(actor: StaffContext) {
    requirePermission(actor, 'hr.employee.read');
    const rows = await this.prisma.employeeProfile.findMany({
      where: actor.branchScope.kind === 'all' ? {} : { employmentPeriods: { some: { placements: { some: { branchId: { in: actor.branchScope.branchIds } } } } } },
      select: EMPLOYEE_SELECT, orderBy: { employeeNo: 'asc' }, take: 200,
    });
    return rows.map(row => safeEmployee(row, actor));
  }

  async get(actor: StaffContext, id: string) {
    requirePermission(actor, 'hr.employee.read');
    const row = await this.prisma.employeeProfile.findUnique({ where: { id }, select: EMPLOYEE_SELECT });
    if (!row) throw new NotFoundException('Employee not found');
    const safe = safeEmployee(row, actor);
    if (actor.branchScope.kind !== 'all' && safe.employmentPeriods.length === 0) throw new NotFoundException('Employee not found');
    return safe;
  }

  async create(actor: StaffContext, dto: CreateEmployeeDto) {
    requirePermission(actor, 'hr.employee.manage');
    assertBranch(actor, dto.branchId);
    const startsOn = dateOnly(dto.startsOn);
    return this.prisma.$transaction(async tx => {
      if (dto.userId) {
        const linkedUser = await tx.user.findFirst({ where: { id: dto.userId, status: 'ACTIVE' }, select: { id: true } });
        if (!linkedUser) throw new NotFoundException('Active login account not found');
        const existingProfile = await tx.employeeProfile.findUnique({ where: { userId: dto.userId }, select: { id: true } });
        if (existingProfile) throw new ConflictException('This login account is already linked to an employee profile');
        const linkedStaff = await tx.staffAssignment.findFirst({
          where: { userId: dto.userId, role: { not: 'KIOSK' }, OR: [{ branchId: dto.branchId }, { branchId: null }] },
          select: { id: true },
        });
        if (!linkedStaff) throw new BadRequestException('The linked login account must have a non-kiosk staff assignment in the selected branch');
      }
      return this.insertEmployee(tx, { fullName: dto.fullName, userId: dto.userId ?? null, branchId: dto.branchId, title: dto.title, startsOn });
    });
  }

  // HR-STAFF-02: the add-staff screen's single save creates the login account and its employee profile together.
  // OrgService calls this inside its own transaction, after it has checked hr.employee.manage in the branch and
  // created the (non-kiosk, active) account, so the profile, first period and primary placement are written here,
  // by the HR module, and nothing is saved if any part fails.
  async createForNewStaffInTransaction(tx: Db, input: { fullName: string; userId: string; branchId: string; title: string; startsOn: string }) {
    return this.insertEmployee(tx, { ...input, startsOn: dateOnly(input.startsOn) });
  }

  // HR-PEOPLE-09: hiring an applicant who needs no login makes the employee file in the hiring transaction. The hiring
  // service calls this after it has checked hr.employee.manage in the branch.
  async createWithoutLoginInTransaction(tx: Db, input: { fullName: string; branchId: string; title: string; startsOn: string }) {
    return this.insertEmployee(tx, { ...input, userId: null, startsOn: dateOnly(input.startsOn) });
  }

  // HR-EDIT-08: when a staff account's name is edited, its employee profile takes the same name in the same
  // transaction, so attendance, shifts, leave, payroll and reports show the new name. OrgService calls this after it
  // has checked the edit permission; the HR module writes its own table and records the change.
  async renameForStaffInTransaction(tx: Db, userId: string, fullName: string) {
    const profile = await tx.employeeProfile.findUnique({ where: { userId }, select: { id: true, fullName: true } });
    if (!profile || profile.fullName === fullName) return;
    await tx.employeeProfile.update({ where: { id: profile.id }, data: { fullName } });
    await this.audit.record({ action: 'HR_EMPLOYEE_UPDATED', entity: 'employee_profile', entityId: profile.id, data: { fullNameChanged: true, source: 'staff_account' } }, tx);
    await this.outbox.append(tx, { eventType: 'hr.employee.updated', aggregateType: 'employee_profile', aggregateId: profile.id, payload: { employeeProfileId: profile.id, nameChanged: true } });
  }

  private async insertEmployee(tx: Db, input: { fullName: string; userId: string | null; branchId: string; title: string; startsOn: Date }) {
    const { startsOn } = input;
    const profile = await tx.employeeProfile.create({ data: { fullName: input.fullName, userId: input.userId } });
    const period = await tx.employmentPeriod.create({ data: { employeeProfileId: profile.id, startsOn } });
    const placement = await tx.employmentPlacement.create({ data: {
      employeeProfileId: profile.id, employmentPeriodId: period.id, branchId: input.branchId,
      title: input.title, startsOn, isPrimary: true,
    } });
    await this.audit.record({ action: 'HR_EMPLOYEE_CREATED', entity: 'employee_profile', entityId: profile.id, branchId: input.branchId, data: { employeeNo: profile.employeeNo, employmentPeriodId: period.id, placementId: placement.id } }, tx);
    await this.outbox.append(tx, { eventType: 'hr.employee.created', aggregateType: 'employee_profile', aggregateId: profile.id, branchId: input.branchId, payload: { employeeProfileId: profile.id, employmentPeriodId: period.id, placementId: placement.id, branchId: input.branchId } });
    return { ...profile, employmentPeriods: [{ ...period, placements: [placement] }] };
  }

  async update(actor: StaffContext, id: string, dto: UpdateEmployeeDto) {
    requirePermission(actor, 'hr.employee.manage');
    if (Object.keys(dto).length === 0) throw new BadRequestException('At least one field is required');
    return this.prisma.$transaction(async tx => {
      const before = await this.findVisible(tx, actor, id);
      const updated = await tx.employeeProfile.update({ where: { id }, data: { fullName: dto.fullName } });
      await this.audit.record({ action: 'HR_EMPLOYEE_UPDATED', entity: 'employee_profile', entityId: id, data: { fullNameChanged: before.fullName !== updated.fullName } }, tx);
      await this.outbox.append(tx, { eventType: 'hr.employee.updated', aggregateType: 'employee_profile', aggregateId: id, payload: { employeeProfileId: id, nameChanged: before.fullName !== updated.fullName } });
      return updated;
    });
  }

  async periods(actor: StaffContext, employeeProfileId?: string) {
    requirePermission(actor, 'hr.employee.read');
    if (employeeProfileId) await this.findVisible(this.prisma, actor, employeeProfileId);
    return this.prisma.employmentPeriod.findMany({
      where: { ...(employeeProfileId ? { employeeProfileId } : {}), ...(actor.branchScope.kind === 'all' ? {} : { placements: { some: { branchId: { in: actor.branchScope.branchIds } } } }) },
      include: { placements: true }, orderBy: { startsOn: 'desc' }, take: 200,
    }).then(rows => actor.branchScope.kind === 'all' ? rows : rows.map(row => ({ ...row, placements: row.placements.filter(p => actor.branchScope.kind === 'all' || actor.branchScope.branchIds.includes(p.branchId)) })));
  }

  async createPeriod(actor: StaffContext, dto: CreateEmploymentPeriodDto) {
    requirePermission(actor, 'hr.employment.manage');
    assertBranch(actor, dto.branchId);
    const startsOn = dateOnly(dto.startsOn), endsOn = dto.endsOn ? dateOnly(dto.endsOn) : null;
    assertDates(startsOn, endsOn);
    try {
      return await this.prisma.$transaction(async tx => {
      await this.findVisible(tx, actor, dto.employeeProfileId);
      // Serialize period creation per employee so concurrent rehire requests cannot both pass the active-period check.
      await tx.$queryRaw`SELECT id FROM employee_profiles WHERE id = ${dto.employeeProfileId}::uuid FOR UPDATE`;
      const activePeriod = await tx.employmentPeriod.findFirst({
        where: { employeeProfileId: dto.employeeProfileId, endsOn: null },
        select: { id: true },
      });
      if (activePeriod) throw new ConflictException('Close the current employment period before creating another period');
      const period = await tx.employmentPeriod.create({ data: { employeeProfileId: dto.employeeProfileId, startsOn, endsOn } });
      const placement = await tx.employmentPlacement.create({ data: {
        employeeProfileId: dto.employeeProfileId, employmentPeriodId: period.id, branchId: dto.branchId,
        title: dto.title, startsOn, endsOn, isPrimary: true,
      } });
      await this.audit.record({ action: 'HR_EMPLOYMENT_PERIOD_CREATED', entity: 'employment_period', entityId: period.id, branchId: dto.branchId, data: { employeeProfileId: dto.employeeProfileId, placementId: placement.id } }, tx);
      await this.outbox.append(tx, { eventType: 'hr.employment.period.created', aggregateType: 'employment_period', aggregateId: period.id, branchId: dto.branchId, payload: { employmentPeriodId: period.id, employeeProfileId: dto.employeeProfileId, placementId: placement.id, branchId: dto.branchId } });
      return { ...period, placements: [placement] };
      });
    } catch (error) {
      if (isEmploymentOverlapConstraint(error)) throw new ConflictException('Employment dates overlap an existing period');
      throw error;
    }
  }

  async createPlacement(actor: StaffContext, dto: CreatePlacementDto) {
    requirePermission(actor, 'hr.employment.manage');
    assertBranch(actor, dto.branchId);
    const startsOn = dateOnly(dto.startsOn), endsOn = dto.endsOn ? dateOnly(dto.endsOn) : null;
    assertDates(startsOn, endsOn);
    try {
      return await this.prisma.$transaction(async tx => {
      // Serialize placement creation with period closure. All mutations lock the period first.
      await tx.$queryRaw`SELECT id FROM employment_periods WHERE id = ${dto.employmentPeriodId}::uuid FOR UPDATE`;
      const period = await tx.employmentPeriod.findFirst({ where: { id: dto.employmentPeriodId, employeeProfileId: dto.employeeProfileId } });
      if (!period) throw new NotFoundException('Employment period not found for employee');
      await this.findVisible(tx, actor, dto.employeeProfileId);
      if (startsOn < period.startsOn || (period.endsOn && (!endsOn || endsOn > period.endsOn))) throw new BadRequestException('Placement dates must be contained within the employment period');
      if (dto.isPrimary ?? false) {
        // Serialize primary-placement checks across every period belonging to this employee.
        await tx.$queryRaw`SELECT id FROM employee_profiles WHERE id = ${dto.employeeProfileId}::uuid FOR UPDATE`;
        const overlappingPrimary = await tx.employmentPlacement.findFirst({
          where: {
            employeeProfileId: dto.employeeProfileId,
            isPrimary: true,
            startsOn: { lte: endsOn ?? new Date('9999-12-31T00:00:00.000Z') },
            OR: [{ endsOn: null }, { endsOn: { gte: startsOn } }],
          },
          select: { id: true },
        });
        if (overlappingPrimary) throw new ConflictException('Employee already has a primary placement during these dates');
      }
      const created = await tx.employmentPlacement.create({ data: {
        employmentPeriodId: period.id, employeeProfileId: dto.employeeProfileId, branchId: dto.branchId,
        title: dto.title, startsOn, endsOn, isPrimary: dto.isPrimary ?? false,
      } });
      await this.audit.record({ action: 'HR_EMPLOYMENT_PLACEMENT_CREATED', entity: 'employment_placement', entityId: created.id, branchId: dto.branchId, data: { employeeProfileId: dto.employeeProfileId, employmentPeriodId: period.id } }, tx);
      await this.outbox.append(tx, { eventType: 'hr.employment.placement.created', aggregateType: 'employment_placement', aggregateId: created.id, branchId: dto.branchId, payload: { placementId: created.id, employeeProfileId: dto.employeeProfileId, employmentPeriodId: period.id, branchId: dto.branchId } });
      return created;
      });
    } catch (error) {
      if (isEmploymentOverlapConstraint(error)) throw new ConflictException('Primary placement dates overlap an existing primary placement');
      throw error;
    }
  }

  async closePeriod(actor: StaffContext, periodId: string, endsOnValue: string) {
    requirePermission(actor, 'hr.employment.manage');
    const endsOn = dateOnly(endsOnValue);
    return this.prisma.$transaction(async tx => {
      // Serialize all period/placement lifecycle transitions on the parent period row.
      await tx.$queryRaw`SELECT id FROM employment_periods WHERE id = ${periodId}::uuid FOR UPDATE`;
      const period = await tx.employmentPeriod.findUnique({ where: { id: periodId }, include: { placements: true } });
      if (!period) throw new NotFoundException('Employment period not found');
      const allowedBranchIds = actor.branchScope.kind === 'all' ? null : new Set(actor.branchScope.branchIds);
      if (allowedBranchIds && period.placements.some(p => !allowedBranchIds.has(p.branchId))) {
        throw new ForbiddenException('Closing an employment period requires access to every placement in that period');
      }
      if (period.placements.length === 0) throw new NotFoundException('Employment period not found');
      for (const placement of period.placements) assertBranch(actor, placement.branchId);
      if (period.endsOn) throw new ConflictException('Employment period is already closed');
      if (endsOn < period.startsOn) throw new BadRequestException('Employment period end date must not precede its start date');
      if (period.placements.some(p => !p.endsOn || p.endsOn > endsOn)) {
        throw new ConflictException('Close every placement on or before the employment period end date first');
      }
      const updated = await tx.employmentPeriod.update({ where: { id: periodId }, data: { endsOn } });
      await this.audit.record({ action: 'HR_EMPLOYMENT_PERIOD_CLOSED', entity: 'employment_period', entityId: periodId, data: { employeeProfileId: period.employeeProfileId, endsOn: endsOnValue } }, tx);
      await this.outbox.append(tx, { eventType: 'hr.employment.period.closed', aggregateType: 'employment_period', aggregateId: periodId, payload: { employmentPeriodId: periodId, employeeProfileId: period.employeeProfileId } });
      return updated;
    });
  }

  async closePlacement(actor: StaffContext, placementId: string, endsOnValue: string) {
    requirePermission(actor, 'hr.employment.manage');
    const endsOn = dateOnly(endsOnValue);
    return this.prisma.$transaction(async tx => {
      // Resolve the parent id, then lock the period before reading/updating the placement.
      const parent = await tx.employmentPlacement.findUnique({ where: { id: placementId }, select: { employmentPeriodId: true } });
      if (!parent) throw new NotFoundException('Employment placement not found');
      await tx.$queryRaw`SELECT id FROM employment_periods WHERE id = ${parent.employmentPeriodId}::uuid FOR UPDATE`;
      const placement = await tx.employmentPlacement.findUnique({ where: { id: placementId } });
      if (!placement) throw new NotFoundException('Employment placement not found');
      assertBranch(actor, placement.branchId);
      if (placement.endsOn) throw new ConflictException('Employment placement is already closed');
      if (endsOn < placement.startsOn) throw new BadRequestException('Placement end date must not precede its start date');
      const period = await tx.employmentPeriod.findUnique({ where: { id: placement.employmentPeriodId } });
      if (!period) throw new NotFoundException('Employment period not found');
      if (period.endsOn && endsOn > period.endsOn) throw new BadRequestException('Placement end date must be contained within the employment period');
      const updated = await tx.employmentPlacement.update({ where: { id: placementId }, data: { endsOn } });
      await this.audit.record({ action: 'HR_EMPLOYMENT_PLACEMENT_CLOSED', entity: 'employment_placement', entityId: placementId, branchId: placement.branchId, data: { employmentPeriodId: placement.employmentPeriodId, endsOn: endsOnValue } }, tx);
      await this.outbox.append(tx, { eventType: 'hr.employment.placement.closed', aggregateType: 'employment_placement', aggregateId: placementId, branchId: placement.branchId, payload: { placementId, employmentPeriodId: placement.employmentPeriodId, branchId: placement.branchId } });
      return updated;
    });
  }

  // HR-SCREENS-06: move an employee's main workplace to another branch in one step. The current primary placement
  // ends the day before the new one starts, and the new primary placement opens in the same employment period; both
  // or neither are saved, so nobody is left without a main branch. The history stays: nothing is deleted, and
  // attendance and payroll already recorded keep their branch. The caller needs hr.employment.manage in both branches.
  async transfer(actor: StaffContext, dto: TransferPlacementDto) {
    requirePermission(actor, 'hr.employment.manage');
    assertBranch(actor, dto.branchId);
    const startsOn = dateOnly(dto.startsOn);
    const dayBefore = new Date(startsOn.getTime() - 86_400_000);
    try {
      return await this.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM employee_profiles WHERE id = ${dto.employeeProfileId}::uuid FOR UPDATE`;
        await this.findVisible(tx, actor, dto.employeeProfileId);
        const current = await tx.employmentPlacement.findFirst({
          where: { employeeProfileId: dto.employeeProfileId, isPrimary: true, startsOn: { lte: startsOn }, OR: [{ endsOn: null }, { endsOn: { gte: startsOn } }] },
          include: { employmentPeriod: true },
        });
        if (!current) throw new BadRequestException('There is no main workplace on that date to move from');
        assertBranch(actor, current.branchId);
        if (current.branchId === dto.branchId) throw new BadRequestException('The employee already works mainly at that branch');
        if (current.startsOn >= startsOn) throw new BadRequestException('The move must start after the current main workplace started');
        await tx.$queryRaw`SELECT id FROM employment_periods WHERE id = ${current.employmentPeriodId}::uuid FOR UPDATE`;
        const period = current.employmentPeriod;
        if (period.endsOn && period.endsOn < startsOn) throw new BadRequestException('The employment period ends before the move');
        const later = await tx.employmentPlacement.findFirst({
          where: { employeeProfileId: dto.employeeProfileId, isPrimary: true, id: { not: current.id }, startsOn: { gt: startsOn } },
          select: { id: true },
        });
        if (later) throw new ConflictException('A later main workplace is already planned');
        const closed = await tx.employmentPlacement.update({ where: { id: current.id }, data: { endsOn: dayBefore } });
        const created = await tx.employmentPlacement.create({ data: {
          employmentPeriodId: period.id, employeeProfileId: dto.employeeProfileId, branchId: dto.branchId,
          title: dto.title ?? current.title, startsOn, endsOn: current.endsOn && current.endsOn > startsOn ? current.endsOn : period.endsOn, isPrimary: true,
        } });
        const data = { employeeProfileId: dto.employeeProfileId, employmentPeriodId: period.id, fromPlacementId: closed.id, toPlacementId: created.id, fromBranchId: current.branchId, toBranchId: dto.branchId, startsOn: dto.startsOn };
        await this.audit.record({ action: 'HR_EMPLOYMENT_TRANSFERRED', entity: 'employee_profile', entityId: dto.employeeProfileId, branchId: dto.branchId, data }, tx);
        await this.outbox.append(tx, { eventType: 'hr.employment.transferred', aggregateType: 'employee_profile', aggregateId: dto.employeeProfileId, branchId: dto.branchId, payload: data });
        return { closed, created };
      });
    } catch (error) {
      if (isEmploymentOverlapConstraint(error)) throw new ConflictException('Primary placement dates overlap an existing primary placement');
      throw error;
    }
  }

  private async findVisible(db: PrismaService | Db, actor: StaffContext, id: string) {
    const row = await db.employeeProfile.findFirst({
      where: { id, ...(actor.branchScope.kind === 'all' ? {} : { employmentPeriods: { some: { placements: { some: { branchId: { in: actor.branchScope.branchIds } } } } } }) },
      select: { id: true, fullName: true, employeeNo: true },
    });
    if (!row) throw new NotFoundException('Employee not found');
    return row;
  }
}
