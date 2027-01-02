import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
  type OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  Prisma,
  WhatsappAccountStatus,
  WhatsappConsentKind,
  WhatsappMessageSource,
  WhatsappMessageStatus,
  WhatsappProvider,
  type WhatsappAccount,
} from '@prisma/client';
import QRCode from 'qrcode';
import { AuditService } from '../audit/audit.service';
import type { StaffContext } from '../auth/staff-scope';
import { APP_ENV } from '../config/env.module';
import type { AppEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { WhatsappConsentService } from './consent.service';
import { WhatsappInboxService } from './inbox/inbox.service';
import { WhatsappLease } from './lease';
import { CLAIM_MS, sendRules } from './messages.service';
import { MetaCloudProvider } from './providers/meta-cloud.provider';
import { clearStoredSession } from './providers/prisma-auth-state';
import { type InboundText, NotConnectedError, ProviderUnavailableError, type StatusChange, type WhatsappChannelProvider } from './providers/provider';
import { WebQrProvider } from './providers/web-qr.provider';
import { randomGapMs, type SendRules, startOfLocalDay } from './send-rules';
import { DEFAULT_STOP_KEYWORDS, isStopMessage } from './stop-words';
import type { CreateWhatsappAccountDto, SendWhatsappTestMessageDto, StartWhatsappLinkDto, UpdateWhatsappAccountDto } from './whatsapp.dto';
import type {
  WhatsappAccountListResponse,
  WhatsappAccountResponse,
  WhatsappLinkStateResponse,
  WhatsappTestMessageResponse,
} from './whatsapp.response';

// WA-002: WhatsApp numbers, how they are linked, and who holds each connection.
// Refusals carry a machine-readable reason in the error envelope's `error` field (e.g. NO_SERVICE_CONSENT).
// One server instance holds a number's connection at a time, through a lease on the account row renewed while
// connected; if that instance stops, another takes the number over once the lease has run out.

const LEASE_MS = 90_000;
const HEARTBEAT_MS = 30_000;

function toResponse(row: WhatsappAccount): WhatsappAccountResponse {
  return {
    id: row.id,
    label: row.label,
    provider: row.provider,
    phoneNumber: row.phoneNumber,
    status: row.status,
    isAutoSend: row.isAutoSend,
    branchId: row.branchId,
    dailyLimit: row.dailyLimit,
    lastConnectedAt: row.lastConnectedAt?.toISOString() ?? null,
    lastDisconnectReason: row.lastDisconnectReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

@Injectable()
export class WhatsappAccountsService implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('WhatsappAccounts');
  private readonly instanceId: string;
  private readonly providers: Record<WhatsappProvider, WhatsappChannelProvider>;
  private heartbeat: NodeJS.Timeout | null = null;
  // WA-009: numbers this instance is unlinking or archiving right now. Their lease stays held, and this instance's
  // tick leaves them alone, until the new status is saved, even when the logout this instance just made comes back
  // as a LOGGED_OUT callback.
  private readonly disconnecting = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly consent: WhatsappConsentService,
    private readonly lease: WhatsappLease,
    private readonly inbox: WhatsappInboxService,
    webQr: WebQrProvider,
    metaCloud: MetaCloudProvider,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {
    this.instanceId = lease.instanceId;
    this.providers = { [WhatsappProvider.WEB_QR]: webQr, [WhatsappProvider.META_CLOUD_API]: metaCloud };
  }

  onModuleInit(): void {
    for (const provider of Object.values(this.providers)) {
      provider.setHandlers({ onStatus: (change) => this.onStatus(change), onInbound: (message) => this.onInbound(message) });
    }
  }

  // Reconnects the numbers that were linked before a restart, then keeps the leases fresh.
  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.databaseConfigured || !this.providers.WEB_QR.available().ok) return;
    await this.tick().catch((error: Error) => this.logger.error(`resume failed: ${error.message}`));
    this.heartbeat = setInterval(() => {
      this.tick().catch((error: Error) => this.logger.error(`lease heartbeat failed: ${error.message}`));
    }, HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.env.databaseConfigured) {
      await this.prisma.whatsappAccount
        .updateMany({ where: { leaseOwner: this.instanceId }, data: { leaseOwner: null, leaseExpiresAt: null } })
        .catch(() => undefined);
    }
  }

  // ---------- accounts ----------

  async list(): Promise<WhatsappAccountListResponse> {
    const rows = await this.prisma.whatsappAccount.findMany({ where: { archivedAt: null }, orderBy: [{ createdAt: 'asc' }] });
    const availability = this.providers.WEB_QR.available();
    const dayStart = startOfLocalDay(new Date(), (await sendRules(this.prisma)).timezone);
    const [sentGroups, heldMessages] = await Promise.all([
      this.prisma.whatsappMessage.groupBy({
        by: ['accountId'],
        where: { status: WhatsappMessageStatus.SENT, sentAt: { gte: dayStart } },
        _count: { _all: true },
      }),
      this.prisma.whatsappMessage.count({ where: { status: WhatsappMessageStatus.HELD } }),
    ]);
    const sentByAccount = new Map(sentGroups.map((group) => [group.accountId, group._count._all]));
    const connected = rows.filter((row) => row.status === WhatsappAccountStatus.CONNECTED);
    return {
      linkingAvailable: availability.ok,
      linkingUnavailableReason: availability.ok ? null : availability.reason,
      summary: {
        total: rows.length,
        connected: connected.length,
        disconnected: rows.filter((row) => row.status === WhatsappAccountStatus.DISCONNECTED || row.status === WhatsappAccountStatus.LOGGED_OUT).length,
        notLinked: rows.filter((row) => row.status === WhatsappAccountStatus.NOT_LINKED || row.status === WhatsappAccountStatus.LINKING).length,
        capacityToday: connected.reduce((sum, row) => sum + row.dailyLimit, 0),
        sentToday: connected.reduce((sum, row) => sum + (sentByAccount.get(row.id) ?? 0), 0),
        heldMessages,
      },
      items: rows.map((row) => ({ ...toResponse(row), sentToday: sentByAccount.get(row.id) ?? 0 })),
    };
  }

  async create(staff: StaffContext, dto: CreateWhatsappAccountDto): Promise<WhatsappAccountResponse> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (dto.branchId) await this.activeBranch(tx, dto.branchId);
        const row = await tx.whatsappAccount.create({
          data: {
            label: dto.label,
            provider: dto.provider ?? WhatsappProvider.WEB_QR,
            isAutoSend: dto.isAutoSend ?? false,
            branchId: dto.branchId ?? null,
            dailyLimit: dto.dailyLimit ?? 30,
            createdById: staff.userId,
            updatedById: staff.userId,
          },
        });
        await this.record(tx, staff, 'WHATSAPP_ACCOUNT_CREATED', row.id, {
          provider: row.provider,
          isAutoSend: row.isAutoSend,
          branchId: row.branchId,
          dailyLimit: row.dailyLimit,
        });
        return toResponse(row);
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Another number already sends automatic messages');
      throw error;
    }
  }

  async update(staff: StaffContext, id: string, dto: UpdateWhatsappAccountDto): Promise<WhatsappAccountResponse> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const before = await this.liveAccount(tx, id);
        if (dto.branchId) await this.activeBranch(tx, dto.branchId);
        const row = await tx.whatsappAccount.update({
          where: { id },
          data: { label: dto.label, isAutoSend: dto.isAutoSend, branchId: dto.branchId, dailyLimit: dto.dailyLimit, updatedById: staff.userId },
        });
        const changed = (['label', 'isAutoSend', 'branchId', 'dailyLimit'] as const).filter((field) => before[field] !== row[field]);
        await this.record(tx, staff, 'WHATSAPP_ACCOUNT_UPDATED', id, { changed, ...(changed.includes('branchId') ? { branchId: row.branchId } : {}) });
        return toResponse(row);
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Another number already sends automatic messages');
      throw error;
    }
  }

  async archive(staff: StaffContext, id: string): Promise<WhatsappAccountResponse> {
    await this.liveAccount(this.prisma, id);
    return this.disconnect(id, async (tx) => {
      const row = await tx.whatsappAccount.update({
        where: { id },
        data: { archivedAt: new Date(), isAutoSend: false, status: WhatsappAccountStatus.NOT_LINKED, updatedById: staff.userId },
      });
      await this.record(tx, staff, 'WHATSAPP_ACCOUNT_ARCHIVED', id, {});
      return toResponse(row);
    });
  }

  // ---------- linking ----------

  async startLink(staff: StaffContext, id: string, dto: StartWhatsappLinkDto): Promise<WhatsappLinkStateResponse> {
    const account = await this.liveAccount(this.prisma, id);
    const provider = this.providers[account.provider];
    const availability = provider.available();
    if (!availability.ok) throw new ConflictException({ message: 'Linking is not available on this server', error: availability.reason });
    if (account.status === WhatsappAccountStatus.CONNECTED && provider.isRunning(id)) {
      throw new ConflictException({ message: 'This number is already connected; unlink it first', error: 'ALREADY_CONNECTED' });
    }
    const pairingPhone = dto.method === 'PAIRING_CODE' ? await this.consent.normalize(dto.phoneNumber ?? '') : null;
    if (!(await this.takeLease(id))) {
      throw new ConflictException({ message: 'Another server instance holds this number; try again in a minute', error: 'HELD_ELSEWHERE' });
    }
    await provider.stop(id, { logout: false });
    await clearStoredSession(this.prisma, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.whatsappAccount.update({
        where: { id },
        data: { status: WhatsappAccountStatus.LINKING, phoneNumber: null, lastDisconnectReason: null, updatedById: staff.userId },
      });
      await this.record(tx, staff, 'WHATSAPP_ACCOUNT_LINK_STARTED', id, { method: dto.method });
    });
    try {
      await provider.start(id, { method: dto.method, pairingPhone });
    } catch (error) {
      await this.releaseLease(id);
      await this.prisma.whatsappAccount.update({ where: { id }, data: { status: WhatsappAccountStatus.NOT_LINKED, lastDisconnectReason: 'LINK_FAILED' } });
      if (error instanceof ProviderUnavailableError) throw new ConflictException({ message: 'Linking is not available on this server', error: error.reason });
      throw error;
    }
    return this.linkState(id);
  }

  async linkState(id: string): Promise<WhatsappLinkStateResponse> {
    const account = await this.liveAccount(this.prisma, id);
    const provider = this.providers[account.provider];
    const snapshot = provider.snapshot(id);
    const qrSvg = snapshot?.qr ? await QRCode.toString(snapshot.qr, { type: 'svg', errorCorrectionLevel: 'L', margin: 2 }) : null;
    return {
      account: toResponse(account),
      qrSvg,
      pairingCode: snapshot?.pairingCode ?? null,
      lastError: snapshot?.lastError ?? null,
      runningHere: provider.isRunning(id),
    };
  }

  async unlink(staff: StaffContext, id: string): Promise<WhatsappAccountResponse> {
    await this.liveAccount(this.prisma, id);
    return this.disconnect(id, async (tx) => {
      const row = await tx.whatsappAccount.update({
        where: { id },
        data: { status: WhatsappAccountStatus.NOT_LINKED, phoneNumber: null, lastDisconnectReason: 'UNLINKED', updatedById: staff.userId },
      });
      await this.record(tx, staff, 'WHATSAPP_ACCOUNT_UNLINKED', id, {});
      return toResponse(row);
    });
  }

  // ---------- test message ----------

  // A manual message to one number that has given service consent, sent at once (not queued), logged in
  // whatsapp_messages and counted against the account's daily limit.
  async sendTest(staff: StaffContext, id: string, dto: SendWhatsappTestMessageDto): Promise<WhatsappTestMessageResponse> {
    const account = await this.liveAccount(this.prisma, id);
    const provider = this.providers[account.provider];
    if (account.status !== WhatsappAccountStatus.CONNECTED || !provider.isRunning(id) || !this.lease.heldOn(account)) {
      throw new ConflictException({ message: 'This number is not connected on this server', error: 'NOT_CONNECTED' });
    }
    const to = await this.consent.normalize(dto.to);
    const consent = await this.consent.hasConsent(to, WhatsappConsentKind.SERVICE);
    if (!consent.granted) {
      throw new UnprocessableEntityException({ message: 'This number has not given service consent', error: 'NO_SERVICE_CONSENT' });
    }
    const rules = await sendRules(this.prisma);
    const reserved = await this.reserveTestSend(staff, id, to, dto.text, rules);
    const notConnected = () => new ConflictException({ message: 'This number is not connected on this server', error: 'NOT_CONNECTED' });
    const finish = (data: Prisma.WhatsappMessageUpdateManyMutationInput) => this.finishTestSend(reserved.messageId, data);
    // WA-009: the checks above awaited the database, so the lease is read again right before the send; the
    // account row loaded at the start may be out of date. The send itself is outside the database, so this
    // narrows the window to the one provider call and cannot close it.
    if (account.provider === WhatsappProvider.WEB_QR && !(await this.lease.holds(id))) {
      await finish({ status: WhatsappMessageStatus.FAILED, reason: 'TEST_NOT_SENT' });
      throw notConnected();
    }
    let providerMessageId: string | null;
    try {
      ({ providerMessageId } = await provider.sendText(id, to, dto.text));
    } catch (error) {
      // A closed connection sent nothing; any other provider error leaves the outcome unknown. Either way the
      // test message stays on record as failed and is never sent again (test messages are not released).
      await finish({ status: WhatsappMessageStatus.FAILED, reason: error instanceof NotConnectedError ? 'TEST_NOT_SENT' : 'SEND_FAILED' });
      if (error instanceof NotConnectedError) throw notConnected();
      throw error;
    }
    // If this write fails after WhatsApp took the message, the row stays SENDING until its claim runs out and the
    // queue marks it FAILED/INTERRUPTED: the attempt stays on record and counted, and is never sent again.
    await finish({ status: WhatsappMessageStatus.SENT, reason: null, sentAt: new Date(), providerMessageId });
    await this.record(this.prisma, staff, 'WHATSAPP_TEST_MESSAGE_SENT', id, {
      consentId: consent.consentId,
      messageId: reserved.messageId,
      characters: [...dto.text].length,
    });
    return { sent: true, providerMessageId, sentToday: reserved.sentToday, dailyLimit: reserved.dailyLimit };
  }

  // Records how a reserved test message ended, unless the queue already marked it interrupted.
  private async finishTestSend(messageId: string, data: Prisma.WhatsappMessageUpdateManyMutationInput): Promise<void> {
    await this.prisma.whatsappMessage.updateMany({
      where: { id: messageId, status: WhatsappMessageStatus.SENDING },
      data: { ...data, claimedBy: null, claimedUntil: null },
    });
  }

  // WA-009: a test message takes its place under the number's daily limit and send gap before it goes out, in
  // one transaction that locks the account row, so concurrent test messages cannot pass the limit together and
  // the queue waits its usual gap after one. The message is recorded first, as SENDING (claimed by this server),
  // so an attempt is never lost from the record. Quiet hours do not apply: staff send it by hand to a number
  // they chose.
  private async reserveTestSend(
    staff: StaffContext,
    id: string,
    to: string,
    text: string,
    rules: SendRules,
  ): Promise<{ messageId: string; sentToday: number; dailyLimit: number }> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "whatsapp_accounts" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const row = await tx.whatsappAccount.findUniqueOrThrow({ where: { id }, select: { dailyLimit: true, nextSendAt: true } });
      const now = new Date();
      const used = await tx.whatsappMessage.count({
        where: {
          accountId: id,
          OR: [
            { status: WhatsappMessageStatus.SENT, sentAt: { gte: startOfLocalDay(now, rules.timezone) } },
            { status: WhatsappMessageStatus.SENDING },
          ],
        },
      });
      if (used >= row.dailyLimit) {
        throw new UnprocessableEntityException({ message: 'The daily limit for this number is reached', error: 'DAILY_LIMIT_REACHED' });
      }
      if (row.nextSendAt && row.nextSendAt > now) {
        const seconds = Math.ceil((row.nextSendAt.getTime() - now.getTime()) / 1000);
        throw new ConflictException({ message: `Wait ${seconds} seconds between messages on this number`, error: 'SEND_GAP' });
      }
      const message = await tx.whatsappMessage.create({
        data: {
          accountId: id,
          toPhone: to,
          consentKind: WhatsappConsentKind.SERVICE,
          source: WhatsappMessageSource.TEST,
          body: text,
          status: WhatsappMessageStatus.SENDING,
          attempts: 1,
          claimedBy: this.instanceId,
          claimedUntil: new Date(now.getTime() + CLAIM_MS),
          createdById: staff.userId,
        },
        select: { id: true },
      });
      await tx.whatsappAccount.update({ where: { id }, data: { nextSendAt: new Date(now.getTime() + randomGapMs(rules)) } });
      return { messageId: message.id, sentToday: used + 1, dailyLimit: row.dailyLimit };
    });
  }

  // ---------- provider callbacks ----------

  async onStatus(change: StatusChange): Promise<void> {
    const data: Prisma.WhatsappAccountUpdateManyMutationInput = { status: change.status };
    if (change.status === WhatsappAccountStatus.CONNECTED) {
      data.lastConnectedAt = new Date();
      data.lastDisconnectReason = null;
      if (change.phoneNumber) data.phoneNumber = change.phoneNumber;
    } else if (change.reason !== undefined) {
      data.lastDisconnectReason = change.reason;
    }
    // A logout frees the number for any instance to link again, except while this instance is unlinking or
    // archiving it: then the lease is let go only in the write that saves the new status (see `disconnect`), so no
    // other instance can take the number and resume its session while that session is being deleted.
    const freesLease = change.status === WhatsappAccountStatus.LOGGED_OUT || change.reason === 'OPENED_ELSEWHERE';
    if (freesLease && !this.disconnecting.has(change.accountId)) {
      data.leaseOwner = null;
      data.leaseExpiresAt = null;
    }
    // WA-009: a linked-device callback counts only from the instance that holds the number's lease and only while
    // that lease has not run out; a late one from an instance that lost the number, or whose lease expired before
    // another took it, changes nothing (its own lease tick stops or renews that connection). Other providers have
    // no lease.
    const updated = await this.prisma.whatsappAccount.updateMany({
      where: {
        id: change.accountId,
        archivedAt: null,
        OR: [{ provider: { not: WhatsappProvider.WEB_QR } }, { leaseOwner: this.instanceId, leaseExpiresAt: { gt: new Date() } }],
      },
      data,
    });
    if (updated.count === 0) {
      this.logger.warn(`status ${change.status} for ${change.accountId} ignored: this instance does not hold the number`);
      return;
    }
    if (change.status === WhatsappAccountStatus.LOGGED_OUT) {
      await this.audit.record({ action: 'WHATSAPP_ACCOUNT_LOGGED_OUT', entity: 'whatsapp_account', entityId: change.accountId, branchId: null, data: { reason: change.reason ?? null } });
    }
  }

  async onInbound(message: InboundText): Promise<void> {
    if (!message.fromMe && message.text !== null) {
      const settings = await this.prisma.whatsappSettings.findUnique({ where: { id: 1 }, select: { stopKeywords: true } });
      if (isStopMessage(message.text, settings?.stopKeywords ?? DEFAULT_STOP_KEYWORDS)) {
        await this.consent.withdrawAllFromStopWord(message.fromPhone);
      }
    }
    await this.inbox.receive(message);
  }

  // ---------- internals ----------

  // Resumes stored sessions whose lease is free, and renews the leases this instance holds (a link in progress
  // is renewed only where it runs).
  private async tick(): Promise<void> {
    const provider = this.providers.WEB_QR;
    const all = await this.prisma.whatsappAccount.findMany({
      where: { provider: WhatsappProvider.WEB_QR },
      select: { id: true, status: true, archivedAt: true, leaseOwner: true },
    });
    const live: WhatsappAccountStatus[] = [WhatsappAccountStatus.CONNECTED, WhatsappAccountStatus.DISCONNECTED, WhatsappAccountStatus.LINKING];
    const rows = all.filter((row) => row.archivedAt === null && live.includes(row.status));
    // WA-009: a number unlinked or archived by another instance while this one still had a connection open
    // (its lease had run out) is closed here without logging out; the device and session are no longer ours.
    for (const row of all) {
      if (rows.includes(row) || row.leaseOwner === this.instanceId || !provider.isRunning(row.id)) continue;
      await provider.stop(row.id, { logout: false });
    }
    for (const { id, status } of rows) {
      if (this.disconnecting.has(id)) continue; // being unlinked or archived here; its lease is already ours
      if (status === WhatsappAccountStatus.LINKING && !provider.isRunning(id)) continue;
      const held = await this.takeLease(id);
      if (!held) {
        if (provider.isRunning(id)) await provider.stop(id, { logout: false });
        continue;
      }
      if (!provider.isRunning(id)) {
        await provider.resume(id).catch((error: Error) => this.logger.error(`resume of ${id} failed: ${error.message}`));
      }
    }
  }

  private async takeLease(id: string): Promise<boolean> {
    const now = new Date();
    const result = await this.prisma.whatsappAccount.updateMany({
      where: { id, OR: [{ leaseOwner: null }, { leaseOwner: this.instanceId }, { leaseExpiresAt: { lt: now } }] },
      data: { leaseOwner: this.instanceId, leaseExpiresAt: new Date(now.getTime() + LEASE_MS) },
    });
    return result.count === 1;
  }

  private async releaseLease(id: string): Promise<void> {
    await this.prisma.whatsappAccount.updateMany({ where: { id, leaseOwner: this.instanceId }, data: { leaseOwner: null, leaseExpiresAt: null } });
  }

  // Unlinking or archiving a number: logs the device out when this instance runs it, drops the stored session, and
  // then saves the new status (`save`) and lets go of this instance's lease in one transaction.
  // WA-009: for a linked-device number this instance first takes the lease, the same way linking does, so a
  // request that reaches an instance while another holds a live lease on the number is refused (HELD_ELSEWHERE)
  // instead of wiping the session that instance is connected with. From then until the new status is saved the
  // lease stays ours: the LOGGED_OUT callback from our own logout does not free it, and our own tick does not
  // resume the number, so no instance can take it and restore a session that is being deleted. Once saved, the
  // number is unlinked or archived, which no tick resumes.
  private async disconnect<T>(id: string, save: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    const account = await this.prisma.whatsappAccount.findUniqueOrThrow({ where: { id } });
    const provider = this.providers[account.provider];
    if (account.provider === WhatsappProvider.WEB_QR && !(await this.takeLease(id))) {
      throw new ConflictException({ message: 'Another server instance holds this number; try again in a minute', error: 'HELD_ELSEWHERE' });
    }
    this.disconnecting.add(id);
    try {
      if (provider.isRunning(id)) await provider.stop(id, { logout: true });
      await clearStoredSession(this.prisma, id);
      return await this.prisma.$transaction(async (tx) => {
        const result = await save(tx);
        await this.dropOwnLease(tx, id);
        return result;
      });
    } finally {
      this.disconnecting.delete(id);
    }
  }

  // The lease fields to clear in the write that ends a number's connection: only this instance's own lease.
  private async dropOwnLease(tx: Prisma.TransactionClient, id: string): Promise<void> {
    await tx.whatsappAccount.updateMany({ where: { id, leaseOwner: this.instanceId }, data: { leaseOwner: null, leaseExpiresAt: null } });
  }

  private async activeBranch(db: Prisma.TransactionClient, id: string): Promise<void> {
    const branch = await db.branch.findFirst({ where: { id, isActive: true }, select: { id: true } });
    if (!branch) throw new UnprocessableEntityException({ message: 'The branch was not found or is not active', error: 'BRANCH_NOT_FOUND' });
  }

  private async liveAccount(db: Prisma.TransactionClient, id: string): Promise<WhatsappAccount> {
    const row = await db.whatsappAccount.findFirst({ where: { id, archivedAt: null } });
    if (!row) throw new NotFoundException('WhatsApp account not found');
    return row;
  }

  private async record(
    db: Prisma.TransactionClient,
    staff: StaffContext,
    action: string,
    entityId: string,
    data: Prisma.InputJsonValue,
  ): Promise<void> {
    await this.audit.record({ action, entity: 'whatsapp_account', entityId, actorUserId: staff.userId, actorRoles: staff.roles, branchId: null, data }, db);
  }
}
