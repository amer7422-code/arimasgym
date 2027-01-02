import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { WhatsappAccountStatus, WhatsappProvider } from '@prisma/client';
import type { WASocket } from 'baileys';
import { APP_ENV } from '../../config/env.module';
import type { AppEnv } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { contentOf, momentOf } from '../inbox/inbox.rules';
import { e164ToJid, jidToE164 } from '../phone';
import { clearStoredSession, hasStoredSession, SessionKeyMismatchError, usePrismaAuthState } from './prisma-auth-state';
import {
  type LinkMethod,
  type LinkSnapshot,
  NotConnectedError,
  type ProviderAvailability,
  type ProviderHandlers,
  ProviderUnavailableError,
  type StatusChange,
  type WhatsappChannelProvider,
} from './provider';

// WA-002: links a phone by QR scan or pairing code through the WhatsApp Web protocol (Baileys, MIT).
// Unofficial: WhatsApp's terms forbid it and the number can be banned. The owner chose it on 2026-12-15 knowing
// this; the official provider (MetaCloudProvider) plugs into the same interface later.
// Off unless WHATSAPP_WEB_ENABLED=true. Baileys is an ES module, so it is
// loaded with a dynamic import the first time a number connects, never in tests or when switched off.

type BaileysModule = typeof import('baileys');

// TypeScript compiles import() to require() for CommonJS output; this keeps a real dynamic import.
const importEsm = new Function('specifier', 'return import(specifier)') as (specifier: string) => Promise<BaileysModule>;

// Baileys' close codes (DisconnectReason) used below.
const LOGGED_OUT = 401;
const REPLACED = 440;
const RESTART_REQUIRED = 515;
const BAD_SESSION = 500;
const FORBIDDEN = 403;

const RECONNECT_DELAYS_MS = [2_000, 10_000, 30_000, 60_000, 300_000];

interface Connection {
  socket: WASocket | null;
  qr: string | null;
  pairingCode: string | null;
  pairingPhone: string | null;
  lastError: string | null;
  attempts: number;
  stopped: boolean;
  timer: NodeJS.Timeout | null;
}

function closeCode(error: unknown): number | null {
  const output = (error as { output?: { statusCode?: unknown } } | undefined)?.output;
  return typeof output?.statusCode === 'number' ? output.statusCode : null;
}

// The logger shape Baileys expects (its ILogger, which the package does not export from its entry point).
interface BaileysLogger {
  level: string;
  child(obj: Record<string, unknown>): BaileysLogger;
  trace(obj: unknown, msg?: string): void;
  debug(obj: unknown, msg?: string): void;
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

// Baileys logs a lot; only warnings and errors reach the server log, without message contents.
function quietLogger(nest: Logger): BaileysLogger {
  const logger: BaileysLogger = {
    level: 'warn',
    child: () => logger,
    trace: () => undefined,
    debug: () => undefined,
    info: () => undefined,
    warn: (_obj: unknown, msg?: string) => nest.warn(msg ?? 'baileys warning'),
    error: (_obj: unknown, msg?: string) => nest.error(msg ?? 'baileys error'),
  };
  return logger;
}

@Injectable()
export class WebQrProvider implements WhatsappChannelProvider, OnApplicationShutdown {
  readonly kind = WhatsappProvider.WEB_QR;
  private readonly logger = new Logger('WhatsappWebQr');
  private readonly connections = new Map<string, Connection>();
  private handlers: ProviderHandlers | null = null;
  private lib: BaileysModule | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  available(): ProviderAvailability {
    if (!this.env.whatsappWebEnabled) return { ok: false, reason: 'WHATSAPP_WEB_DISABLED' };
    if (!this.env.whatsappSessionKey) return { ok: false, reason: 'SESSION_KEY_MISSING' };
    return { ok: true };
  }

  setHandlers(handlers: ProviderHandlers): void {
    this.handlers = handlers;
  }

  isRunning(accountId: string): boolean {
    const connection = this.connections.get(accountId);
    return !!connection && !connection.stopped;
  }

  snapshot(accountId: string): LinkSnapshot | null {
    const connection = this.connections.get(accountId);
    if (!connection) return null;
    return { qr: connection.qr, pairingCode: connection.pairingCode, lastError: connection.lastError };
  }

  async start(accountId: string, options: { method: LinkMethod; pairingPhone?: string | null }): Promise<void> {
    this.assertAvailable();
    await this.stop(accountId, { logout: false });
    const connection: Connection = {
      socket: null,
      qr: null,
      pairingCode: null,
      pairingPhone: options.method === 'PAIRING_CODE' ? (options.pairingPhone ?? null) : null,
      lastError: null,
      attempts: 0,
      stopped: false,
      timer: null,
    };
    this.connections.set(accountId, connection);
    await this.open(accountId, connection);
  }

  async resume(accountId: string): Promise<void> {
    if (!this.available().ok || this.isRunning(accountId)) return;
    if (!(await hasStoredSession(this.prisma, accountId))) return;
    const connection: Connection = { socket: null, qr: null, pairingCode: null, pairingPhone: null, lastError: null, attempts: 0, stopped: false, timer: null };
    this.connections.set(accountId, connection);
    await this.open(accountId, connection);
  }

  async stop(accountId: string, options: { logout: boolean }): Promise<void> {
    const connection = this.connections.get(accountId);
    if (connection) {
      connection.stopped = true;
      if (connection.timer) clearTimeout(connection.timer);
      const socket = connection.socket;
      connection.socket = null;
      if (socket) {
        if (options.logout) await socket.logout().catch(() => undefined);
        else await socket.end(undefined).catch(() => undefined);
      }
      this.connections.delete(accountId);
    }
    if (options.logout) await clearStoredSession(this.prisma, accountId);
  }

  async sendText(accountId: string, toPhone: string, text: string): Promise<{ providerMessageId: string | null }> {
    const socket = this.connections.get(accountId)?.socket;
    if (!socket?.user) throw new NotConnectedError();
    const sent = await socket.sendMessage(e164ToJid(toPhone), { text });
    return { providerMessageId: sent?.key?.id ?? null };
  }

  async sendImage(accountId: string, toPhone: string, image: Buffer, caption: string): Promise<{ providerMessageId: string | null }> {
    const socket = this.connections.get(accountId)?.socket;
    if (!socket?.user) throw new NotConnectedError();
    const sent = await socket.sendMessage(e164ToJid(toPhone), { image, caption, mimetype: 'image/png' });
    return { providerMessageId: sent?.key?.id ?? null };
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all([...this.connections.keys()].map((id) => this.stop(id, { logout: false })));
  }

  private assertAvailable(): void {
    const availability = this.available();
    if (!availability.ok) throw new ProviderUnavailableError(availability.reason);
  }

  private async loadLib(): Promise<BaileysModule> {
    this.lib ??= await importEsm('baileys');
    return this.lib;
  }

  private async report(change: StatusChange): Promise<void> {
    try {
      await this.handlers?.onStatus(change);
    } catch (error) {
      this.logger.error(`status update failed for ${change.accountId}: ${(error as Error).message}`);
    }
  }

  private async open(accountId: string, connection: Connection): Promise<void> {
    const lib = await this.loadLib();
    const sessionKey = this.env.whatsappSessionKey as Buffer;
    let auth: Awaited<ReturnType<typeof usePrismaAuthState>>;
    try {
      auth = await usePrismaAuthState(this.prisma, sessionKey, accountId, lib);
    } catch (error) {
      if (!(error instanceof SessionKeyMismatchError)) throw error;
      await clearStoredSession(this.prisma, accountId);
      connection.stopped = true;
      this.connections.delete(accountId);
      await this.report({ accountId, status: WhatsappAccountStatus.LOGGED_OUT, reason: 'SESSION_KEY_CHANGED' });
      return;
    }

    const baileysLogger = quietLogger(this.logger);
    const socket = lib.makeWASocket({
      auth: { creds: auth.state.creds, keys: lib.makeCacheableSignalKeyStore(auth.state.keys, baileysLogger) },
      logger: baileysLogger,
      browser: lib.Browsers.ubuntu('Chrome'),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      // WA-010: what this app sends is in whatsapp_messages already, so Baileys does not hand it back as an event.
      emitOwnEvents: false,
      getMessage: async () => undefined,
    });
    connection.socket = socket;
    const registered = auth.state.creds.registered;

    socket.ev.on('creds.update', () => {
      auth.saveCreds().catch((error: Error) => this.logger.error(`saving session for ${accountId} failed: ${error.message}`));
    });

    socket.ev.on('connection.update', (update) => {
      this.onConnectionUpdate(accountId, connection, socket, registered, update).catch((error: Error) => {
        this.logger.error(`connection update failed for ${accountId}: ${error.message}`);
      });
    });

    // WA-010: what arrived while the server was off or asleep comes as 'append', not as 'notify'. Both are read, or a
    // stop word sent in that time would be missed.
    socket.ev.on('messages.upsert', ({ messages }) => {
      for (const message of messages) {
        const fromPhone = jidToE164(message.key.remoteJid) ?? jidToE164(message.key.remoteJidAlt);
        const content = contentOf(message.message);
        if (!fromPhone || !content) continue;
        this.handlers
          ?.onInbound({
            accountId,
            fromPhone,
            ...content,
            id: message.key.id ?? null,
            at: momentOf(message.messageTimestamp),
            name: message.pushName ?? null,
            fromMe: message.key.fromMe ?? false,
          })
          .catch((error: Error) => this.logger.error(`inbound handling failed: ${error.message}`));
      }
    });
  }

  private async onConnectionUpdate(
    accountId: string,
    connection: Connection,
    socket: WASocket,
    registered: boolean,
    update: { connection?: string; qr?: string; lastDisconnect?: { error?: unknown } },
  ): Promise<void> {
    if (connection.stopped || connection.socket !== socket) return;

    if (update.qr) {
      if (connection.pairingPhone && !registered) {
        if (!connection.pairingCode) {
          try {
            connection.pairingCode = await socket.requestPairingCode(connection.pairingPhone.slice(1));
          } catch (error) {
            connection.lastError = 'PAIRING_CODE_FAILED';
            this.logger.warn(`pairing code request failed for ${accountId}: ${(error as Error).message}`);
          }
        }
      } else {
        connection.qr = update.qr;
      }
      await this.report({ accountId, status: WhatsappAccountStatus.LINKING });
    }

    if (update.connection === 'open') {
      connection.qr = null;
      connection.pairingCode = null;
      connection.lastError = null;
      connection.attempts = 0;
      await this.report({ accountId, status: WhatsappAccountStatus.CONNECTED, phoneNumber: jidToE164(socket.user?.id) });
      return;
    }

    if (update.connection !== 'close') return;
    connection.socket = null;
    const code = closeCode(update.lastDisconnect?.error);

    if (code === LOGGED_OUT || code === BAD_SESSION || code === FORBIDDEN) {
      connection.stopped = true;
      this.connections.delete(accountId);
      await clearStoredSession(this.prisma, accountId);
      const reason = code === LOGGED_OUT ? 'LOGGED_OUT_FROM_PHONE' : code === FORBIDDEN ? 'FORBIDDEN' : 'BAD_SESSION';
      await this.report({ accountId, status: WhatsappAccountStatus.LOGGED_OUT, reason });
      return;
    }
    if (code === REPLACED) {
      connection.stopped = true;
      this.connections.delete(accountId);
      await this.report({ accountId, status: WhatsappAccountStatus.DISCONNECTED, reason: 'OPENED_ELSEWHERE' });
      return;
    }

    // A restart right after pairing is normal; anything else waits longer each time.
    const delay = code === RESTART_REQUIRED ? 0 : RECONNECT_DELAYS_MS[Math.min(connection.attempts, RECONNECT_DELAYS_MS.length - 1)];
    connection.attempts += 1;
    if (code !== RESTART_REQUIRED) {
      await this.report({ accountId, status: WhatsappAccountStatus.DISCONNECTED, reason: code ? `CLOSED_${code}` : 'CLOSED' });
    }
    connection.timer = setTimeout(() => {
      connection.timer = null;
      if (connection.stopped) return;
      this.open(accountId, connection).catch((error: Error) => {
        connection.lastError = 'RECONNECT_FAILED';
        this.logger.error(`reconnect failed for ${accountId}: ${error.message}`);
      });
    }, delay);
  }
}
