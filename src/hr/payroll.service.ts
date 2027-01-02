import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type PayrollCashSource, type PayrollDayDivisor, type PayrollLineKind, type PayrollPeriodStatus, type PaymentMethod } from '@prisma/client';
import { claimAdvances, freeAdvances, heldAdvances, missingAdvances, postponeAdvances } from '../advances/advance-payroll';
import { AuditService } from '../audit/audit.service';
import { hasPermission, type StaffContext } from '../auth/staff-scope';
import { claimCommissions, freeCommissions } from '../commissions/commission-payroll';
import { addDays, daysBetween, fromDbDate, todayIn, toDbDate } from '../common/dates';
import { ZERO, fmt } from '../common/money';
import { ACCOUNTS, LedgerService, METHOD_ACCOUNT } from '../finance/ledger.service';
import { allowancesChanged, claimOvertime, freeOvertime, monthAllowances, overtimeChanged, setAllowanceLines } from '../pay-extras/pay-extras-payroll';
import { PrismaService } from '../prisma/prisma.service';
import { claimSalesBonuses, freeSalesBonuses, salesBonusesChanged } from '../targets/sales-bonus-payroll';
import { claimTrainerBonuses, freeTrainerBonuses, trainerBonusesChanged } from '../trainer-targets/trainer-bonus-payroll';
import { approvedLeaveDays } from './leave-days';
import type { AddPayrollLineDto, CalculatePayrollDto, PayPayrollDto, UpdatePayrollSettingsDto } from './payroll.dto';
import { PAYROLL_AMOUNT } from './payroll.dto';
import { MATCH_AFTER_MS, MATCH_BEFORE_MS, buildDayRows, type EventLike, type ShiftLike } from './shift-math';
import { ShiftsService, inBranchScope } from './shifts.service';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;
type Decimal = Prisma.Decimal;

const dec = (value: Prisma.Decimal.Value): Decimal => new Prisma.Decimal(value);
const money = (value: Decimal): Decimal => value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

// The automatic lines and the words they carry on the payslip.
const AUTO_LABELS: Record<'ABSENCE' | 'UNPAID_LEAVE' | 'COMMISSION' | 'ADVANCE' | 'OVERTIME' | 'BONUS', string> = {
  ABSENCE: 'غياب دون إجازة', UNPAID_LEAVE: 'إجازة بدون أجر', COMMISSION: 'عمولة', ADVANCE: 'سلفة من الراتب', OVERTIME: 'عمل إضافي',
  BONUS: 'مكافأة هدف المدرب',
};
// SALES-TEAM-01: one line holds both bonuses of a person who trains and sells, and says what they are for.
const bonusLabel = (trainer: Decimal, sales: Decimal): string =>
  sales.isZero() ? AUTO_LABELS.BONUS : trainer.isZero() ? 'مكافأة هدف المبيعات' : 'مكافأة هدف المدرب وهدف المبيعات';

export interface PayrollSettingsResponse {
  dayDivisor: PayrollDayDivisor;
  cashSource: PayrollCashSource;
  deductUnpaidLeave: boolean;
  deductAbsence: boolean;
  staffSeePayslips: boolean;
  referenceRequired: boolean;
  reviewerMayApprove: boolean;
  updatedAt: string;
}

export interface PayrollLineResponse {
  id: string;
  kind: PayrollLineKind;
  auto: boolean;
  label: string;
  days: number | null;
  amount: string;
  reason: string | null;
  waived: boolean;
  waiveReason: string | null;
  createdAt: string;
}

export interface PayrollSlipResponse {
  id: string;
  employeeProfileId: string;
  employeeNo: number;
  fullName: string;
  employeeUserId: string | null;
  contractVersionId: string;
  monthlySalary: string;
  dayRate: string;
  contractDays: number;
  basePay: string;
  additions: string;
  deductions: string;
  net: string;
  paid: boolean;
  paidAt: string | null;
  paidByName: string | null;
  paymentMethod: PaymentMethod | null;
  paymentReference: string | null;
  fromDrawer: boolean;
  lines: PayrollLineResponse[];
}

// Someone this branch would pay but cannot, and why. The employment period and the open contract let the payroll
// screen add a monthly salary for approval (HR-02C contracts) without leaving the page.
export interface PayrollExcluded {
  employeeProfileId: string;
  employeeNo: number;
  fullName: string;
  reason: 'NO_APPROVED_SALARY' | 'NO_SALARY_AMOUNT' | 'NOT_MONTHLY' | 'OTHER_CURRENCY';
  employmentPeriodId: string;
  employmentStartsOn: string;
  contractId: string | null;
}

export interface PayrollPeriodSummary {
  id: string;
  branchId: string;
  branchName: string;
  year: number;
  month: number;
  currency: string;
  status: PayrollPeriodStatus;
  dayDivisor: PayrollDayDivisor;
  total: string;
  slipCount: number;
  unpaidCount: number;
  calculatedByName: string | null;
  calculatedAt: string;
  reviewedByName: string | null;
  reviewedAt: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  closedAt: string | null;
  returnNote: string | null;
}

// What the caller may do now, with the reason when a step is closed to them.
export interface PayrollActions {
  calculate: boolean;
  editLines: boolean;
  review: boolean;
  returnToCalculation: boolean;
  approve: boolean;
  pay: boolean;
  blocked: string[];
}

export interface PayrollPeriodResponse extends PayrollPeriodSummary {
  monthDays: number;
  monthEnded: boolean;
  excluded: PayrollExcluded[];
  slips: PayrollSlipResponse[];
  actions: PayrollActions;
}

export interface MyPayslipResponse extends PayrollSlipResponse {
  periodId: string;
  branchName: string;
  year: number;
  month: number;
  currency: string;
  status: PayrollPeriodStatus;
}

export interface MyPayrollResponse {
  visible: boolean;
  year: number;
  slips: MyPayslipResponse[];
}

export function monthRange(year: number, month: number): { from: string; to: string; days: number } {
  const from = `${year}-${String(month).padStart(2, '0')}-01`;
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const to = addDays(next, -1);
  return { from, to, days: daysBetween(from, to) + 1 };
}

export interface PayVersion {
  id: string;
  contractId: string;
  startsOn: string;
  endsOn: string | null;
  amount: Decimal | null;
  currency: string | null;
  frequency: string | null;
}

export interface PaySegment {
  versionId: string;
  amount: Decimal;
  from: string;
  to: string;
  days: number;
}

// The days of the month each approved contract version pays, in order. A version ends the day before the next
// version of the same contract starts, at its own end date, or when the contract was terminated.
export function paySegments(versions: readonly PayVersion[], contractEnds: ReadonlyMap<string, string | null>, from: string, to: string): PaySegment[] {
  const sorted = [...versions].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const segments: PaySegment[] = [];
  for (const [i, v] of sorted.entries()) {
    const next = sorted.slice(i + 1).find((n) => n.contractId === v.contractId);
    const ends = [v.endsOn, next ? addDays(next.startsOn, -1) : null, contractEnds.get(v.contractId) ?? null, to].filter((d): d is string => d !== null);
    const end = ends.reduce((a, b) => (a < b ? a : b));
    const start = v.startsOn > from ? v.startsOn : from;
    if (end < start) continue;
    segments.push({ versionId: v.id, amount: v.amount ?? ZERO, from: start, to: end, days: daysBetween(start, end) + 1 });
  }
  return segments;
}

// The month's base pay. A whole month pays the salary (shared by the days of each version when it changed); part of
// a month pays the day rate for each contract day, never more than the latest salary.
export function basePay(segments: readonly PaySegment[], monthDays: number, divisor: number): Decimal {
  if (segments.length === 0) return ZERO;
  const covered = segments.reduce((n, s) => n + s.days, 0);
  const latest = segments[segments.length - 1].amount;
  if (covered >= monthDays) {
    if (segments.length === 1) return money(latest);
    return money(segments.reduce((sum, s) => sum.plus(s.amount.times(s.days).dividedBy(monthDays)), ZERO));
  }
  const partial = segments.reduce((sum, s) => sum.plus(s.amount.times(s.days).dividedBy(divisor)), ZERO);
  return money(Prisma.Decimal.min(partial, latest));
}

// PAY-EXTRAS-01: a fixed allowance follows the salary: whole for a whole month, by contract days for part of one.
export function allowancePay(amount: Decimal, contractDays: number, monthDays: number, divisor: number): Decimal {
  return basePay([{ versionId: '', amount, from: '', to: '', days: contractDays }], monthDays, divisor);
}

export interface LineTotals {
  additions: Decimal;
  deductions: Decimal;
}

export function lineTotals(lines: readonly { kind: PayrollLineKind; amount: Decimal; waived: boolean }[]): LineTotals {
  let additions = ZERO;
  let deductions = ZERO;
  for (const line of lines) {
    if (line.waived) continue;
    if (line.kind === 'ALLOWANCE' || line.kind === 'BONUS' || line.kind === 'OVERTIME') additions = additions.plus(line.amount);
    else if (line.kind === 'ADJUSTMENT' || line.kind === 'COMMISSION') {
      if (line.amount.isNegative()) deductions = deductions.plus(line.amount.abs());
      else additions = additions.plus(line.amount);
    } else deductions = deductions.plus(line.amount);
  }
  return { additions, deductions };
}

function inRanges(date: string, segments: readonly PaySegment[]): boolean {
  return segments.some((s) => s.from <= date && s.to >= date);
}

const LINE_SELECT = { id: true, kind: true, auto: true, label: true, days: true, amount: true, reason: true, waived: true, waiveReason: true, createdAt: true } as const;
const SLIP_SELECT = {
  id: true, employeeProfileId: true, contractVersionId: true, monthlySalary: true, dayRate: true, contractDays: true, basePay: true,
  additions: true, deductions: true, net: true, paidAt: true, paidById: true, paymentMethod: true, paymentReference: true, cashSessionId: true,
  employeeProfile: { select: { fullName: true, employeeNo: true, userId: true } },
  lines: { select: LINE_SELECT, orderBy: { createdAt: 'asc' as const } },
} as const;
type SlipRow = Prisma.PayrollSlipGetPayload<{ select: typeof SLIP_SELECT }>;

const PERIOD_SELECT = {
  id: true, branchId: true, year: true, month: true, currency: true, status: true, dayDivisor: true, total: true, excluded: true,
  calculatedById: true, calculatedAt: true, reviewedById: true, reviewedAt: true, approvedById: true, approvedAt: true, closedAt: true, returnNote: true,
  branch: { select: { name: true, timezone: true } },
  _count: { select: { slips: true } },
} as const;
type PeriodRow = Prisma.PayrollPeriodGetPayload<{ select: typeof PERIOD_SELECT }>;

const monthText = (year: number, month: number): string => `${year}-${String(month).padStart(2, '0')}`;

// One calculation at a time per branch and month. ADV-01: paying an advance takes the same lock, so it is either on the
// payslips being calculated or paid after them, and learns whether the month still takes it.
export async function lockPayrollMonth(tx: Tx, branchId: string, month: string): Promise<{ status: PayrollPeriodStatus } | null> {
  const [year, number] = month.split('-').map(Number);
  await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`payroll:${branchId}:${year}-${number}`}, 0))) AS "payroll_lock"`;
  const rows = await tx.$queryRaw<{ status: PayrollPeriodStatus }[]>`
    SELECT "status" FROM "payroll_periods" WHERE "branch_id" = ${branchId}::uuid AND "year" = ${year} AND "month" = ${number} FOR SHARE`;
  return rows[0] ?? null;
}

// ADV-01: who a branch pays in a month, and the base pay of the whole month before any line of the payslip.
export interface Payee {
  employeeProfileId: string;
  fullName: string;
  userId: string | null;
  basePay: Decimal;
}

interface Candidate {
  employeeProfileId: string;
  fullName: string;
  userId: string | null;
  segments: PaySegment[];
}

// HR-PAYROLL-05 (owner approval 2026-12-17): monthly payroll per paying branch, in the branch currency. Calculate,
// review by someone else, approve (organization level; freezes the month and posts debit 5100 / credit 2100 through
// LedgerService), then pay each payslip once (debit 2100 / credit cash, bank or wallet). The month closes when every
// payslip with something to pay is paid. Every option is a setting the owner changes from Settings.
@Injectable()
export class PayrollService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
    private readonly shifts: ShiftsService,
  ) {}

  async settings(db: Db = this.prisma): Promise<PayrollSettingsResponse> {
    const row = await db.payrollSettings.findUnique({ where: { id: 1 } });
    return {
      dayDivisor: row?.dayDivisor ?? 'THIRTY', cashSource: row?.cashSource ?? 'OUTSIDE_DRAWER',
      deductUnpaidLeave: row?.deductUnpaidLeave ?? true, deductAbsence: row?.deductAbsence ?? true,
      staffSeePayslips: row?.staffSeePayslips ?? true, referenceRequired: row?.referenceRequired ?? true,
      reviewerMayApprove: row?.reviewerMayApprove ?? false, updatedAt: (row?.updatedAt ?? new Date(0)).toISOString(),
    };
  }

  async updateSettings(actor: StaffContext, dto: UpdatePayrollSettingsDto): Promise<PayrollSettingsResponse> {
    return this.prisma.$transaction(async (tx) => {
      const data = {
        ...(dto.dayDivisor !== undefined ? { dayDivisor: dto.dayDivisor } : {}),
        ...(dto.cashSource !== undefined ? { cashSource: dto.cashSource } : {}),
        ...(dto.deductUnpaidLeave !== undefined ? { deductUnpaidLeave: dto.deductUnpaidLeave } : {}),
        ...(dto.deductAbsence !== undefined ? { deductAbsence: dto.deductAbsence } : {}),
        ...(dto.staffSeePayslips !== undefined ? { staffSeePayslips: dto.staffSeePayslips } : {}),
        ...(dto.referenceRequired !== undefined ? { referenceRequired: dto.referenceRequired } : {}),
        ...(dto.reviewerMayApprove !== undefined ? { reviewerMayApprove: dto.reviewerMayApprove } : {}),
        updatedById: actor.userId,
      };
      await tx.payrollSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
      const saved = await this.settings(tx);
      await this.audit.record({ action: 'HR_PAYROLL_SETTINGS_UPDATED', entity: 'payroll_settings', entityId: '1', data: { ...saved } }, tx);
      return saved;
    });
  }

  async list(actor: StaffContext, branchId: string, year?: number): Promise<PayrollPeriodSummary[]> {
    if (!inBranchScope(actor, branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    const rows = await this.prisma.payrollPeriod.findMany({
      where: { branchId, ...(year ? { year } : {}) },
      select: PERIOD_SELECT,
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
      take: 60,
    });
    const unpaid = await this.unpaidCounts(this.prisma, rows.map((r) => r.id));
    const names = await this.names(this.prisma, rows.flatMap((r) => [r.calculatedById, r.reviewedById, r.approvedById]));
    return rows.map((r) => this.summary(r, unpaid.get(r.id) ?? 0, names));
  }

  async get(actor: StaffContext, id: string, now = new Date()): Promise<PayrollPeriodResponse> {
    const period = await this.prisma.payrollPeriod.findUnique({ where: { id }, select: { branchId: true } });
    if (!period || !inBranchScope(actor, period.branchId)) throw new NotFoundException('Payroll month not found');
    return this.response(this.prisma, actor, id, now);
  }

  async calculate(actor: StaffContext, dto: CalculatePayrollDto, now = new Date()): Promise<PayrollPeriodResponse> {
    if (!inBranchScope(actor, dto.branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    const id = await this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findFirst({ where: { id: dto.branchId, isActive: true }, select: { id: true, currency: true, timezone: true } });
      if (!branch) throw new BadRequestException('Unknown or inactive branch');
      const range = monthRange(dto.year, dto.month);
      if (range.from > todayIn(branch.timezone, now)) throw new BadRequestException('A month is calculated from its first day on');
      await lockPayrollMonth(tx, dto.branchId, monthText(dto.year, dto.month));
      const existing = await tx.payrollPeriod.findUnique({
        where: { branchId_year_month: { branchId: dto.branchId, year: dto.year, month: dto.month } },
        select: { id: true, status: true },
      });
      if (existing && existing.status !== 'CALCULATED') {
        throw new ConflictException(existing.status === 'REVIEWED'
          ? 'This month was already reviewed; return it to calculation before calculating again'
          : 'This month is approved; corrections go into the next month as an adjustment');
      }
      const settings = await this.settings(tx);
      const divisor = settings.dayDivisor === 'THIRTY' ? 30 : range.days;
      const { candidates, excluded } = await this.candidates(tx, branch, range.from, range.to);
      const ids = candidates.map((c) => c.employeeProfileId);
      const [absences, leaves] = await Promise.all([
        settings.deductAbsence ? this.absentDays(tx, ids, range.from, range.to, now) : Promise.resolve(new Map<string, Set<string>>()),
        settings.deductUnpaidLeave ? approvedLeaveDays(tx, ids, range.from, range.to) : Promise.resolve([]),
      ]);

      const period = existing
        ? await tx.payrollPeriod.update({
          where: { id: existing.id },
          data: { dayDivisor: settings.dayDivisor, currency: branch.currency, excluded: excluded as unknown as Prisma.InputJsonValue, calculatedById: actor.userId, calculatedAt: now, reviewedById: null, reviewedAt: null },
          select: { id: true },
        })
        : await tx.payrollPeriod.create({
          data: {
            branchId: dto.branchId, year: dto.year, month: dto.month, currency: branch.currency, dayDivisor: settings.dayDivisor,
            excluded: excluded as unknown as Prisma.InputJsonValue, calculatedById: actor.userId, calculatedAt: now,
          },
          select: { id: true },
        });

      // COMM-01: what this month held before is free again, then given out below.
      await freeCommissions(tx, period.id);
      // ADV-01: the same for the salary advances.
      await freeAdvances(tx, period.id);
      // PAY-EXTRAS-01: and for the approved overtime.
      await freeOvertime(tx, period.id);
      // TRN-TARGETS-01: and for the bonuses of trainers who reached their target.
      await freeTrainerBonuses(tx, period.id);
      // SALES-TEAM-01: and of sellers.
      await freeSalesBonuses(tx, period.id);
      // Payslips of people who no longer belong to this month go, with their lines.
      await tx.payrollSlip.deleteMany({ where: { periodId: period.id, employeeProfileId: { notIn: ids } } });

      const month = range.from.slice(0, 7);
      const allowances = await monthAllowances(tx, { branchId: dto.branchId, month, currency: branch.currency, employeeProfileIds: ids });
      const slips: { id: string; userId: string | null; employeeProfileId: string; monthlySalary: Decimal; allowances: Decimal }[] = [];
      for (const c of candidates) {
        const latest = c.segments[c.segments.length - 1];
        const dayRate = latest.amount.dividedBy(divisor).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
        const contractDays = c.segments.reduce((n, s) => n + s.days, 0);
        const base = basePay(c.segments, range.days, divisor);
        const slip = await tx.payrollSlip.upsert({
          where: { periodId_employeeProfileId: { periodId: period.id, employeeProfileId: c.employeeProfileId } },
          create: {
            periodId: period.id, employeeProfileId: c.employeeProfileId, contractVersionId: latest.versionId, monthlySalary: money(latest.amount),
            dayRate, contractDays, basePay: base, net: base,
          },
          update: { contractVersionId: latest.versionId, monthlySalary: money(latest.amount), dayRate, contractDays, basePay: base },
          select: { id: true },
        });
        const absent = [...(absences.get(c.employeeProfileId) ?? [])].filter((d) => inRanges(d, c.segments)).length;
        const unpaid = leaves.filter((l) => l.employeeProfileId === c.employeeProfileId && !l.paid && inRanges(l.date, c.segments));
        const unpaidDays = new Set(unpaid.map((l) => l.date)).size;
        await this.setAutoLine(tx, slip.id, 'ABSENCE', absent, dayRate, actor.userId);
        await this.setAutoLine(tx, slip.id, 'UNPAID_LEAVE', unpaidDays, dayRate, actor.userId);
        const own = allowances.filter((a) => a.employeeProfileId === c.employeeProfileId);
        await setAllowanceLines(tx, slip.id, own.map((a) => ({ id: a.id, name: a.name, amount: allowancePay(a.amount, contractDays, range.days, divisor) })), actor.userId);
        slips.push({
          id: slip.id, userId: c.userId, employeeProfileId: c.employeeProfileId, monthlySalary: latest.amount,
          allowances: own.reduce((sum, a) => sum.plus(a.amount), ZERO),
        });
      }
      const commissions = await claimCommissions(tx, { branchId: dto.branchId, month, currency: branch.currency, slips });
      const advances = await claimAdvances(tx, { branchId: dto.branchId, month, slips });
      const overtime = await claimOvertime(tx, { branchId: dto.branchId, month, currency: branch.currency, dayDivisor: divisor, slips });
      const trainerBonuses = await claimTrainerBonuses(tx, { month, currency: branch.currency, slips }, now);
      const salesBonuses = await claimSalesBonuses(tx, { month, currency: branch.currency, slips }, now);
      for (const slip of slips) {
        await this.setSumLine(tx, slip.id, 'COMMISSION', commissions.get(slip.id) ?? ZERO, actor.userId);
        await this.setSumLine(tx, slip.id, 'ADVANCE', advances.get(slip.id) ?? ZERO, actor.userId);
        await this.setSumLine(tx, slip.id, 'OVERTIME', overtime.get(slip.id) ?? ZERO, actor.userId);
        const [trained, sold] = [trainerBonuses.get(slip.id) ?? ZERO, salesBonuses.get(slip.id) ?? ZERO];
        await this.setSumLine(tx, slip.id, 'BONUS', trained.plus(sold), actor.userId, bonusLabel(trained, sold));
        await this.refreshSlip(tx, slip.id);
      }
      await this.refreshTotal(tx, period.id);
      await this.audit.record({
        action: existing ? 'HR_PAYROLL_RECALCULATED' : 'HR_PAYROLL_CALCULATED', entity: 'payroll_period', entityId: period.id, branchId: dto.branchId,
        data: { year: dto.year, month: dto.month, slips: candidates.length, excluded: excluded.length, dayDivisor: settings.dayDivisor },
      }, tx);
      return period.id;
    }, { timeout: 30_000 });
    return this.response(this.prisma, actor, id, now);
  }

  async addLine(actor: StaffContext, periodId: string, dto: AddPayrollLineDto, now = new Date()): Promise<PayrollPeriodResponse> {
    const signed = dto.amount.startsWith('-');
    if (signed && dto.kind !== 'ADJUSTMENT') throw new BadRequestException('Only an adjustment may be negative');
    if (!PAYROLL_AMOUNT.test(signed ? dto.amount.slice(1) : dto.amount)) throw new BadRequestException('Invalid amount');
    const amount = dec(dto.amount);
    if (amount.isZero()) throw new BadRequestException('A line needs an amount');
    await this.prisma.$transaction(async (tx) => {
      const period = await this.lockEditable(tx, actor, periodId);
      const slip = await tx.payrollSlip.findFirst({ where: { id: dto.slipId, periodId }, select: { id: true, employeeProfile: { select: { userId: true } } } });
      if (!slip) throw new NotFoundException('Payslip not found in this month');
      if (slip.employeeProfile.userId === actor.userId) throw new ForbiddenException('Nobody changes their own payslip');
      const line = await tx.payrollSlipLine.create({
        data: { slipId: slip.id, kind: dto.kind, label: dto.label, amount, reason: dto.reason, createdById: actor.userId },
        select: { id: true },
      });
      await this.refreshSlip(tx, slip.id);
      await this.refreshTotal(tx, periodId);
      await tx.payrollPeriod.update({ where: { id: periodId }, data: { calculatedById: actor.userId, calculatedAt: now } });
      await this.audit.record({
        action: 'HR_PAYROLL_LINE_ADDED', entity: 'payroll_slip_line', entityId: line.id, branchId: period.branchId,
        data: { periodId, slipId: slip.id, kind: dto.kind, amount: fmt(amount) },
      }, tx);
    });
    return this.response(this.prisma, actor, periodId, now);
  }

  // A manual line is deleted; an automatic one is kept and marked waived, so a new calculation keeps it waived.
  async removeLine(actor: StaffContext, periodId: string, lineId: string, reason: string, now = new Date()): Promise<PayrollPeriodResponse> {
    await this.prisma.$transaction(async (tx) => {
      const period = await this.lockEditable(tx, actor, periodId);
      const line = await tx.payrollSlipLine.findFirst({
        where: { id: lineId, slip: { periodId } },
        select: { id: true, auto: true, kind: true, amount: true, waived: true, slipId: true, slip: { select: { employeeProfile: { select: { userId: true } } } } },
      });
      if (!line) throw new NotFoundException('Line not found in this month');
      if (line.slip.employeeProfile.userId === actor.userId) throw new ForbiddenException('Nobody changes their own payslip');
      if (line.auto) {
        if (line.waived) throw new BadRequestException('This deduction was already removed');
        await tx.payrollSlipLine.update({ where: { id: lineId }, data: { waived: true, waiveReason: reason } });
        // ADV-01: the employee still owes an advance taken off a payslip, so it waits for the next month's.
        if (line.kind === 'ADVANCE') await postponeAdvances(tx, line.slipId);
      } else {
        await tx.payrollSlipLine.delete({ where: { id: lineId } });
      }
      await this.refreshSlip(tx, line.slipId);
      await this.refreshTotal(tx, periodId);
      await tx.payrollPeriod.update({ where: { id: periodId }, data: { calculatedById: actor.userId, calculatedAt: now } });
      await this.audit.record({
        action: line.auto ? 'HR_PAYROLL_DEDUCTION_WAIVED' : 'HR_PAYROLL_LINE_REMOVED', entity: 'payroll_slip_line', entityId: lineId, branchId: period.branchId,
        data: { periodId, slipId: line.slipId, kind: line.kind, amount: fmt(line.amount), reason },
      }, tx);
    });
    return this.response(this.prisma, actor, periodId, now);
  }

  async review(actor: StaffContext, periodId: string, now = new Date()): Promise<PayrollPeriodResponse> {
    await this.prisma.$transaction(async (tx) => {
      const period = await this.lock(tx, actor, periodId);
      if (period.status !== 'CALCULATED') throw new ConflictException('Only a calculated month waits for review');
      if (period.calculatedById === actor.userId) throw new ForbiddenException('Nobody reviews their own calculation');
      await this.assertNotInMonth(tx, actor, periodId, 'Nobody reviews a month that holds their own payslip');
      const missing = await missingAdvances(tx, { id: periodId, branchId: period.branchId, month: monthText(period.year, period.month) });
      if (missing > 0) throw new ConflictException(`${missing} salary advance(s) are not on the payslips of this month; calculate it again`);
      const of = { id: periodId, branchId: period.branchId, month: monthText(period.year, period.month), currency: period.currency };
      if (await overtimeChanged(tx, of)) throw new ConflictException('The approved overtime of this month changed after it was calculated; calculate it again');
      if (await allowancesChanged(tx, of)) throw new ConflictException('The fixed allowances of this month changed after it was calculated; calculate it again');
      if (await trainerBonusesChanged(tx, of, now)) throw new ConflictException('The trainer bonuses of this month changed after it was calculated; calculate it again');
      if (await salesBonusesChanged(tx, of, now)) throw new ConflictException('The sales bonuses of this month changed after it was calculated; calculate it again');
      await tx.payrollPeriod.update({ where: { id: periodId }, data: { status: 'REVIEWED', reviewedById: actor.userId, reviewedAt: now, returnNote: null } });
      await this.audit.record({ action: 'HR_PAYROLL_REVIEWED', entity: 'payroll_period', entityId: periodId, branchId: period.branchId, data: { total: fmt(period.total) } }, tx);
    });
    return this.response(this.prisma, actor, periodId, now);
  }

  async returnToCalculation(actor: StaffContext, periodId: string, note: string, now = new Date()): Promise<PayrollPeriodResponse> {
    await this.prisma.$transaction(async (tx) => {
      const period = await this.lock(tx, actor, periodId);
      if (period.status !== 'REVIEWED') throw new ConflictException('Only a reviewed month can be returned to calculation');
      await tx.payrollPeriod.update({ where: { id: periodId }, data: { status: 'CALCULATED', reviewedById: null, reviewedAt: null, returnNote: note } });
      await this.audit.record({ action: 'HR_PAYROLL_RETURNED', entity: 'payroll_period', entityId: periodId, branchId: period.branchId, data: { note } }, tx);
    });
    return this.response(this.prisma, actor, periodId, now);
  }

  async approve(actor: StaffContext, periodId: string, now = new Date()): Promise<PayrollPeriodResponse> {
    await this.prisma.$transaction(async (tx) => {
      const period = await this.lock(tx, actor, periodId);
      if (period.status !== 'REVIEWED') throw new ConflictException('Only a reviewed month can be approved');
      const settings = await this.settings(tx);
      if (period.calculatedById === actor.userId) throw new ForbiddenException('Nobody approves a month they calculated');
      if (period.reviewedById === actor.userId && !settings.reviewerMayApprove) {
        throw new ForbiddenException('The reviewer does not approve the same month; turn this on in payroll settings if you want it');
      }
      await this.assertNotInMonth(tx, actor, periodId, 'Nobody approves a month that holds their own payslip');
      const range = monthRange(period.year, period.month);
      if (todayIn(period.branch.timezone, now) <= range.to) throw new BadRequestException(`This month ends on ${range.to}; approve it after that day`);
      const slips = await tx.payrollSlip.findMany({ where: { periodId }, select: { id: true, net: true } });
      if (slips.length === 0) throw new BadRequestException('This month has no payslips to approve');
      const negative = slips.filter((s) => s.net.isNegative()).length;
      if (negative > 0) throw new BadRequestException(`${negative} payslip(s) have more deductions than pay; fix them before approval`);
      const total = slips.reduce((sum, s) => sum.plus(s.net), ZERO);
      // ADV-01: what was paid early is pay as well. The whole pay is the expense; the advances close what the staff owe
      // and the rest is what is left to pay.
      const advances = await heldAdvances(tx, periodId);
      const onSlips = await tx.payrollSlipLine.aggregate({ where: { slip: { periodId }, kind: 'ADVANCE', waived: false }, _sum: { amount: true } });
      if (!advances.equals(onSlips._sum.amount ?? ZERO)) throw new ConflictException('The salary advances on the payslips changed; return the month and calculate it again');
      // PAY-EXTRAS-01: an allowance approved or stopped since the review belongs to this month too. Overtime approved since
      // then is paid with the next one.
      if (await allowancesChanged(tx, { id: periodId, branchId: period.branchId, month: monthText(period.year, period.month), currency: period.currency })) {
        throw new ConflictException('The fixed allowances of this month changed after it was reviewed; return the month and calculate it again');
      }
      // TRN-TARGETS-01: a month pays its own targets only, so one reached since the review belongs to it too.
      if (await trainerBonusesChanged(tx, { id: periodId, month: monthText(period.year, period.month), currency: period.currency }, now)) {
        throw new ConflictException('The trainer bonuses of this month changed after it was reviewed; return the month and calculate it again');
      }
      // SALES-TEAM-01: the same for the sellers' targets.
      if (await salesBonusesChanged(tx, { id: periodId, month: monthText(period.year, period.month), currency: period.currency }, now)) {
        throw new ConflictException('The sales bonuses of this month changed after it was reviewed; return the month and calculate it again');
      }
      const cost = total.plus(advances);
      const entryId = cost.isZero() ? null : await this.ledger.post(tx, {
        branchId: period.branchId, currency: period.currency, sourceType: 'PAYROLL_ACCRUAL', sourceId: periodId,
        memo: `payroll ${monthText(period.year, period.month)}`, createdById: actor.userId,
        lines: [
          { account: ACCOUNTS.SALARIES_EXPENSE, debit: cost },
          ...(total.isZero() ? [] : [{ account: ACCOUNTS.SALARIES_PAYABLE, credit: total }]),
          ...(advances.isZero() ? [] : [{ account: ACCOUNTS.STAFF_ADVANCES, credit: advances }]),
        ],
      });
      const nothingToPay = slips.every((s) => s.net.isZero());
      await tx.payrollPeriod.update({
        where: { id: periodId },
        data: { status: nothingToPay ? 'CLOSED' : 'APPROVED', approvedById: actor.userId, approvedAt: now, accrualEntryId: entryId, total, ...(nothingToPay ? { closedAt: now } : {}) },
      });
      await this.audit.record({
        action: 'HR_PAYROLL_APPROVED', entity: 'payroll_period', entityId: periodId, branchId: period.branchId,
        data: { total: fmt(total), advances: fmt(advances), currency: period.currency, slips: slips.length, journalEntryId: entryId },
      }, tx);
    });
    return this.response(this.prisma, actor, periodId, now);
  }

  async pay(actor: StaffContext, periodId: string, slipId: string, dto: PayPayrollDto, now = new Date()): Promise<PayrollPeriodResponse> {
    await this.prisma.$transaction(async (tx) => {
      const period = await this.lockForPayment(tx, actor, periodId);
      const settings = await this.settings(tx);
      const slip = await tx.payrollSlip.findFirst({ where: { id: slipId, periodId }, select: { id: true } });
      if (!slip) throw new NotFoundException('Payslip not found in this month');
      await this.paySlip(tx, actor, period, settings, slip.id, dto, now);
      await this.closeIfPaid(tx, periodId, now);
    });
    return this.response(this.prisma, actor, periodId, now);
  }

  // Pays every unpaid payslip with something to pay, except the caller's own.
  async payAll(actor: StaffContext, periodId: string, dto: PayPayrollDto, now = new Date()): Promise<PayrollPeriodResponse> {
    await this.prisma.$transaction(async (tx) => {
      const period = await this.lockForPayment(tx, actor, periodId);
      const settings = await this.settings(tx);
      const slips = await tx.payrollSlip.findMany({
        where: { periodId, paidAt: null, net: { gt: 0 }, NOT: { employeeProfile: { userId: actor.userId } } },
        select: { id: true },
      });
      if (slips.length === 0) throw new BadRequestException('Nothing left to pay that you may pay');
      for (const slip of slips) await this.paySlip(tx, actor, period, settings, slip.id, dto, now);
      await this.closeIfPaid(tx, periodId, now);
    }, { timeout: 30_000 });
    return this.response(this.prisma, actor, periodId, now);
  }

  // The caller's own payslips of approved months, when the owner lets staff see them.
  async mine(actor: StaffContext, year: number): Promise<MyPayrollResponse> {
    if (actor.roles.length === 1 && actor.roles[0] === 'KIOSK') throw new ForbiddenException('The kiosk has no payslips');
    const settings = await this.settings();
    if (!settings.staffSeePayslips) return { visible: false, year, slips: [] };
    const profile = await this.prisma.employeeProfile.findUnique({ where: { userId: actor.userId }, select: { id: true } });
    if (!profile) return { visible: true, year, slips: [] };
    const rows = await this.prisma.payrollSlip.findMany({
      where: { employeeProfileId: profile.id, period: { year, status: { in: ['APPROVED', 'CLOSED'] } } },
      select: { ...SLIP_SELECT, period: { select: { id: true, year: true, month: true, currency: true, status: true, branch: { select: { name: true } } } } },
      orderBy: [{ period: { month: 'desc' } }],
    });
    const names = await this.names(this.prisma, rows.map((r) => r.paidById));
    return {
      visible: true, year,
      slips: rows.map((r) => ({
        ...this.slip(r, names), periodId: r.period.id, branchName: r.period.branch.name, year: r.period.year, month: r.period.month,
        currency: r.period.currency, status: r.period.status,
      })),
    };
  }

  // HR-SCREENS-06: the payslip tab of an employee file: the last twelve approved or closed months, from the
  // branches whose payroll the reader may see. Never a month still being calculated or reviewed.
  async slipsFor(profileId: string, branchIds: readonly string[] | 'all'): Promise<MyPayrollResponse['slips']> {
    const rows = await this.prisma.payrollSlip.findMany({
      where: {
        employeeProfileId: profileId,
        period: { status: { in: ['APPROVED', 'CLOSED'] }, ...(branchIds === 'all' ? {} : { branchId: { in: [...branchIds] } }) },
      },
      select: { ...SLIP_SELECT, period: { select: { id: true, year: true, month: true, currency: true, status: true, branch: { select: { name: true } } } } },
      orderBy: [{ period: { year: 'desc' } }, { period: { month: 'desc' } }],
      take: 12,
    });
    const names = await this.names(this.prisma, rows.map((r) => r.paidById));
    return rows.map((r) => ({
      ...this.slip(r, names), periodId: r.period.id, branchName: r.period.branch.name, year: r.period.year, month: r.period.month,
      currency: r.period.currency, status: r.period.status,
    }));
  }

  // ADV-01: the branch that pays somebody this month, by the same rule as below, or null.
  async payingBranch(db: Db, employeeProfileId: string, now: Date): Promise<string | null> {
    const placements = await db.employmentPlacement.findMany({
      where: { employeeProfileId, isPrimary: true },
      select: { branchId: true, startsOn: true, endsOn: true, branch: { select: { timezone: true } } },
      orderBy: { startsOn: 'desc' },
    });
    const paying = placements.find((p) => {
      const [year, month] = todayIn(p.branch.timezone, now).split('-').map(Number);
      const range = monthRange(year, month);
      return fromDbDate(p.startsOn) <= range.to && (p.endsOn === null || fromDbDate(p.endsOn) >= range.from);
    });
    return paying?.branchId ?? null;
  }

  async payees(db: Db, branch: { id: string; currency: string; timezone: string }, month: string): Promise<Payee[]> {
    const [year, number] = month.split('-').map(Number);
    const range = monthRange(year, number);
    const settings = await this.settings(db);
    const divisor = settings.dayDivisor === 'THIRTY' ? 30 : range.days;
    const { candidates } = await this.candidates(db, branch, range.from, range.to);
    return candidates.map((c) => ({ employeeProfileId: c.employeeProfileId, fullName: c.fullName, userId: c.userId, basePay: basePay(c.segments, range.days, divisor) }));
  }

  // Who this branch pays this month: the primary placement of the month's last placement day decides the paying
  // branch. Each needs an approved monthly contract salary in the branch currency.
  private async candidates(tx: Db, branch: { id: string; currency: string; timezone: string }, from: string, to: string): Promise<{ candidates: Candidate[]; excluded: PayrollExcluded[] }> {
    const placements = await tx.employmentPlacement.findMany({
      where: { isPrimary: true, startsOn: { lte: toDbDate(to) }, OR: [{ endsOn: null }, { endsOn: { gte: toDbDate(from) } }] },
      select: {
        employeeProfileId: true, branchId: true, startsOn: true,
        employmentPeriod: { select: { id: true, startsOn: true, employeeProfile: { select: { fullName: true, userId: true, employeeNo: true } } } },
      },
      orderBy: { startsOn: 'desc' },
    });
    const paying = new Map<string, (typeof placements)[number]>();
    for (const p of placements) if (!paying.has(p.employeeProfileId)) paying.set(p.employeeProfileId, p);
    const ours = [...paying.values()].filter((p) => p.branchId === branch.id);
    if (ours.length === 0) return { candidates: [], excluded: [] };

    const contracts = await tx.employeeContract.findMany({
      where: { employeeProfileId: { in: ours.map((p) => p.employeeProfileId) }, status: { in: ['ACTIVE', 'TERMINATED'] } },
      select: {
        id: true, employeeProfileId: true, terminatedAt: true, status: true, createdAt: true,
        versions: {
          where: { status: { in: ['APPROVED', 'SUPERSEDED'] }, startsOn: { lte: toDbDate(to) }, OR: [{ endsOn: null }, { endsOn: { gte: toDbDate(from) } }] },
          select: { id: true, startsOn: true, endsOn: true, compensationAmount: true, compensationCurrency: true, compensationFrequency: true, approvedAt: true },
        },
      },
    });
    const candidates: Candidate[] = [];
    const excluded: PayrollExcluded[] = [];
    for (const p of ours.sort((a, b) => a.employmentPeriod.employeeProfile.fullName.localeCompare(b.employmentPeriod.employeeProfile.fullName, 'ar'))) {
      const profile = p.employmentPeriod.employeeProfile;
      const own = contracts.filter((c) => c.employeeProfileId === p.employeeProfileId);
      const ends = new Map(own.map((c) => [c.id, c.terminatedAt ? todayIn(branch.timezone, c.terminatedAt) : null]));
      const versions: PayVersion[] = own.flatMap((c) => c.versions.filter((v) => v.approvedAt !== null).map((v) => ({
        id: v.id, contractId: c.id, startsOn: fromDbDate(v.startsOn), endsOn: v.endsOn ? fromDbDate(v.endsOn) : null,
        amount: v.compensationAmount, currency: v.compensationCurrency, frequency: v.compensationFrequency,
      })));
      const segments = paySegments(versions, ends, from, to);
      const used = versions.filter((v) => segments.some((s) => s.versionId === v.id));
      const open = own.filter((c) => c.status === 'ACTIVE').sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
      const out = (reason: PayrollExcluded['reason']) => excluded.push({
        employeeProfileId: p.employeeProfileId, employeeNo: profile.employeeNo, fullName: profile.fullName, reason,
        employmentPeriodId: p.employmentPeriod.id, employmentStartsOn: fromDbDate(p.employmentPeriod.startsOn), contractId: open?.id ?? null,
      });
      if (used.length === 0) out('NO_APPROVED_SALARY');
      else if (used.some((v) => v.amount === null)) out('NO_SALARY_AMOUNT');
      else if (used.some((v) => (v.frequency ?? '').toUpperCase() !== 'MONTHLY')) out('NOT_MONTHLY');
      else if (used.some((v) => v.currency !== branch.currency)) out('OTHER_CURRENCY');
      else candidates.push({ employeeProfileId: p.employeeProfileId, fullName: profile.fullName, userId: profile.userId, segments });
    }
    return { candidates, excluded };
  }

  // The days each employee missed a shift that has ended, with no clock-in, at any branch. Approved leave (paid or
  // not) is never an absence.
  private async absentDays(tx: Tx, employeeIds: string[], from: string, to: string, now: Date): Promise<Map<string, Set<string>>> {
    const result = new Map<string, Set<string>>();
    if (employeeIds.length === 0) return result;
    const window = { start: new Date(toDbDate(from).getTime() - 86_400_000 - MATCH_BEFORE_MS), end: new Date(toDbDate(addDays(to, 2)).getTime() + MATCH_AFTER_MS) };
    const [shiftRows, eventRows, leaveDays] = await Promise.all([
      tx.employeeShift.findMany({
        where: { employeeProfileId: { in: employeeIds }, workDate: { gte: toDbDate(from), lte: toDbDate(to) } },
        select: { id: true, employeeProfileId: true, branchId: true, workDate: true, name: true, color: true, startsAt: true, endsAt: true, breakMinutes: true, kind: true, overtimeAllowed: true, branch: { select: { timezone: true } } },
      }),
      tx.employeeAttendanceEvent.findMany({
        where: { employeeProfileId: { in: employeeIds }, voidedAt: null, occurredAt: { gte: window.start, lt: window.end } },
        select: { id: true, type: true, occurredAt: true, employeeProfileId: true, branchId: true },
        orderBy: { occurredAt: 'asc' },
      }),
      approvedLeaveDays(tx, employeeIds, from, to),
    ]);
    const onLeave = new Set(leaveDays.map((l) => `${l.employeeProfileId}:${l.date}`));
    const branchIds = [...new Set(shiftRows.map((s) => s.branchId))];
    for (const branchId of branchIds) {
      const settings = await this.shifts.settingsOf(tx, branchId);
      const grace = { lateMinutes: settings.lateGraceMinutes, earlyLeaveMinutes: settings.earlyLeaveGraceMinutes };
      for (const employeeId of employeeIds) {
        const own = shiftRows.filter((s) => s.branchId === branchId && s.employeeProfileId === employeeId);
        if (own.length === 0) continue;
        const timeZone = own[0].branch.timezone;
        const shiftLikes: ShiftLike[] = own.map((s) => ({ ...s, workDate: fromDbDate(s.workDate) }));
        const events: EventLike[] = eventRows.filter((e) => e.branchId === branchId && e.employeeProfileId === employeeId);
        for (const day of buildDayRows(shiftLikes, events, grace, now, (t) => todayIn(timeZone, t))) {
          if (day.status !== 'ABSENT' || day.workDate < from || day.workDate > to) continue;
          if (onLeave.has(`${employeeId}:${day.workDate}`)) continue;
          const set = result.get(employeeId) ?? new Set<string>();
          set.add(day.workDate);
          result.set(employeeId, set);
        }
      }
    }
    return result;
  }

  private async setAutoLine(tx: Tx, slipId: string, kind: 'ABSENCE' | 'UNPAID_LEAVE', days: number, dayRate: Decimal, userId: string): Promise<void> {
    const current = await tx.payrollSlipLine.findFirst({ where: { slipId, kind, auto: true }, select: { id: true } });
    if (days === 0) {
      if (current) await tx.payrollSlipLine.delete({ where: { id: current.id } });
      return;
    }
    const amount = money(dayRate.times(days));
    if (current) await tx.payrollSlipLine.update({ where: { id: current.id }, data: { days, amount } });
    else await tx.payrollSlipLine.create({ data: { slipId, kind, auto: true, label: AUTO_LABELS[kind], days, amount, createdById: userId } });
  }

  // COMM-01: one line for all the commissions of the payslip; what it is made of stays in commission_entries. Negative
  // when more was given back than earned. ADV-01: and one for all its salary advances, kept in salary_advances.
  // PAY-EXTRAS-01: and one for its approved overtime, kept in overtime_approvals. TRN-TARGETS-01: and one for the targets a
  // trainer reached, kept in trainer_target_bonuses, beside any bonus written by hand. SALES-TEAM-01: the targets a seller
  // reached, kept in sales_target_bonuses, are on that same line. Waived once, a line stays waived.
  private async setSumLine(tx: Tx, slipId: string, kind: 'COMMISSION' | 'ADVANCE' | 'OVERTIME' | 'BONUS', amount: Decimal, userId: string, label = AUTO_LABELS[kind]): Promise<void> {
    const current = await tx.payrollSlipLine.findFirst({ where: { slipId, kind, auto: true }, select: { id: true } });
    if (amount.isZero()) {
      if (current) await tx.payrollSlipLine.delete({ where: { id: current.id } });
      return;
    }
    if (current) await tx.payrollSlipLine.update({ where: { id: current.id }, data: { amount, label } });
    else await tx.payrollSlipLine.create({ data: { slipId, kind, auto: true, label, amount, createdById: userId } });
  }

  private async refreshSlip(tx: Tx, slipId: string): Promise<void> {
    const slip = await tx.payrollSlip.findUniqueOrThrow({ where: { id: slipId }, select: { basePay: true, lines: { select: { kind: true, amount: true, waived: true } } } });
    const totals = lineTotals(slip.lines);
    await tx.payrollSlip.update({
      where: { id: slipId },
      data: { additions: totals.additions, deductions: totals.deductions, net: slip.basePay.plus(totals.additions).minus(totals.deductions) },
    });
  }

  private async refreshTotal(tx: Tx, periodId: string): Promise<void> {
    const sum = await tx.payrollSlip.aggregate({ where: { periodId }, _sum: { net: true } });
    await tx.payrollPeriod.update({ where: { id: periodId }, data: { total: sum._sum.net ?? ZERO } });
  }

  private async paySlip(
    tx: Tx, actor: StaffContext, period: { id: string; branchId: string; currency: string }, settings: PayrollSettingsResponse,
    slipId: string, dto: PayPayrollDto, now: Date,
  ): Promise<void> {
    await tx.$queryRaw`SELECT id FROM "payroll_slips" WHERE id = ${slipId}::uuid FOR UPDATE`;
    const slip = await tx.payrollSlip.findUniqueOrThrow({ where: { id: slipId }, select: { id: true, net: true, paidAt: true, employeeProfileId: true, employeeProfile: { select: { userId: true } } } });
    if (slip.paidAt) throw new ConflictException('This payslip was already paid');
    if (slip.employeeProfile.userId === actor.userId) throw new ForbiddenException('Nobody pays their own payslip');
    if (!slip.net.greaterThan(0)) throw new BadRequestException('This payslip has nothing to pay');
    const reference = dto.reference && dto.reference.length > 0 ? dto.reference : null;
    if (dto.method !== 'CASH' && settings.referenceRequired && !reference) {
      throw new BadRequestException('A bank transfer or wallet payment needs its reference number (payroll settings)');
    }
    let cashSessionId: string | null = null;
    if (dto.method === 'CASH' && settings.cashSource === 'OPEN_DRAWER') {
      const session = await tx.cashSession.findFirst({ where: { branchId: period.branchId, openMarker: 'OPEN' }, select: { id: true } });
      if (!session) throw new ConflictException('Cash salaries come out of the open cash drawer (payroll settings); open this branch\'s drawer first');
      await tx.$queryRaw`SELECT id FROM "cash_sessions" WHERE id = ${session.id}::uuid FOR UPDATE`;
      cashSessionId = session.id;
    }
    const entryId = await this.ledger.post(tx, {
      branchId: period.branchId, currency: period.currency, sourceType: 'PAYROLL_PAYMENT', sourceId: slip.id,
      memo: `salary payment${reference ? ` ${reference}` : ''}`, createdById: actor.userId,
      lines: [{ account: ACCOUNTS.SALARIES_PAYABLE, debit: slip.net }, { account: METHOD_ACCOUNT[dto.method], credit: slip.net }],
    });
    await tx.payrollSlip.update({
      where: { id: slip.id },
      data: { paidAt: now, paidById: actor.userId, paymentMethod: dto.method, paymentReference: reference, cashSessionId, paymentEntryId: entryId },
    });
    await this.audit.record({
      action: 'HR_PAYROLL_PAID', entity: 'payroll_slip', entityId: slip.id, branchId: period.branchId,
      data: { periodId: period.id, employeeProfileId: slip.employeeProfileId, amount: fmt(slip.net), currency: period.currency, method: dto.method, fromDrawer: cashSessionId !== null, journalEntryId: entryId },
    }, tx);
  }

  private async closeIfPaid(tx: Tx, periodId: string, now: Date): Promise<void> {
    const left = await tx.payrollSlip.count({ where: { periodId, paidAt: null, net: { gt: 0 } } });
    if (left === 0) {
      await tx.payrollPeriod.update({ where: { id: periodId }, data: { status: 'CLOSED', closedAt: now } });
      await this.audit.record({ action: 'HR_PAYROLL_CLOSED', entity: 'payroll_period', entityId: periodId, data: {} }, tx);
    }
  }

  private async lock(tx: Tx, actor: StaffContext, periodId: string): Promise<PeriodRow> {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "payroll_periods" WHERE id = ${periodId}::uuid FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundException('Payroll month not found');
    const period = await tx.payrollPeriod.findUniqueOrThrow({ where: { id: periodId }, select: PERIOD_SELECT });
    if (!inBranchScope(actor, period.branchId)) throw new NotFoundException('Payroll month not found');
    return period;
  }

  private async lockEditable(tx: Tx, actor: StaffContext, periodId: string): Promise<PeriodRow> {
    const period = await this.lock(tx, actor, periodId);
    if (period.status !== 'CALCULATED') {
      throw new ConflictException(period.status === 'REVIEWED'
        ? 'This month was already reviewed; return it to calculation to change it'
        : 'This month is approved; corrections go into the next month as an adjustment');
    }
    return period;
  }

  private async lockForPayment(tx: Tx, actor: StaffContext, periodId: string): Promise<PeriodRow> {
    const period = await this.lock(tx, actor, periodId);
    if (period.status !== 'APPROVED') throw new ConflictException(period.status === 'CLOSED' ? 'Every payslip of this month is paid' : 'Only an approved month is paid');
    return period;
  }

  private async assertNotInMonth(tx: Tx, actor: StaffContext, periodId: string, message: string): Promise<void> {
    const own = await tx.payrollSlip.count({ where: { periodId, employeeProfile: { userId: actor.userId } } });
    if (own > 0) throw new ForbiddenException(message);
  }

  private async unpaidCounts(db: Db, periodIds: string[]): Promise<Map<string, number>> {
    if (periodIds.length === 0) return new Map();
    const rows = await db.payrollSlip.groupBy({ by: ['periodId'], where: { periodId: { in: periodIds }, paidAt: null, net: { gt: 0 } }, _count: { _all: true } });
    return new Map(rows.map((r) => [r.periodId, r._count._all]));
  }

  private async names(db: Db, ids: (string | null)[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((v): v is string => Boolean(v)))];
    if (unique.length === 0) return new Map();
    const people = await db.user.findMany({ where: { id: { in: unique } }, select: { id: true, fullName: true, phone: true } });
    return new Map(people.map((p) => [p.id, p.fullName ?? p.phone]));
  }

  private summary(r: PeriodRow, unpaid: number, names: Map<string, string>): PayrollPeriodSummary {
    const name = (id: string | null) => (id ? names.get(id) ?? null : null);
    return {
      id: r.id, branchId: r.branchId, branchName: r.branch.name, year: r.year, month: r.month, currency: r.currency, status: r.status,
      dayDivisor: r.dayDivisor, total: fmt(r.total), slipCount: r._count.slips, unpaidCount: unpaid,
      calculatedByName: name(r.calculatedById), calculatedAt: r.calculatedAt.toISOString(),
      reviewedByName: name(r.reviewedById), reviewedAt: r.reviewedAt?.toISOString() ?? null,
      approvedByName: name(r.approvedById), approvedAt: r.approvedAt?.toISOString() ?? null,
      closedAt: r.closedAt?.toISOString() ?? null, returnNote: r.returnNote,
    };
  }

  private slip(r: SlipRow, names: Map<string, string>): PayrollSlipResponse {
    return {
      id: r.id, employeeProfileId: r.employeeProfileId, employeeNo: r.employeeProfile.employeeNo, fullName: r.employeeProfile.fullName,
      employeeUserId: r.employeeProfile.userId, contractVersionId: r.contractVersionId, monthlySalary: fmt(r.monthlySalary), dayRate: r.dayRate.toFixed(4),
      contractDays: r.contractDays, basePay: fmt(r.basePay), additions: fmt(r.additions), deductions: fmt(r.deductions), net: fmt(r.net),
      paid: r.paidAt !== null, paidAt: r.paidAt?.toISOString() ?? null, paidByName: r.paidById ? names.get(r.paidById) ?? null : null,
      paymentMethod: r.paymentMethod, paymentReference: r.paymentReference, fromDrawer: r.cashSessionId !== null,
      lines: r.lines.map((l) => ({
        id: l.id, kind: l.kind, auto: l.auto, label: l.label, days: l.days, amount: fmt(l.amount), reason: l.reason, waived: l.waived,
        waiveReason: l.waiveReason, createdAt: l.createdAt.toISOString(),
      })),
    };
  }

  private async response(db: Db, actor: StaffContext, periodId: string, now: Date): Promise<PayrollPeriodResponse> {
    const period = await db.payrollPeriod.findUniqueOrThrow({ where: { id: periodId }, select: PERIOD_SELECT });
    const slips = await db.payrollSlip.findMany({ where: { periodId }, select: SLIP_SELECT });
    slips.sort((a, b) => a.employeeProfile.fullName.localeCompare(b.employeeProfile.fullName, 'ar'));
    const settings = await this.settings(db);
    const names = await this.names(db, [period.calculatedById, period.reviewedById, period.approvedById, ...slips.map((s) => s.paidById)]);
    const unpaid = slips.filter((s) => s.paidAt === null && s.net.greaterThan(0)).length;
    const range = monthRange(period.year, period.month);
    const monthEnded = todayIn(period.branch.timezone, now) > range.to;
    const inMonth = slips.some((s) => s.employeeProfile.userId === actor.userId);
    const can = (permission: Parameters<typeof hasPermission>[1]) => hasPermission(actor, permission, period.branchId);
    const blocked: string[] = [];
    const calculate = period.status === 'CALCULATED' && can('hr.payroll.calculate');
    let review = period.status === 'CALCULATED' && can('hr.payroll.review');
    if (review && period.calculatedById === actor.userId) { review = false; blocked.push('OWN_CALCULATION'); }
    if (review && inMonth) { review = false; blocked.push('OWN_PAYSLIP'); }
    let approve = period.status === 'REVIEWED' && can('hr.payroll.approve');
    if (approve && period.calculatedById === actor.userId) { approve = false; blocked.push('OWN_CALCULATION'); }
    if (approve && period.reviewedById === actor.userId && !settings.reviewerMayApprove) { approve = false; blocked.push('OWN_REVIEW'); }
    if (approve && inMonth) { approve = false; blocked.push('OWN_PAYSLIP'); }
    if (approve && !monthEnded) { approve = false; blocked.push('MONTH_NOT_ENDED'); }
    return {
      ...this.summary(period, unpaid, names),
      monthDays: range.days, monthEnded,
      excluded: (Array.isArray(period.excluded) ? period.excluded : []) as unknown as PayrollExcluded[],
      slips: slips.map((s) => this.slip(s, names)),
      actions: {
        calculate, editLines: calculate, review, returnToCalculation: period.status === 'REVIEWED' && can('hr.payroll.review'),
        approve, pay: period.status === 'APPROVED' && can('hr.payroll.disburse') && unpaid > 0, blocked: [...new Set(blocked)],
      },
    };
  }
}
