import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
  type OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  AccessResult,
  MemberStatus,
  Prisma,
  SubscriptionStatus,
  WhatsappAutomationTrigger,
  WhatsappConsentKind,
  WhatsappMessageStatus,
  WhatsappTemplateCategory,
  type WhatsappAutomation,
} from '@prisma/client';
import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import type { StaffContext } from '../auth/staff-scope';
import { addDays, daysBetween, fromDbDate, localMidnightUtc, todayIn, toDbDate } from '../common/dates';
import { APP_ENV } from '../config/env.module';
import type { AppEnv } from '../config/env';
import { OutboxHandlerRegistry } from '../events/outbox-handler.registry';
import { OutboxDispatcher } from '../events/outbox.dispatcher';
import type { ClaimedOutboxEvent } from '../events/outbox.service';
import { WorkerHeartbeatService } from '../events/worker-heartbeat.service';
import { fmt } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';
import { clock, localParts } from '../services/booking-time';
import { openInstalments, readInstalmentSettings } from '../subscriptions/instalment-rules';
import { WhatsappDailySummaryService } from './daily-summary.service';
import { sendRules, WhatsappMessagesService } from './messages.service';
import { toE164 } from './phone';
import { ratingLink } from '../members/invite-ratings.service';
import { daysFor, readPointsSettings } from '../members/points';
import { renderTemplate } from './placeholders';
import { AUTOMATION_TIMING_DEFAULTS } from './send-rules';
import type { UpdateWhatsappAutomationDto } from './whatsapp.dto';
import type { WhatsappAutomationResponse } from './whatsapp.response';

// WA-004: automatic WhatsApp messages on events from the outbox. The owner chose (2026-12-15) to consume the
// events inside the web service, for these event types only, instead of a separate worker service. Each web
// instance claims with SKIP LOCKED, so two instances never handle one event at the same time, and a message
// is keyed by its outbox event id, so a redelivered event queues nothing twice.
//
// WA-005: scheduled automatic messages, checked inside the same service: a reminder some days before a
// subscription ends, a message the day after it ended, a come-back message some days later, a message to a
// member who has not visited for some days, and a birthday greeting. Each is keyed by target and occasion
// (automation_key), so passes can repeat during the day and queue each message once. The day counts and the
// local hour come from WhatsApp settings.
//
// Every automation starts off. For event automations, turning one on records when; events that happened
// before that are acknowledged without a message, so old members never receive a welcome. Consent is checked
// by the send queue when the message is due; since WA-005 a member's own number counts as consenting.

const TICK_MS = 10_000;
const SCHEDULE_EVERY_MS = 10 * 60_000;
const BATCH_SIZE = 10;
const LEASE_SECONDS = 60;
const CONCURRENCY = 2;
// WA-009: scheduled targets are read in pages of this size until none are left, so a big club gets every
// message (earlier passes stopped at the first 500). The automation key keeps a repeated pass from adding twice.
const SCHEDULE_PAGE = 500;

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
const GYM_NAME = 'ARIMAS GYM';

type TriggerDefinition =
  | { kind: 'EVENT'; eventType: string; category: WhatsappTemplateCategory }
  | { kind: 'SCHEDULE'; category: WhatsappTemplateCategory; consentKind: WhatsappConsentKind };

export const TRIGGERS: Record<WhatsappAutomationTrigger, TriggerDefinition> = {
  MEMBER_CREATED: { kind: 'EVENT', eventType: 'member.created', category: WhatsappTemplateCategory.WELCOME },
  SUBSCRIPTION_SOLD: { kind: 'EVENT', eventType: 'membership.subscription.sold', category: WhatsappTemplateCategory.PAYMENT_CONFIRMATION },
  SUBSCRIPTION_EXPIRING: { kind: 'SCHEDULE', category: WhatsappTemplateCategory.RENEWAL_REMINDER, consentKind: WhatsappConsentKind.SERVICE },
  SUBSCRIPTION_EXPIRED: { kind: 'SCHEDULE', category: WhatsappTemplateCategory.RENEWAL_REMINDER, consentKind: WhatsappConsentKind.SERVICE },
  MEMBER_WIN_BACK: { kind: 'SCHEDULE', category: WhatsappTemplateCategory.INVITATION, consentKind: WhatsappConsentKind.MARKETING },
  MEMBER_INACTIVE: { kind: 'SCHEDULE', category: WhatsappTemplateCategory.ATTENDANCE, consentKind: WhatsappConsentKind.SERVICE },
  MEMBER_BIRTHDAY: { kind: 'SCHEDULE', category: WhatsappTemplateCategory.GENERAL, consentKind: WhatsappConsentKind.SERVICE },
  // SRV-03: a member's service booking confirmed (by reception, or a member-app booking confirmed), and a reminder
  // on the day before. Walk-ins get none: only members' numbers are sent to.
  BOOKING_CONFIRMED: { kind: 'EVENT', eventType: 'services.booking.confirmed', category: WhatsappTemplateCategory.BOOKING },
  BOOKING_REMINDER: { kind: 'SCHEDULE', category: WhatsappTemplateCategory.BOOKING, consentKind: WhatsappConsentKind.SERVICE },
  // SUB-TRANSFER-01: a subscription moved between members: a message to the member who gave it, and one to the
  // member who got it, each with its own template.
  SUBSCRIPTION_TRANSFERRED_OUT: { kind: 'EVENT', eventType: 'membership.subscription.transferred_out', category: WhatsappTemplateCategory.GENERAL },
  SUBSCRIPTION_TRANSFERRED_IN: { kind: 'EVENT', eventType: 'membership.subscription.transferred_in', category: WhatsappTemplateCategory.GENERAL },
  // SUB-CHANGE-01: a subscription changed to another package; the message speaks of the new one.
  SUBSCRIPTION_CHANGED: { kind: 'EVENT', eventType: 'membership.subscription.changed', category: WhatsappTemplateCategory.GENERAL },
  // SUB-CANCEL-01: a subscription cancelled from the member profile.
  SUBSCRIPTION_CANCELLED: { kind: 'EVENT', eventType: 'membership.subscription.cancelled', category: WhatsappTemplateCategory.GENERAL },
  // SUB-INST-01: an instalment due in the settings' reminder days, and one still unpaid the day after it fell due.
  INSTALMENT_DUE_SOON: { kind: 'SCHEDULE', category: WhatsappTemplateCategory.INSTALMENT, consentKind: WhatsappConsentKind.SERVICE },
  INSTALMENT_OVERDUE: { kind: 'SCHEDULE', category: WhatsappTemplateCategory.INSTALMENT, consentKind: WhatsappConsentKind.SERVICE },
  // SUB-INVITES-02: the pass to the invited guest, a word to the inviting member when the guest comes, and the rating
  // link to the guest after the visit. A guest is not a member: their messages go only where staff recorded the
  // guest's agreement on the invitation (the send rules ask for a GRANTED consent for any number not a member's).
  INVITE_CREATED: { kind: 'EVENT', eventType: 'crm.lead.invite_created', category: WhatsappTemplateCategory.INVITATION },
  INVITE_VISITED: { kind: 'EVENT', eventType: 'crm.lead.invite_visited', category: WhatsappTemplateCategory.INVITATION },
  INVITE_RATING: { kind: 'EVENT', eventType: 'crm.lead.invite_rating', category: WhatsappTemplateCategory.INVITATION },
};

// SUB-INVITES-02: automations whose message goes to the invited guest (a lead), not to a member.
const GUEST_TRIGGERS: readonly WhatsappAutomationTrigger[] = [WhatsappAutomationTrigger.INVITE_CREATED, WhatsappAutomationTrigger.INVITE_RATING];

// How long after its event a message waits when the owner has not chosen: ten minutes, and two hours for the
// rating link (owner's yes, 2026-12-24: "after the visit by two hours").
export function defaultDelayMinutes(trigger: WhatsappAutomationTrigger): number {
  return trigger === WhatsappAutomationTrigger.INVITE_RATING ? 120 : 10;
}

// The event automations whose message speaks of the subscription in the event (package and dates).
const SUBSCRIPTION_EVENT_TRIGGERS: readonly WhatsappAutomationTrigger[] = [
  WhatsappAutomationTrigger.SUBSCRIPTION_SOLD,
  WhatsappAutomationTrigger.SUBSCRIPTION_TRANSFERRED_OUT,
  WhatsappAutomationTrigger.SUBSCRIPTION_TRANSFERRED_IN,
  WhatsappAutomationTrigger.SUBSCRIPTION_CHANGED,
  WhatsappAutomationTrigger.SUBSCRIPTION_CANCELLED,
];

const TRIGGER_ORDER = Object.keys(TRIGGERS) as WhatsappAutomationTrigger[];

// WA-006: automations that may send the member's number as a QR image with their text.
export const MEMBER_CODE_TRIGGERS: readonly WhatsappAutomationTrigger[] = [WhatsappAutomationTrigger.MEMBER_CREATED];

type TemplateRef = { id: string; name: string; body: string; archivedAt: Date | null };
type AutomationWithTemplate = WhatsappAutomation & { template: TemplateRef | null };

interface Timing {
  timezone: string;
  defaultCountryCode: string;
  expiryReminderDays: number;
  winBackDays: number;
  inactiveDays: number;
  automationHour: number;
}

interface Target {
  key: string;
  memberId: string;
  subscriptionId: string | null;
  extra?: Record<string, string>;
  // SRV-03: the branch whose number sends it, when not the subscription's or the member's (a booking's branch).
  branchId?: string;
}

const memberSelect = { id: true, fullName: true, phone: true, memberNo: true, status: true, homeBranchId: true, pointsBalance: true, homeBranch: { select: { name: true } } } as const;
// SUB-POINTS-01: the reminders that carry the member's points, and the line they end with.
const REMINDER_KEYS: readonly WhatsappAutomationTrigger[] = [WhatsappAutomationTrigger.SUBSCRIPTION_EXPIRING, WhatsappAutomationTrigger.SUBSCRIPTION_EXPIRED];
export function pointsLine(balance: number, freeDays: number): string {
  return freeDays > 0 ? `رصيدك من النقاط: ${balance} نقطة، تكفي لـ ${freeDays} يوم مجاني.` : `رصيدك من النقاط: ${balance} نقطة.`;
}
const subscriptionSelect = { startDate: true, endDate: true, plan: { select: { name: true } }, soldAtBranchId: true, soldAtBranch: { select: { name: true } } } as const;

function toResponse(trigger: WhatsappAutomationTrigger, row: AutomationWithTemplate | null, sent: number, waiting: number): WhatsappAutomationResponse {
  const def = TRIGGERS[trigger];
  return {
    trigger,
    kind: def.kind,
    eventType: def.kind === 'EVENT' ? def.eventType : null,
    category: def.category,
    enabled: row?.enabled ?? false,
    enabledAt: row?.enabledAt?.toISOString() ?? null,
    delayMinutes: row?.delayMinutes ?? defaultDelayMinutes(trigger),
    supportsMemberCode: MEMBER_CODE_TRIGGERS.includes(trigger),
    attachMemberCode: row?.attachMemberCode ?? false,
    templateId: row?.templateId ?? null,
    templateName: row?.template?.name ?? null,
    templateArchived: row?.template ? row.template.archivedAt !== null : false,
    sentLast30Days: sent,
    waiting,
    updatedAt: row?.updatedAt.toISOString() ?? null,
  };
}

function stringField(payload: Prisma.JsonValue, key: string): string | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const value = (payload as Record<string, Prisma.JsonValue>)[key];
  return typeof value === 'string' ? value : null;
}

@Injectable()
export class WhatsappAutomationsService implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('WhatsappAutomations');
  private readonly workerId = `web-${hostname()}-${process.pid}-${randomUUID().slice(0, 8)}`.replace(/[^A-Za-z0-9._:-]/g, '-').slice(0, 120);
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private lastScheduledAt = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly messages: WhatsappMessagesService,
    private readonly summary: WhatsappDailySummaryService,
    private readonly registry: OutboxHandlerRegistry,
    private readonly dispatcher: OutboxDispatcher,
    private readonly heartbeat: WorkerHeartbeatService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  onModuleInit(): void {
    for (const trigger of TRIGGER_ORDER) {
      const def = TRIGGERS[trigger];
      if (def.kind === 'EVENT') this.registry.register(def.eventType, { handle: (event) => this.handle(trigger, event) });
    }
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.databaseConfigured) return;
    await this.heartbeat.start(this.workerId, hostname().slice(0, 255), process.pid).catch((error: Error) => this.logger.warn(`heartbeat start failed: ${error.message}`));
    this.timer = setInterval(() => {
      this.runOnce().catch((error: Error) => this.logger.error(`automation pass failed: ${error.message}`));
    }, TICK_MS);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    await this.heartbeat.stop(this.workerId).catch(() => undefined);
  }

  // ---------- settings ----------

  async list(now: Date = new Date()): Promise<WhatsappAutomationResponse[]> {
    const [rows, sent, waiting] = await Promise.all([
      this.prisma.whatsappAutomation.findMany({ include: { template: { select: { id: true, name: true, body: true, archivedAt: true } } } }),
      this.prisma.whatsappMessage.groupBy({
        by: ['automationTrigger'],
        where: { automationTrigger: { not: null }, status: WhatsappMessageStatus.SENT, sentAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } },
        _count: { _all: true },
      }),
      this.prisma.whatsappMessage.groupBy({
        by: ['automationTrigger'],
        where: { automationTrigger: { not: null }, status: { in: [WhatsappMessageStatus.QUEUED, WhatsappMessageStatus.HELD] } },
        _count: { _all: true },
      }),
    ]);
    const byTrigger = new Map(rows.map((row) => [row.trigger, row]));
    const count = (groups: { automationTrigger: WhatsappAutomationTrigger | null; _count: { _all: number } }[], trigger: WhatsappAutomationTrigger) =>
      groups.find((group) => group.automationTrigger === trigger)?._count._all ?? 0;
    return TRIGGER_ORDER.map((trigger) => toResponse(trigger, byTrigger.get(trigger) ?? null, count(sent, trigger), count(waiting, trigger)));
  }

  async update(staff: StaffContext, trigger: WhatsappAutomationTrigger, dto: UpdateWhatsappAutomationDto): Promise<WhatsappAutomationResponse> {
    const response = await this.prisma.$transaction(async (tx) => {
      const before = await tx.whatsappAutomation.findUnique({ where: { trigger } });
      const templateId = dto.templateId === undefined ? (before?.templateId ?? null) : dto.templateId;
      const enabled = dto.enabled ?? before?.enabled ?? false;
      if (templateId) {
        const template = await tx.whatsappTemplate.findFirst({ where: { id: templateId, archivedAt: null }, select: { category: true } });
        if (!template) throw new UnprocessableEntityException({ message: 'The template was not found or is archived', error: 'TEMPLATE_NOT_FOUND' });
        if (template.category !== TRIGGERS[trigger].category) {
          throw new UnprocessableEntityException({ message: `This automation needs a ${TRIGGERS[trigger].category} template`, error: 'TEMPLATE_CATEGORY_MISMATCH' });
        }
      }
      if (enabled && !templateId) throw new UnprocessableEntityException({ message: 'Choose a template before turning this on', error: 'TEMPLATE_REQUIRED' });
      if (dto.attachMemberCode && !MEMBER_CODE_TRIGGERS.includes(trigger)) {
        throw new UnprocessableEntityException({ message: 'Only the welcome message can carry the member code image', error: 'MEMBER_CODE_NOT_SUPPORTED' });
      }
      const attachMemberCode = dto.attachMemberCode ?? before?.attachMemberCode ?? false;
      // Turning on starts the clock: only events from now on send. Staying on keeps the original time.
      const enabledAt = enabled ? (before?.enabled ? before.enabledAt : new Date()) : null;
      const data = { templateId, enabled, enabledAt, delayMinutes: dto.delayMinutes ?? before?.delayMinutes ?? defaultDelayMinutes(trigger), attachMemberCode, updatedById: staff.userId };
      const row = await tx.whatsappAutomation.upsert({
        where: { trigger },
        create: { trigger, ...data },
        update: data,
        include: { template: { select: { id: true, name: true, body: true, archivedAt: true } } },
      });
      await this.audit.record(
        {
          action: 'WHATSAPP_AUTOMATION_UPDATED',
          entity: 'whatsapp_automation',
          entityId: null,
          actorUserId: staff.userId,
          actorRoles: staff.roles,
          branchId: null,
          data: { trigger, enabled, templateId, delayMinutes: row.delayMinutes, attachMemberCode, wasEnabled: before?.enabled ?? false },
        },
        tx,
      );
      return toResponse(trigger, row, 0, 0);
    });
    // A scheduled automation just turned on runs at the next tick instead of up to ten minutes later.
    if (response.enabled && TRIGGERS[trigger].kind === 'SCHEDULE') this.lastScheduledAt = 0;
    const [withStats] = (await this.list()).filter((item) => item.trigger === trigger);
    return withStats ?? response;
  }

  // ---------- consumer ----------

  // One pass: claim and handle events for the event automations that are on, and every ten minutes queue the
  // scheduled ones. Returns how many events were handled.
  async runOnce(now: Date = new Date()): Promise<number> {
    if (this.busy) return 0;
    this.busy = true;
    try {
      const enabled = await this.prisma.whatsappAutomation.findMany({ where: { enabled: true }, select: { trigger: true } });
      if (enabled.some((row) => TRIGGERS[row.trigger].kind === 'SCHEDULE') && now.getTime() - this.lastScheduledAt >= SCHEDULE_EVERY_MS) {
        this.lastScheduledAt = now.getTime();
        await this.runScheduled(now).catch((error: Error) => this.logger.error(`scheduled pass failed: ${error.message}`));
      }
      // WA-007: the daily summary rides the same tick; it throttles itself and is off until the owner turns it on.
      await this.summary.runOnce(now).catch((error: Error) => this.logger.error(`daily summary pass failed: ${error.message}`));
      const eventTypes = enabled.flatMap((row) => {
        const def = TRIGGERS[row.trigger];
        return def.kind === 'EVENT' ? [def.eventType] : [];
      });
      if (eventTypes.length === 0) return 0;
      try {
        const result = await this.dispatcher.dispatchOnce(this.workerId, BATCH_SIZE, LEASE_SECONDS, CONCURRENCY, eventTypes);
        await this.heartbeat.pollSucceeded(this.workerId, result).catch(() => undefined);
        return result.delivered;
      } catch (error) {
        await this.heartbeat.pollFailed(this.workerId).catch(() => undefined);
        throw error;
      }
    } finally {
      this.busy = false;
    }
  }

  // Throwing makes the outbox retry the event later; returning acknowledges it.
  async handle(trigger: WhatsappAutomationTrigger, event: ClaimedOutboxEvent): Promise<void> {
    const automation = await this.prisma.whatsappAutomation.findUnique({
      where: { trigger },
      include: { template: { select: { id: true, name: true, body: true, archivedAt: true } } },
    });
    if (!automation?.enabled || !automation.enabledAt || event.occurredAt < automation.enabledAt) return;
    if (!automation.template || automation.template.archivedAt) {
      this.logger.warn(`automation ${trigger} skipped event ${event.id}: its template is missing or archived`);
      return;
    }
    if (GUEST_TRIGGERS.includes(trigger)) {
      const leadId = stringField(event.payload, 'leadId');
      if (!leadId) return;
      const timing = await this.timing();
      const now = new Date();
      const message = await this.composeGuest(automation.template, timing, now, trigger, leadId);
      if (!message) return;
      await this.messages.enqueueAutomatic({
        outboxEventId: event.id,
        trigger,
        toPhone: message.toPhone,
        templateId: automation.template.id,
        body: message.body,
        notBefore: new Date(Math.max(now.getTime(), event.occurredAt.getTime() + automation.delayMinutes * 60_000)),
        // The pass goes as its own picture (QR and barcode of the code), the caption under it.
        memberCode: trigger === WhatsappAutomationTrigger.INVITE_CREATED ? message.code : null,
        branchId: message.branchId,
      });
      return;
    }
    const memberId = stringField(event.payload, 'memberId');
    if (!memberId) return;
    let guestValues: Record<string, string> | undefined;
    if (trigger === WhatsappAutomationTrigger.INVITE_VISITED) {
      const leadId = stringField(event.payload, 'leadId');
      const lead = leadId ? await this.prisma.lead.findUnique({ where: { id: leadId }, select: { fullName: true, branchId: true } }) : null;
      if (!lead) return;
      guestValues = { friend_name: lead.fullName.trim().split(/\s+/)[0] ?? lead.fullName };
    }
    const subscriptionId = SUBSCRIPTION_EVENT_TRIGGERS.includes(trigger) ? stringField(event.payload, 'subscriptionId') : null;
    if (SUBSCRIPTION_EVENT_TRIGGERS.includes(trigger) && !subscriptionId) return;
    let booking: { extra: Record<string, string>; branchId: string } | null = null;
    if (trigger === WhatsappAutomationTrigger.BOOKING_CONFIRMED) {
      const bookingId = stringField(event.payload, 'bookingId');
      booking = bookingId ? await this.bookingValues(bookingId, ['CONFIRMED']) : null;
      if (!booking) return;
    }
    const timing = await this.timing();
    const now = new Date();
    const message = await this.compose(automation.template, timing, now, { key: '', memberId, subscriptionId, extra: booking?.extra ?? guestValues, branchId: booking?.branchId });
    if (!message) return;
    await this.messages.enqueueAutomatic({
      outboxEventId: event.id,
      trigger,
      toPhone: message.toPhone,
      templateId: automation.template.id,
      body: message.body,
      notBefore: new Date(Math.max(now.getTime(), event.occurredAt.getTime() + automation.delayMinutes * 60_000)),
      memberCode: automation.attachMemberCode && MEMBER_CODE_TRIGGERS.includes(trigger) ? message.memberCode : null,
      branchId: message.branchId,
    });
  }

  // ---------- scheduled ----------

  // Queues today's scheduled messages for every scheduled automation that is on. Safe to repeat: each message
  // has its own key. Returns how many messages were newly queued.
  async runScheduled(now: Date = new Date()): Promise<number> {
    const automations = await this.prisma.whatsappAutomation.findMany({
      where: { enabled: true, trigger: { in: TRIGGER_ORDER.filter((trigger) => TRIGGERS[trigger].kind === 'SCHEDULE') } },
      include: { template: { select: { id: true, name: true, body: true, archivedAt: true } } },
    });
    if (automations.length === 0) return 0;
    const timing = await this.timing();
    const today = todayIn(timing.timezone, now);
    const due = new Date(Math.max(now.getTime(), localMidnightUtc(today, timing.timezone).getTime() + timing.automationHour * 3_600_000));
    let queued = 0;
    for (const automation of automations) {
      const def = TRIGGERS[automation.trigger];
      if (def.kind !== 'SCHEDULE') continue;
      if (!automation.template || automation.template.archivedAt) {
        this.logger.warn(`automation ${automation.trigger} skipped: its template is missing or archived`);
        continue;
      }
      const targets = await this.targets(automation.trigger, today, timing);
      for (const target of targets) {
        const message = await this.compose(automation.template, timing, now, target);
        if (!message) continue;
        const added = await this.messages.enqueueAutomatic({
          automationKey: target.key,
          consentKind: def.consentKind,
          trigger: automation.trigger,
          toPhone: message.toPhone,
          templateId: automation.template.id,
          body: message.body,
          notBefore: due,
          branchId: message.branchId,
        });
        if (added) queued += 1;
      }
    }
    return queued;
  }

  private async targets(trigger: WhatsappAutomationTrigger, today: string, timing: Timing): Promise<Target[]> {
    switch (trigger) {
      case WhatsappAutomationTrigger.SUBSCRIPTION_EXPIRING: {
        const endDate = addDays(today, timing.expiryReminderDays);
        const subs = await this.endingOn(endDate);
        return subs.map((sub) => ({ key: `${trigger}:${sub.id}:${endDate}`, memberId: sub.memberId, subscriptionId: sub.id, extra: { days: String(timing.expiryReminderDays) } }));
      }
      case WhatsappAutomationTrigger.SUBSCRIPTION_EXPIRED: {
        const subs = await this.endingOn(addDays(today, -1));
        return subs.map((sub) => ({ key: `${trigger}:${sub.id}`, memberId: sub.memberId, subscriptionId: sub.id }));
      }
      case WhatsappAutomationTrigger.MEMBER_WIN_BACK: {
        const subs = await this.endingOn(addDays(today, -1 - timing.winBackDays));
        return subs.map((sub) => ({ key: `${trigger}:${sub.id}`, memberId: sub.memberId, subscriptionId: sub.id }));
      }
      case WhatsappAutomationTrigger.INSTALMENT_DUE_SOON:
      case WhatsappAutomationTrigger.INSTALMENT_OVERDUE:
        return this.instalmentTargets(trigger, today);
      case WhatsappAutomationTrigger.MEMBER_INACTIVE:
        return this.inactiveMembers(today, timing);
      case WhatsappAutomationTrigger.BOOKING_REMINDER:
        return this.bookingsTomorrow(today, timing);
      case WhatsappAutomationTrigger.MEMBER_BIRTHDAY: {
        const [, month, day] = today.split('-').map(Number);
        const ids: string[] = [];
        let after = 0;
        for (;;) {
          const page = await this.prisma.$queryRaw<{ id: string; member_no: number }[]>`
            SELECT id, member_no FROM members
            WHERE status = 'ACTIVE' AND birth_date IS NOT NULL
              AND EXTRACT(MONTH FROM birth_date) = ${month} AND EXTRACT(DAY FROM birth_date) = ${day}
              AND member_no > ${after}
            ORDER BY member_no
            LIMIT ${SCHEDULE_PAGE}`;
          ids.push(...page.map((row) => row.id));
          const last = page[page.length - 1];
          if (page.length < SCHEDULE_PAGE || !last) break;
          after = Number(last.member_no);
        }
        return ids.map((id) => ({ key: `${trigger}:${id}:${today.slice(0, 4)}`, memberId: id, subscriptionId: null }));
      }
      default:
        return [];
    }
  }

  // Active or frozen subscriptions of active members that end on `endDate`, leaving out members who already
  // hold a later subscription (they renewed). One per member.
  // SUB-INST-01: the unpaid instalments due in the settings' reminder days, or due yesterday and still unpaid. One
  // message per instalment and due day, while instalments are turned on in the subscription settings.
  private async instalmentTargets(trigger: WhatsappAutomationTrigger, today: string): Promise<Target[]> {
    const settings = await readInstalmentSettings(this.prisma);
    if (!settings.enabled) return [];
    const day = trigger === WhatsappAutomationTrigger.INSTALMENT_DUE_SOON ? addDays(today, settings.remindDays) : addDays(today, -1);
    const branches = await this.prisma.branch.findMany({ where: { isActive: true }, select: { id: true } });
    const { rows } = await openInstalments(this.prisma, { branchIds: branches.map((b) => b.id), dueFrom: day, dueTo: day, today: () => today, limit: 5000 });
    return rows.map((row) => ({
      key: `${trigger}:${row.subscriptionId}:${row.dueDate}`,
      memberId: row.memberId,
      subscriptionId: row.subscriptionId,
      extra: { instalment_amount: `${fmt(row.remaining)} ${row.currency}`, instalment_due_date: row.dueDate },
    }));
  }

  private async endingOn(endDate: string): Promise<{ id: string; memberId: string }[]> {
    const subs: { id: string; memberId: string }[] = [];
    let cursor: string | null = null;
    for (;;) {
      const page: { id: string; memberId: string }[] = await this.prisma.subscription.findMany({
        where: {
          endDate: toDbDate(endDate),
          status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.FROZEN] },
          member: { status: MemberStatus.ACTIVE },
        },
        select: { id: true, memberId: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: SCHEDULE_PAGE,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      subs.push(...page);
      const last = page[page.length - 1];
      if (page.length < SCHEDULE_PAGE || !last) break;
      cursor = last.id;
    }
    if (subs.length === 0) return [];
    const renewedIds = new Set<string>();
    for (const memberIds of chunks([...new Set(subs.map((sub) => sub.memberId))], SCHEDULE_PAGE)) {
      const renewed = await this.prisma.subscription.findMany({
        where: { memberId: { in: memberIds }, endDate: { gt: toDbDate(endDate) }, status: { not: SubscriptionStatus.CANCELLED } },
        select: { memberId: true },
        distinct: ['memberId'],
      });
      for (const row of renewed) renewedIds.add(row.memberId);
    }
    const seen = new Set<string>();
    return subs.filter((sub) => {
      if (renewedIds.has(sub.memberId) || seen.has(sub.memberId)) return false;
      seen.add(sub.memberId);
      return true;
    });
  }

  // Members whose last allowed visit was exactly `inactiveDays` days ago and whose subscription still runs today.
  private async inactiveMembers(today: string, timing: Timing): Promise<Target[]> {
    const lastVisitDay = addDays(today, -timing.inactiveDays);
    const from = localMidnightUtc(lastVisitDay, timing.timezone);
    const to = localMidnightUtc(addDays(lastVisitDay, 1), timing.timezone);
    const visitedThatDay = await this.prisma.accessDecision.findMany({
      where: { memberId: { not: null }, result: AccessResult.ALLOWED, decidedAt: { gte: from, lt: to } },
      select: { memberId: true },
      distinct: ['memberId'],
    });
    const candidates = visitedThatDay.flatMap((row) => (row.memberId ? [row.memberId] : []));
    if (candidates.length === 0) return [];
    // A later allowed visit means they came back. Read in chunks so a busy day is covered in full.
    const running: { id: string; memberId: string }[] = [];
    for (const group of chunks(candidates, SCHEDULE_PAGE)) {
      const returned = await this.prisma.accessDecision.findMany({
        where: { memberId: { in: group }, result: AccessResult.ALLOWED, decidedAt: { gte: to } },
        select: { memberId: true },
        distinct: ['memberId'],
      });
      const returnedIds = new Set(returned.map((row) => row.memberId));
      const stillAway = group.filter((id) => !returnedIds.has(id));
      if (stillAway.length === 0) continue;
      running.push(
        ...(await this.prisma.subscription.findMany({
          where: {
            memberId: { in: stillAway },
            status: SubscriptionStatus.ACTIVE,
            startDate: { lte: toDbDate(today) },
            endDate: { gte: toDbDate(today) },
            member: { status: MemberStatus.ACTIVE },
          },
          select: { id: true, memberId: true },
          orderBy: { endDate: 'desc' },
        })),
      );
    }
    const targets = new Map<string, Target>();
    for (const sub of running) {
      if (targets.has(sub.memberId)) continue;
      targets.set(sub.memberId, {
        key: `${WhatsappAutomationTrigger.MEMBER_INACTIVE}:${sub.memberId}:${lastVisitDay}`,
        memberId: sub.memberId,
        subscriptionId: sub.id,
        extra: { days: String(timing.inactiveDays) },
      });
    }
    return [...targets.values()];
  }

  // SRV-03: members' confirmed bookings that start tomorrow (in the club's time zone), one message each.
  private async bookingsTomorrow(today: string, timing: Timing): Promise<Target[]> {
    const tomorrow = addDays(today, 1);
    const from = localMidnightUtc(tomorrow, timing.timezone);
    const to = localMidnightUtc(addDays(tomorrow, 1), timing.timezone);
    const rows = await this.prisma.serviceBooking.findMany({
      where: { status: 'CONFIRMED', memberId: { not: null }, startsAt: { gte: from, lt: to }, member: { status: MemberStatus.ACTIVE } },
      select: { id: true, memberId: true },
      orderBy: { startsAt: 'asc' },
      take: 2000,
    });
    const targets: Target[] = [];
    for (const row of rows) {
      if (!row.memberId) continue;
      const values = await this.bookingValues(row.id, ['CONFIRMED']);
      if (!values) continue;
      targets.push({ key: `${WhatsappAutomationTrigger.BOOKING_REMINDER}:${row.id}`, memberId: row.memberId, subscriptionId: null, extra: values.extra, branchId: values.branchId });
    }
    return targets;
  }

  // SRV-03: the booking's placeholders, in its branch's own time zone; null when it is gone or no longer in `statuses`.
  private async bookingValues(bookingId: string, statuses: string[]): Promise<{ extra: Record<string, string>; branchId: string } | null> {
    const row = await this.prisma.serviceBooking.findUnique({
      where: { id: bookingId },
      select: { status: true, startsAt: true, branchId: true, branch: { select: { name: true, timezone: true } }, service: { select: { name: true } }, specialist: { select: { fullName: true } } },
    });
    if (!row || !statuses.includes(row.status)) return null;
    const local = localParts(row.startsAt, row.branch.timezone);
    return {
      branchId: row.branchId,
      extra: {
        service_name: row.service.name, booking_date: local.date, booking_time: clock(local.minute),
        specialist_name: row.specialist?.fullName ?? '', branch_name: row.branch.name,
      },
    };
  }

  // ---------- message text ----------

  private async timing(): Promise<Timing> {
    const [rules, settings] = await Promise.all([
      sendRules(this.prisma),
      this.prisma.whatsappSettings.findUnique({
        where: { id: 1 },
        select: { defaultCountryCode: true, expiryReminderDays: true, winBackDays: true, inactiveDays: true, automationHour: true },
      }),
    ]);
    return {
      timezone: rules.timezone,
      defaultCountryCode: settings?.defaultCountryCode ?? '249',
      expiryReminderDays: settings?.expiryReminderDays ?? AUTOMATION_TIMING_DEFAULTS.expiryReminderDays,
      winBackDays: settings?.winBackDays ?? AUTOMATION_TIMING_DEFAULTS.winBackDays,
      inactiveDays: settings?.inactiveDays ?? AUTOMATION_TIMING_DEFAULTS.inactiveDays,
      automationHour: settings?.automationHour ?? AUTOMATION_TIMING_DEFAULTS.automationHour,
    };
  }

  // The member's number and the template filled for them, or null when there is nothing to send.
  // WA-008: branchId is the branch whose own number sends it: the subscription's branch, else the member's.
  private async compose(
    template: TemplateRef,
    timing: Timing,
    now: Date,
    target: Target,
  ): Promise<{ toPhone: string; body: string; memberCode: string; branchId: string } | null> {
    const member = await this.prisma.member.findUnique({ where: { id: target.memberId }, select: memberSelect });
    if (!member) return null;
    // MEM-ADD-005: a member added without a phone gets no WhatsApp message.
    if (!member.phone) return null;
    const toPhone = toE164(member.phone, timing.defaultCountryCode);
    if (!toPhone) {
      this.logger.warn(`automation skipped member ${member.id}: the phone is not a valid number`);
      return null;
    }
    const values: Record<string, string | null> = {
      name: member.fullName.trim().split(/\s+/)[0] ?? member.fullName,
      client_name: member.fullName,
      phone: toPhone,
      barcode: String(member.memberNo),
      gym_name: GYM_NAME,
      branch_name: member.homeBranch.name,
      staff_name: null,
      date: todayIn(timing.timezone, now),
      time: new Intl.DateTimeFormat('en-GB', { timeZone: timing.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now),
    };
    let branchId = member.homeBranchId;
    if (target.subscriptionId) {
      const subscription = await this.prisma.subscription.findUnique({ where: { id: target.subscriptionId }, select: subscriptionSelect });
      if (!subscription) return null;
      branchId = subscription.soldAtBranchId;
      const start = fromDbDate(subscription.startDate);
      const end = fromDbDate(subscription.endDate);
      values.package = subscription.plan.name;
      values.start_date = start;
      values.end_date = end;
      values.days = String(daysBetween(start, end) + 1);
      values.branch_name = subscription.soldAtBranch.name;
    }
    Object.assign(values, target.extra ?? {});
    if (target.branchId) branchId = target.branchId;
    let body = renderTemplate(template.body, values);
    if (body === '') return null;
    // SUB-POINTS-01: with «تطبيق النقاط عند إرسال التذكيرات», the renewal reminders end with the member's points.
    if (member.pointsBalance > 0 && REMINDER_KEYS.some((key) => target.key.startsWith(`${key}:`))) {
      const points = await readPointsSettings(this.prisma);
      if (points.enabled && points.reminderEnabled) body = `${body}\n\n${pointsLine(member.pointsBalance, daysFor(member.pointsBalance, points.perFreeDay))}`;
    }
    return { toPhone, body: body.slice(0, 4096), memberCode: String(member.memberNo), branchId };
  }

  // SUB-INVITES-02: a message to the invited guest: the pass (when the invitation has one) or the rating link (once
  // the guest came, until they rated). The rating link needs the club's site address (the first CORS origin).
  private async composeGuest(
    template: TemplateRef,
    timing: Timing,
    now: Date,
    trigger: WhatsappAutomationTrigger,
    leadId: string,
  ): Promise<{ toPhone: string; body: string; code: string | null; branchId: string } | null> {
    const lead = await this.prisma.lead.findUnique({
      where: { id: leadId },
      select: {
        fullName: true, phone: true, branchId: true, inviteCode: true, inviteExpiresAt: true, inviteUsedAt: true, ratingToken: true, ratedAt: true,
        branch: { select: { name: true, timezone: true } }, referredBy: { select: { fullName: true } },
      },
    });
    if (!lead) return null;
    const toPhone = toE164(lead.phone, timing.defaultCountryCode);
    if (!toPhone) return null;
    let link: string | null = null;
    if (trigger === WhatsappAutomationTrigger.INVITE_CREATED) {
      if (!lead.inviteCode || !lead.inviteExpiresAt || lead.inviteUsedAt) return null;
    } else {
      if (!lead.ratingToken || lead.ratedAt) return null;
      link = ratingLink(this.env.corsOrigins, lead.ratingToken);
      if (!link) {
        this.logger.warn(`automation ${trigger} skipped lead ${leadId}: no site address (CORS_ORIGINS) for the rating link`);
        return null;
      }
    }
    const first = lead.fullName.trim().split(/\s+/)[0] ?? lead.fullName;
    const values: Record<string, string | null> = {
      name: first,
      client_name: lead.fullName,
      friend_name: first,
      phone: toPhone,
      gym_name: GYM_NAME,
      branch_name: lead.branch.name,
      staff_name: null,
      date: todayIn(timing.timezone, now),
      time: new Intl.DateTimeFormat('en-GB', { timeZone: timing.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now),
      inviter_name: lead.referredBy?.fullName ?? null,
      invite_code: lead.inviteCode,
      pass_until: lead.inviteExpiresAt ? passUntil(lead.inviteExpiresAt, lead.branch.timezone) : null,
      guest_rate_link: link,
    };
    const body = renderTemplate(template.body, values);
    if (body === '') return null;
    return { toPhone, body: body.slice(0, 4096), code: lead.inviteCode, branchId: lead.branchId };
  }
}

// When the pass ends, in the branch's time: 2026-12-31 23:59.
function passUntil(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}
