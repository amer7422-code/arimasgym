import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EmployeeContractStatus, EmployeeContractVersionStatus, Prisma, type EmployeeContractVersion } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import type { StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import type { ContractVersionInputDto, CreateEmployeeContractDto, TerminateEmployeeContractDto, UpdateEmployeeContractVersionDto } from './contracts.dto';

type VersionInput = ContractVersionInputDto | UpdateEmployeeContractVersionDto;
type Db = Prisma.TransactionClient;

const VERSION_INCLUDE = { versions: { orderBy: { version: 'desc' as const } } } as const;

function dateOnly(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException('Dates must use YYYY-MM-DD');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new BadRequestException('Invalid calendar date');
  return date;
}

function assertCompensationGroup(input: VersionInput, existing?: {
  compensationType: string | null; compensationAmount: Prisma.Decimal | null;
  compensationCurrency: string | null; compensationFrequency: string | null;
}): boolean {
  const values = {
    type: input.compensationType === undefined ? existing?.compensationType ?? null : input.compensationType,
    amount: input.compensationAmount === undefined ? existing?.compensationAmount?.toString() ?? null : input.compensationAmount,
    currency: input.compensationCurrency === undefined ? existing?.compensationCurrency ?? null : input.compensationCurrency,
    frequency: input.compensationFrequency === undefined ? existing?.compensationFrequency ?? null : input.compensationFrequency,
  };
  const count = Object.values(values).filter((value) => value !== null && value !== undefined).length;
  if (count !== 0 && count !== 4) throw new BadRequestException('Compensation type, amount, currency and frequency must be supplied together');
  if (values.amount !== null && Number(values.amount) < 0) throw new BadRequestException('Compensation amount cannot be negative');
  return count === 4;
}

function assertSnapshotSize(value: unknown, field: string): void {
  if (value === undefined || value === null) return;
  const encoded = JSON.stringify(value);
  if (typeof encoded !== 'string') throw new BadRequestException(`${field} must be JSON serializable`);
  if (Buffer.byteLength(encoded, 'utf8') > 16_384) throw new BadRequestException(`${field} exceeds the 16 KB limit`);
  if (typeof value !== 'object') throw new BadRequestException(`${field} must be a JSON object or array`);
  const inspect = (item: unknown): void => {
    if (Array.isArray(item)) { item.forEach(inspect); return; }
    if (!item || typeof item !== 'object') return;
    for (const [key, nested] of Object.entries(item)) {
      if (/(password|passphrase|otp|secret|credential|access.?token|refresh.?token|token.?hash|authorization|salary|wage|compensation|gross.?pay|net.?pay|payroll|pay.?rate|pay.?grade|pay.?amount|pay.?band|pay.?frequency|hourly.?rate|daily.?rate|weekly.?rate|monthly.?rate|annual.?rate|\bpay\b|bank.?account|account.?number)/i.test(key)) {
        throw new BadRequestException(`${field} cannot contain secret or credential fields`);
      }
      inspect(nested);
    }
  };
  inspect(value);
}

function versionData(input: VersionInput, existing?: {
  startsOn: Date; endsOn: Date | null; employmentType: string;
  compensationType: string | null; compensationAmount: Prisma.Decimal | null;
  compensationCurrency: string | null; compensationFrequency: string | null;
  benefitsSnapshot: Prisma.JsonValue | null; termsSnapshot: Prisma.JsonValue | null;
}) {
  const startsOn = input.startsOn === undefined ? existing!.startsOn : dateOnly(input.startsOn);
  const endsOn = input.endsOn === undefined ? existing?.endsOn ?? null : input.endsOn === null ? null : dateOnly(input.endsOn);
  if (endsOn && endsOn < startsOn) throw new BadRequestException('Contract end date must not precede its start date');
  assertSnapshotSize(input.benefitsSnapshot, 'benefitsSnapshot');
  assertSnapshotSize(input.termsSnapshot, 'termsSnapshot');
  const hasCompensation = assertCompensationGroup(input, existing);
  return {
    startsOn,
    endsOn,
    employmentType: input.employmentType ?? existing?.employmentType,
    compensationType: input.compensationType === undefined ? existing?.compensationType ?? null : input.compensationType,
    compensationAmount: input.compensationAmount === undefined
      ? existing?.compensationAmount ?? null
      : input.compensationAmount === null ? null : new Prisma.Decimal(input.compensationAmount),
    compensationCurrency: input.compensationCurrency === undefined ? existing?.compensationCurrency ?? null : input.compensationCurrency,
    compensationFrequency: input.compensationFrequency === undefined ? existing?.compensationFrequency ?? null : input.compensationFrequency,
    benefitsSnapshot: input.benefitsSnapshot === undefined ? existing?.benefitsSnapshot ?? Prisma.DbNull : input.benefitsSnapshot === null ? Prisma.DbNull : input.benefitsSnapshot as Prisma.InputJsonValue,
    termsSnapshot: input.termsSnapshot === undefined ? existing?.termsSnapshot ?? Prisma.DbNull : input.termsSnapshot === null ? Prisma.DbNull : input.termsSnapshot as Prisma.InputJsonValue,
    hasCompensation,
  };
}

@Injectable()
export class EmployeeContractsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly outbox: OutboxService) {}

  private require(actor: StaffContext, permission: string): void {
    if (!actor.permissions.has(permission as never)) throw new ForbiddenException();
  }

  private requireCompensationManage(actor: StaffContext, input: VersionInput, existing?: Parameters<typeof assertCompensationGroup>[1]): void {
    const supplied = ['compensationType', 'compensationAmount', 'compensationCurrency', 'compensationFrequency']
      .some((key) => Object.prototype.hasOwnProperty.call(input, key));
    assertCompensationGroup(input, existing);
    if (supplied && !actor.permissions.has('hr.compensation.manage' as never)) {
      throw new ForbiddenException('Compensation changes require hr.compensation.manage');
    }
  }

  private safeVersion(version: Record<string, unknown>, canReadCompensation: boolean): Record<string, unknown> {
    if (canReadCompensation) return version;
    const safe = { ...version };
    delete safe.compensationType;
    delete safe.compensationAmount;
    delete safe.compensationCurrency;
    delete safe.compensationFrequency;
    // Flexible JSON snapshots may contain compensation under arbitrary field names or prose.
    // Treat both snapshots as compensation-sensitive unless the caller has the dedicated read grant.
    delete safe.benefitsSnapshot;
    delete safe.termsSnapshot;
    return safe;
  }

  private safeContract<T extends { versions: unknown[] }>(contract: T, actor: StaffContext): T {
    const canRead = actor.permissions.has('hr.compensation.read' as never);
    return { ...contract, versions: contract.versions.map((version) => this.safeVersion(version as Record<string, unknown>, canRead)) } as T;
  }

  async list(actor: StaffContext, status?: string) {
    this.require(actor, 'hr.contracts.read');
    if (status && !Object.values(EmployeeContractStatus).includes(status as EmployeeContractStatus)) throw new BadRequestException('Invalid contract status');
    const rows = await this.prisma.employeeContract.findMany({
      where: status ? { status: status as EmployeeContractStatus } : undefined,
      include: VERSION_INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { contractNumber: 'asc' }],
      take: 100,
    });
    return rows.map((row) => this.safeContract(row, actor));
  }

  async get(actor: StaffContext, id: string) {
    this.require(actor, 'hr.contracts.read');
    const contract = await this.prisma.employeeContract.findUnique({ where: { id }, include: VERSION_INCLUDE });
    if (!contract) throw new NotFoundException('Contract not found');
    return this.safeContract(contract, actor);
  }

  async history(actor: StaffContext, id: string) {
    this.require(actor, 'hr.contracts.read');
    const contract = await this.prisma.employeeContract.findUnique({ where: { id }, select: { id: true } });
    if (!contract) throw new NotFoundException('Contract not found');
    const versions = await this.prisma.employeeContractVersion.findMany({
      where: { contractId: id }, orderBy: { version: 'desc' },
    });
    const canRead = actor.permissions.has('hr.compensation.read' as never);
    return versions.map((version) => this.safeVersion(version as unknown as Record<string, unknown>, canRead));
  }

  async create(actor: StaffContext, dto: CreateEmployeeContractDto) {
    this.require(actor, 'hr.contracts.create');
    this.requireCompensationManage(actor, dto.initialVersion);
    const data = versionData(dto.initialVersion);
    return this.prisma.$transaction(async (tx) => {
      const period = await tx.employmentPeriod.findFirst({
        where: { id: dto.employmentPeriodId, employeeProfileId: dto.employeeProfileId },
        select: { id: true, startsOn: true, endsOn: true },
      });
      if (!period) throw new NotFoundException('Employment period not found for employee');
      this.assertWithinPeriod(data.startsOn, data.endsOn, period.startsOn, period.endsOn);
      const contract = await tx.employeeContract.create({
        data: {
          employeeProfileId: dto.employeeProfileId,
          employmentPeriodId: dto.employmentPeriodId,
          contractNumber: dto.contractNumber,
          contractType: dto.contractType,
          createdById: actor.userId,
        },
      });
      await tx.employeeContractVersion.create({
        data: {
          contractId: contract.id, version: 1, startsOn: data.startsOn, endsOn: data.endsOn,
          employmentType: data.employmentType!, compensationType: data.compensationType,
          compensationAmount: data.compensationAmount, compensationCurrency: data.compensationCurrency,
          compensationFrequency: data.compensationFrequency, benefitsSnapshot: data.benefitsSnapshot,
          termsSnapshot: data.termsSnapshot, createdById: actor.userId,
        },
      });
      const updated = await tx.employeeContract.findUniqueOrThrow({ where: { id: contract.id }, include: VERSION_INCLUDE });
      await this.audit.record({
        action: 'HR_CONTRACT_CREATED', entity: 'employee_contract', entityId: contract.id,
        data: { contractNumber: contract.contractNumber, contractType: contract.contractType, version: 1 },
      }, tx);
      await this.outbox.append(tx, { eventType: 'hr.contract.created', aggregateType: 'employee_contract', aggregateId: contract.id,
        payload: { contractId: contract.id, employeeProfileId: contract.employeeProfileId, employmentPeriodId: contract.employmentPeriodId, version: 1 } });
      return this.safeContract(updated, actor);
    });
  }

  async createVersion(actor: StaffContext, contractId: string, dto: ContractVersionInputDto) {
    this.require(actor, 'hr.contracts.update');
    this.requireCompensationManage(actor, dto);
    const data = versionData(dto);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM employee_contracts WHERE id = ${contractId}::uuid FOR UPDATE`;
      const contract = await tx.employeeContract.findUnique({ where: { id: contractId } });
      if (!contract) throw new NotFoundException('Contract not found');
      if (contract.status === EmployeeContractStatus.TERMINATED) throw new ConflictException('A terminated contract cannot receive a new version');
      const period = await tx.employmentPeriod.findUnique({ where: { id: contract.employmentPeriodId }, select: { startsOn: true, endsOn: true } });
      if (!period) throw new NotFoundException('Employment period not found');
      this.assertWithinPeriod(data.startsOn, data.endsOn, period.startsOn, period.endsOn);
      const version = await tx.employeeContractVersion.create({
        data: {
          contractId, version: contract.currentVersion + 1, startsOn: data.startsOn, endsOn: data.endsOn,
          employmentType: data.employmentType!, compensationType: data.compensationType,
          compensationAmount: data.compensationAmount, compensationCurrency: data.compensationCurrency,
          compensationFrequency: data.compensationFrequency, benefitsSnapshot: data.benefitsSnapshot,
          termsSnapshot: data.termsSnapshot, createdById: actor.userId,
        },
      });
      await this.audit.record({ action: 'HR_CONTRACT_VERSION_CREATED', entity: 'employee_contract_version', entityId: version.id, data: { contractId, version: version.version } }, tx);
      await this.outbox.append(tx, { eventType: 'hr.contract.version.created', aggregateType: 'employee_contract', aggregateId: contractId,
        payload: { contractId, versionId: version.id, version: version.version } });
      return this.safeVersion(version as unknown as Record<string, unknown>, actor.permissions.has('hr.compensation.read' as never));
    });
  }

  async updateDraftVersion(actor: StaffContext, contractId: string, versionId: string, dto: UpdateEmployeeContractVersionDto) {
    this.require(actor, 'hr.contracts.update');
    if (Object.keys(dto).length === 0) throw new BadRequestException('At least one draft version field must be provided');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM employee_contracts WHERE id = ${contractId}::uuid FOR UPDATE`;
      const existing = await tx.employeeContractVersion.findFirst({ where: { id: versionId, contractId } });
      if (!existing) throw new NotFoundException('Contract version not found');
      if (existing.status !== EmployeeContractVersionStatus.DRAFT) throw new ConflictException('Only draft versions can be edited');
      this.requireCompensationManage(actor, dto, existing);
      const data = versionData(dto, existing);
      const contract = await tx.employeeContract.findUnique({ where: { id: contractId } });
      if (!contract) throw new NotFoundException('Contract not found');
      if (contract.status === EmployeeContractStatus.TERMINATED) throw new ConflictException('A terminated contract cannot be edited');
      const period = await tx.employmentPeriod.findUnique({ where: { id: contract.employmentPeriodId }, select: { startsOn: true, endsOn: true } });
      if (!period) throw new NotFoundException('Employment period not found');
      this.assertWithinPeriod(data.startsOn, data.endsOn, period.startsOn, period.endsOn);
      const updated = await tx.employeeContractVersion.update({
        where: { id: versionId },
        data: {
          startsOn: data.startsOn, endsOn: data.endsOn, employmentType: data.employmentType!,
          compensationType: data.compensationType, compensationAmount: data.compensationAmount,
          compensationCurrency: data.compensationCurrency, compensationFrequency: data.compensationFrequency,
          benefitsSnapshot: data.benefitsSnapshot, termsSnapshot: data.termsSnapshot,
        },
      });
      await this.audit.record({ action: 'HR_CONTRACT_VERSION_DRAFT_UPDATED', entity: 'employee_contract_version', entityId: versionId, data: { contractId, version: updated.version } }, tx);
      await this.outbox.append(tx, { eventType: 'hr.contract.version.draft_updated', aggregateType: 'employee_contract', aggregateId: contractId,
        payload: { contractId, versionId, version: updated.version } });
      return this.safeVersion(updated as unknown as Record<string, unknown>, actor.permissions.has('hr.compensation.read' as never));
    });
  }

  async submit(actor: StaffContext, contractId: string, versionId: string) {
    this.require(actor, 'hr.contracts.submit');
    const updated = await this.transition(contractId, versionId, EmployeeContractVersionStatus.DRAFT, async (tx, version) => {
      const saved = await tx.employeeContractVersion.update({
        where: { id: version.id },
        data: { status: EmployeeContractVersionStatus.UNDER_REVIEW, submittedById: actor.userId, submittedAt: new Date() },
      });
      await this.audit.record({ action: 'HR_CONTRACT_VERSION_SUBMITTED', entity: 'employee_contract_version', entityId: version.id, data: { contractId, version: version.version } }, tx);
      await this.outbox.append(tx, { eventType: 'hr.contract.version.submitted', aggregateType: 'employee_contract', aggregateId: contractId,
        payload: { contractId, versionId: version.id, version: version.version } });
      return saved;
    });
    return this.safeVersion(updated as unknown as Record<string, unknown>, actor.permissions.has('hr.compensation.read' as never));
  }

  async approve(actor: StaffContext, contractId: string, versionId: string) {
    this.require(actor, 'hr.contracts.approve');
    return this.transition(contractId, versionId, EmployeeContractVersionStatus.UNDER_REVIEW, async (tx, version) => {
      if (version.submittedById === actor.userId) {
        throw new ForbiddenException('The submitter cannot approve their own contract version');
      }
      // HR-RBAC-01: nobody approves their own contract, the owner included.
      const employee = await tx.employeeContract.findUnique({ where: { id: contractId }, select: { employeeProfile: { select: { userId: true } } } });
      if (employee?.employeeProfile.userId === actor.userId) {
        throw new ForbiddenException('You cannot approve your own contract');
      }
      const hasCompensation = version.compensationAmount !== null;
      if (hasCompensation && !actor.permissions.has('hr.compensation.read' as never)) {
        throw new ForbiddenException('Approving a version containing compensation requires hr.compensation.read');
      }
      const previous = await tx.employeeContractVersion.findMany({
        where: { contractId, status: EmployeeContractVersionStatus.APPROVED },
        orderBy: { startsOn: 'desc' },
      });
      if (previous.some((item) => item.startsOn >= version.startsOn)) {
        throw new ConflictException('A new approved version must start after the latest approved version');
      }
      await tx.employeeContractVersion.updateMany({
        where: { contractId, status: EmployeeContractVersionStatus.APPROVED },
        data: { status: EmployeeContractVersionStatus.SUPERSEDED },
      });
      const updated = await tx.employeeContractVersion.update({
        where: { id: version.id },
        data: { status: EmployeeContractVersionStatus.APPROVED, approvedById: actor.userId, approvedAt: new Date() },
      });
      await tx.employeeContract.update({ where: { id: contractId }, data: { status: EmployeeContractStatus.ACTIVE } });
      await this.audit.record({ action: 'HR_CONTRACT_VERSION_APPROVED', entity: 'employee_contract_version', entityId: version.id, data: { contractId, version: version.version, supersededVersions: previous.map((item) => item.version) } }, tx);
      await this.outbox.append(tx, { eventType: 'hr.contract.version.approved', aggregateType: 'employee_contract', aggregateId: contractId,
        payload: { contractId, versionId: version.id, version: version.version } });
      return this.safeVersion(updated as unknown as Record<string, unknown>, actor.permissions.has('hr.compensation.read' as never));
    });
  }

  async terminate(actor: StaffContext, contractId: string, dto: TerminateEmployeeContractDto) {
    this.require(actor, 'hr.contracts.terminate');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM employee_contracts WHERE id = ${contractId}::uuid FOR UPDATE`;
      const contract = await tx.employeeContract.findUnique({ where: { id: contractId } });
      if (!contract) throw new NotFoundException('Contract not found');
      if (contract.status === EmployeeContractStatus.TERMINATED) throw new ConflictException('Contract is already terminated');
      const updated = await tx.employeeContract.update({
        where: { id: contractId },
        data: { status: EmployeeContractStatus.TERMINATED, terminatedAt: new Date(), terminatedById: actor.userId, terminationReason: dto.reason },
      });
      await this.audit.record({ action: 'HR_CONTRACT_TERMINATED', entity: 'employee_contract', entityId: contractId, data: { contractNumber: contract.contractNumber, terminationReasonProvided: true } }, tx);
      await this.outbox.append(tx, { eventType: 'hr.contract.terminated', aggregateType: 'employee_contract', aggregateId: contractId,
        payload: { contractId, terminationReasonProvided: true } });
      return updated;
    });
  }

  private async transition<T>(
    contractId: string, versionId: string, expected: EmployeeContractVersionStatus,
    operation: (tx: Db, version: EmployeeContractVersion) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM employee_contracts WHERE id = ${contractId}::uuid FOR UPDATE`;
      const contract = await tx.employeeContract.findUnique({ where: { id: contractId }, select: { status: true } });
      if (!contract) throw new NotFoundException('Contract not found');
      if (contract.status === EmployeeContractStatus.TERMINATED) throw new ConflictException('A terminated contract cannot transition versions');
      const version = await tx.employeeContractVersion.findFirst({ where: { id: versionId, contractId } });
      if (!version) throw new NotFoundException('Contract version not found');
      if (version.status !== expected) throw new ConflictException('Invalid contract version lifecycle transition');
      return operation(tx, version);
    });
  }

  private assertWithinPeriod(startsOn: Date, endsOn: Date | null, periodStart: Date, periodEnd: Date | null): void {
    if (startsOn < periodStart || (periodEnd && (!endsOn || endsOn > periodEnd))) {
      throw new BadRequestException('Contract version dates must be contained within the employment period');
    }
  }
}
