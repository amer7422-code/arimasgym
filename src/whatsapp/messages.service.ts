import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  Prisma,
  WhatsappAccountStatus,
  WhatsappAutomationTrigger,
  WhatsappConsentKind,
  WhatsappMessageSource,
  WhatsappMessageStatus,
  WhatsappProvider,
  type WhatsappAccount,
  type WhatsappMessage,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import type { StaffContext } from '../auth/staff-scope';
import { APP_ENV } from '../config/env.module';
import type { AppEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { WhatsappConsentService } from './consent.service';
import { ANSWER_HOURS, answerBlock } from './inbox/inbox.rules';
import { WhatsappLease } from './lease';
import { inviteCodePng, memberCodePng } from './member-code';
import { INVITE_CODE_PATTERN } from '../members/referrals';
import { MetaCloudProvider } from './providers/meta-cloud.provider';
import { NotConnectedError, type WhatsappChannelProvider } from './providers/provider';
import { WebQrProvider } from './providers/web-qr.provider';
import { DEFAULT_SEND_RULES, isQuietHour, randomGapMs, retryDelayMs, type SendRules, startOfLocalDay } from './send-rules';
import type { CreateWhatsappMessageDto, ReleaseWhatsappMessagesDto, WhatsappMessageListQueryDto } from './whatsapp.dto';
import type { WhatsappMessageListResponse, WhatsappMessageResponse, WhatsappReleaseResponse } from './whatsapp.response';

// WA-003: the WhatsApp send queue. Staff queue a message to a number that has given the matching consent; the
// worker sends it through the automatic-send number, one message at a time per number, with a random gap,
// within the number's daily limit and outside quiet hours. While that number is not connected the message is
// held; staff release held messages once it is back. A message whose send may have gone out is never sent twice:
// one interrupted mid-send is marked FAILED with reason INTERRUPTED instead of being retried.

const TICK_MS = 5_000;
// How long a send may run before its message counts as interrupted (the queue's and a test message's).
export const CLAIM_MS = 120_000;

const CANCELLABLE: WhatsappMessageStatus[] = [WhatsappMessageStatus.QUEUED, WhatsappMessageStatus.HELD, WhatsappMessageStatus.FAILED];
const RELEASABLE: WhatsappMessageStatus[] = [WhatsappMessageStatus.HELD, WhatsappMessageStatus.FAILED];
// WA-009: a message interrupted mid-send may already have arrived, so release never sends it again. A test
// message is sent by hand from one number, so it is never released into the queue either.
const NEVER_RELEASED = 'INTERRUPTED';
const RELEASABLE_WHERE: Prisma.WhatsappMessageWhereInput = {
  status: { in: RELEASABLE },
  source: { not: WhatsappMessageSource.TEST },
  OR: [{ reason: null }, { reason: { not: NEVER_RELEASED } }],
};

type MessageWithAccount = WhatsappMessage & { account: { label: string } | null };

function toResponse(row: MessageWithAccount): WhatsappMessageResponse {
  return {
    id: row.id,
    accountId: row.accountId,
    accountLabel: row.account?.label ?? null,
    toPhone: row.toPhone,
    consentKind: row.consentKind,
    source: row.source,
    templateId: row.templateId,
    body: row.body,
    status: row.status,
    reason: row.reason,
    attempts: row.attempts,
    notBefore: row.notBefore.toISOString(),
    sentAt: row.sentAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

// Where a new or released message goes: the automatic-send number, or held with the reason it cannot go yet.
export function placement(account: WhatsappAccount | null): { accountId: string | null; status: WhatsappMessageStatus; reason: string | null } {
  if (!account) return { accountId: null, status: WhatsappMessageStatus.HELD, reason: 'NO_AUTO_SEND_ACCOUNT' };
  if (account.status !== WhatsappAccountStatus.CONNECTED) return { accountId: account.id, status: WhatsappMessageStatus.HELD, reason: 'ACCOUNT_DISCONNECTED' };
  return { accountId: account.id, status: WhatsappMessageStatus.QUEUED, reason: null };
}

export async function sendRules(db: Prisma.TransactionClient): Promise<SendRules> {
  const row = await db.whatsappSettings.findUnique({ where: { id: 1 } });
  if (!row) return DEFAULT_SEND_RULES;
  return {
    timezone: row.timezone,
    quietStartHour: row.quietStartHour,
    quietEndHour: row.quietEndHour,
    minGapSeconds: row.minGapSeconds,
    maxGapSeconds: row.maxGapSeconds,
  };
}

@Injectable()
export class WhatsappMessagesService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('WhatsappMessages');
  private readonly instanceId = randomUUID();
  private readonly providers: Record<WhatsappProvider, WhatsappChannelProvider>;
  private timer: NodeJS.Timeout | null = null;
  private busy = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly consent: WhatsappConsentService,
    private readonly lease: WhatsappLease,
    webQr: WebQrProvider,
    metaCloud: MetaCloudProvider,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {
    this.providers = { [WhatsappProvider.WEB_QR]: webQr, [WhatsappProvider.META_CLOUD_API]: metaCloud };
  }

  onApplicationBootstrap(): void {
    if (!this.env.databaseConfigured || !this.providers.WEB_QR.available().ok) return;
    this.timer = setInterval(() => {
      this.runOnce().catch((error: Error) => this.logger.error(`send queue tick failed: ${error.message}`));
    }, TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  // ---------- staff actions ----------

  async enqueue(staff: StaffContext, dto: CreateWhatsappMessageDto): Promise<WhatsappMessageResponse> {
    const to = await this.consent.normalize(dto.to);
    const consent = await this.consent.hasConsent(to, dto.kind);
    if (!consent.granted) {
      const error = dto.kind === WhatsappConsentKind.MARKETING ? 'NO_MARKETING_CONSENT' : 'NO_SERVICE_CONSENT';
      throw new UnprocessableEntityException({ message: 'This number has not given consent for this kind of message', error });
    }
    if (dto.templateId) {
      const template = await this.prisma.whatsappTemplate.findFirst({ where: { id: dto.templateId, archivedAt: null }, select: { id: true } });
      if (!template) throw new UnprocessableEntityException({ message: 'The template was not found or is archived', error: 'TEMPLATE_NOT_FOUND' });
    }
    const account = await this.autoSendAccount();
    const place = placement(account);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.whatsappMessage.create({
        data: {
          accountId: place.accountId,
          toPhone: to,
          consentKind: dto.kind,
          source: WhatsappMessageSource.MANUAL,
          templateId: dto.templateId ?? null,
          body: dto.text,
          status: place.status,
          reason: place.reason,
          createdById: staff.userId,
        },
        include: { account: { select: { label: true } } },
      });
      await this.record(tx, staff, 'WHATSAPP_MESSAGE_QUEUED', row.id, {
        kind: row.consentKind,
        status: row.status,
        reason: row.reason,
        consentId: consent.consentId,
        characters: [...row.body].length,
      });
      return toResponse(row);
    });
  }

  // WA-004: a message from an automation. Consent is checked when the message is due, not now, so staff have the
  // automation's delay to record a new member's consent. A redelivered event finds its message and adds nothing.
  // An automatic message is keyed by its outbox event (event triggers) or by its automation key (scheduled
  // triggers), so a repeated pass queues nothing twice.
  async enqueueAutomatic(input: {
    outboxEventId?: string;
    automationKey?: string;
    consentKind?: WhatsappConsentKind;
    trigger: WhatsappAutomationTrigger;
    toPhone: string;
    templateId: string;
    body: string;
    notBefore: Date;
    // WA-006: a member number to send as a QR image, with the body as its caption.
    memberCode?: string | null;
    // WA-008: the member's branch; its own connected number sends the message when it has one.
    branchId?: string | null;
  }): Promise<boolean> {
    const place = placement(await this.sendingAccount(input.branchId ?? null));
    const result = await this.prisma.whatsappMessage.createMany({
      data: [
        {
          accountId: place.accountId,
          toPhone: input.toPhone,
          consentKind: input.consentKind ?? WhatsappConsentKind.SERVICE,
          source: WhatsappMessageSource.AUTOMATION,
          templateId: input.templateId,
          body: input.body,
          status: place.status,
          reason: place.reason,
          notBefore: input.notBefore,
          outboxEventId: input.outboxEventId ?? null,
          automationKey: input.automationKey ?? null,
          automationTrigger: input.trigger,
          memberCode: input.memberCode ?? null,
        },
      ],
      skipDuplicates: true,
    });
    return result.count === 1;
  }

  // WA-007: the club's daily summary to a staff member the owner chose. Keyed per person and day, so a repeated
  // pass queues nothing twice. Sent through the same queue, quiet hours, gaps and daily limit as any message.
  async enqueueSummary(input: { automationKey: string; toPhone: string; body: string; notBefore: Date }): Promise<boolean> {
    const place = placement(await this.autoSendAccount());
    const result = await this.prisma.whatsappMessage.createMany({
      data: [
        {
          accountId: place.accountId,
          toPhone: input.toPhone,
          consentKind: WhatsappConsentKind.SERVICE,
          source: WhatsappMessageSource.SUMMARY,
          body: input.body.slice(0, 4096),
          status: place.status,
          reason: place.reason,
          notBefore: input.notBefore,
          automationKey: input.automationKey,
        },
      ],
      skipDuplicates: true,
    });
    return result.count === 1;
  }

  async list(query: WhatsappMessageListQueryDto): Promise<WhatsappMessageListResponse> {
    const [grouped, rows] = await Promise.all([
      this.prisma.whatsappMessage.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.whatsappMessage.findMany({
        where: query.status ? { status: query.status } : {},
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit ?? 50,
        include: { account: { select: { label: true } } },
      }),
    ]);
    const counts = Object.fromEntries(Object.values(WhatsappMessageStatus).map((status) => [status, 0])) as Record<WhatsappMessageStatus, number>;
    for (const group of grouped) counts[group.status] = group._count._all;
    return { counts, items: rows.map(toResponse) };
  }

  // Sends held and failed messages again through the automatic-send number, or keeps them held when it is not
  // connected. A released message starts its attempts again.
  async release(staff: StaffContext, dto: ReleaseWhatsappMessagesDto): Promise<WhatsappReleaseResponse> {
    const account = await this.autoSendAccount();
    const place = placement(account);
    const chosen: Prisma.WhatsappMessageWhereInput = { ...RELEASABLE_WHERE, ...(dto.ids ? { id: { in: dto.ids } } : {}) };
    const sendNow = { status: WhatsappMessageStatus.QUEUED, reason: null, attempts: 0, notBefore: new Date() };
    // WA-010: an answer stays on the number the contact wrote to, whichever number sends the automatic messages.
    const answers: Prisma.WhatsappMessageWhereInput = { source: WhatsappMessageSource.REPLY };
    const linked: Prisma.WhatsappMessageWhereInput = { account: { is: { status: WhatsappAccountStatus.CONNECTED, archivedAt: null } } };
    return this.prisma.$transaction(async (tx) => {
      const queuedAnswers = await tx.whatsappMessage.updateMany({ where: { AND: [chosen, answers, linked] }, data: sendNow });
      const heldAnswers = await tx.whatsappMessage.updateMany({
        where: { AND: [chosen, answers] },
        data: { status: WhatsappMessageStatus.HELD, reason: 'ACCOUNT_DISCONNECTED' },
      });
      const others = await tx.whatsappMessage.updateMany({
        where: { AND: [chosen, { NOT: answers }] },
        data: { accountId: place.accountId, ...(place.status === WhatsappMessageStatus.QUEUED ? sendNow : { status: place.status, reason: place.reason }) },
      });
      const goes = place.status === WhatsappMessageStatus.QUEUED;
      const response = {
        queued: queuedAnswers.count + (goes ? others.count : 0),
        stillHeld: heldAnswers.count + (goes ? 0 : others.count),
      };
      await this.record(tx, staff, 'WHATSAPP_MESSAGES_RELEASED', null, { ...response, reason: place.reason, selected: dto.ids?.length ?? null });
      return response;
    });
  }

  async cancel(staff: StaffContext, id: string): Promise<WhatsappMessageResponse> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.whatsappMessage.findUnique({ where: { id }, select: { status: true } });
      if (!before) throw new NotFoundException('WhatsApp message not found');
      const result = await tx.whatsappMessage.updateMany({
        where: { id, status: { in: CANCELLABLE } },
        data: { status: WhatsappMessageStatus.CANCELLED, reason: 'CANCELLED_BY_STAFF' },
      });
      if (result.count === 0) {
        throw new ConflictException({ message: 'This message is being sent or has already been sent', error: 'NOT_CANCELLABLE' });
      }
      await this.record(tx, staff, 'WHATSAPP_MESSAGE_CANCELLED', id, { from: before.status });
      const row = await tx.whatsappMessage.findUniqueOrThrow({ where: { id }, include: { account: { select: { label: true } } } });
      return toResponse(row);
    });
  }

  // ---------- worker ----------

  // One pass of the queue. Returns how many messages were sent. Each connected number that this server instance
  // holds sends at most one message per pass.
  async runOnce(now: Date = new Date()): Promise<number> {
    if (this.busy) return 0;
    this.busy = true;
    try {
      await this.markInterrupted(now);
      await this.holdForMissingAccount();
      await this.queueWaitingAnswers(now);
      const rules = await sendRules(this.prisma);
      // WA-010: in quiet hours only an answer that somebody wrote by hand goes out.
      const answersOnly = isQuietHour(now, rules);
      const accounts = await this.prisma.whatsappAccount.findMany({ where: { archivedAt: null, status: WhatsappAccountStatus.CONNECTED } });
      const dayStart = startOfLocalDay(now, rules.timezone);
      let sent = 0;
      for (const account of accounts) {
        if (!this.providers[account.provider].isRunning(account.id)) continue;
        // WA-009: a connection open here is not enough; this instance must still hold the number's lease.
        if (!this.lease.heldOn(account)) continue;
        if (account.nextSendAt && account.nextSendAt > now) continue;
        const sentToday = await this.prisma.whatsappMessage.count({
          where: { accountId: account.id, status: WhatsappMessageStatus.SENT, sentAt: { gte: dayStart } },
        });
        if (sentToday >= account.dailyLimit) continue;
        const messageId = await this.claimNext(account.id, now, answersOnly);
        if (!messageId) continue;
        if (await this.sendOne(messageId, account, rules, now)) sent += 1;
      }
      return sent;
    } finally {
      this.busy = false;
    }
  }

  // A claim that ran out means the instance stopped mid-send; the message may have gone out, so it is not retried.
  private async markInterrupted(now: Date): Promise<void> {
    await this.prisma.whatsappMessage.updateMany({
      where: { status: WhatsappMessageStatus.SENDING, claimedUntil: { lt: now } },
      data: { status: WhatsappMessageStatus.FAILED, reason: 'INTERRUPTED', claimedBy: null, claimedUntil: null },
    });
  }

  private async holdForMissingAccount(): Promise<void> {
    await this.prisma.whatsappMessage.updateMany({
      where: {
        status: WhatsappMessageStatus.QUEUED,
        OR: [
          { accountId: null },
          { account: { is: { OR: [{ status: { not: WhatsappAccountStatus.CONNECTED } }, { archivedAt: { not: null } }] } } },
        ],
      },
      data: { status: WhatsappMessageStatus.HELD, reason: 'ACCOUNT_DISCONNECTED' },
    });
  }

  // WA-010: an answer written while its number was not linked goes out by itself once the number is back, for as long as
  // somebody still waits for it. After that it stays held, and staff decide.
  private async queueWaitingAnswers(now: Date): Promise<void> {
    await this.prisma.whatsappMessage.updateMany({
      where: {
        status: WhatsappMessageStatus.HELD,
        source: WhatsappMessageSource.REPLY,
        createdAt: { gt: new Date(now.getTime() - ANSWER_HOURS * 3_600_000) },
        account: { is: { status: WhatsappAccountStatus.CONNECTED, archivedAt: null } },
      },
      data: { status: WhatsappMessageStatus.QUEUED, reason: null },
    });
  }

  // An answer to somebody who is waiting goes before everything else.
  private async claimNext(accountId: string, now: Date, answersOnly: boolean): Promise<string | null> {
    const claimedUntil = new Date(now.getTime() + CLAIM_MS);
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE "whatsapp_messages"
      SET "status" = 'SENDING', "claimed_by" = ${this.instanceId}, "claimed_until" = ${claimedUntil}, "updated_at" = ${now}
      WHERE "id" = (
        SELECT "id" FROM "whatsapp_messages"
        WHERE "account_id" = ${accountId}::uuid AND "status" = 'QUEUED' AND "not_before" <= ${now}
          AND ("source" = 'REPLY' OR NOT ${answersOnly}::boolean)
        ORDER BY ("source" = 'REPLY') DESC, "not_before", "created_at"
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      RETURNING "id"`;
    return rows[0]?.id ?? null;
  }

  private async sendOne(messageId: string, account: WhatsappAccount, rules: SendRules, now: Date): Promise<boolean> {
    const message = await this.prisma.whatsappMessage.findUniqueOrThrow({
      where: { id: messageId },
      include: { conversation: { select: { lastInboundAt: true } } },
    });
    const released = { claimedBy: null, claimedUntil: null };
    const consent = await this.consent.hasConsent(message.toPhone, message.consentKind);
    // WA-007: a daily summary goes to staff the owner chose; it needs no recorded consent, but a stop word sent
    // from that number (a REVOKED row) still stops it.
    const summaryAllowed = message.source === WhatsappMessageSource.SUMMARY && !consent.consentId;
    // WA-010: somebody who wrote to the club can be answered for a day without a recorded consent; a stop word wins.
    const answerAllowed = message.source === WhatsappMessageSource.REPLY && answerBlock(consent, message.conversation?.lastInboundAt ?? null, now) === null;
    if (!consent.granted && !summaryAllowed && !answerAllowed) {
      await this.prisma.whatsappMessage.update({
        where: { id: messageId },
        data: { ...released, status: WhatsappMessageStatus.CANCELLED, reason: consent.consentId ? 'CONSENT_WITHDRAWN' : 'NO_CONSENT' },
      });
      return false;
    }
    const nextSendAt = new Date(now.getTime() + randomGapMs(rules));
    let providerMessageId: string | null;
    try {
      const provider = this.providers[account.provider];
      // The membership image is made before the lease check, so nothing awaits between the check and the send.
      // SUB-INVITES-02: an invitation code is drawn as the guest's pass instead.
      const image = !message.memberCode ? null : INVITE_CODE_PATTERN.test(message.memberCode) ? await inviteCodePng(message.memberCode) : await memberCodePng(message.memberCode);
      // WA-009: check the lease once more right before sending; another instance may have taken the number, or
      // this one's lease may have run out, since the pass started. The message goes back to the queue untouched.
      // The provider call is outside the database, so the number can still move in the moment after this check;
      // the check narrows that window to the one provider call and cannot close it.
      if (account.provider === WhatsappProvider.WEB_QR && !(await this.lease.holds(account.id))) {
        await this.prisma.whatsappMessage.update({ where: { id: messageId }, data: { ...released, status: WhatsappMessageStatus.QUEUED } });
        return false;
      }
      ({ providerMessageId } = image
        ? await provider.sendImage(account.id, message.toPhone, image, message.body)
        : await provider.sendText(account.id, message.toPhone, message.body));
    } catch (error) {
      if (error instanceof NotConnectedError) {
        await this.prisma.whatsappMessage.update({
          where: { id: messageId },
          data: { ...released, status: WhatsappMessageStatus.HELD, reason: 'ACCOUNT_DISCONNECTED' },
        });
        return false;
      }
      this.logger.warn(`send of message ${messageId} failed: ${(error as Error).message}`);
      const attempts = message.attempts + 1;
      const delay = retryDelayMs(attempts);
      await this.prisma.$transaction([
        this.prisma.whatsappMessage.update({
          where: { id: messageId },
          data:
            delay === null
              ? { ...released, attempts, status: WhatsappMessageStatus.FAILED, reason: 'SEND_FAILED' }
              : { ...released, attempts, status: WhatsappMessageStatus.QUEUED, reason: 'RETRYING', notBefore: new Date(now.getTime() + delay) },
        }),
        this.prisma.whatsappAccount.update({ where: { id: account.id }, data: { nextSendAt } }),
      ]);
      return false;
    }
    // WA-009: WhatsApp has taken the message. A failure from here on is a failed save, not a failed send, so it
    // is never retried (that would send the message twice): the message is marked interrupted instead. If even
    // that write fails, it stays SENDING until its claim runs out and the next pass marks it interrupted.
    const attempts = message.attempts + 1;
    try {
      await this.markSent(messageId, account.id, { attempts, providerMessageId, sentAt: now, nextSendAt });
      return true;
    } catch (error) {
      this.logger.error(`message ${messageId} was sent but its result was not saved: ${(error as Error).message}`);
      await this.prisma
        .$transaction([
          this.prisma.whatsappMessage.updateMany({
            where: { id: messageId, status: WhatsappMessageStatus.SENDING },
            data: { ...released, attempts, providerMessageId, status: WhatsappMessageStatus.FAILED, reason: NEVER_RELEASED },
          }),
          this.prisma.whatsappAccount.update({ where: { id: account.id }, data: { nextSendAt } }),
        ])
        .catch((saveError: Error) => this.logger.error(`message ${messageId} stays SENDING until its claim runs out: ${saveError.message}`));
      return false;
    }
  }

  // Saves a message WhatsApp took, and the number's next send time.
  private async markSent(
    messageId: string,
    accountId: string,
    result: { attempts: number; providerMessageId: string | null; sentAt: Date; nextSendAt: Date },
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.whatsappMessage.update({
        where: { id: messageId },
        data: {
          claimedBy: null,
          claimedUntil: null,
          status: WhatsappMessageStatus.SENT,
          reason: null,
          sentAt: result.sentAt,
          providerMessageId: result.providerMessageId,
          attempts: result.attempts,
        },
      }),
      this.prisma.whatsappAccount.update({ where: { id: accountId }, data: { nextSendAt: result.nextSendAt } }),
    ]);
  }

  // WA-008: a branch's own number while it is connected, else the auto-send number.
  private async sendingAccount(branchId: string | null): Promise<WhatsappAccount | null> {
    if (branchId) {
      const own = await this.prisma.whatsappAccount.findFirst({
        where: { branchId, archivedAt: null, status: WhatsappAccountStatus.CONNECTED },
        orderBy: [{ createdAt: 'asc' }],
      });
      if (own) return own;
    }
    return this.autoSendAccount();
  }

  private async autoSendAccount(): Promise<WhatsappAccount | null> {
    return this.prisma.whatsappAccount.findFirst({ where: { isAutoSend: true, archivedAt: null } });
  }

  private async record(
    db: Prisma.TransactionClient,
    staff: StaffContext,
    action: string,
    entityId: string | null,
    data: Prisma.InputJsonValue,
  ): Promise<void> {
    await this.audit.record({ action, entity: 'whatsapp_message', entityId, actorUserId: staff.userId, actorRoles: staff.roles, branchId: null, data }, db);
  }
}
