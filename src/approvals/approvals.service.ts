import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { holdsAtOrganizationLevel, hasPermission, scopeForPermissions, type StaffContext } from '../auth/staff-scope';
import type { Permission } from '../common/permissions';
import { addDays, fromDbDate, localMidnightUtc, todayIn } from '../common/dates';
import { fmt, moneyText } from '../common/money';
import { liveSwaps, PERMIT, SWAP, toPermit, toSwap } from '../hr/requests/shift-requests.common';
import { isExpired } from '../advances/advances.rules';
import { waitingOvertime } from '../pay-extras/overtime-days';
import { PrismaService } from '../prisma/prisma.service';
import { requestDecision } from '../subscriptions/transfer.service';
import { monthSpan, shiftMonth } from '../targets/targets.rules';
import type { ApprovalsQueryDto } from './approvals.dto';
import {
  APPROVAL_TYPES, type ApprovalItem, type ApprovalStatus, type ApprovalType, type ApprovalsResponse,
} from './approvals.response';

// APPROVALS-01: the approvals center (owner's screen and words, 2026-12-24: "مركز الموافقات يشمل كل موافقات
// النظام"). It reads the requests of every feature that asks for an approval and shows each one only to the staff
// who may decide it, in that request's branch: subscription transfers and cancellations (first and final approval),
// leave requests, attendance corrections, contract versions and payroll periods. Staff also see the transfer and
// cancel requests they sent themselves. It changes nothing: the center's buttons call each feature's own routes, which
// check the permission and every rule again. Contracts and payroll post money or need their own screen, so the
// center opens them there.

const LIMIT = 200;
const PENDING_TWO_STEP = ['PENDING_FIRST', 'PENDING_FINAL'];

type Where = { branchId?: { in: string[] } };
type Window = { gte?: Date; lt?: Date } | undefined;

// The branches where the staff member holds any of the permissions: every branch, or a list (maybe empty).
function branchesWith(staff: StaffContext, permissions: Permission[]): 'all' | string[] {
  const ids = new Set<string>();
  for (const permission of permissions) {
    const scope = scopeForPermissions(staff, [permission]);
    if (scope.kind === 'all') return 'all';
    for (const id of scope.branchIds) ids.add(id);
  }
  return [...ids];
}

function inBranches(scope: 'all' | string[]): Where | null {
  if (scope === 'all') return {};
  return scope.length === 0 ? null : { branchId: { in: scope } };
}

function twoStepStatus(status: string): ApprovalStatus {
  if (status === 'PENDING_FIRST' || status === 'PENDING_FINAL') return 'PENDING';
  return status === 'APPROVED' || status === 'REJECTED' ? status : 'CANCELLED';
}

function twoStepWhere(status: ApprovalStatus): { in: string[] } | string {
  return status === 'PENDING' ? { in: PENDING_TWO_STEP } : status;
}

@Injectable()
export class ApprovalsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(staff: StaffContext, query: ApprovalsQueryDto): Promise<ApprovalsResponse> {
    const status = query.status ?? 'PENDING';
    const branches = await this.prisma.branch.findMany({ select: { id: true, name: true, timezone: true } });
    const names = new Map(branches.map((b) => [b.id, b.name]));
    const tz = branches.find((b) => staff.branchScope.kind === 'all' || staff.branchScope.branchIds.includes(b.id))?.timezone ?? 'UTC';
    const window: Window = query.from || query.to
      ? { ...(query.from ? { gte: localMidnightUtc(query.from, tz) } : {}), ...(query.to ? { lt: localMidnightUtc(addDays(query.to, 1), tz) } : {}) }
      : undefined;

    const types = APPROVAL_TYPES.filter((type) => this.canSee(staff, type));
    const wanted = query.type ? types.filter((t) => t === query.type) : types;
    let truncated = false;
    const load = async (type: ApprovalType, tab: ApprovalStatus, dates: Window) => {
      const rows = await this.loaders[type](staff, tab, dates);
      if (rows.length > LIMIT) truncated = true;
      return rows.slice(0, LIMIT);
    };

    const pendingLists = await Promise.all(types.map((type) => load(type, 'PENDING', undefined)));
    // What waits for this staff member: a step they may approve or reject here, or a contract or payroll period
    // their permission lets them decide on its own screen.
    const pending = Object.fromEntries(APPROVAL_TYPES.map((type) => [type, 0])) as Record<ApprovalType, number>;
    types.forEach((type, i) => {
      pending[type] = pendingLists[i].filter((item) => item.actions.approve || item.actions.reject || type === 'CONTRACT' || type === 'PAYROLL').length;
    });

    const lists = status === 'PENDING' && !window
      ? types.map((type, i) => (wanted.includes(type) ? pendingLists[i] : []))
      : await Promise.all(types.map((type) => (wanted.includes(type) ? load(type, status, window) : Promise.resolve([]))));
    const all = lists.flat().map((item) => ({ ...item, branchName: item.branchId ? names.get(item.branchId) ?? null : null }));
    await this.nameRequesters(all);
    const q = query.q?.trim().toLowerCase();
    const items = all
      .filter((item) => !q || item.subject.toLowerCase().includes(q) || item.id.toLowerCase().startsWith(q) || (item.requestedBy?.name ?? '').toLowerCase().includes(q))
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
    return { items, pending, pendingTotal: Object.values(pending).reduce((a, b) => a + b, 0), types, truncated };
  }

  private canSee(staff: StaffContext, type: ApprovalType): boolean {
    const any = (permissions: Permission[]) => {
      const scope = branchesWith(staff, permissions);
      return scope === 'all' || scope.length > 0;
    };
    switch (type) {
      case 'SUBSCRIPTION_TRANSFER': return any(['subscription.transfer.approve_first', 'subscription.transfer.approve', 'subscription.transfer']);
      case 'SUBSCRIPTION_CANCEL': return any(['subscription.cancel.approve_first', 'subscription.cancel.approve', 'subscription.cancel']);
      case 'LEAVE': return any(['hr.leaves.approve']);
      case 'ATTENDANCE_CORRECTION': return any(['hr.attendance.correct']);
      case 'CONTRACT': return holdsAtOrganizationLevel(staff, 'hr.contracts.approve');
      case 'PAYROLL': return any(['hr.payroll.review']) || holdsAtOrganizationLevel(staff, 'hr.payroll.approve');
      case 'INVITE_OVERRIDE': return any(['lead.invite.override', 'lead.manage']);
      case 'EXPENSE': return any(['expense.approve', 'expense.record']);
      case 'SHIFT_SWAP': return any(['hr.swaps.approve']);
      case 'TIME_PERMIT': return any(['hr.permits.approve']);
      case 'JOURNAL': return any(['accounting.journal.approve', 'accounting.journal.create']);
      case 'SALARY_ADVANCE': return any(['advance.approve', 'advance.record']);
      case 'OVERTIME': return any(['overtime.approve']);
      case 'ALLOWANCE': return any(['allowance.approve', 'allowance.record']);
    }
  }

  private readonly loaders: Record<ApprovalType, (staff: StaffContext, status: ApprovalStatus, window: Window) => Promise<ApprovalItem[]>> = {
    SUBSCRIPTION_TRANSFER: (staff, status, window) => this.transfers(staff, status, window),
    SUBSCRIPTION_CANCEL: (staff, status, window) => this.cancels(staff, status, window),
    LEAVE: (staff, status, window) => this.leaves(staff, status, window),
    ATTENDANCE_CORRECTION: (staff, status, window) => this.corrections(staff, status, window),
    CONTRACT: (staff, status, window) => this.contracts(staff, status, window),
    PAYROLL: (staff, status, window) => this.payroll(staff, status, window),
    INVITE_OVERRIDE: (staff, status, window) => this.inviteOverrides(staff, status, window),
    EXPENSE: (staff, status, window) => this.expenses(staff, status, window),
    SHIFT_SWAP: (staff, status, window) => this.shiftSwaps(staff, status, window),
    TIME_PERMIT: (staff, status, window) => this.timePermits(staff, status, window),
    JOURNAL: (staff, status, window) => this.journals(staff, status, window),
    SALARY_ADVANCE: (staff, status, window) => this.advances(staff, status, window),
    OVERTIME: (staff, status, window) => this.overtime(staff, status, window),
    ALLOWANCE: (staff, status, window) => this.allowances(staff, status, window),
  };

  // SUB-INVITES-02: invitations a limit stopped. Approvers see their branches' requests; staff see their own.
  private async inviteOverrides(staff: StaffContext, status: ApprovalStatus, window: Window): Promise<ApprovalItem[]> {
    const scope = this.twoStepScope(staff, ['lead.invite.override']) as Prisma.InviteOverrideRequestWhereInput;
    const rows = await this.prisma.inviteOverrideRequest.findMany({
      where: { ...scope, status, ...(window ? { requestedAt: window } : {}) },
      include: { referredBy: { select: { fullName: true } } },
      orderBy: { requestedAt: 'desc' },
      take: LIMIT + 1,
    });
    return rows.map((row): ApprovalItem => {
      const pending = row.status === 'PENDING';
      const decides = pending && row.requestedById !== staff.userId && hasPermission(staff, 'lead.invite.override', row.branchId);
      return {
        id: row.id, type: 'INVITE_OVERRIDE', status: row.status as ApprovalStatus, step: null,
        subject: row.guestName, detail: `${row.referredBy.fullName} · ${row.message}`, reason: row.reason,
        requestedBy: { id: row.requestedById, name: null }, requestedAt: row.requestedAt.toISOString(),
        decidedAt: row.decidedAt?.toISOString() ?? null, decisionNote: row.decisionNote,
        branchId: row.branchId, branchName: null, amounts: null, link: { kind: 'leads' },
        actions: { approve: decides, reject: decides, withdraw: pending && row.requestedById === staff.userId }, rejectNeedsNote: true,
      };
    });
  }

  // EXP-01: expenses above their branch's limit. An approved one that was reversed later was still approved here; the
  // expenses screen shows the reversal.
  private async expenses(staff: StaffContext, status: ApprovalStatus, window: Window): Promise<ApprovalItem[]> {
    const scope = this.twoStepScope(staff, ['expense.approve']) as Prisma.ExpenseWhereInput;
    const rows = await this.prisma.expense.findMany({
      where: {
        ...scope, approvalRequired: true, status: status === 'APPROVED' ? { in: ['APPROVED', 'REVERSED'] } : status, ...(window ? { requestedAt: window } : {}),
      },
      include: { category: { select: { nameAr: true } } },
      orderBy: { requestedAt: 'desc' },
      take: LIMIT + 1,
    });
    return rows.map((row): ApprovalItem => {
      const pending = row.status === 'PENDING';
      const own = row.requestedById === staff.userId;
      const decides = pending && !own && hasPermission(staff, 'expense.approve', row.branchId);
      return {
        id: row.id, type: 'EXPENSE', status: row.status === 'REVERSED' ? 'APPROVED' : (row.status as ApprovalStatus), step: null,
        subject: row.category.nameAr, detail: [`${fmt(row.amount)} ${row.currency}`, row.payee, row.expenseNo].filter(Boolean).join(' · '), reason: row.note,
        requestedBy: { id: row.requestedById, name: null }, requestedAt: row.requestedAt.toISOString(),
        decidedAt: row.decidedAt?.toISOString() ?? null, decisionNote: row.decisionNote,
        branchId: row.branchId, branchName: null, amounts: null, link: { kind: 'expenses' },
        actions: { approve: decides, reject: decides, withdraw: pending && own && hasPermission(staff, 'expense.record', row.branchId) }, rejectNeedsNote: true,
      };
    });
  }

  // ACC-02: manual journals that needed somebody else. One reversed later was still approved here; the accounting screen
  // shows the reversal, and the lines of every journal.
  private async journals(staff: StaffContext, status: ApprovalStatus, window: Window): Promise<ApprovalItem[]> {
    const scope = this.twoStepScope(staff, ['accounting.journal.approve']) as Prisma.ManualJournalWhereInput;
    const rows = await this.prisma.manualJournal.findMany({
      where: {
        ...scope, approvalRequired: true, status: status === 'APPROVED' ? { in: ['POSTED', 'REVERSED'] } : status, ...(window ? { requestedAt: window } : {}),
      },
      orderBy: { requestedAt: 'desc' },
      take: LIMIT + 1,
    });
    return rows.map((row): ApprovalItem => {
      const pending = row.status === 'PENDING';
      const own = row.requestedById === staff.userId;
      const decides = pending && !own && hasPermission(staff, 'accounting.journal.approve', row.branchId);
      return {
        id: row.id, type: 'JOURNAL', status: row.status === 'POSTED' || row.status === 'REVERSED' ? 'APPROVED' : (row.status as ApprovalStatus), step: null,
        subject: row.journalNo, detail: `${moneyText(row.total)} ${row.currency} · ${fromDbDate(row.entryDate)}`, reason: row.memo,
        requestedBy: { id: row.requestedById, name: null }, requestedAt: row.requestedAt.toISOString(),
        decidedAt: row.decidedAt?.toISOString() ?? null, decisionNote: row.decisionNote,
        branchId: row.branchId, branchName: null, amounts: null, link: { kind: 'accounting' },
        actions: { approve: decides, reject: decides, withdraw: pending && own && hasPermission(staff, 'accounting.journal.create', row.branchId) }, rejectNeedsNote: true,
      };
    });
  }

  // ADV-01: salary advances. One whose month is over can no longer be approved, so it is left to its own screen. A paid or
  // returned one was approved here.
  private async advances(staff: StaffContext, status: ApprovalStatus, window: Window): Promise<ApprovalItem[]> {
    const scope = this.twoStepScope(staff, ['advance.approve']) as Prisma.SalaryAdvanceWhereInput;
    const rows = await this.prisma.salaryAdvance.findMany({
      where: { ...scope, status: status === 'APPROVED' ? { in: ['APPROVED', 'PAID', 'RETURNED'] } : status, ...(window ? { requestedAt: window } : {}) },
      include: { employeeProfile: { select: { fullName: true, userId: true } }, branch: { select: { timezone: true } } },
      orderBy: { requestedAt: 'desc' },
      take: LIMIT + 1,
    });
    const live = rows.filter((row) => status !== 'PENDING' || !isExpired(row.status, fromDbDate(row.month).slice(0, 7), todayIn(row.branch.timezone).slice(0, 7)));
    return live.map((row): ApprovalItem => {
      const pending = row.status === 'PENDING';
      const own = row.employeeProfile.userId === staff.userId;
      const decides = pending && !own && hasPermission(staff, 'advance.approve', row.branchId);
      return {
        id: row.id, type: 'SALARY_ADVANCE', status, step: null, subject: row.employeeProfile.fullName,
        detail: `${moneyText(row.amount)} ${row.currency} · ${fromDbDate(row.month).slice(0, 7)}`, reason: row.reason,
        requestedBy: { id: row.requestedById, name: null }, requestedAt: row.requestedAt.toISOString(),
        decidedAt: row.decidedAt?.toISOString() ?? null, decisionNote: row.decisionNote,
        branchId: row.branchId, branchName: null, amounts: null, link: { kind: 'advances' },
        actions: { approve: decides, reject: decides, withdraw: pending && (own || row.requestedById === staff.userId) }, rejectNeedsNote: true,
      };
    });
  }

  // PAY-EXTRAS-01: what waits is counted from the attendance of this month and the month before, which the payroll is about
  // to pay; older days stay on their own screen. What was decided is read from the decisions.
  private async overtime(staff: StaffContext, status: ApprovalStatus, window: Window): Promise<ApprovalItem[]> {
    const where = inBranches(branchesWith(staff, ['overtime.approve']));
    if (!where || status === 'CANCELLED') return [];
    const detail = (workDate: string, minutes: number) => `${workDate} · ${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
    const common = { type: 'OVERTIME', status, step: null, requestedBy: null, branchName: null, amounts: null, link: { kind: 'overtime' }, rejectNeedsNote: true } as const;
    if (status === 'PENDING') {
      const now = new Date();
      const branches = await this.prisma.branch.findMany({ where: { isActive: true, ...(where.branchId ? { id: where.branchId } : {}) }, select: { id: true, timezone: true } });
      const waiting = await Promise.all(branches.map((branch) => {
        const today = todayIn(branch.timezone, now);
        return waitingOvertime(this.prisma, branch, { from: monthSpan(shiftMonth(today.slice(0, 7), -1)).from, to: today }, now);
      }));
      return waiting.flat()
        .filter((day) => (!window?.gte || day.to >= window.gte) && (!window?.lt || day.to < window.lt))
        .sort((a, b) => b.to.getTime() - a.to.getTime())
        .slice(0, LIMIT + 1)
        .map((day): ApprovalItem => {
          const decides = day.employeeUserId !== staff.userId && hasPermission(staff, 'overtime.approve', day.branchId);
          return {
            ...common, id: day.shiftId, subject: day.employeeName, detail: detail(day.workDate, day.minutes), reason: day.shiftName,
            requestedAt: day.to.toISOString(), decidedAt: null, decisionNote: null, branchId: day.branchId,
            actions: { approve: decides, reject: decides, withdraw: false },
          };
        });
    }
    const rows = await this.prisma.overtimeApproval.findMany({
      where: { ...where, status, ...(window ? { toAt: window } : {}) },
      include: { employeeProfile: { select: { fullName: true } } },
      orderBy: { toAt: 'desc' },
      take: LIMIT + 1,
    });
    return rows.map((row): ApprovalItem => ({
      ...common, id: row.id, subject: row.employeeProfile.fullName,
      detail: detail(fromDbDate(row.workDate), status === 'APPROVED' ? row.dayMinutes + row.nightMinutes : row.countedMinutes), reason: row.shiftName,
      requestedAt: row.toAt.toISOString(), decidedAt: row.decidedAt.toISOString(), decisionNote: row.note, branchId: row.branchId,
      actions: { approve: false, reject: false, withdraw: false },
    }));
  }

  // PAY-EXTRAS-01: fixed allowances. Whoever wrote one sees it here and may take it back; somebody else approves it.
  private async allowances(staff: StaffContext, status: ApprovalStatus, window: Window): Promise<ApprovalItem[]> {
    const scope = this.twoStepScope(staff, ['allowance.approve']) as Prisma.EmployeeAllowanceWhereInput;
    const rows = await this.prisma.employeeAllowance.findMany({
      where: { ...scope, status, ...(window ? { requestedAt: window } : {}) },
      include: { employeeProfile: { select: { fullName: true, userId: true } } },
      orderBy: { requestedAt: 'desc' },
      take: LIMIT + 1,
    });
    return rows.map((row): ApprovalItem => {
      const others = row.status === 'PENDING' && row.employeeProfile.userId !== staff.userId;
      const wrote = row.requestedById === staff.userId;
      const decides = others && hasPermission(staff, 'allowance.approve', row.branchId);
      return {
        id: row.id, type: 'ALLOWANCE', status, step: null, subject: row.employeeProfile.fullName,
        detail: `${row.name} · ${moneyText(row.amount)} ${row.currency} · ${fromDbDate(row.startsMonth).slice(0, 7)}`, reason: null,
        requestedBy: { id: row.requestedById, name: null }, requestedAt: row.requestedAt.toISOString(),
        decidedAt: row.decidedAt?.toISOString() ?? null, decisionNote: row.decisionNote,
        branchId: row.branchId, branchName: null, amounts: null, link: { kind: 'allowances' },
        actions: { approve: decides && !wrote, reject: decides, withdraw: others && wrote && hasPermission(staff, 'allowance.record', row.branchId) }, rejectNeedsNote: true,
      };
    });
  }

  // SHIFT-SWAP-01: swaps come here once the colleague agreed; one whose shift started or left the plan has nothing to
  // decide, so it is left to the swaps' own screen. A swap the colleague declined was never this list's to show.
  private async shiftSwaps(staff: StaffContext, status: ApprovalStatus, window: Window): Promise<ApprovalItem[]> {
    const where = inBranches(branchesWith(staff, ['hr.swaps.approve']));
    if (!where) return [];
    const now = new Date();
    const rows = await this.prisma.shiftSwapRequest.findMany({
      where: {
        ...where, ...(status === 'PENDING' ? { ...liveSwaps(now), status: 'WAITING_MANAGER' } : { status }), ...(window ? { createdAt: window } : {}),
      },
      include: SWAP,
      orderBy: { createdAt: 'desc' },
      take: LIMIT + 1,
    });
    return rows.map((row): ApprovalItem => {
      const swap = toSwap(staff, row, (id) => ({ id, name: null }), now);
      const shift = (s: { name: string; workDate: string }) => `${s.name} ${s.workDate}`;
      return {
        id: row.id, type: 'SHIFT_SWAP', status, step: null, subject: row.requester.fullName,
        detail: `${shift(swap.shift)} ⇄ ${[row.colleague.fullName, swap.colleagueShift ? shift(swap.colleagueShift) : null].filter(Boolean).join(' · ')}`,
        reason: row.reason, requestedBy: { id: row.requestedById, name: null }, requestedAt: row.createdAt.toISOString(),
        decidedAt: (row.decidedAt ?? row.cancelledAt)?.toISOString() ?? null, decisionNote: row.decisionNote,
        branchId: row.branchId, branchName: null, amounts: null, link: { kind: 'shiftRequests' },
        actions: { approve: swap.can.approve, reject: swap.can.reject, withdraw: false }, rejectNeedsNote: true,
      };
    });
  }

  private async timePermits(staff: StaffContext, status: ApprovalStatus, window: Window): Promise<ApprovalItem[]> {
    const where = inBranches(branchesWith(staff, ['hr.permits.approve']));
    if (!where) return [];
    const rows = await this.prisma.timePermit.findMany({
      where: { ...where, status, ...(window ? { createdAt: window } : {}) },
      include: PERMIT,
      orderBy: { createdAt: 'desc' },
      take: LIMIT + 1,
    });
    return rows.map((row): ApprovalItem => {
      const permit = toPermit(staff, row, (id) => ({ id, name: null }));
      const time = (at: Date) => at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: row.branch.timezone });
      return {
        id: row.id, type: 'TIME_PERMIT', status, step: null, subject: row.employeeProfile.fullName,
        detail: `${row.shiftName} · ${permit.shift.workDate} · ${time(row.fromAt)} → ${time(row.toAt)}`,
        reason: row.reason, requestedBy: { id: row.requestedById, name: null }, requestedAt: row.createdAt.toISOString(),
        decidedAt: (row.decidedAt ?? row.cancelledAt)?.toISOString() ?? null, decisionNote: row.decisionNote,
        branchId: row.branchId, branchName: null, amounts: null, link: { kind: 'shiftRequests' },
        actions: { approve: permit.can.approve, reject: permit.can.reject, withdraw: false }, rejectNeedsNote: true,
      };
    });
  }

  // Approvers see every request of their branches; staff who send requests see their own.
  // An approver in every branch needs no filter: an empty object inside OR does not match every row in Prisma.
  private twoStepScope(staff: StaffContext, approvers: Permission[]): Record<string, unknown> {
    const scope = branchesWith(staff, approvers);
    if (scope === 'all') return {};
    const own = staff.branchScope.kind === 'all' ? {} : { branchId: { in: staff.branchScope.branchIds } };
    const mine = { requestedById: staff.userId, ...own };
    return scope.length > 0 ? { OR: [{ branchId: { in: scope } }, mine] } : mine;
  }

  private async transfers(staff: StaffContext, status: ApprovalStatus, window: Window): Promise<ApprovalItem[]> {
    const scope = this.twoStepScope(staff, ['subscription.transfer.approve_first', 'subscription.transfer.approve']) as Prisma.SubscriptionTransferRequestWhereInput;
    const rows = await this.prisma.subscriptionTransferRequest.findMany({
      where: { ...scope, status: twoStepWhere(status), ...(window ? { requestedAt: window } : {}) },
      include: {
        fromMember: { select: { id: true, fullName: true } },
        toMember: { select: { fullName: true } },
        subscription: { select: { plan: { select: { name: true } } } },
      },
      orderBy: { requestedAt: 'desc' },
      take: LIMIT + 1,
    });
    return rows.map((row): ApprovalItem => {
      const may = requestDecision({
        status: row.status, actorId: staff.userId, requestedById: row.requestedById, firstApprovedById: row.firstApprovedById,
        canApproveFirst: hasPermission(staff, 'subscription.transfer.approve_first', row.branchId),
        canApproveFinal: hasPermission(staff, 'subscription.transfer.approve', row.branchId),
      });
      return {
        id: row.id, type: 'SUBSCRIPTION_TRANSFER', status: twoStepStatus(row.status),
        step: row.status === 'PENDING_FIRST' ? 'FIRST' : row.status === 'PENDING_FINAL' ? 'FINAL' : null,
        subject: row.fromMember.fullName, detail: `${row.subscription.plan.name} → ${row.toMember.fullName}`, reason: row.reason,
        requestedBy: { id: row.requestedById, name: null }, requestedAt: row.requestedAt.toISOString(),
        decidedAt: row.decidedAt?.toISOString() ?? null, decisionNote: row.decisionNote,
        branchId: row.branchId, branchName: null, amounts: null,
        link: { kind: 'member', memberId: row.fromMember.id },
        actions: { approve: may.approve, reject: may.reject, withdraw: may.cancel }, rejectNeedsNote: true,
      };
    });
  }

  private async cancels(staff: StaffContext, status: ApprovalStatus, window: Window): Promise<ApprovalItem[]> {
    const scope = this.twoStepScope(staff, ['subscription.cancel.approve_first', 'subscription.cancel.approve']) as Prisma.SubscriptionCancelRequestWhereInput;
    const rows = await this.prisma.subscriptionCancelRequest.findMany({
      where: { ...scope, status: twoStepWhere(status), ...(window ? { requestedAt: window } : {}) },
      include: { member: { select: { id: true, fullName: true } }, subscription: { select: { plan: { select: { name: true } } } } },
      orderBy: { requestedAt: 'desc' },
      take: LIMIT + 1,
    });
    return rows.map((row): ApprovalItem => {
      const may = requestDecision({
        status: row.status, actorId: staff.userId, requestedById: row.requestedById, firstApprovedById: row.firstApprovedById,
        canApproveFirst: hasPermission(staff, 'subscription.cancel.approve_first', row.branchId),
        canApproveFinal: hasPermission(staff, 'subscription.cancel.approve', row.branchId),
      });
      return {
        id: row.id, type: 'SUBSCRIPTION_CANCEL', status: twoStepStatus(row.status),
        step: row.status === 'PENDING_FIRST' ? 'FIRST' : row.status === 'PENDING_FINAL' ? 'FINAL' : null,
        subject: row.member.fullName, detail: row.subscription.plan.name, reason: row.reason,
        requestedBy: { id: row.requestedById, name: null }, requestedAt: row.requestedAt.toISOString(),
        decidedAt: row.decidedAt?.toISOString() ?? null, decisionNote: row.decisionNote,
        branchId: row.branchId, branchName: null,
        amounts: { credit: fmt(row.estimatedCredit), fee: fmt(row.estimatedFee), currency: row.currency },
        link: { kind: 'member', memberId: row.member.id },
        actions: { approve: may.approve, reject: may.reject, withdraw: may.cancel }, rejectNeedsNote: true,
      };
    });
  }

  private async leaves(staff: StaffContext, status: ApprovalStatus, window: Window): Promise<ApprovalItem[]> {
    const where = inBranches(branchesWith(staff, ['hr.leaves.approve']));
    if (!where) return [];
    const rows = await this.prisma.leaveRequest.findMany({
      where: { ...where, status, ...(window ? { createdAt: window } : {}) },
      include: { employeeProfile: { select: { id: true, fullName: true, userId: true } }, leaveType: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: LIMIT + 1,
    });
    return rows.map((row): ApprovalItem => {
      const decides = row.status === 'PENDING' && row.employeeProfile.userId !== staff.userId && hasPermission(staff, 'hr.leaves.approve', row.branchId);
      return {
        id: row.id, type: 'LEAVE', status: row.status as ApprovalStatus, step: null,
        subject: row.employeeProfile.fullName,
        detail: `${row.leaveType.name} · ${fromDbDate(row.startsOn)} → ${fromDbDate(row.endsOn)} (${row.days})`,
        reason: row.reason, requestedBy: { id: row.requestedById, name: null }, requestedAt: row.createdAt.toISOString(),
        decidedAt: (row.decidedAt ?? row.cancelledAt)?.toISOString() ?? null, decisionNote: row.decisionNote,
        branchId: row.branchId, branchName: null, amounts: null, link: { kind: 'leaves' },
        actions: { approve: decides, reject: decides, withdraw: false }, rejectNeedsNote: true,
      };
    });
  }

  private async corrections(staff: StaffContext, status: ApprovalStatus, window: Window): Promise<ApprovalItem[]> {
    if (status === 'CANCELLED') return [];
    const where = inBranches(branchesWith(staff, ['hr.attendance.correct']));
    if (!where) return [];
    const rows = await this.prisma.employeeAttendanceCorrection.findMany({
      where: { ...where, status: status as 'PENDING' | 'APPROVED' | 'REJECTED', ...(window ? { createdAt: window } : {}) },
      include: { employeeProfile: { select: { id: true, fullName: true, userId: true } } },
      orderBy: { createdAt: 'desc' },
      take: LIMIT + 1,
    });
    return rows.map((row): ApprovalItem => {
      const decides = row.status === 'PENDING' && row.employeeProfile.userId !== staff.userId && hasPermission(staff, 'hr.attendance.correct', row.branchId);
      return {
        id: row.id, type: 'ATTENDANCE_CORRECTION', status: row.status as ApprovalStatus, step: null,
        subject: row.employeeProfile.fullName,
        detail: [row.action, row.type, row.occurredAt?.toISOString()].filter(Boolean).join(' · ') || null,
        reason: row.reason, requestedBy: { id: row.requestedById, name: null }, requestedAt: row.createdAt.toISOString(),
        decidedAt: row.decidedAt?.toISOString() ?? null, decisionNote: row.decisionNote,
        branchId: row.branchId, branchName: null, amounts: null, link: { kind: 'attendance' },
        actions: { approve: decides, reject: decides, withdraw: false }, rejectNeedsNote: false,
      };
    });
  }

  // Contract versions are the organization's: only organization-wide holders of hr.contracts.approve see them.
  private async contracts(staff: StaffContext, status: ApprovalStatus, window: Window): Promise<ApprovalItem[]> {
    if (!holdsAtOrganizationLevel(staff, 'hr.contracts.approve')) return [];
    if (status === 'REJECTED' || status === 'CANCELLED') return [];
    const rows = await this.prisma.employeeContractVersion.findMany({
      where: {
        status: status === 'PENDING' ? 'UNDER_REVIEW' : { in: ['APPROVED', 'SUPERSEDED', 'EXPIRED'] },
        submittedAt: { not: null, ...(window ?? {}) },
      },
      include: { contract: { select: { contractNumber: true, employeeProfile: { select: { id: true, fullName: true } } } } },
      orderBy: { submittedAt: 'desc' },
      take: LIMIT + 1,
    });
    return rows.map((row): ApprovalItem => ({
      id: row.id, type: 'CONTRACT', status: row.status === 'UNDER_REVIEW' ? 'PENDING' : 'APPROVED', step: null,
      subject: row.contract.employeeProfile.fullName, detail: `${row.contract.contractNumber} · v${row.version}`, reason: null,
      requestedBy: row.submittedById ? { id: row.submittedById, name: null } : null,
      requestedAt: (row.submittedAt ?? row.createdAt).toISOString(), decidedAt: row.approvedAt?.toISOString() ?? null, decisionNote: null,
      branchId: null, branchName: null, amounts: null, link: { kind: 'employee', employeeProfileId: row.contract.employeeProfile.id },
      actions: { approve: false, reject: false, withdraw: false }, rejectNeedsNote: false,
    }));
  }

  // Payroll: a calculated period waits for review (hr.payroll.review in its branch), a reviewed one for the
  // organization's approval (hr.payroll.approve). Both are done on the payroll screen.
  private async payroll(staff: StaffContext, status: ApprovalStatus, window: Window): Promise<ApprovalItem[]> {
    if (status === 'REJECTED' || status === 'CANCELLED') return [];
    const reviewers = inBranches(branchesWith(staff, ['hr.payroll.review']));
    const approver = holdsAtOrganizationLevel(staff, 'hr.payroll.approve');
    const ors: Prisma.PayrollPeriodWhereInput[] = [];
    if (status === 'PENDING') {
      if (reviewers) ors.push({ ...reviewers, status: 'CALCULATED' });
      if (approver) ors.push({ status: 'REVIEWED' });
    } else {
      if (reviewers) ors.push({ ...reviewers, status: { in: ['APPROVED', 'CLOSED'] } });
      if (approver) ors.push({ status: { in: ['APPROVED', 'CLOSED'] } });
    }
    if (ors.length === 0) return [];
    const rows = await this.prisma.payrollPeriod.findMany({
      where: { OR: ors, ...(window ? { calculatedAt: window } : {}) },
      orderBy: { calculatedAt: 'desc' },
      take: LIMIT + 1,
    });
    return rows.map((row): ApprovalItem => ({
      id: row.id, type: 'PAYROLL',
      status: row.status === 'CALCULATED' || row.status === 'REVIEWED' ? 'PENDING' : 'APPROVED',
      step: row.status === 'CALCULATED' ? 'REVIEW' : row.status === 'REVIEWED' ? 'APPROVE' : null,
      subject: `${row.year}-${String(row.month).padStart(2, '0')}`, detail: `${fmt(row.total)} ${row.currency}`, reason: row.returnNote,
      requestedBy: { id: row.reviewedById ?? row.calculatedById, name: null },
      requestedAt: (row.reviewedAt ?? row.calculatedAt).toISOString(), decidedAt: row.approvedAt?.toISOString() ?? null, decisionNote: null,
      branchId: row.branchId, branchName: null, amounts: null, link: { kind: 'payroll' },
      actions: { approve: false, reject: false, withdraw: false }, rejectNeedsNote: false,
    }));
  }

  private async nameRequesters(items: ApprovalItem[]) {
    const ids = [...new Set(items.map((i) => i.requestedBy?.id).filter((id): id is string => Boolean(id)))];
    if (ids.length === 0) return;
    const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true, phone: true } });
    const names = new Map(users.map((u) => [u.id, u.fullName ?? u.phone]));
    for (const item of items) if (item.requestedBy) item.requestedBy.name = names.get(item.requestedBy.id) ?? null;
  }
}
