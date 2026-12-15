import { Injectable, Logger, UnprocessableEntityException } from '@nestjs/common';
import { Prisma, StaffRole, SubscriptionStatus, UserStatus, WhatsappMessageSource, WhatsappMessageStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { StaffContext } from '../auth/staff-scope';
import { addDays, localMidnightUtc, toDbDate, todayIn } from '../common/dates';
import { PrismaService } from '../prisma/prisma.service';
import { WhatsappMessagesService } from './messages.service';
import { AUTOMATION_TIMING_DEFAULTS, DEFAULT_SEND_RULES } from './send-rules';
import type { UpdateWhatsappDailySummaryDto } from './whatsapp.dto';
import type { WhatsappDailySummaryResponse, WhatsappDailySummaryRecipient } from './whatsapp.response';

// WA-007: the club's daily summary on WhatsApp. Once a day, from the summary hour (local time in the WhatsApp
// settings time zone), each staff member the owner chose gets one message about the day before: new members,
// new subscriptions, entries, money collected by payment method, subscriptions ending soon and those that
// ended. A person sees only the branches they are assigned to; an organization-wide assignment sees every
// active branch. Off by default and sent to no one until the owner picks people. Kiosk accounts never receive it.
//
// A coach's own summary needs the coach recorded on each subscription, which the app does not hold yet; it
// comes with the add-member flow that records the coach.

const SETTINGS_ID = 1;
const SUMMARY_EVERY_MS = 10 * 60_000;
const DEFAULT_SUMMARY_HOUR = 9;
const MAX_RECIPIENTS = 20;
const SUMMARY_ROLES: StaffRole[] = [StaffRole.OWNER, StaffRole.BRANCH_MANAGER, StaffRole.RECEPTIONIST, StaffRole.ACCOUNTANT, StaffRole.TRAINER];
const GYM_NAME = 'ARIMAS GYM';

const METHOD_LABELS: Record<string, string> = {
  CASH: 'نقدي',
  CARD: 'بطاقة',
  BANK_TRANSFER: 'تحويل بنكي',
  MOBILE_WALLET: 'محفظة',
};

type BranchRef = { id: string; name: string; timezone: string; currency: string };

export interface BranchDay {
  branch: string;
  newMembers: number;
  newSubscriptions: number;
  entries: number;
  denied: number;
  collected: string;
  currency: string;
  byMethod: { method: string; amount: string }[];
  endingSoon: number;
  ended: number;
}

function money(value: Prisma.Decimal): string {
  const fixed = value.toFixed(2).replace(/\.00$/, '');
  const [whole, fraction] = fixed.split('.');
  const grouped = (whole ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction ? `${grouped}.${fraction}` : grouped;
}

// The text of one summary. Arabic, one block per branch.
export function summaryText(day: string, branches: BranchDay[], endingSoonDays: number): string {
  const lines = [`ملخص ${GYM_NAME} ليوم ${day}`];
  if (branches.length === 0) lines.push('لا يوجد فرع مرتبط بك.');
  for (const b of branches) {
    lines.push('', `فرع ${b.branch}:`);
    lines.push(`• أعضاء جدد: ${b.newMembers}`);
    lines.push(`• اشتراكات جديدة: ${b.newSubscriptions}`);
    lines.push(`• دخول: ${b.entries}${b.denied > 0 ? ` (رُفض ${b.denied})` : ''}`);
    const methods = b.byMethod.map((m) => `${METHOD_LABELS[m.method] ?? m.method} ${m.amount}`).join('، ');
    lines.push(`• التحصيل: ${b.collected} ${b.currency}${methods ? ` (${methods})` : ''}`);
    lines.push(`• تنتهي خلال ${endingSoonDays} أيام: ${b.endingSoon}`);
    lines.push(`• انتهت أمس: ${b.ended}`);
  }
  return lines.join('\n');
}

@Injectable()
export class WhatsappDailySummaryService {
  private readonly logger = new Logger(WhatsappDailySummaryService.name);
  private lastRunAt = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly messages: WhatsappMessagesService,
  ) {}

  // ---------- settings ----------

  async get(now: Date = new Date()): Promise<WhatsappDailySummaryResponse> {
    const settings = await this.settings();
    const candidates = await this.candidates();
    const selected = new Set(settings.userIds);
    const recipients: WhatsappDailySummaryRecipient[] = candidates.map((c) => ({
      userId: c.id,
      fullName: c.fullName,
      roles: c.roles,
      branchNames: c.allBranches ? [] : c.branchNames,
      allBranches: c.allBranches,
      phoneEnding: c.phone.slice(-4),
      selected: selected.has(c.id),
    }));
    const day = addDays(todayIn(settings.timezone, now), -1);
    const branches = await this.prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: 'asc' }, select: { id: true, name: true, timezone: true, currency: true } });
    const preview = summaryText(day, await this.days(branches, day, settings.endingSoonDays), settings.endingSoonDays);
    const since = new Date(now.getTime() - 30 * 86_400_000);
    const [sent, waiting] = await Promise.all([
      this.prisma.whatsappMessage.count({ where: { source: WhatsappMessageSource.SUMMARY, status: WhatsappMessageStatus.SENT, sentAt: { gte: since } } }),
      this.prisma.whatsappMessage.count({ where: { source: WhatsappMessageSource.SUMMARY, status: { in: [WhatsappMessageStatus.QUEUED, WhatsappMessageStatus.HELD] } } }),
    ]);
    return {
      enabled: settings.enabled,
      hour: settings.hour,
      timezone: settings.timezone,
      day,
      preview,
      recipients,
      sentLast30Days: sent,
      waiting,
    };
  }

  async update(staff: StaffContext, dto: UpdateWhatsappDailySummaryDto): Promise<WhatsappDailySummaryResponse> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.whatsappSettings.findUnique({ where: { id: SETTINGS_ID } });
      const userIds = dto.userIds === undefined ? (before?.dailySummaryUserIds ?? []) : [...new Set(dto.userIds)];
      if (userIds.length > MAX_RECIPIENTS) throw new UnprocessableEntityException({ message: `At most ${MAX_RECIPIENTS} people`, error: 'TOO_MANY_RECIPIENTS' });
      if (dto.userIds !== undefined) {
        const allowed = new Set((await this.candidates(tx)).map((c) => c.id));
        if (userIds.some((id) => !allowed.has(id))) {
          throw new UnprocessableEntityException({ message: 'Choose active staff members only', error: 'RECIPIENT_NOT_STAFF' });
        }
      }
      const enabled = dto.enabled ?? before?.dailySummaryEnabled ?? false;
      const hour = dto.hour ?? before?.dailySummaryHour ?? DEFAULT_SUMMARY_HOUR;
      const data = { dailySummaryEnabled: enabled, dailySummaryHour: hour, dailySummaryUserIds: userIds, updatedById: staff.userId };
      await tx.whatsappSettings.upsert({ where: { id: SETTINGS_ID }, create: { id: SETTINGS_ID, ...data }, update: data });
      const beforeIds = before?.dailySummaryUserIds ?? [];
      await this.audit.record(
        {
          action: 'WHATSAPP_DAILY_SUMMARY_UPDATED',
          entity: 'whatsapp_settings',
          entityId: String(SETTINGS_ID),
          actorUserId: staff.userId,
          actorRoles: staff.roles,
          branchId: null,
          data: {
            enabled,
            hour,
            wasEnabled: before?.dailySummaryEnabled ?? false,
            recipientsAdded: userIds.filter((id) => !beforeIds.includes(id)),
            recipientsRemoved: beforeIds.filter((id) => !userIds.includes(id)),
          },
        },
        tx,
      );
    });
    // Turned on: the next tick queues today's summary instead of up to ten minutes later.
    this.lastRunAt = 0;
    return this.get();
  }

  // ---------- sending ----------

  // Called on each tick of the automations worker. At most every ten minutes, and only once the local hour has
  // come, it queues one summary per chosen person for the day before. Returns how many were newly queued.
  async runOnce(now: Date = new Date(), force = false): Promise<number> {
    if (!force && now.getTime() - this.lastRunAt < SUMMARY_EVERY_MS) return 0;
    this.lastRunAt = now.getTime();
    const settings = await this.settings();
    if (!settings.enabled || settings.userIds.length === 0) return 0;
    const today = todayIn(settings.timezone, now);
    const due = localMidnightUtc(today, settings.timezone).getTime() + settings.hour * 3_600_000;
    if (now.getTime() < due) return 0;
    const day = addDays(today, -1);
    const people = (await this.candidates()).filter((c) => settings.userIds.includes(c.id));
    const activeBranches = await this.prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: 'asc' }, select: { id: true, name: true, timezone: true, currency: true } });
    const cache = new Map<string, BranchDay>();
    let queued = 0;
    for (const person of people) {
      const key = `DAILY_SUMMARY:${person.id}:${day}`;
      const exists = await this.prisma.whatsappMessage.findUnique({ where: { automationKey: key }, select: { id: true } });
      if (exists) continue;
      const branches = activeBranches.filter((b) => person.allBranches || person.branchIds.includes(b.id));
      const missing = branches.filter((b) => !cache.has(b.id));
      const computed = await this.days(missing, day, settings.endingSoonDays);
      missing.forEach((b, i) => {
        const row = computed[i];
        if (row) cache.set(b.id, row);
      });
      const rows = branches.map((b) => cache.get(b.id)).filter((row): row is BranchDay => row !== undefined);
      try {
        const added = await this.messages.enqueueSummary({
          automationKey: key,
          toPhone: person.phone,
          body: summaryText(day, rows, settings.endingSoonDays),
          notBefore: new Date(due),
        });
        if (added) queued += 1;
      } catch (error) {
        this.logger.warn(`daily summary for user ${person.id} was not queued: ${(error as Error).message}`);
      }
    }
    return queued;
  }

  // ---------- figures ----------

  private async days(branches: BranchRef[], day: string, endingSoonDays: number): Promise<BranchDay[]> {
    const rows: BranchDay[] = [];
    for (const b of branches) {
      const range = { gte: localMidnightUtc(day, b.timezone), lt: localMidnightUtc(addDays(day, 1), b.timezone) };
      const live = { not: SubscriptionStatus.CANCELLED };
      const [newMembers, newSubscriptions, decisions, payments, endingSoon, ended] = await Promise.all([
        this.prisma.member.count({ where: { homeBranchId: b.id, createdAt: range } }),
        this.prisma.subscription.count({ where: { soldAtBranchId: b.id, createdAt: range } }),
        this.prisma.accessDecision.groupBy({ by: ['result'], where: { branchId: b.id, decidedAt: range }, _count: { _all: true } }),
        this.prisma.payment.groupBy({ by: ['kind', 'method'], where: { branchId: b.id, currency: b.currency, paidAt: range }, _sum: { amount: true } }),
        this.prisma.subscription.count({
          where: { soldAtBranchId: b.id, status: live, endDate: { gt: toDbDate(day), lte: toDbDate(addDays(day, 1 + endingSoonDays)) } },
        }),
        this.prisma.subscription.count({ where: { soldAtBranchId: b.id, status: live, endDate: toDbDate(day) } }),
      ]);
      const byMethod = new Map<string, Prisma.Decimal>();
      let total = new Prisma.Decimal(0);
      for (const p of payments) {
        const amount = p._sum.amount ?? new Prisma.Decimal(0);
        const signed = p.kind === 'REFUND' ? amount.negated() : amount;
        byMethod.set(p.method, (byMethod.get(p.method) ?? new Prisma.Decimal(0)).plus(signed));
        total = total.plus(signed);
      }
      rows.push({
        branch: b.name,
        newMembers,
        newSubscriptions,
        entries: decisions.find((d) => d.result === 'ALLOWED')?._count._all ?? 0,
        denied: decisions.find((d) => d.result === 'DENIED')?._count._all ?? 0,
        collected: money(total),
        currency: b.currency,
        byMethod: [...byMethod.entries()].filter(([, amount]) => !amount.isZero()).map(([method, amount]) => ({ method, amount: money(amount) })),
        endingSoon,
        ended,
      });
    }
    return rows;
  }

  private async settings(): Promise<{ enabled: boolean; hour: number; userIds: string[]; timezone: string; endingSoonDays: number }> {
    const row = await this.prisma.whatsappSettings.findUnique({ where: { id: SETTINGS_ID } });
    return {
      enabled: row?.dailySummaryEnabled ?? false,
      hour: row?.dailySummaryHour ?? DEFAULT_SUMMARY_HOUR,
      userIds: row?.dailySummaryUserIds ?? [],
      timezone: row?.timezone ?? DEFAULT_SEND_RULES.timezone,
      endingSoonDays: row?.expiryReminderDays ?? AUTOMATION_TIMING_DEFAULTS.expiryReminderDays,
    };
  }

  // Active staff who can receive the summary, with the branches they see. Kiosk accounts are left out.
  private async candidates(db: Prisma.TransactionClient = this.prisma): Promise<
    { id: string; fullName: string; phone: string; roles: string[]; allBranches: boolean; branchIds: string[]; branchNames: string[] }[]
  > {
    const users = await db.user.findMany({
      where: { status: UserStatus.ACTIVE, staffAssignments: { some: { role: { in: SUMMARY_ROLES } } } },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        fullName: true,
        phone: true,
        staffAssignments: {
          where: { role: { in: SUMMARY_ROLES } },
          select: { role: true, branchId: true, branch: { select: { name: true } }, customRole: { select: { name: true } } },
        },
      },
    });
    return users.map((u) => {
      const assignments = u.staffAssignments;
      const allBranches = assignments.some((a) => a.branchId === null);
      const branchIds = [...new Set(assignments.flatMap((a) => (a.branchId ? [a.branchId] : [])))];
      const branchNames = [...new Set(assignments.flatMap((a) => (a.branch ? [a.branch.name] : [])))];
      const roles = [...new Set(assignments.map((a) => a.customRole?.name ?? a.role))];
      return { id: u.id, fullName: u.fullName ?? u.phone, phone: u.phone, roles, allBranches, branchIds, branchNames };
    });
  }
}
