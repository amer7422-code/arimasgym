import { loadInvitePolicy } from '../members/invite-policy';
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { AccessReason, AccessResult, CheckInMethod } from '@prisma/client';
import { assertBranch, hasPermission, holdsAtOrganizationLevel, type StaffContext } from '../auth/staff-scope';
import { APP_ENV } from '../config/env.module';
import type { AppEnv } from '../config/env';
import { addDays, fromDbDate, localMidnightUtc, todayIn, toDbDate } from '../common/dates';
import { fmt, ZERO } from '../common/money';
import { pageResult, pageWindow } from '../common/pagination';
import { LedgerService } from '../finance/ledger.service';
import { OutboxService } from '../events/outbox.service';
import { newRatingToken } from '../members/invite-ratings.service';
import { awardVisitPoints } from '../members/points';
import { BranchScheduleService } from '../org/branch-schedule.service';
import { localClock } from '../org/branch-schedule';
import { PrismaService } from '../prisma/prisma.service';
import { memberInstalmentStanding, readInstalmentSettings } from '../subscriptions/instalment-rules';
import { startedDates } from '../subscriptions/start-rules';
import { AuditService } from '../audit/audit.service';
import { readActiveVisitDays } from '../entitlements/visit-days.store';
import type { VisitDaysUsage } from '../entitlements/visit-days';
import { decideAccess } from './decide';
import { debtRule, loadEntrySettings } from './entry-settings';
import { shouldConsumeTrainerSessionOnCheckIn } from './trainer-session-policy';
import { deriveQrKey, issueQr, verifyQr } from './qr';
import type { CheckInGuestSummary, CheckInPageResponse, CheckInResponse } from './attendance.response';

export const DUPLICATE_WINDOW_MS = 2 * 60_000;

export interface CheckInRequest {
  branchId: string;
  memberId?: string;
  memberNo?: number;
  qrToken?: string;
  inviteCode?: string;
}

const REASON_TEXT: Record<AccessReason, string> = {
  OK: 'مسموح',
  DUPLICATE_RECENT: 'مسموح (تم تسجيل الدخول قبل قليل)',
  MEMBER_NOT_FOUND: 'العضو غير موجود',
  MEMBER_INACTIVE: 'العضوية غير نشطة',
  NO_VALID_SUBSCRIPTION: 'لا يوجد اشتراك ساري',
  SUBSCRIPTION_FROZEN: 'الاشتراك مجمّد',
  NO_SESSIONS_LEFT: 'انتهت الجلسات',
  BRANCH_NOT_ALLOWED: 'الاشتراك لا يشمل هذا الفرع',
  OUTSTANDING_BALANCE: 'على العضو مبلغ مستحق',
  INVALID_QR: 'رمز غير صالح',
  QR_EXPIRED: 'انتهت صلاحية الرمز',
  QR_REUSED: 'الرمز مستخدم من قبل',
  BRANCH_CLOSED: 'الفرع مغلق الآن',
  OUTSIDE_ALLOWED_TIME: 'خارج أيام أو أوقات الدخول المسموحة لهذه الباقة',
  INVITE_NOT_FOUND: 'الدعوة غير موجودة في هذا الفرع',
  INVITE_EXPIRED: 'انتهت صلاحية الدعوة',
  INVITE_USED: 'الدعوة استُخدمت من قبل',
  INVITE_CLOSED: 'صاحب الدعوة أصبح عضواً، يدخل برقم عضويته',
  INSTALMENT_OVERDUE: 'قسط متأخر عن موعده، يدخل العضو بعد سداده',
  VISIT_DAYS_USED: 'استخدم العضو كل أيام الحضور المسموحة في باقته لهذه الفترة',
};

const DOOR_MEMBER = { id: true, memberNo: true, fullName: true, status: true, homeBranchId: true } as const;

@Injectable()
export class AttendanceService {
  private readonly qrKey: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly schedule: BranchScheduleService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    @Inject(APP_ENV) env: AppEnv,
  ) {
    this.qrKey = deriveQrKey(env.jwtAccessSecret);
  }

  issueMemberQr(memberId: string) {
    return issueQr(this.qrKey, memberId);
  }

  // Every attempt is recorded, allowed or denied, with its reason (R-5).
  async checkIn(staff: StaffContext, req: CheckInRequest): Promise<CheckInResponse> {
    assertBranch(staff, req.branchId);
    const given = [req.memberId, req.memberNo, req.qrToken, req.inviteCode].filter((v) => v !== undefined).length;
    if (given !== 1) throw new BadRequestException('Give exactly one of memberId, memberNo, qrToken or inviteCode');
    const branch = await this.prisma.branch.findUnique({ where: { id: req.branchId } });
    if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
    const method: CheckInMethod = req.inviteCode ? 'INVITE' : req.qrToken ? 'QR' : 'MANUAL';

    return this.prisma.$transaction(async (tx) => {
      const record = async (memberId: string | null, result: 'ALLOWED' | 'DENIED', reason: AccessReason, subscriptionId?: string | null, leadId?: string) => {
        const decision = await tx.accessDecision.create({
          data: { branchId: branch.id, memberId, subscriptionId: subscriptionId ?? null, leadId: leadId ?? null, method, result, reason, recordedById: staff.userId },
        });
        await this.outbox.append(tx, {
          eventType: 'operations.access_decision.recorded', aggregateType: 'access_decision', aggregateId: decision.id,
          branchId: branch.id,
          payload: { decisionId: decision.id, branchId: branch.id, memberId, subscriptionId: subscriptionId ?? null, ...(leadId ? { leadId } : {}), result, reason, method },
        });
        return decision;
      };

      // REF-001: an invited friend enters once, at the branch that invited them, before the pass ends.
      if (req.inviteCode) {
        const lead = await tx.lead.findUnique({
          where: { inviteCode: req.inviteCode },
          select: { id: true, branchId: true, fullName: true, status: true, inviteExpiresAt: true, inviteUsedAt: true, referredByMemberId: true, referredBy: { select: { fullName: true } } },
        });
        // SUB-INVITES-01: the invitation policy can let the pass work at any branch.
        if (!lead || (lead.branchId !== branch.id && !(await loadInvitePolicy(tx)).anyBranch)) {
          const d = await record(null, 'DENIED', 'INVITE_NOT_FOUND');
          return this.view(d, null);
        }
        // Serialise two scans of the same pass.
        await tx.$queryRaw`SELECT 1 FROM "leads" WHERE "id" = ${lead.id}::uuid FOR UPDATE`;
        const guest = { leadId: lead.id, fullName: lead.fullName, invitedBy: lead.referredBy?.fullName ?? null };
        const deny = async (reason: AccessReason) => this.view(await record(null, 'DENIED', reason, null, lead.id), null, guest);
        if (lead.status === 'CONVERTED') return deny('INVITE_CLOSED');
        const fresh = await tx.lead.findUniqueOrThrow({ where: { id: lead.id }, select: { inviteUsedAt: true, inviteExpiresAt: true } });
        if (fresh.inviteUsedAt) return deny('INVITE_USED');
        if (!fresh.inviteExpiresAt || fresh.inviteExpiresAt <= new Date()) return deny('INVITE_EXPIRED');
        const now = new Date();
        const open = await this.schedule.openState(branch, now, tx);
        if (!open.open) return deny('BRANCH_CLOSED');
        await tx.lead.update({
          where: { id: lead.id },
          // The visit moves the lead on to TRIAL, so the leads list shows who already came.
          // SUB-INVITES-02: and gives the guest a one-use link to rate the visit.
          data: { inviteUsedAt: new Date(), ratingToken: newRatingToken(), ...(lead.status === 'NEW' || lead.status === 'CONTACTED' ? { status: 'TRIAL' as const } : {}) },
        });
        // SUB-INVITES-02: one event for the word to the inviting member, one for the guest's rating link; each
        // WhatsApp automation is off until the owner turns it on.
        if (lead.referredByMemberId) {
          await this.outbox.append(tx, {
            eventType: 'crm.lead.invite_visited', aggregateType: 'lead', aggregateId: lead.id,
            branchId: branch.id, payload: { leadId: lead.id, memberId: lead.referredByMemberId },
          });
          await this.outbox.append(tx, {
            eventType: 'crm.lead.invite_rating', aggregateType: 'lead', aggregateId: lead.id,
            branchId: branch.id, payload: { leadId: lead.id },
          });
        }
        return this.view(await record(null, 'ALLOWED', 'OK', null, lead.id), null, guest);
      }

      let memberId: string | null = null;
      if (req.qrToken) {
        const check = verifyQr(this.qrKey, req.qrToken);
        if (!check.ok) {
          const d = await record(null, 'DENIED', check.reason);
          return this.view(d, null);
        }
        // ON CONFLICT instead of catching a unique error, which would abort the transaction.
        const claimed = await tx.$queryRaw<{ nonce: string }[]>`
          INSERT INTO "used_qr_nonces" ("nonce", "expires_at") VALUES (${check.payload.n}, ${new Date(check.payload.e * 1000)})
          ON CONFLICT ("nonce") DO NOTHING RETURNING "nonce"`;
        if (claimed.length === 0) {
          const d = await record(check.payload.m, 'DENIED', 'QR_REUSED');
          return this.view(d, null);
        }
        memberId = check.payload.m;
      }

      const scanned = await tx.member.findUnique({
        where: req.memberNo !== undefined ? { memberNo: req.memberNo } : { id: memberId ?? req.memberId },
        select: { ...DOOR_MEMBER, mergedInto: { select: DOOR_MEMBER } },
      });
      // SMALL-01: the card of a file that was merged lets in the member it was merged into.
      const member = scanned?.mergedInto ?? scanned;
      if (!member) {
        const d = await record(null, 'DENIED', 'MEMBER_NOT_FOUND');
        return this.view(d, null);
      }
      // Serialise concurrent scans of the same member.
      await tx.$queryRaw`SELECT 1 FROM "members" WHERE "id" = ${member.id}::uuid FOR UPDATE`;

      // F-52: outside opening hours or on a closure day nobody is admitted, before any session is used.
      const now = new Date();
      const open = await this.schedule.openState(branch, now, tx);
      if (!open.open) {
        const d = await record(member.id, 'DENIED', 'BRANCH_CLOSED');
        return this.view(d, null);
      }

      const clock = localClock(branch.timezone, now);
      const today = clock.date;
      const [recent, balance, subscriptions, entry, instalmentSettings] = await Promise.all([
        tx.accessDecision.findFirst({
          where: { memberId: member.id, branchId: branch.id, result: 'ALLOWED', decidedAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) } },
          select: { id: true },
        }),
        this.ledger.memberBalance(member.id, branch.currency, tx),
        tx.subscription.findMany({
          where: { memberId: member.id, status: { not: 'CANCELLED' }, endDate: { gte: toDbDate(today) } },
        }),
        loadEntrySettings(tx, branch.id),
        readInstalmentSettings(tx),
      ]);
      // SUB-INST-02: an instalment sale's invoice carries the full price, but the instalments not yet due are not
      // debt yet, so the door takes them off the balance. With the entry stop on, an instalment late by its days
      // keeps the member out until it is paid.
      const standing = await memberInstalmentStanding(tx, member.id, today, instalmentSettings.graceDays);
      const owedNow = balance.minus(standing.notYetDue.get(branch.currency) ?? ZERO);
      // SET-DEBT-06: the branch decides whether a balance above its allowance blocks the door, only warns, or is
      // ignored. A branch that never saved the page keeps F-37: any amount above zero blocks.
      const debt = debtRule(owedNow, entry);
      // PKG-DAYS-01: the attendance days used so far on the subscriptions that limit them.
      const visitDays = await readActiveVisitDays(tx, subscriptions, today);
      const decision = decideAccess({
        branchId: branch.id,
        today,
        weekday: clock.weekday,
        minute: clock.minute,
        member,
        balanceOwed: debt === 'BLOCK',
        instalmentLate: instalmentSettings.entryStop && standing.mostDaysLate >= instalmentSettings.entryStopDays,
        allowedRecently: recent !== null,
        subscriptions: subscriptions.map((item) => ({ ...item, visitDays: visitDays.get(item.id) ?? null })),
      });

      let reason = decision.reason;
      let result = decision.result;
      const subscriptionId = 'subscriptionId' in decision ? decision.subscriptionId : null;
      if (decision.result === 'ALLOWED' && decision.reason === 'OK' && decision.consumesSession) {
        const used = await tx.subscription.updateMany({
          where: { id: decision.subscriptionId, remainingSessions: { gt: 0 } },
          data: { remainingSessions: { decrement: 1 } },
        });
        if (used.count !== 1) {
          result = 'DENIED';
          reason = 'NO_SESSIONS_LEFT';
        }
      }
      const d = await record(member.id, result, reason, subscriptionId);
      if (result === 'ALLOWED' && reason === 'OK' && subscriptionId) {
        const chosen = subscriptions.find((item) => item.id === subscriptionId);
        const mode = chosen?.trainerSessionDeductionMode;
        const hasTrainerBalance = chosen?.remainingTrainerSessions !== null && chosen?.remainingTrainerSessions !== undefined && chosen.remainingTrainerSessions > 0;
        if (hasTrainerBalance && mode) {
          let alreadyUsedToday = false;
          if (mode === 'ONCE_PER_DAY') {
            const dayStart = localMidnightUtc(today, branch.timezone);
            const dayEnd = localMidnightUtc(addDays(today, 1), branch.timezone);
            alreadyUsedToday = (await tx.trainerSessionConsumption.findFirst({ where: { subscriptionId, createdAt: { gte: dayStart, lt: dayEnd } }, select: { id: true } })) !== null;
          }
          if (shouldConsumeTrainerSessionOnCheckIn(mode, alreadyUsedToday)) {
            const consumed = await tx.subscription.updateMany({ where: { id: subscriptionId, remainingTrainerSessions: { gt: 0 } }, data: { remainingTrainerSessions: { decrement: 1 } } });
            // COMM-01: the trainer of the day is written on it, so moving the member later moves no finished session.
            if (consumed.count === 1) await tx.trainerSessionConsumption.create({ data: { subscriptionId, branchId: branch.id, accessDecisionId: d.id, idempotencyKey: `check-in:${d.id}`, sourceType: 'CHECK_IN', sourceReference: chosen?.trainerId ?? null } });
          }
        }
      }
      // SUB-START-01: the first allowed entry on a subscription that waits for it starts it: it runs from today.
      if (result === 'ALLOWED' && reason === 'OK' && subscriptionId) {
        const waiting = subscriptions.find((item) => item.id === subscriptionId && item.awaitingFirstVisit && item.runDays);
        if (waiting?.runDays) {
          const dates = startedDates(today, waiting.runDays);
          const started = await tx.subscription.updateMany({
            where: { id: waiting.id, awaitingFirstVisit: true },
            data: { awaitingFirstVisit: false, firstVisitBy: null, firstVisitAt: now, startDate: toDbDate(dates.startDate), endDate: toDbDate(dates.endDate) },
          });
          if (started.count === 1) {
            await this.audit.record({
              action: 'SUBSCRIPTION_FIRST_VISIT_STARTED',
              entity: 'subscription',
              entityId: waiting.id,
              branchId: branch.id,
              data: { memberId: member.id, startDate: dates.startDate, endDate: dates.endDate },
            }, tx);
          }
        }
      }
      // SUB-POINTS-01: an allowed visit earns the visit points once a day, when the rewards section is on.
      if (result === 'ALLOWED' && reason === 'OK') {
        await awardVisitPoints(tx, { memberId: member.id, branchId: branch.id, subscriptionId: subscriptionId ?? null, today });
      }
      const sub = subscriptionId ? await tx.subscription.findUnique({ where: { id: subscriptionId } }) : null;
      // Read again: this entry may have used a day, and a first attendance moves the dates.
      const daysNow = sub ? ((await readActiveVisitDays(tx, [sub], today)).get(sub.id) ?? null) : null;
      const mayDiscloseMember = member.homeBranchId === branch.id || result === 'ALLOWED';
      return this.view(d, mayDiscloseMember ? {
        member,
        balance: fmt(balance),
        balanceCurrency: branch.currency,
        debtWarning: result === 'ALLOWED' && debt === 'WARN',
        subscription: sub ? { id: sub.id, endDate: fromDbDate(sub.endDate), remainingSessions: sub.remainingSessions, remainingTrainerSessions: sub.remainingTrainerSessions, visitDays: daysNow } : null,
      } : null);
    });
  }

  async list(staff: StaffContext, branchId?: string, date?: string, pageInput: { page?: number; pageSize?: number } = {}, memberId?: string): Promise<CheckInPageResponse> {
    let branches: { id: string; name: string; code: string; timezone: string }[];
    if (branchId) {
      assertBranch(staff, branchId);
      const branch = await this.prisma.branch.findUniqueOrThrow({ where: { id: branchId }, select: { id: true, name: true, code: true, timezone: true } });
      branches = [branch];
    } else {
      // Organization-wide history is a separate grant; a branch assignment must never widen itself.
      if (!hasPermission(staff, 'checkin.history.all_branches') || !holdsAtOrganizationLevel(staff, 'checkin.history.all_branches') || !holdsAtOrganizationLevel(staff, 'checkin.history.read')) {
        throw new ForbiddenException('Viewing attendance across branches requires checkin.history.all_branches');
      }
      branches = await this.prisma.branch.findMany({ select: { id: true, name: true, code: true, timezone: true }, orderBy: { name: 'asc' } });
    }

    const { page, pageSize, skip, take } = pageWindow(pageInput);
    const dayFilters = memberId && !date ? [] : branches.map((branch) => {
      const day = date ?? todayIn(branch.timezone);
      return {
        branchId: branch.id,
        decidedAt: { gte: localMidnightUtc(day, branch.timezone), lt: localMidnightUtc(addDays(day, 1), branch.timezone) },
      };
    });
    const where = {
      ...(memberId ? { memberId } : {}),
      ...(dayFilters.length ? { OR: dayFilters } : { branchId: { in: branches.map((branch) => branch.id) } }),
    };
    const [total, decisions] = await Promise.all([
      this.prisma.accessDecision.count({ where }),
      this.prisma.accessDecision.findMany({
        where,
        include: {
          branch: { select: { id: true, name: true, code: true, timezone: true } },
          member: { select: { fullName: true, memberNo: true, homeBranchId: true } },
          lead: { select: { fullName: true, branchId: true } },
        },
        orderBy: { decidedAt: 'desc' },
        skip,
        take,
      }),
    ]);
    const items = decisions.map((d) => ({
      id: d.id,
      decidedAt: d.decidedAt,
      result: d.result,
      reason: d.reason,
      reasonText: REASON_TEXT[d.reason],
      method: d.method,
      branch: { id: d.branch.id, name: d.branch.name, code: d.branch.code, timezone: d.branch.timezone },
      member: d.member && (d.member.homeBranchId === d.branchId || d.result === 'ALLOWED')
        ? { fullName: d.member.fullName, memberNo: d.member.memberNo }
        : null,
      guestName: d.lead && d.lead.branchId === d.branchId ? d.lead.fullName : null,
    }));
    return pageResult(items, total, page, pageSize);
  }


  async memberCalendar(staff: StaffContext, memberId: string, branchId: string, from: string, to: string) {
    assertBranch(staff, branchId);
    const validDate = (value: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const parsed = new Date(`${value}T00:00:00.000Z`);
      return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    };
    if (!validDate(from) || !validDate(to) || from > to) {
      throw new BadRequestException('from/to must be valid calendar dates with from <= to');
    }
    const dayCount = Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / 86_400_000) + 1;
    if (dayCount > 93) throw new BadRequestException('Attendance calendar range cannot exceed 93 days');

    const [branch, member] = await Promise.all([
      this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true, name: true, timezone: true } }),
      this.prisma.member.findUnique({ where: { id: memberId }, select: { id: true, homeBranchId: true } }),
    ]);
    if (!branch || !member) throw new NotFoundException('Member or branch not found');

    const start = localMidnightUtc(from, branch.timezone);
    const end = localMidnightUtc(addDays(to, 1), branch.timezone);
    const decisions = await this.prisma.accessDecision.findMany({
      where: { branchId, memberId, decidedAt: { gte: start, lt: end } },
      select: { result: true, reason: true, decidedAt: true },
      orderBy: { decidedAt: 'asc' },
    });
    const dateFormatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: branch.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    });
    const localDateKey = (date: Date) => {
      const parts = Object.fromEntries(dateFormatter.formatToParts(date).map((part) => [part.type, part.value]));
      return `${parts.year}-${parts.month}-${parts.day}`;
    };
    const byDay = new Map<string, { allowedEntries: number; deniedAttempts: number }>();
    for (const decision of decisions) {
      if (decision.result === 'DENIED' && member.homeBranchId !== branchId) continue;
      const key = localDateKey(decision.decidedAt);
      const bucket = byDay.get(key) ?? { allowedEntries: 0, deniedAttempts: 0 };
      if (decision.result === 'ALLOWED' && decision.reason === 'OK') bucket.allowedEntries += 1;
      else if (decision.result === 'DENIED') bucket.deniedAttempts += 1;
      byDay.set(key, bucket);
    }
    const days = Array.from({ length: dayCount }, (_, index) => {
      const date = addDays(from, index);
      const counts = byDay.get(date) ?? { allowedEntries: 0, deniedAttempts: 0 };
      return {
        date,
        ...counts,
        hasAttendance: counts.allowedEntries > 0,
        status: counts.allowedEntries > 0 ? 'ATTENDED' as const
          : counts.deniedAttempts > 0 ? 'DENIED_ONLY' as const : 'NO_ACTIVITY' as const,
      };
    });
    return {
      memberId,
      branch: { id: branch.id, name: branch.name, timezone: branch.timezone },
      period: { from, to },
      summary: {
        attendedDays: days.filter((day) => day.allowedEntries > 0).length,
        allowedEntries: days.reduce((sum, day) => sum + day.allowedEntries, 0),
        deniedAttempts: days.reduce((sum, day) => sum + day.deniedAttempts, 0),
      },
      days,
    };
  }

  private view(
    d: { id: string; result: AccessResult; reason: AccessReason; decidedAt: Date },
    extra: {
      member: { id: string; memberNo: number; fullName: string };
      balance: string;
      balanceCurrency: string;
      debtWarning?: boolean;
      subscription: { id: string; endDate: string; remainingSessions: number | null; remainingTrainerSessions: number | null; visitDays: VisitDaysUsage | null } | null;
    } | null,
    guest: CheckInGuestSummary | null = null,
  ): CheckInResponse {
    return {
      decisionId: d.id,
      result: d.result,
      reason: d.reason,
      reasonText: REASON_TEXT[d.reason],
      decidedAt: d.decidedAt,
      member: extra ? { id: extra.member.id, memberNo: extra.member.memberNo, fullName: extra.member.fullName } : null,
      balance: extra?.balance ?? null,
      balanceCurrency: extra?.balanceCurrency ?? null,
      debtWarning: extra?.debtWarning ?? false,
      subscription: extra?.subscription ?? null,
      guest,
    };
  }
}
