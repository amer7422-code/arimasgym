import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { parseEnv } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';
import { WhatsappLease } from '../src/whatsapp/lease';
import type { LinkMethod, LinkSnapshot, ProviderHandlers, WhatsappChannelProvider } from '../src/whatsapp/providers/provider';
import { WebQrProvider } from '../src/whatsapp/providers/web-qr.provider';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

// WA-002 phase 2: WhatsApp numbers linked by QR scan or pairing code behind one provider interface, contact
// consent and stop keywords. CI never connects to WhatsApp: the QR provider is either switched off (the default)
// or replaced by a fake that behaves like a phone being linked.

class FakeWebQr implements WhatsappChannelProvider {
  readonly kind = 'WEB_QR' as const;
  handlers: ProviderHandlers | null = null;
  readonly sent: { accountId: string; to: string; text: string }[] = [];
  readonly images: { accountId: string; to: string; image: Buffer; caption: string }[] = [];
  private readonly running = new Map<string, LinkSnapshot>();

  available() {
    return { ok: true } as const;
  }
  setHandlers(handlers: ProviderHandlers): void {
    this.handlers = handlers;
  }
  async start(accountId: string, options: { method: LinkMethod; pairingPhone?: string | null }): Promise<void> {
    this.running.set(accountId, {
      qr: options.method === 'QR' ? '2@fake-ref,fake-noise,fake-identity,fake-adv' : null,
      pairingCode: options.method === 'PAIRING_CODE' ? 'ABCD1234' : null,
      lastError: null,
    });
  }
  async resume(): Promise<void> {}
  isRunning(accountId: string): boolean {
    return this.running.has(accountId);
  }
  snapshot(accountId: string): LinkSnapshot | null {
    return this.running.get(accountId) ?? null;
  }
  // Runs while a connection is being stopped, before the caller goes on (e.g. to delete the session).
  onStop: ((accountId: string, options?: { logout: boolean }) => Promise<void>) | null = null;
  async stop(accountId: string, options?: { logout: boolean }): Promise<void> {
    this.running.delete(accountId);
    if (this.onStop) await this.onStop(accountId, options);
  }
  async sendText(accountId: string, to: string, text: string): Promise<{ providerMessageId: string | null }> {
    this.sent.push({ accountId, to, text });
    return { providerMessageId: `fake-${this.sent.length}` };
  }
  async sendImage(accountId: string, to: string, image: Buffer, caption: string): Promise<{ providerMessageId: string | null }> {
    this.images.push({ accountId, to, image, caption });
    return { providerMessageId: `fake-image-${this.images.length}` };
  }
}

async function appWithFakeProvider(fake: FakeWebQr): Promise<{ app: INestApplication; prisma: PrismaService }> {
  const parsed = parseEnv(process.env);
  if (!parsed.ok) throw new Error(parsed.errors.join('; '));
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(WebQrProvider).useValue(fake).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app, parsed.env);
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

function client(app: INestApplication, token: string) {
  const http = () => request(app.getHttpServer());
  return {
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}) => http().post(url).set('Authorization', `Bearer ${token}`).send(body),
    patch: (url: string, body: object = {}) => http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
    put: (url: string, body: object = {}) => http().put(url).set('Authorization', `Bearer ${token}`).send(body),
  };
}

describe('whatsapp accounts with QR linking switched off (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('lets the owner add numbers but refuses to link them, and keeps both areas from other roles', async () => {
    const owner = client(app, (await staffWithToken(app, prisma, '+249900000901', [{ role: 'OWNER' }])).token);
    const branchId = (await owner.post('/branches', { code: 'WA2', name: 'WhatsApp branch' }).expect(201)).body.id as string;
    const manager = client(app, (await staffWithToken(app, prisma, '+249900000902', [{ role: 'BRANCH_MANAGER', branchId }])).token);

    await manager.get('/whatsapp/accounts').expect(403);
    await manager.get('/whatsapp/consents?phone=0912000000').expect(403);
    await manager.post('/whatsapp/accounts', { label: 'x' }).expect(403);

    const list = await owner.get('/whatsapp/accounts').expect(200);
    expect(list.body).toEqual({
      linkingAvailable: false,
      linkingUnavailableReason: 'WHATSAPP_WEB_DISABLED',
      summary: { total: 0, connected: 0, disconnected: 0, notLinked: 0, capacityToday: 0, sentToday: 0, heldMessages: 0 },
      items: [],
    });

    const account = await owner.post('/whatsapp/accounts', { label: 'رقم الاستقبال' }).expect(201);
    expect(account.body).toMatchObject({ provider: 'WEB_QR', status: 'NOT_LINKED', isAutoSend: false, dailyLimit: 30, phoneNumber: null });
    const refused = await owner.post(`/whatsapp/accounts/${account.body.id}/link`, { method: 'QR' }).expect(409);
    expect(refused.body.error).toBe('WHATSAPP_WEB_DISABLED');

    const official = await owner.post('/whatsapp/accounts', { label: 'Official', provider: 'META_CLOUD_API' }).expect(201);
    const slot = await owner.post(`/whatsapp/accounts/${official.body.id}/link`, { method: 'QR' }).expect(409);
    expect(slot.body.error).toBe('OFFICIAL_PROVIDER_NOT_CONNECTED');

    const settings = await owner.get('/whatsapp/settings').expect(200);
    expect(settings.body.stopKeywords).toEqual(['إيقاف', 'ايقاف', 'الغاء', 'إلغاء', 'stop']);
  });
});

describe('whatsapp accounts, linking and consent (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const fake = new FakeWebQr();
  let owner: ReturnType<typeof client>;

  beforeAll(async () => {
    ({ app, prisma } = await appWithFakeProvider(fake));
    await resetDatabase(prisma);
    owner = client(app, (await staffWithToken(app, prisma, '+249900000903', [{ role: 'OWNER' }])).token);
  });

  afterAll(async () => {
    await app.close();
  });

  it('keeps one automatic sender at a time', async () => {
    await owner.post('/whatsapp/accounts', { label: 'Auto', isAutoSend: true }).expect(201);
    await owner.post('/whatsapp/accounts', { label: 'Second auto', isAutoSend: true }).expect(409);
    await owner.post('/whatsapp/accounts', { label: '  ' }).expect(400);
    await owner.post('/whatsapp/accounts', { label: 'Too many', dailyLimit: 5000 }).expect(400);
  });

  it('links by QR, then by pairing code, and records the connection', async () => {
    const id = (await owner.post('/whatsapp/accounts', { label: 'Reception' }).expect(201)).body.id as string;

    const qr = await owner.post(`/whatsapp/accounts/${id}/link`, { method: 'QR' }).expect(200);
    expect(qr.body.qrSvg).toContain('<svg');
    expect(qr.body).toMatchObject({ pairingCode: null, runningHere: true, account: { status: 'LINKING' } });

    await owner.post(`/whatsapp/accounts/${id}/link`, { method: 'PAIRING_CODE' }).expect(400);
    await owner.post(`/whatsapp/accounts/${id}/link`, { method: 'PAIRING_CODE', phoneNumber: 'abc-def' }).expect(400);
    const paired = await owner.post(`/whatsapp/accounts/${id}/link`, { method: 'PAIRING_CODE', phoneNumber: '0911111111' }).expect(200);
    expect(paired.body).toMatchObject({ qrSvg: null, pairingCode: 'ABCD1234' });

    await fake.handlers?.onStatus({ accountId: id, status: 'CONNECTED', phoneNumber: '+249911111111' });
    const state = await owner.get(`/whatsapp/accounts/${id}/link`).expect(200);
    expect(state.body.account).toMatchObject({ status: 'CONNECTED', phoneNumber: '+249911111111', lastDisconnectReason: null });
    expect(state.body.account.lastConnectedAt).not.toBeNull();
    await owner.post(`/whatsapp/accounts/${id}/link`, { method: 'QR' }).expect(409);

    const list = await owner.get('/whatsapp/accounts').expect(200);
    expect(list.body.linkingAvailable).toBe(true);
    expect(list.body.summary).toMatchObject({ connected: 1 });

    const starts = await prisma.auditLog.count({ where: { action: 'WHATSAPP_ACCOUNT_LINK_STARTED', entityId: id } });
    expect(starts).toBe(2);
  });

  it('sends a test message only to a consenting number, within the daily limit, and a stop word withdraws consent', async () => {
    const id = (await owner.post('/whatsapp/accounts', { label: 'Sales', dailyLimit: 1 }).expect(201)).body.id as string;
    await owner.post(`/whatsapp/accounts/${id}/test-message`, { to: '0912000000', text: 'hello' }).expect(409);
    await owner.post(`/whatsapp/accounts/${id}/link`, { method: 'QR' }).expect(200);
    await fake.handlers?.onStatus({ accountId: id, status: 'CONNECTED', phoneNumber: '+249922222222' });

    const noConsent = await owner.post(`/whatsapp/accounts/${id}/test-message`, { to: '0912000000', text: 'hello' }).expect(422);
    expect(noConsent.body.error).toBe('NO_SERVICE_CONSENT');

    await owner.put('/whatsapp/consents', { kind: 'SERVICE', status: 'GRANTED' }).expect(400);
    await owner.put('/whatsapp/consents', { phone: 'not a phone', kind: 'SERVICE', status: 'GRANTED' }).expect(400);
    await owner.put('/whatsapp/consents', { memberId: '00000000-0000-4000-8000-000000000000', kind: 'SERVICE', status: 'GRANTED' }).expect(404);
    const granted = await owner.put('/whatsapp/consents', { phone: '0912 000 000', kind: 'SERVICE', status: 'GRANTED', note: 'وافق عند التسجيل' }).expect(200);
    expect(granted.body).toMatchObject({ phone: '+249912000000', service: { status: 'GRANTED', source: 'STAFF', note: 'وافق عند التسجيل' }, marketing: null });

    const sent = await owner.post(`/whatsapp/accounts/${id}/test-message`, { to: '+249912000000', text: 'مرحباً' }).expect(200);
    expect(sent.body).toEqual({ sent: true, providerMessageId: expect.any(String), sentToday: 1, dailyLimit: 1 });
    expect(fake.sent).toContainEqual({ accountId: id, to: '+249912000000', text: 'مرحباً' });
    const limited = await owner.post(`/whatsapp/accounts/${id}/test-message`, { to: '+249912000000', text: 'again' }).expect(422);
    expect(limited.body.error).toBe('DAILY_LIMIT_REACHED');

    await fake.handlers?.onInbound({ accountId: id, fromPhone: '+249912000000', text: 'لا أريد الإيقاف الآن' });
    expect((await owner.get('/whatsapp/consents?phone=0912000000').expect(200)).body.service.status).toBe('GRANTED');
    await fake.handlers?.onInbound({ accountId: id, fromPhone: '+249912000000', text: ' ايقاف ' });
    const after = await owner.get('/whatsapp/consents?phone=0912000000').expect(200);
    expect(after.body).toMatchObject({ service: { status: 'REVOKED', source: 'STOP_WORD' }, marketing: { status: 'REVOKED', source: 'STOP_WORD' } });

    await owner.patch(`/whatsapp/accounts/${id}`, { dailyLimit: 10 }).expect(200);
    const revoked = await owner.post(`/whatsapp/accounts/${id}/test-message`, { to: '+249912000000', text: 'again' }).expect(422);
    expect(revoked.body.error).toBe('NO_SERVICE_CONSENT');

    const changes = await prisma.auditLog.findMany({ where: { action: 'WHATSAPP_CONSENT_CHANGED' }, select: { data: true } });
    expect(changes).toHaveLength(3);
    expect(JSON.stringify(changes)).not.toContain('+249912000000');
  });

  it('marks a number logged out from the phone and unlinks or archives it', async () => {
    const id = (await owner.post('/whatsapp/accounts', { label: 'Front desk' }).expect(201)).body.id as string;
    await owner.post(`/whatsapp/accounts/${id}/link`, { method: 'QR' }).expect(200);
    await fake.handlers?.onStatus({ accountId: id, status: 'CONNECTED', phoneNumber: '+249933333333' });
    await prisma.whatsappSessionEntry.create({ data: { accountId: id, key: 'creds', value: Buffer.alloc(40, 1) } });

    await fake.handlers?.onStatus({ accountId: id, status: 'LOGGED_OUT', reason: 'LOGGED_OUT_FROM_PHONE' });
    const loggedOut = await owner.get(`/whatsapp/accounts/${id}/link`).expect(200);
    expect(loggedOut.body.account).toMatchObject({ status: 'LOGGED_OUT', lastDisconnectReason: 'LOGGED_OUT_FROM_PHONE' });
    expect(await prisma.auditLog.count({ where: { action: 'WHATSAPP_ACCOUNT_LOGGED_OUT', entityId: id } })).toBe(1);

    const unlinked = await owner.post(`/whatsapp/accounts/${id}/unlink`).expect(200);
    expect(unlinked.body).toMatchObject({ status: 'NOT_LINKED', phoneNumber: null });
    expect(fake.isRunning(id)).toBe(false);
    expect(await prisma.whatsappSessionEntry.count({ where: { accountId: id } })).toBe(0);

    await owner.post(`/whatsapp/accounts/${id}/archive`).expect(200);
    const list = await owner.get('/whatsapp/accounts').expect(200);
    expect(list.body.items.map((item: { id: string }) => item.id)).not.toContain(id);
    await owner.get(`/whatsapp/accounts/${id}/link`).expect(404);
  });

  it('refuses to unlink or archive a number another server holds, and keeps its session (WA-009)', async () => {
    const id = (await owner.post('/whatsapp/accounts', { label: 'Held elsewhere' }).expect(201)).body.id as string;
    await owner.post(`/whatsapp/accounts/${id}/link`, { method: 'QR' }).expect(200);
    await fake.handlers?.onStatus({ accountId: id, status: 'CONNECTED', phoneNumber: '+249944444441' });
    await prisma.whatsappSessionEntry.create({ data: { accountId: id, key: 'creds', value: Buffer.alloc(40, 2) } });
    // Another server instance holds the number; this one has no connection open for it.
    const heldUntil = new Date(Date.now() + 90_000);
    await prisma.whatsappAccount.update({ where: { id }, data: { leaseOwner: 'other-instance', leaseExpiresAt: heldUntil } });
    await fake.stop(id);

    for (const action of ['unlink', 'archive']) {
      const refused = await owner.post(`/whatsapp/accounts/${id}/${action}`).expect(409);
      expect(refused.body.error).toBe('HELD_ELSEWHERE');
    }
    expect(await prisma.whatsappSessionEntry.count({ where: { accountId: id } })).toBe(1);
    expect(await prisma.whatsappAccount.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'CONNECTED',
      archivedAt: null,
      leaseOwner: 'other-instance',
      leaseExpiresAt: heldUntil,
    });
    expect(await prisma.auditLog.count({ where: { action: 'WHATSAPP_ACCOUNT_UNLINKED', entityId: id } })).toBe(0);

    // Once that lease has run out, this server takes the number and unlinks it.
    await prisma.whatsappAccount.update({ where: { id }, data: { leaseExpiresAt: new Date(Date.now() - 1_000) } });
    const unlinked = await owner.post(`/whatsapp/accounts/${id}/unlink`).expect(200);
    expect(unlinked.body).toMatchObject({ status: 'NOT_LINKED', phoneNumber: null });
    expect(await prisma.whatsappSessionEntry.count({ where: { accountId: id } })).toBe(0);
    expect(await prisma.whatsappAccount.findUniqueOrThrow({ where: { id } })).toMatchObject({ leaseOwner: null, leaseExpiresAt: null });
  });

  it('keeps the number held until an unlink is saved, so another server cannot take it mid-way (WA-009)', async () => {
    const id = (await owner.post('/whatsapp/accounts', { label: 'Unlink race' }).expect(201)).body.id as string;
    await owner.post(`/whatsapp/accounts/${id}/link`, { method: 'QR' }).expect(200);
    await fake.handlers?.onStatus({ accountId: id, status: 'CONNECTED', phoneNumber: '+249944444442' });
    await prisma.whatsappSessionEntry.create({ data: { accountId: id, key: 'creds', value: Buffer.alloc(40, 3) } });
    const instanceId = app.get(WhatsappLease).instanceId;
    expect((await prisma.whatsappAccount.findUniqueOrThrow({ where: { id } })).leaseOwner).toBe(instanceId);

    // While this server logs the device out (before it deletes the session), the logout comes back as a
    // LOGGED_OUT callback and a second server tries to take the number the way its lease tick does.
    const during: { takenByOther: number; leaseOwner: string | null; sessionEntries: number }[] = [];
    fake.onStop = async (accountId, options) => {
      if (accountId !== id || !options?.logout) return;
      await fake.handlers?.onStatus({ accountId: id, status: 'LOGGED_OUT', reason: 'LOGGED_OUT_BY_UNLINK' });
      const now = new Date();
      const taken = await prisma.whatsappAccount.updateMany({
        where: { id, OR: [{ leaseOwner: null }, { leaseOwner: 'server-b' }, { leaseExpiresAt: { lt: now } }] },
        data: { leaseOwner: 'server-b', leaseExpiresAt: new Date(now.getTime() + 90_000) },
      });
      const row = await prisma.whatsappAccount.findUniqueOrThrow({ where: { id } });
      during.push({ takenByOther: taken.count, leaseOwner: row.leaseOwner, sessionEntries: await prisma.whatsappSessionEntry.count({ where: { accountId: id } }) });
    };
    try {
      await owner.post(`/whatsapp/accounts/${id}/unlink`).expect(200);
    } finally {
      fake.onStop = null;
    }
    // Mid-way the session still existed, the lease stayed with this server and the other server could not take it.
    expect(during).toEqual([{ takenByOther: 0, leaseOwner: instanceId, sessionEntries: 1 }]);
    // Once the unlink is saved, the number is free, its session is gone and it is not linked.
    expect(await prisma.whatsappAccount.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'NOT_LINKED', leaseOwner: null, leaseExpiresAt: null });
    expect(await prisma.whatsappSessionEntry.count({ where: { accountId: id } })).toBe(0);
  });
});
