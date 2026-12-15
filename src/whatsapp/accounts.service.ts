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
import { WhatsappLease } from './lease';
import { sendRules } from './messages.service';
import { MetaCloudProvider } from './providers/meta-cloud.provider';
import { clearStoredSession } from './providers/prisma-auth-state';
import { type InboundText, NotConnectedError, ProviderUnavailableError, type StatusChange, type WhatsappChannelProvider } from './providers/provider';
import { WebQrProvider } from './providers/web-qr.provider';
import { startOfLocalDay } from './send-rules';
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

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly consent: WhatsappConsentService,
    private readonly lease: WhatsappLease,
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
    await this.disconnect(id);
    return this.prisma.$transaction(async (tx) => {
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
    await this.disconnect(id);
    return this.prisma.$transaction(async (tx) => {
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
    const dayStart = startOfLocalDay(new Date(), (await sendRules(this.prisma)).timezone);
    const sentToday = await this.prisma.whatsappMessage.count({
      where: { accountId: id, status: WhatsappMessageStatus.SENT, sentAt: { gte: dayStart } },
    });
    if (sentToday >= account.dailyLimit) {
      throw new UnprocessableEntityException({ message: 'The daily limit for this number is reached', error: 'DAILY_LIMIT_REACHED' });
    }
    // WA-009: the checks above awaited the database, so the lease is read again right before the send; the
    // account row loaded at the start may be out of date. The send itself is outside the database, so this
    // narrows the window to the one provider call and cannot close it.
    if (account.provider === WhatsappProvider.WEB_QR && !(await this.lease.holds(id))) {
      throw new ConflictException({ message: 'This number is not connected on this server', error: 'NOT_CONNECTED' });
    }
    let providerMessageId: string | null;
    try {
      ({ providerMessageId } = await provider.sendText(id, to, dto.text));
    } catch (error) {
      if (error instanceof NotConnectedError) throw new ConflictException({ message: 'This number is not connected on this server', error: 'NOT_CONNECTED' });
      throw error;
    }
    const message = await this.prisma.whatsappMessage.create({
      data: {
        accountId: id,
        toPhone: to,
        consentKind: WhatsappConsentKind.SERVICE,
        source: WhatsappMessageSource.TEST,
        body: dto.text,
        status: WhatsappMessageStatus.SENT,
        attempts: 1,
        sentAt: new Date(),
        providerMessageId,
        createdById: staff.userId,
      },
      select: { id: true },
    });
    await this.record(this.prisma, staff, 'WHATSAPP_TEST_MESSAGE_SENT', id, {
      consentId: consent.consentId,
      messageId: message.id,
      characters: [...dto.text].length,
    });
    return { sent: true, providerMessageId, sentToday: sentToday + 1, dailyLimit: account.dailyLimit };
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
    if (change.status === WhatsappAccountStatus.LOGGED_OUT || change.reason === 'OPENED_ELSEWHERE') {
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
    const settings = await this.prisma.whatsappSettings.findUnique({ where: { id: 1 }, select: { stopKeywords: true } });
    if (isStopMessage(message.text, settings?.stopKeywords ?? DEFAULT_STOP_KEYWORDS)) {
      await this.consent.withdrawAllFromStopWord(message.fromPhone);
    }
  }

  // ---------- internals ----------

  // Resumes stored sessions whose lease is free, and renews the leases this instance holds (a link in progress
  // is renewed only where it runs).
  private async tick(): Promise<void> {
    const rows = await this.prisma.whatsappAccount.findMany({
      where: {
        archivedAt: null,
        provider: WhatsappProvider.WEB_QR,
        status: { in: [WhatsappAccountStatus.CONNECTED, WhatsappAccountStatus.DISCONNECTED, WhatsappAccountStatus.LINKING] },
      },
      select: { id: true, status: true },
    });
    const provider = this.providers.WEB_QR;
    for (const { id, status } of rows) {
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

  // Logs the device out when this instance holds it, and always drops the stored session.
  private async disconnect(id: string): Promise<void> {
    const account = await this.prisma.whatsappAccount.findUniqueOrThrow({ where: { id } });
    const provider = this.providers[account.provider];
    if (provider.isRunning(id)) await provider.stop(id, { logout: true });
    await clearStoredSession(this.prisma, id);
    await this.prisma.whatsappAccount.update({ where: { id }, data: { leaseOwner: null, leaseExpiresAt: null } });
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
