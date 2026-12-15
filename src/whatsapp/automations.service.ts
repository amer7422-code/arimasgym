import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
  type OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, WhatsappAutomationTrigger, WhatsappTemplateCategory, type WhatsappAutomation } from '@prisma/client';
import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import type { StaffContext } from '../auth/staff-scope';
import { fromDbDate, todayIn } from '../common/dates';
import { APP_ENV } from '../config/env.module';
import type { AppEnv } from '../config/env';
import { OutboxHandlerRegistry } from '../events/outbox-handler.registry';
import { OutboxDispatcher } from '../events/outbox.dispatcher';
import type { ClaimedOutboxEvent } from '../events/outbox.service';
import { WorkerHeartbeatService } from '../events/worker-heartbeat.service';
import { PrismaService } from '../prisma/prisma.service';
import { sendRules, WhatsappMessagesService } from './messages.service';
import { toE164 } from './phone';
import { renderTemplate } from './placeholders';
import type { UpdateWhatsappAutomationDto } from './whatsapp.dto';
import type { WhatsappAutomationResponse } from './whatsapp.response';

// WA-004: automatic WhatsApp messages on events from the outbox. The owner chose (2026-12-15) to consume the
// events inside the web service, for these event types only, instead of a separate worker service. Each web
// instance claims with SKIP LOCKED, so two instances never handle one event at the same time, and a message
// is keyed by its outbox event id, so a redelivered event queues nothing twice.
//
// Every automation starts off. Turning one on records when; events that happened before that are acknowledged
// without a message, so old members never receive a welcome. Messages wait the automation's delay before they
// are due, and the send queue checks consent then.

const TICK_MS = 10_000;
const BATCH_SIZE = 10;
const LEASE_SECONDS = 60;
const CONCURRENCY = 2;
const GYM_NAME = 'ARIMAS GYM';

interface TriggerDefinition {
  eventType: string;
  category: WhatsappTemplateCategory;
}

export const TRIGGERS: Record<WhatsappAutomationTrigger, TriggerDefinition> = {
  MEMBER_CREATED: { eventType: 'member.created', category: WhatsappTemplateCategory.WELCOME },
  SUBSCRIPTION_SOLD: { eventType: 'membership.subscription.sold', category: WhatsappTemplateCategory.PAYMENT_CONFIRMATION },
};

type AutomationWithTemplate = WhatsappAutomation & { template: { id: string; name: string; body: string; archivedAt: Date | null } | null };

function toResponse(trigger: WhatsappAutomationTrigger, row: AutomationWithTemplate | null): WhatsappAutomationResponse {
  return {
    trigger,
    eventType: TRIGGERS[trigger].eventType,
    category: TRIGGERS[trigger].category,
    enabled: row?.enabled ?? false,
    enabledAt: row?.enabledAt?.toISOString() ?? null,
    delayMinutes: row?.delayMinutes ?? 10,
    templateId: row?.templateId ?? null,
    templateName: row?.template?.name ?? null,
    templateArchived: row?.template ? row.template.archivedAt !== null : false,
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

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly messages: WhatsappMessagesService,
    private readonly registry: OutboxHandlerRegistry,
    private readonly dispatcher: OutboxDispatcher,
    private readonly heartbeat: WorkerHeartbeatService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  onModuleInit(): void {
    for (const [trigger, def] of Object.entries(TRIGGERS) as [WhatsappAutomationTrigger, TriggerDefinition][]) {
      this.registry.register(def.eventType, { handle: (event) => this.handle(trigger, event) });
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

  async list(): Promise<WhatsappAutomationResponse[]> {
    const rows = await this.prisma.whatsappAutomation.findMany({ include: { template: { select: { id: true, name: true, body: true, archivedAt: true } } } });
    const byTrigger = new Map(rows.map((row) => [row.trigger, row]));
    return Object.values(WhatsappAutomationTrigger).map((trigger) => toResponse(trigger, byTrigger.get(trigger) ?? null));
  }

  async update(staff: StaffContext, trigger: WhatsappAutomationTrigger, dto: UpdateWhatsappAutomationDto): Promise<WhatsappAutomationResponse> {
    return this.prisma.$transaction(async (tx) => {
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
      // Turning on starts the clock: only events from now on send. Staying on keeps the original time.
      const enabledAt = enabled ? (before?.enabled ? before.enabledAt : new Date()) : null;
      const data = { templateId, enabled, enabledAt, delayMinutes: dto.delayMinutes ?? before?.delayMinutes ?? 10, updatedById: staff.userId };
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
          data: { trigger, enabled, templateId, delayMinutes: row.delayMinutes, wasEnabled: before?.enabled ?? false },
        },
        tx,
      );
      return toResponse(trigger, row);
    });
  }

  // ---------- consumer ----------

  // One pass: claim and handle events for the automations that are on. Returns how many events were handled.
  async runOnce(): Promise<number> {
    if (this.busy) return 0;
    this.busy = true;
    try {
      const enabled = await this.prisma.whatsappAutomation.findMany({ where: { enabled: true }, select: { trigger: true } });
      if (enabled.length === 0) return 0;
      const eventTypes = enabled.map((row) => TRIGGERS[row.trigger].eventType);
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
    const memberId = stringField(event.payload, 'memberId');
    if (!memberId) return;
    const member = await this.prisma.member.findUnique({
      where: { id: memberId },
      select: { fullName: true, phone: true, memberNo: true, homeBranch: { select: { name: true } } },
    });
    if (!member) return;
    const rules = await sendRules(this.prisma);
    const settings = await this.prisma.whatsappSettings.findUnique({ where: { id: 1 }, select: { defaultCountryCode: true } });
    const toPhone = toE164(member.phone, settings?.defaultCountryCode ?? '249');
    if (!toPhone) {
      this.logger.warn(`automation ${trigger} skipped event ${event.id}: the member's phone is not a valid number`);
      return;
    }
    const now = new Date();
    const values: Record<string, string | null> = {
      name: member.fullName.trim().split(/\s+/)[0] ?? member.fullName,
      client_name: member.fullName,
      phone: toPhone,
      barcode: String(member.memberNo),
      gym_name: GYM_NAME,
      branch_name: member.homeBranch.name,
      staff_name: null,
      date: todayIn(rules.timezone, now),
      time: new Intl.DateTimeFormat('en-GB', { timeZone: rules.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now),
    };
    if (trigger === WhatsappAutomationTrigger.SUBSCRIPTION_SOLD) {
      const subscriptionId = stringField(event.payload, 'subscriptionId');
      const subscription = subscriptionId
        ? await this.prisma.subscription.findUnique({
            where: { id: subscriptionId },
            select: { startDate: true, endDate: true, plan: { select: { name: true } }, soldAtBranch: { select: { name: true } } },
          })
        : null;
      if (!subscription) return;
      const start = fromDbDate(subscription.startDate);
      const end = fromDbDate(subscription.endDate);
      values.package = subscription.plan.name;
      values.start_date = start;
      values.end_date = end;
      values.days = String(Math.round((subscription.endDate.getTime() - subscription.startDate.getTime()) / 86_400_000) + 1);
      values.branch_name = subscription.soldAtBranch.name;
    }
    const body = renderTemplate(automation.template.body, values);
    if (body === '') return;
    await this.messages.enqueueAutomatic({
      outboxEventId: event.id,
      trigger,
      toPhone,
      templateId: automation.template.id,
      body: body.slice(0, 4096),
      notBefore: new Date(Math.max(now.getTime(), event.occurredAt.getTime() + automation.delayMinutes * 60_000)),
    });
  }
}
