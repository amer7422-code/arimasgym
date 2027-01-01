import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { StaffClassification } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, assertOrganizationLevel, holdsAtOrganizationLevel, scopeForPermissions, type StaffContext } from '../auth/staff-scope';
import { addDays, fromDbDate, todayIn, toDbDate } from '../common/dates';
import { ZERO, fmt } from '../common/money';
import type { Permission } from '../common/permissions';
import { PrismaService } from '../prisma/prisma.service';
import { EmployeesService } from './employees.service';
import { LeavesService, type LeaveBalancesResponse } from './leaves.service';
import type { AssignmentResponse, DocumentResponse, WarningResponse } from './people/people.response';
import { StaffDocumentsService } from './people/staff-documents.service';
import { TrainingService } from './people/training.service';
import { WarningsService } from './people/warnings.service';
import { PayrollService, monthRange, type MyPayrollResponse } from './payroll.service';
import { employeesAt, toShiftResponse, type PlanEmployee, type PlannedShiftResponse } from './shifts.service';
import { StaffAttendanceService, type MyAttendanceResponse } from './staff-attendance.service';
import type { UpdateStaffScreenSettingsDto } from './staff-screens.dto';

// HR-SCREENS-06 (owner approval 2026-12-17, "ابنِ بهذا التصميم"): the full employee file, the staff reports and the
// trainer workspace. These read what the HR services already keep; nothing here writes HR records. Each part shows
// only when its switch in staff_screen_settings is on AND the reader holds its permission in a branch of the
// employee (or the report's branch). Actions inside the file call the existing HR routes, which check again.

export interface StaffScreenSettingsResponse {
  tabEmployment: boolean;
  tabContracts: boolean;
  tabAttendance: boolean;
  tabShifts: boolean;
  tabLeaves: boolean;
  tabPayslips: boolean;
  tabChangeLog: boolean;
  tabDocuments: boolean;
  tabWarnings: boolean;
  tabTraining: boolean;
  reportHeadcount: boolean;
  reportAttendance: boolean;
  reportLeaves: boolean;
  reportPayrollCost: boolean;
  trainerWorkspace: boolean;
}

const SETTING_KEYS = [
  'tabEmployment', 'tabContracts', 'tabAttendance', 'tabShifts', 'tabLeaves', 'tabPayslips', 'tabChangeLog',
  'tabDocuments', 'tabWarnings', 'tabTraining',
  'reportHeadcount', 'reportAttendance', 'reportLeaves', 'reportPayrollCost', 'trainerWorkspace',
] as const satisfies readonly (keyof StaffScreenSettingsResponse)[];

const DEFAULT_SETTINGS: StaffScreenSettingsResponse = Object.fromEntries(SETTING_KEYS.map((k) => [k, true])) as unknown as StaffScreenSettingsResponse;

// A section the reader may not see is null. `hidden` says the club turned it off, so the app can say so.
export interface FileSection<T> { hidden: boolean; data: T | null }

export interface EmployeeFileResponse {
  employee: {
    id: string;
    employeeNo: number;
    fullName: string;
    userId: string | null;
    account: { phone: string; email: string | null; status: string; gender: string | null; classifications: StaffClassification[]; hasPhoto: boolean } | null;
    teams: { id: string; name: string; branchId: string; isLead: boolean }[];
    current: { branchId: string; branchName: string; title: string | null; isPrimary: boolean; startsOn: string }[];
    startedOn: string | null;
  };
  // What the reader may do here; each action's route checks again.
  can: { editAccount: boolean; manageEmployment: boolean; approveContracts: boolean; submitContracts: boolean; readCompensation: boolean };
  employment: FileSection<{ periods: { id: string; startsOn: string; endsOn: string | null; placements: { id: string; branchId: string; branchName: string; title: string | null; isPrimary: boolean; startsOn: string; endsOn: string | null }[] }[] }>;
  contracts: FileSection<{ contracts: unknown[] }>;
  attendance: FileSection<{ from: string; to: string; rows: MyAttendanceResponse['rows']; summary: AttendanceSummary }>;
  shifts: FileSection<{ from: string; to: string; shifts: (PlannedShiftResponse & { branchId: string })[] }>;
  leaves: FileSection<Awaited<ReturnType<LeavesService['fileFor']>>>;
  payslips: FileSection<{ slips: MyPayrollResponse['slips'] }>;
  // HR-PEOPLE-09.
  documents: FileSection<{ documents: DocumentResponse[] }>;
  warnings: FileSection<{ warnings: WarningResponse[] }>;
  training: FileSection<{ training: AssignmentResponse[] }>;
  changeLog: FileSection<{ entries: { id: string; action: string; entity: string; actorName: string | null; branchId: string | null; at: string }[] }>;
}

export interface AttendanceSummary {
  days: number;
  present: number;
  absent: number;
  onLeave: number;
  lateDays: number;
  lateMinutes: number;
  earlyLeaveDays: number;
  workedMinutes: number;
}

export function summarizeAttendance(rows: readonly { status: string; lateMinutes: number; earlyLeaveMinutes: number; workedMinutes: number }[]): AttendanceSummary {
  const s: AttendanceSummary = { days: rows.length, present: 0, absent: 0, onLeave: 0, lateDays: 0, lateMinutes: 0, earlyLeaveDays: 0, workedMinutes: 0 };
  for (const r of rows) {
    if (r.status === 'PRESENT' || r.status === 'OPEN' || r.status === 'NO_CHECKOUT' || r.status === 'NO_CHECKIN') s.present += 1;
    if (r.status === 'ABSENT') s.absent += 1;
    if (r.status === 'ON_LEAVE') s.onLeave += 1;
    if (r.lateMinutes > 0) { s.lateDays += 1; s.lateMinutes += r.lateMinutes; }
    if (r.earlyLeaveMinutes > 0) s.earlyLeaveDays += 1;
    s.workedMinutes += r.workedMinutes;
  }
  return s;
}

export interface HeadcountReport {
  branchId: string;
  year: number;
  month: number;
  total: number;
  withLogin: number;
  activeLogin: number;
  disabledLogin: number;
  classifications: Record<StaffClassification, number>;
  teams: { id: string; name: string; members: number }[];
  joined: { employeeProfileId: string; fullName: string; startsOn: string }[];
  left: { employeeProfileId: string; fullName: string; endsOn: string }[];
}

export interface AttendanceReport {
  branchId: string;
  year: number;
  month: number;
  rows: { employee: PlanEmployee; summary: AttendanceSummary; corrections: number }[];
}

export interface PayrollCostReport {
  branchId: string;
  currency: string;
  year: number;
  months: { periodId: string; month: number; status: string; slips: number; paid: number; basePay: string; additions: string; deductions: string; net: string }[];
  totals: { basePay: string; additions: string; deductions: string; net: string };
}

export interface TrainerWorkspaceResponse {
  today: string;
  members: { subscriptionId: string; memberId: string; memberNo: number; memberName: string; planName: string; branchName: string; status: string; endDate: string; remainingSessions: number | null; trainerSessions: number | null; sessionsByCompletion: boolean; preferredTime: string | null; trainerNote: string | null; expiringSoon: boolean }[];
  todayRows: MyAttendanceResponse['rows'];
  onLeaveToday: boolean;
}

export const EXPIRING_SOON_DAYS = 7;
const FILE_ATTENDANCE_DAYS = 30;
const FILE_SHIFT_DAYS = 14;

@Injectable()
export class StaffScreensService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly employees: EmployeesService,
    private readonly attendance: StaffAttendanceService,
    private readonly leaves: LeavesService,
    private readonly payroll: PayrollService,
    private readonly documents: StaffDocumentsService,
    private readonly warnings: WarningsService,
    private readonly training: TrainingService,
  ) {}

  async settings(): Promise<StaffScreenSettingsResponse> {
    const row = await this.prisma.staffScreenSettings.findUnique({ where: { id: 1 } });
    if (!row) return { ...DEFAULT_SETTINGS };
    return Object.fromEntries(SETTING_KEYS.map((k) => [k, row[k]])) as unknown as StaffScreenSettingsResponse;
  }

  async updateSettings(actor: StaffContext, dto: UpdateStaffScreenSettingsDto): Promise<StaffScreenSettingsResponse> {
    assertOrganizationLevel(actor, 'hr.screens.manage');
    const before = await this.settings();
    const data: Partial<StaffScreenSettingsResponse> = {};
    for (const key of SETTING_KEYS) if (dto[key] !== undefined) data[key] = dto[key];
    await this.prisma.$transaction(async (tx) => {
      await tx.staffScreenSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data, updatedById: actor.userId }, update: { ...data, updatedById: actor.userId } });
      const changed = Object.fromEntries(Object.entries(data).filter(([k, v]) => before[k as keyof StaffScreenSettingsResponse] !== v));
      await this.audit.record({ action: 'HR_STAFF_SCREENS_SETTINGS_UPDATED', entity: 'staff_screen_settings', entityId: '1', data: { changed } }, tx);
    });
    return this.settings();
  }

  // The branches of this employee where the reader holds hr.employee.read and `permission`; 'all' when both are
  // held organization-wide. Null when none.
  private sectionBranches(actor: StaffContext, employeeBranchIds: readonly string[], permission: Permission): readonly string[] | 'all' | null {
    const scope = scopeForPermissions(actor, ['hr.employee.read', permission]);
    if (scope.kind === 'all') return 'all';
    const ids = scope.branchIds.filter((id) => employeeBranchIds.includes(id));
    return ids.length > 0 ? ids : null;
  }

  async file(actor: StaffContext, id: string, now = new Date()): Promise<EmployeeFileResponse> {
    const visible = await this.employees.get(actor, id); // 404 outside the reader's branches
    const settings = await this.settings();
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { id },
      select: {
        id: true, employeeNo: true, fullName: true, userId: true,
        user: { select: { phone: true, email: true, status: true, gender: true, staffClassifications: true, staffPhoto: { select: { userId: true } }, staffTeamMemberships: { where: { team: { archivedAt: null } }, select: { isLead: true, team: { select: { id: true, name: true, branchId: true } } } } } },
        employmentPeriods: { orderBy: { startsOn: 'desc' }, select: { id: true, startsOn: true, endsOn: true, placements: { orderBy: { startsOn: 'desc' }, select: { id: true, branchId: true, title: true, isPrimary: true, startsOn: true, endsOn: true, branch: { select: { name: true } } } } } },
      },
    });
    if (!profile) throw new NotFoundException('Employee not found');
    const employeeBranchIds = [...new Set(profile.employmentPeriods.flatMap((p) => p.placements.map((pl) => pl.branchId)))];
    const visibleBranchIds = new Set(visible.employmentPeriods.flatMap((p) => p.placements.map((pl) => pl.branchId)));
    const readerBranch = (branchId: string): boolean => actor.branchScope.kind === 'all' || visibleBranchIds.has(branchId);
    const today = todayIn('UTC', now);

    const current = profile.employmentPeriods.flatMap((p) => p.placements)
      .filter((pl) => fromDbDate(pl.startsOn) <= today && (!pl.endsOn || fromDbDate(pl.endsOn) >= today) && readerBranch(pl.branchId))
      .map((pl) => ({ branchId: pl.branchId, branchName: pl.branch.name, title: pl.title, isPrimary: pl.isPrimary, startsOn: fromDbDate(pl.startsOn) }));
    const firstPeriod = profile.employmentPeriods[profile.employmentPeriods.length - 1];

    const inScope = (perm: Permission): boolean => this.sectionBranches(actor, employeeBranchIds, perm) !== null;
    const ownFile = profile.userId !== null && profile.userId === actor.userId;
    const can = {
      editAccount: profile.userId !== null && inScope('staff.update'),
      manageEmployment: inScope('hr.employment.manage'),
      approveContracts: holdsAtOrganizationLevel(actor, 'hr.contracts.approve') && !ownFile,
      submitContracts: holdsAtOrganizationLevel(actor, 'hr.contracts.submit'),
      readCompensation: holdsAtOrganizationLevel(actor, 'hr.compensation.read'),
    };

    const section = async <T>(on: boolean, allowed: boolean, load: () => Promise<T>): Promise<FileSection<T>> => {
      if (!on) return { hidden: true, data: null };
      if (!allowed) return { hidden: false, data: null };
      return { hidden: false, data: await load() };
    };

    const employment = await section(settings.tabEmployment, true, async () => ({
      periods: profile.employmentPeriods
        .map((p) => ({
          id: p.id, startsOn: fromDbDate(p.startsOn), endsOn: p.endsOn ? fromDbDate(p.endsOn) : null,
          placements: p.placements.filter((pl) => readerBranch(pl.branchId)).map((pl) => ({
            id: pl.id, branchId: pl.branchId, branchName: pl.branch.name, title: pl.title, isPrimary: pl.isPrimary,
            startsOn: fromDbDate(pl.startsOn), endsOn: pl.endsOn ? fromDbDate(pl.endsOn) : null,
          })),
        }))
        .filter((p) => p.placements.length > 0),
    }));

    const contracts = await section(settings.tabContracts, holdsAtOrganizationLevel(actor, 'hr.contracts.read'), async () => {
      const rows = await this.prisma.employeeContract.findMany({
        where: { employeeProfileId: id },
        include: { versions: { orderBy: { version: 'desc' } } },
        orderBy: { createdAt: 'desc' },
      });
      return {
        contracts: rows.map((c) => ({
          ...c,
          versions: c.versions.map((v) => {
            if (can.readCompensation) return v;
            // Without the compensation read grant, no amount and no snapshot (snapshots may hold pay in any field).
            const safe: Partial<typeof v> = { ...v };
            delete safe.compensationType;
            delete safe.compensationAmount;
            delete safe.compensationCurrency;
            delete safe.compensationFrequency;
            delete safe.benefitsSnapshot;
            delete safe.termsSnapshot;
            return safe;
          }),
        })),
      };
    });

    const attendanceBranches = this.sectionBranches(actor, employeeBranchIds, 'hr.attendance.read');
    const attendance = await section(settings.tabAttendance, attendanceBranches !== null, async () => {
      const from = addDays(today, -(FILE_ATTENDANCE_DAYS - 1));
      const rows = await this.attendance.rowsFor(id, from, today, attendanceBranches ?? [], now);
      return { from, to: today, rows, summary: summarizeAttendance(rows) };
    });

    const shiftBranches = this.sectionBranches(actor, employeeBranchIds, 'hr.shifts.read');
    const shifts = await section(settings.tabShifts, shiftBranches !== null, async () => {
      const to = addDays(today, FILE_SHIFT_DAYS - 1);
      const rows = await this.prisma.employeeShift.findMany({
        where: { employeeProfileId: id, ...(shiftBranches === 'all' ? {} : { branchId: { in: [...(shiftBranches ?? [])] } }), workDate: { gte: toDbDate(today), lte: toDbDate(to) } },
        select: { id: true, employeeProfileId: true, branchId: true, templateId: true, workDate: true, name: true, color: true, startsAt: true, endsAt: true, breakMinutes: true, kind: true, overtimeAllowed: true },
        orderBy: { startsAt: 'asc' },
      });
      return { from: today, to, shifts: rows.map((r) => ({ ...toShiftResponse(r), branchId: r.branchId })) };
    });

    const leaveBranches = this.sectionBranches(actor, employeeBranchIds, 'hr.leaves.read');
    const leaves = await section(settings.tabLeaves, leaveBranches !== null, () => this.leaves.fileFor(id, Number(today.slice(0, 4)), leaveBranches ?? []));

    const payrollBranches = this.sectionBranches(actor, employeeBranchIds, 'hr.payroll.read');
    const payslips = await section(settings.tabPayslips, payrollBranches !== null, async () => ({ slips: await this.payroll.slipsFor(id, payrollBranches ?? []) }));

    const documents = await section(settings.tabDocuments, this.sectionBranches(actor, employeeBranchIds, 'hr.documents.read') !== null, async () => ({ documents: await this.documents.forEmployee(id, today) }));
    const warningBranches = this.sectionBranches(actor, employeeBranchIds, 'hr.warnings.read');
    const warnings = await section(settings.tabWarnings, warningBranches !== null, async () => ({ warnings: await this.warnings.forEmployee(actor, id, warningBranches ?? [], today) }));
    const trainingBranches = this.sectionBranches(actor, employeeBranchIds, 'hr.training.read');
    const training = await section(settings.tabTraining, trainingBranches !== null, async () => ({ training: await this.training.forEmployee(actor, id, trainingBranches ?? [], today) }));

    const auditBranches = this.sectionBranches(actor, employeeBranchIds, 'audit.read');
    const changeLog = await section(settings.tabChangeLog, auditBranches !== null, async () => {
      const contractIds = holdsAtOrganizationLevel(actor, 'hr.contracts.read')
        ? (await this.prisma.employeeContract.findMany({ where: { employeeProfileId: id }, select: { id: true } })).map((c) => c.id)
        : [];
      const placementIds = profile.employmentPeriods.flatMap((p) => [p.id, ...p.placements.map((pl) => pl.id)]);
      const entityIds = [id, ...(profile.userId ? [profile.userId] : []), ...placementIds, ...contractIds];
      const rows = await this.prisma.auditLog.findMany({
        where: {
          entityId: { in: entityIds },
          ...(auditBranches === 'all' ? {} : { OR: [{ branchId: null }, { branchId: { in: [...(auditBranches ?? [])] } }] }),
        },
        select: { id: true, action: true, entity: true, branchId: true, createdAt: true, actor: { select: { fullName: true, phone: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      return { entries: rows.map((r) => ({ id: r.id, action: r.action, entity: r.entity, actorName: r.actor ? (r.actor.fullName ?? r.actor.phone) : null, branchId: r.branchId, at: r.createdAt.toISOString() })) };
    });

    const user = profile.user;
    return {
      employee: {
        id: profile.id, employeeNo: profile.employeeNo, fullName: profile.fullName, userId: profile.userId,
        account: user ? { phone: user.phone, email: user.email, status: user.status, gender: user.gender, classifications: user.staffClassifications, hasPhoto: user.staffPhoto !== null } : null,
        teams: (user?.staffTeamMemberships ?? []).filter((m) => readerBranch(m.team.branchId)).map((m) => ({ id: m.team.id, name: m.team.name, branchId: m.team.branchId, isLead: m.isLead })),
        current,
        startedOn: firstPeriod ? fromDbDate(firstPeriod.startsOn) : null,
      },
      can, employment, contracts, attendance, shifts, leaves, payslips, documents, warnings, training, changeLog,
    };
  }

  private async requireReport(key: 'reportHeadcount' | 'reportAttendance' | 'reportLeaves' | 'reportPayrollCost'): Promise<void> {
    const settings = await this.settings();
    if (!settings[key]) throw new ForbiddenException('This report is turned off in the staff screen settings');
  }

  // Who works at the branch on the month's last day, and who joined or left the branch during the month.
  async headcount(actor: StaffContext, branchId: string, year: number, month: number): Promise<HeadcountReport> {
    assertBranch(actor, branchId);
    await this.requireReport('reportHeadcount');
    const { from, to } = monthRange(year, month);
    const placements = await this.prisma.employmentPlacement.findMany({
      where: { branchId, startsOn: { lte: toDbDate(to) }, OR: [{ endsOn: null }, { endsOn: { gte: toDbDate(from) } }] },
      select: {
        employeeProfileId: true, startsOn: true, endsOn: true,
        employmentPeriod: { select: { employeeProfile: { select: { fullName: true, userId: true, user: { select: { status: true, staffClassifications: true } } } } } },
      },
    });
    const atEnd = new Map<string, (typeof placements)[number]>();
    const joined = new Map<string, { employeeProfileId: string; fullName: string; startsOn: string }>();
    const left = new Map<string, { employeeProfileId: string; fullName: string; endsOn: string }>();
    for (const p of placements) {
      const name = p.employmentPeriod.employeeProfile.fullName;
      const starts = fromDbDate(p.startsOn);
      const ends = p.endsOn ? fromDbDate(p.endsOn) : null;
      if (!ends || ends >= to) atEnd.set(p.employeeProfileId, p);
      if (starts >= from && starts <= to && !joined.has(p.employeeProfileId)) joined.set(p.employeeProfileId, { employeeProfileId: p.employeeProfileId, fullName: name, startsOn: starts });
      if (ends && ends >= from && ends < to) left.set(p.employeeProfileId, { employeeProfileId: p.employeeProfileId, fullName: name, endsOn: ends });
    }
    for (const id of atEnd.keys()) left.delete(id);
    const classifications: Record<StaffClassification, number> = { TRAINER: 0, SALES: 0, ADMIN: 0, TEAM_LEAD: 0, OTHER: 0 };
    let withLogin = 0;
    let activeLogin = 0;
    const userIds: string[] = [];
    for (const p of atEnd.values()) {
      const user = p.employmentPeriod.employeeProfile.user;
      if (!user) continue;
      withLogin += 1;
      if (user.status === 'ACTIVE') activeLogin += 1;
      for (const c of user.staffClassifications) classifications[c] += 1;
      if (p.employmentPeriod.employeeProfile.userId) userIds.push(p.employmentPeriod.employeeProfile.userId);
    }
    const teams = await this.prisma.staffTeam.findMany({
      where: { branchId, archivedAt: null },
      select: { id: true, name: true, members: { where: { userId: { in: userIds } }, select: { userId: true } } },
      orderBy: { name: 'asc' },
    });
    return {
      branchId, year, month, total: atEnd.size, withLogin, activeLogin, disabledLogin: withLogin - activeLogin, classifications,
      teams: teams.map((t) => ({ id: t.id, name: t.name, members: t.members.length })),
      joined: [...joined.values()].sort((a, b) => a.startsOn.localeCompare(b.startsOn)),
      left: [...left.values()].sort((a, b) => a.endsOn.localeCompare(b.endsOn)),
    };
  }

  // Each person who worked at the branch in the month, with the month's attendance at this branch only.
  async attendanceMonth(actor: StaffContext, branchId: string, year: number, month: number, now = new Date()): Promise<AttendanceReport> {
    assertBranch(actor, branchId);
    await this.requireReport('reportAttendance');
    const range = monthRange(year, month);
    const today = todayIn('UTC', now);
    const to = range.to < today ? range.to : today;
    if (range.from > today) return { branchId, year, month, rows: [] };
    const employees = await employeesAt(this.prisma, branchId, range.from, to);
    const corrections = await this.prisma.employeeAttendanceCorrection.groupBy({
      by: ['employeeProfileId'],
      where: { branchId, createdAt: { gte: toDbDate(range.from), lt: toDbDate(addDays(to, 1)) } },
      _count: { _all: true },
    });
    const correctionCount = new Map(corrections.map((c) => [c.employeeProfileId, c._count._all]));
    const rows: AttendanceReport['rows'] = [];
    for (const employee of employees) {
      const days = await this.attendance.rowsFor(employee.employeeProfileId, range.from, to, [branchId], now);
      rows.push({ employee, summary: summarizeAttendance(days), corrections: correctionCount.get(employee.employeeProfileId) ?? 0 });
    }
    return { branchId, year, month, rows };
  }

  async leaveUsage(actor: StaffContext, branchId: string, year: number): Promise<LeaveBalancesResponse> {
    assertBranch(actor, branchId);
    await this.requireReport('reportLeaves');
    return this.leaves.balances(actor, branchId, year);
  }

  // Approved and closed payroll months of the branch, in the branch's currency. Months still being calculated or
  // reviewed are not a cost yet and are left out. One branch has one currency, so totals never mix currencies.
  // ADV-01: a salary advance on a payslip was paid earlier, so it is part of the cost and not a deduction from it.
  async payrollCost(actor: StaffContext, branchId: string, year: number): Promise<PayrollCostReport> {
    assertBranch(actor, branchId);
    await this.requireReport('reportPayrollCost');
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { currency: true } });
    if (!branch) throw new NotFoundException('Branch not found');
    const periods = await this.prisma.payrollPeriod.findMany({
      where: { branchId, year, status: { in: ['APPROVED', 'CLOSED'] } },
      select: { id: true, month: true, status: true, currency: true, slips: { select: { basePay: true, additions: true, deductions: true, net: true, paidAt: true, lines: { where: { kind: 'ADVANCE', waived: false }, select: { amount: true } } } } },
      orderBy: { month: 'asc' },
    });
    const totals = { basePay: ZERO, additions: ZERO, deductions: ZERO, net: ZERO };
    const months = periods.filter((p) => p.currency === branch.currency).map((p) => {
      const sum = { basePay: ZERO, additions: ZERO, deductions: ZERO, net: ZERO };
      for (const s of p.slips) {
        sum.basePay = sum.basePay.plus(s.basePay);
        sum.additions = sum.additions.plus(s.additions);
        const advances = s.lines.reduce((total, line) => total.plus(line.amount), ZERO);
        sum.deductions = sum.deductions.plus(s.deductions).minus(advances);
        sum.net = sum.net.plus(s.net).plus(advances);
      }
      totals.basePay = totals.basePay.plus(sum.basePay);
      totals.additions = totals.additions.plus(sum.additions);
      totals.deductions = totals.deductions.plus(sum.deductions);
      totals.net = totals.net.plus(sum.net);
      return {
        periodId: p.id, month: p.month, status: p.status, slips: p.slips.length, paid: p.slips.filter((s) => s.paidAt !== null).length,
        basePay: fmt(sum.basePay), additions: fmt(sum.additions), deductions: fmt(sum.deductions), net: fmt(sum.net),
      };
    });
    return {
      branchId, currency: branch.currency, year, months,
      totals: { basePay: fmt(totals.basePay), additions: fmt(totals.additions), deductions: fmt(totals.deductions), net: fmt(totals.net) },
    };
  }

  // The trainer's own members (subscriptions where they are the trainer), and their own day. A specialized view of
  // data the trainer can already open; no phone numbers or payments.
  async trainerWorkspace(actor: StaffContext, now = new Date()): Promise<TrainerWorkspaceResponse> {
    const settings = await this.settings();
    if (!settings.trainerWorkspace) throw new ForbiddenException('The trainer workspace is turned off in the staff screen settings');
    const user = await this.prisma.user.findUnique({ where: { id: actor.userId }, select: { staffClassifications: true, employeeProfile: { select: { id: true } } } });
    const isTrainer = actor.roles.includes('TRAINER') || (user?.staffClassifications ?? []).includes('TRAINER');
    if (!isTrainer) throw new ForbiddenException('The trainer workspace is for trainers');
    const today = todayIn('UTC', now);
    const soon = addDays(today, EXPIRING_SOON_DAYS);
    const subscriptions = await this.prisma.subscription.findMany({
      where: { trainerId: actor.userId, status: { in: ['ACTIVE', 'FROZEN'] }, endDate: { gte: toDbDate(today) } },
      select: {
        id: true, status: true, endDate: true, remainingSessions: true, remainingTrainerSessions: true, trainerSessionDeductionMode: true, preferredTime: true, trainerNote: true,
        member: { select: { id: true, memberNo: true, fullName: true } }, plan: { select: { name: true } }, soldAtBranch: { select: { name: true } },
      },
      orderBy: { endDate: 'asc' },
      take: 200,
    });
    const profileId = user?.employeeProfile?.id ?? null;
    const todayRows = profileId ? await this.attendance.rowsFor(profileId, today, today, 'all', now) : [];
    return {
      today,
      members: subscriptions.map((s) => {
        const endDate = fromDbDate(s.endDate);
        return {
          subscriptionId: s.id, memberId: s.member.id, memberNo: s.member.memberNo, memberName: s.member.fullName, planName: s.plan.name,
          branchName: s.soldAtBranch.name, status: s.status, endDate, remainingSessions: s.remainingSessions,
          // TRN-SESS-01: the trainer records a completed session here when the package takes sessions on completion.
          trainerSessions: s.remainingTrainerSessions, sessionsByCompletion: s.trainerSessionDeductionMode === 'ON_TRAINING_COMPLETION', preferredTime: s.preferredTime,
          trainerNote: s.trainerNote, expiringSoon: endDate <= soon,
        };
      }),
      todayRows,
      onLeaveToday: todayRows.some((r) => r.status === 'ON_LEAVE'),
    };
  }
}
