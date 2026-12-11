import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { AccessReason, AccessResult, CheckInMethod } from '@prisma/client';
import { assertBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { APP_ENV } from '../config/env.module';
import type { AppEnv } from '../config/env';
import { addDays, fromDbDate, localMidnightUtc, todayIn, toDbDate } from '../common/dates';
import { fmt } from '../common/money';
import { pageResult, pageWindow } from '../common/pagination';
import { LedgerService } from '../finance/ledger.service';
import { OutboxService } from '../events/outbox.service';
import { BranchScheduleService } from '../org/branch-schedule.service';
import { PrismaService } from '../prisma/prisma.service';
import { decideAccess } from './decide';
import { deriveQrKey, issueQr, verifyQr } from './qr';
import type { CheckInPageResponse, CheckInResponse } from './attendance.response';

export const DUPLICATE_WINDOW_MS = 2 * 60_000;

export interface CheckInRequest {
  branchId: string;
  memberId?: string;
  memberNo?: number;
  qrToken?: string;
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
};

@Injectable()
export class AttendanceService {
  private readonly qrKey: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly schedule: BranchScheduleService,
    private readonly outbox: OutboxService,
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
    const given = [req.memberId, req.memberNo, req.qrToken].filter((v) => v !== undefined).length;
    if (given !== 1) throw new BadRequestException('Give exactly one of memberId, memberNo or qrToken');
    const branch = await this.prisma.branch.findUnique({ where: { id: req.branchId } });
    if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
    const method: CheckInMethod = req.qrToken ? 'QR' : 'MANUAL';

    return this.prisma.$transaction(async (tx) => {
      const record = async (memberId: string | null, result: 'ALLOWED' | 'DENIED', reason: AccessReason, subscriptionId?: string | null) => {
        const decision = await tx.accessDecision.create({
          data: { branchId: branch.id, memberId, subscriptionId: subscriptionId ?? null, method, result, reason, recordedById: staff.userId },
        });
        await this.outbox.append(tx, {
          eventType: 'operations.access_decision.recorded', aggregateType: 'access_decision', aggregateId: decision.id,
          branchId: branch.id,
          payload: { decisionId: decision.id, branchId: branch.id, memberId, subscriptionId: subscriptionId ?? null, result, reason, method },
        });
        return decision;
      };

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

      const member = await tx.member.findUnique({
        where: req.memberNo !== undefined ? { memberNo: req.memberNo } : { id: memberId ?? req.memberId },
        select: { id: true, memberNo: true, fullName: true, status: true, homeBranchId: true },
      });
      if (!member) {
        const d = await record(null, 'DENIED', 'MEMBER_NOT_FOUND');
        return this.view(d, null);
      }
      // Serialise concurrent scans of the same member.
      await tx.$queryRaw`SELECT 1 FROM "members" WHERE "id" = ${member.id}::uuid FOR UPDATE`;

      // F-52: outside opening hours or on a closure day nobody is admitted, before any session is used.
      const open = await this.schedule.openState(branch, new Date(), tx);
      if (!open.open) {
        const d = await record(member.id, 'DENIED', 'BRANCH_CLOSED');
        return this.view(d, null);
      }

      const today = todayIn(branch.timezone);
      const [recent, balance, subscriptions] = await Promise.all([
        tx.accessDecision.findFirst({
          where: { memberId: member.id, branchId: branch.id, result: 'ALLOWED', decidedAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) } },
          select: { id: true },
        }),
        this.ledger.memberBalance(member.id, branch.currency, tx),
        tx.subscription.findMany({
          where: { memberId: member.id, status: { not: 'CANCELLED' }, endDate: { gte: toDbDate(today) } },
        }),
      ]);
      const decision = decideAccess({
        branchId: branch.id,
        today,
        member,
        balanceOwed: balance.greaterThan(0),
        allowedRecently: recent !== null,
        subscriptions,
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
      const sub = subscriptionId ? await tx.subscription.findUnique({ where: { id: subscriptionId } }) : null;
      const mayDiscloseMember = member.homeBranchId === branch.id || result === 'ALLOWED';
      return this.view(d, mayDiscloseMember ? {
        member,
        balance: hasPermission(staff, 'invoice.read', branch.id) ? fmt(balance) : null,
        balanceCurrency: hasPermission(staff, 'invoice.read', branch.id) ? branch.currency : null,
        subscription: sub ? { id: sub.id, endDate: fromDbDate(sub.endDate), remainingSessions: sub.remainingSessions } : null,
      } : null);
    });
  }

  async list(staff: StaffContext, branchId: string, date?: string, pageInput: { page?: number; pageSize?: number } = {}): Promise<CheckInPageResponse> {
    assertBranch(staff, branchId);
    const branch = await this.prisma.branch.findUniqueOrThrow({ where: { id: branchId } });
    const day = date ?? todayIn(branch.timezone);
    const { page, pageSize, skip, take } = pageWindow(pageInput);
    const where = {
      branchId,
      decidedAt: { gte: localMidnightUtc(day, branch.timezone), lt: localMidnightUtc(addDays(day, 1), branch.timezone) },
    };
    const [total, decisions] = await Promise.all([
      this.prisma.accessDecision.count({ where }),
      this.prisma.accessDecision.findMany({
        where,
        include: { member: { select: { fullName: true, memberNo: true, homeBranchId: true } } },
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
      member: d.member && (d.member.homeBranchId === d.branchId || d.result === 'ALLOWED')
        ? { fullName: d.member.fullName, memberNo: d.member.memberNo }
        : null,
    }));
    return pageResult(items, total, page, pageSize);
  }

  private view(
    d: { id: string; result: AccessResult; reason: AccessReason; decidedAt: Date },
    extra: {
      member: { id: string; memberNo: number; fullName: string };
      balance: string | null;
      balanceCurrency: string | null;
      subscription: { id: string; endDate: string; remainingSessions: number | null } | null;
    } | null,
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
      subscription: extra?.subscription ?? null,
    };
  }
}
