import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { parseEnv } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';
import { WhatsappAccountsService } from '../src/whatsapp/accounts.service';
import { WhatsappConsentService } from '../src/whatsapp/consent.service';
import { WhatsappLease } from '../src/whatsapp/lease';
import * as memberCode from '../src/whatsapp/member-code';
import { WhatsappMessagesService } from '../src/whatsapp/messages.service';
import type { LinkMethod, LinkSnapshot, ProviderHandlers, WhatsappChannelProvider } from '../src/whatsapp/providers/provider';
import { WebQrProvider } from '../src/whatsapp/providers/web-qr.provider';
import { localHour } from '../src/whatsapp/send-rules';
import { resetDatabase, staffWithToken } from './helpers';

// WA-003 phase 3: the WhatsApp send queue. CI never connects to WhatsApp: the QR provider is replaced by a fake,
// the background worker is stopped, and each pass of the queue is run by the test with the time it chooses.

class FakeWebQr implements WhatsappChannelProvider {
  readonly kind = 'WEB_QR' as const;
  handlers: ProviderHandlers | null = null;
  failNext = false;
  readonly sent: { accountId: string; to: string; text: string }[] = [];
  readonly images: { accountId: string; to: string; image: Buffer; caption: string }[] = [];
  private readonly running = new Map<string, LinkSnapshot>();

  available() {
    return { ok: true } as const;
  }
  setHandlers(handlers: ProviderHandlers): void {
    this.handlers = handlers;
  }
  async start(accountId: string, options: { method: LinkMethod }): Promise<void> {
    this.running.set(accountId, { qr: options.method === 'QR' ? '2@fake' : null, pairingCode: null, lastError: null });
  }
  async resume(): Promise<void> {}
  isRunning(accountId: string): boolean {
    return this.running.has(accountId);
  }
  snapshot(accountId: string): LinkSnapshot | null {
    return this.running.get(accountId) ?? null;
  }
  async stop(accountId: string): Promise<void> {
    this.running.delete(accountId);
  }
  async sendText(accountId: string, to: string, text: string): Promise<{ providerMessageId: string | null }> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('socket closed');
    }
    this.sent.push({ accountId, to, text });
    return { providerMessageId: `fake-${this.sent.length}` };
  }
  async sendImage(accountId: string, to: string, image: Buffer, caption: string): Promise<{ providerMessageId: string | null }> {
    this.images.push({ accountId, to, image, caption });
    return { providerMessageId: `fake-image-${this.images.length}` };
  }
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

describe('whatsapp send queue (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let queue: WhatsappMessagesService;
  const fake = new FakeWebQr();
  let owner: ReturnType<typeof client>;
  // The test clock runs a minute ahead of the real one, so a message queued or released during the test (whose
  // not_before is the real time) is always due at the first pass.
  const start = Date.now() + 60_000;
  const at = (seconds: number) => new Date(start + seconds * 1000);
  const rules = { defaultCountryCode: '249', timezone: 'Africa/Khartoum', quietStartHour: 0, quietEndHour: 0, minGapSeconds: 5, maxGapSeconds: 5 };

  beforeAll(async () => {
    const parsed = parseEnv(process.env);
    if (!parsed.ok) throw new Error(parsed.errors.join('; '));
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(WebQrProvider).useValue(fake).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, parsed.env);
    await app.init();
    prisma = app.get(PrismaService);
    queue = app.get(WhatsappMessagesService);
    queue.onModuleDestroy(); // stop the background worker; the test runs each pass itself
    await resetDatabase(prisma);
    owner = client(app, (await staffWithToken(app, prisma, '+249900000911', [{ role: 'OWNER' }])).token);
    await owner.put('/whatsapp/settings', rules).expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  const message = (id: string) => prisma.whatsappMessage.findUniqueOrThrow({ where: { id } });
  const grant = (phone: string, kind: 'SERVICE' | 'MARKETING' = 'SERVICE', status: 'GRANTED' | 'REVOKED' = 'GRANTED') =>
    owner.put('/whatsapp/consents', { phone, kind, status }).expect(200);

  it('keeps the queue to the owner and checks the sending rules', async () => {
    const branchId = (await owner.post('/branches', { code: 'WA3', name: 'WhatsApp queue branch' }).expect(201)).body.id as string;
    const manager = client(app, (await staffWithToken(app, prisma, '+249900000912', [{ role: 'BRANCH_MANAGER', branchId }])).token);
    await manager.get('/whatsapp/messages').expect(403);
    await manager.post('/whatsapp/messages', { to: '0912000001', kind: 'SERVICE', text: 'x' }).expect(403);

    const settings = await owner.get('/whatsapp/settings').expect(200);
    expect(settings.body).toMatchObject({ timezone: 'Africa/Khartoum', quietStartHour: 0, quietEndHour: 0, minGapSeconds: 5, maxGapSeconds: 5 });
    await owner.put('/whatsapp/settings', { ...rules, minGapSeconds: 90, maxGapSeconds: 30 }).expect(400);
    await owner.put('/whatsapp/settings', { ...rules, timezone: 'Mars/Olympus' }).expect(400);
    await owner.put('/whatsapp/settings', { ...rules, quietStartHour: 24 }).expect(400);
  });

  it('queues only for a consenting number, holds without a sending number, and sends once one connects', async () => {
    const refused = await owner.post('/whatsapp/messages', { to: '0912000001', kind: 'SERVICE', text: 'مرحباً' }).expect(422);
    expect(refused.body.error).toBe('NO_SERVICE_CONSENT');
    await grant('0912000001');
    const marketing = await owner.post('/whatsapp/messages', { to: '0912000001', kind: 'MARKETING', text: 'عرض' }).expect(422);
    expect(marketing.body.error).toBe('NO_MARKETING_CONSENT');
    const missingTemplate = await owner
      .post('/whatsapp/messages', { to: '0912000001', kind: 'SERVICE', text: 'x', templateId: '00000000-0000-4000-8000-000000000000' })
      .expect(422);
    expect(missingTemplate.body.error).toBe('TEMPLATE_NOT_FOUND');

    const held = await owner.post('/whatsapp/messages', { to: '0912 000 001', kind: 'SERVICE', text: 'اشتراكك ينتهي غداً' }).expect(201);
    expect(held.body).toMatchObject({ toPhone: '+249912000001', status: 'HELD', reason: 'NO_AUTO_SEND_ACCOUNT', accountId: null, source: 'MANUAL' });

    const accountId = (await owner.post('/whatsapp/accounts', { label: 'Auto', isAutoSend: true }).expect(201)).body.id as string;
    await owner.post(`/whatsapp/accounts/${accountId}/link`, { method: 'QR' }).expect(200);
    await fake.handlers?.onStatus({ accountId, status: 'CONNECTED', phoneNumber: '+249944444444' });

    const released = await owner.post('/whatsapp/messages/release', {}).expect(200);
    expect(released.body).toEqual({ queued: 1, stillHeld: 0 });
    expect(await queue.runOnce(at(1))).toBe(1);
    expect(fake.sent).toEqual([{ accountId, to: '+249912000001', text: 'اشتراكك ينتهي غداً' }]);
    expect(await message(held.body.id)).toMatchObject({ status: 'SENT', accountId, attempts: 1, providerMessageId: 'fake-1', claimedBy: null });

    // The gap: nothing more leaves before the number's next turn.
    const second = await owner.post('/whatsapp/messages', { to: '0912000001', kind: 'SERVICE', text: 'second' }).expect(201);
    expect(second.body).toMatchObject({ status: 'QUEUED', accountId, accountLabel: 'Auto' });
    expect(await queue.runOnce(at(3))).toBe(0);

    const list = await owner.get('/whatsapp/messages').expect(200);
    expect(list.body.counts).toMatchObject({ SENT: 1, QUEUED: 1, HELD: 0 });
    expect(list.body.items[0]).toMatchObject({ id: second.body.id });
    expect((await owner.get('/whatsapp/messages?status=SENT').expect(200)).body.items).toHaveLength(1);
    const accounts = await owner.get('/whatsapp/accounts').expect(200);
    expect(accounts.body.summary).toMatchObject({ connected: 1, capacityToday: 30, sentToday: 1, heldMessages: 0 });
    expect(accounts.body.items[0]).toMatchObject({ id: accountId, sentToday: 1 });

    // The daily limit, then consent withdrawn while the message waits.
    await owner.patch(`/whatsapp/accounts/${accountId}`, { dailyLimit: 1 }).expect(200);
    expect(await queue.runOnce(at(10))).toBe(0);
    expect((await message(second.body.id)).status).toBe('QUEUED');
    await owner.patch(`/whatsapp/accounts/${accountId}`, { dailyLimit: 10 }).expect(200);
    await grant('0912000001', 'SERVICE', 'REVOKED');
    expect(await queue.runOnce(at(20))).toBe(0);
    expect(await message(second.body.id)).toMatchObject({ status: 'CANCELLED', reason: 'CONSENT_WITHDRAWN' });

    const audit = await prisma.auditLog.findMany({ where: { action: 'WHATSAPP_MESSAGE_QUEUED' }, select: { data: true } });
    expect(audit).toHaveLength(2);
    expect(JSON.stringify(audit)).not.toContain('+249912000001');
  });

  it('holds messages while the number is disconnected, releases or cancels them, retries a failed send and never resends an interrupted one', async () => {
    const accountId = (await prisma.whatsappAccount.findFirstOrThrow({ where: { isAutoSend: true } })).id;
    await grant('0912000002');
    const third = (await owner.post('/whatsapp/messages', { to: '0912000002', kind: 'SERVICE', text: 'third' }).expect(201)).body.id as string;

    await fake.handlers?.onStatus({ accountId, status: 'DISCONNECTED', reason: 'CONNECTION_LOST' });
    expect(await queue.runOnce(at(30))).toBe(0);
    expect(await message(third)).toMatchObject({ status: 'HELD', reason: 'ACCOUNT_DISCONNECTED' });
    const fourth = await owner.post('/whatsapp/messages', { to: '0912000002', kind: 'SERVICE', text: 'fourth' }).expect(201);
    expect(fourth.body).toMatchObject({ status: 'HELD', reason: 'ACCOUNT_DISCONNECTED' });
    expect((await owner.post('/whatsapp/messages/release', {}).expect(200)).body).toEqual({ queued: 0, stillHeld: 2 });
    expect((await owner.get('/whatsapp/accounts').expect(200)).body.summary.heldMessages).toBe(2);

    const cancelled = await owner.post(`/whatsapp/messages/${fourth.body.id}/cancel`).expect(200);
    expect(cancelled.body).toMatchObject({ status: 'CANCELLED', reason: 'CANCELLED_BY_STAFF' });
    expect((await owner.post(`/whatsapp/messages/${fourth.body.id}/cancel`).expect(409)).body.error).toBe('NOT_CANCELLABLE');
    await owner.post('/whatsapp/messages/00000000-0000-4000-8000-000000000000/cancel').expect(404);

    // Back online: a failed send waits a minute and tries again.
    await fake.handlers?.onStatus({ accountId, status: 'CONNECTED', phoneNumber: '+249944444444' });
    expect((await owner.post('/whatsapp/messages/release', { ids: [third] }).expect(200)).body).toEqual({ queued: 1, stillHeld: 0 });
    fake.failNext = true;
    expect(await queue.runOnce(at(40))).toBe(0);
    const retrying = await message(third);
    expect(retrying).toMatchObject({ status: 'QUEUED', reason: 'RETRYING', attempts: 1 });
    expect(retrying.notBefore.getTime()).toBe(at(100).getTime());

    // A send cut off by a restart is not repeated.
    const interrupted = await prisma.whatsappMessage.create({
      data: {
        accountId,
        toPhone: '+249912000002',
        consentKind: 'SERVICE',
        source: 'MANUAL',
        body: 'cut off',
        status: 'SENDING',
        claimedBy: 'old-instance',
        claimedUntil: at(45),
      },
    });
    expect(await queue.runOnce(at(50))).toBe(0);
    expect(await message(interrupted.id)).toMatchObject({ status: 'FAILED', reason: 'INTERRUPTED', claimedBy: null });
    // WA-009: release never sends an interrupted message again, even when staff pick it.
    expect((await owner.post('/whatsapp/messages/release', { ids: [interrupted.id] }).expect(200)).body).toEqual({ queued: 0, stillHeld: 0 });
    expect(await message(interrupted.id)).toMatchObject({ status: 'FAILED', reason: 'INTERRUPTED', attempts: 0 });

    // Quiet hours hold the retry; outside them it goes.
    const hour = localHour(at(120), 'Africa/Khartoum');
    await owner.put('/whatsapp/settings', { ...rules, quietStartHour: hour, quietEndHour: (hour + 1) % 24 }).expect(200);
    expect(await queue.runOnce(at(120))).toBe(0);
    expect((await message(third)).status).toBe('QUEUED');
    await owner.put('/whatsapp/settings', rules).expect(200);
    expect(await queue.runOnce(at(120))).toBe(1);
    expect(await message(third)).toMatchObject({ status: 'SENT', attempts: 2, reason: null });
    expect(fake.sent[fake.sent.length - 1]).toEqual({ accountId, to: '+249912000002', text: 'third' });
  });

  it('sends only while this server holds the number, and ignores status from a server that lost it (WA-009)', async () => {
    const account = await prisma.whatsappAccount.findFirstOrThrow({ where: { isAutoSend: true, archivedAt: null } });
    const accountId = account.id;
    expect(account.status).toBe('CONNECTED');
    await grant('+249912000009');
    const queued = await owner.post('/whatsapp/messages', { to: '+249912000009', kind: 'SERVICE', text: 'fenced' }).expect(201);
    expect(queued.body.status).toBe('QUEUED');

    // Another server instance took the number; this one still has its old connection open.
    await prisma.whatsappAccount.update({
      where: { id: accountId },
      data: { leaseOwner: 'other-instance', leaseExpiresAt: new Date(Date.now() + 90_000), nextSendAt: null },
    });
    const sentBefore = fake.sent.length;
    expect(await queue.runOnce(at(300))).toBe(0);
    expect(await message(queued.body.id)).toMatchObject({ status: 'QUEUED', claimedBy: null });
    expect(fake.sent).toHaveLength(sentBefore);
    await owner.post(`/whatsapp/accounts/${accountId}/test-message`, { to: '+249912000009', text: 'x' }).expect(409);
    // A late status from the old connection changes nothing.
    await fake.handlers?.onStatus({ accountId, status: 'DISCONNECTED', reason: 'LATE_CALLBACK' });
    expect((await prisma.whatsappAccount.findUniqueOrThrow({ where: { id: accountId } })).status).toBe('CONNECTED');

    // Back with this instance, it sends.
    await prisma.whatsappAccount.update({
      where: { id: accountId },
      data: { leaseOwner: app.get(WhatsappLease).instanceId, leaseExpiresAt: new Date(Date.now() + 90_000) },
    });
    await fake.start(accountId, { method: 'QR' });
    expect(await queue.runOnce(at(310))).toBe(1);
    expect(await message(queued.body.id)).toMatchObject({ status: 'SENT' });
    expect(fake.sent[fake.sent.length - 1]).toEqual({ accountId, to: '+249912000009', text: 'fenced' });
  });

  it('reads the lease again right before a send and ignores status once the lease has run out (WA-009)', async () => {
    const account = await prisma.whatsappAccount.findFirstOrThrow({ where: { isAutoSend: true, archivedAt: null } });
    const accountId = account.id;
    const instanceId = app.get(WhatsappLease).instanceId;
    const setLease = (leaseOwner: string, ms: number) =>
      prisma.whatsappAccount.update({ where: { id: accountId }, data: { leaseOwner, leaseExpiresAt: new Date(Date.now() + ms), nextSendAt: null } });
    await setLease(instanceId, 90_000);
    await grant('+249912000010');

    // Test message: the number moves to another server after the account was loaded, while the consent is checked.
    const consent = app.get(WhatsappConsentService);
    const original = consent.hasConsent.bind(consent);
    const consentSpy = jest.spyOn(consent, 'hasConsent').mockImplementation(async (...args) => {
      await setLease('other-instance', 90_000);
      return original(...args);
    });
    const sentBefore = fake.sent.length;
    const testsBefore = await prisma.whatsappMessage.count({ where: { source: 'TEST', status: 'SENT' } });
    try {
      await owner.post(`/whatsapp/accounts/${accountId}/test-message`, { to: '+249912000010', text: 'race' }).expect(409);
    } finally {
      consentSpy.mockRestore();
    }
    expect(fake.sent).toHaveLength(sentBefore);
    expect(await prisma.whatsappMessage.count({ where: { source: 'TEST', status: 'SENT' } })).toBe(testsBefore);
    expect(await prisma.whatsappMessage.findFirstOrThrow({ where: { source: 'TEST', body: 'race' } })).toMatchObject({
      status: 'FAILED',
      reason: 'TEST_NOT_SENT',
      claimedBy: null,
    });

    // Status callback: this server still names itself the holder, but its lease has run out and no one took it.
    await setLease(instanceId, -1_000);
    await fake.handlers?.onStatus({ accountId, status: 'DISCONNECTED', reason: 'EXPIRED_LEASE' });
    expect((await prisma.whatsappAccount.findUniqueOrThrow({ where: { id: accountId } })).status).toBe('CONNECTED');

    // Membership image: the lease runs out while the image is being made, so nothing is sent.
    await setLease(instanceId, 90_000);
    const queued = await prisma.whatsappMessage.create({
      data: { accountId, toPhone: '+249912000010', consentKind: 'SERVICE', source: 'AUTOMATION', body: 'welcome', memberCode: '1001' },
    });
    const makeImage = memberCode.memberCodePng;
    const imageSpy = jest.spyOn(memberCode, 'memberCodePng').mockImplementation(async (code: string) => {
      await setLease(instanceId, -1_000);
      return makeImage(code);
    });
    const imagesBefore = fake.images.length;
    try {
      expect(await queue.runOnce(at(400))).toBe(0);
    } finally {
      imageSpy.mockRestore();
    }
    expect(fake.images).toHaveLength(imagesBefore);
    expect(await message(queued.id)).toMatchObject({ status: 'QUEUED', claimedBy: null, attempts: 0 });

    // With the lease renewed, the same message goes out.
    await setLease(instanceId, 90_000);
    expect(await queue.runOnce(at(420))).toBe(1);
    expect(await message(queued.id)).toMatchObject({ status: 'SENT' });
    expect(fake.images[fake.images.length - 1]).toMatchObject({ accountId, to: '+249912000010', caption: 'welcome' });
  });

  it('reserves a test message under the daily limit and send gap, and never resends one whose record failed (WA-009)', async () => {
    const account = await prisma.whatsappAccount.findFirstOrThrow({ where: { isAutoSend: true, archivedAt: null } });
    const accountId = account.id;
    const instanceId = app.get(WhatsappLease).instanceId;
    await prisma.whatsappAccount.update({
      where: { id: accountId },
      data: { leaseOwner: instanceId, leaseExpiresAt: new Date(Date.now() + 90_000), nextSendAt: null, dailyLimit: 30 },
    });
    await grant('+249912000011');
    const testMessage = (text: string) => owner.post(`/whatsapp/accounts/${accountId}/test-message`, { to: '+249912000011', text });

    // Five at once: the first reserves the number's send gap, so exactly one goes out.
    const results = await Promise.all(['a', 'b', 'c', 'd', 'e'].map((text) => testMessage(`burst-${text}`)));
    const accepted = results.filter((result) => result.status === 200);
    expect(accepted).toHaveLength(1);
    const refused = results.filter((result) => result.status !== 200);
    expect(refused.map((result) => [result.status, result.body.error])).toEqual(Array(4).fill([409, 'SEND_GAP']));
    expect(await prisma.whatsappMessage.count({ where: { source: 'TEST', body: { startsWith: 'burst-' } } })).toBe(1);
    expect((await prisma.whatsappAccount.findUniqueOrThrow({ where: { id: accountId } })).nextSendAt?.getTime()).toBeGreaterThan(Date.now());
    // The gap holds for the next one too.
    expect((await testMessage('x').expect(409)).body.error).toBe('SEND_GAP');

    // The daily limit counts every test message reserved today: at the limit, the next one is refused.
    await prisma.whatsappAccount.update({ where: { id: accountId }, data: { nextSendAt: null, dailyLimit: accepted[0]?.body.sentToday as number } });
    expect((await testMessage('over').expect(422)).body.error).toBe('DAILY_LIMIT_REACHED');

    // WhatsApp takes the message but its record cannot be saved: the attempt stays SENDING, then the queue marks
    // it interrupted, and release never sends it again.
    await prisma.whatsappAccount.update({ where: { id: accountId }, data: { nextSendAt: null, dailyLimit: 30 } });
    const accounts = app.get(WhatsappAccountsService);
    const finish = jest.spyOn(accounts as unknown as { finishTestSend: (id: string, data: { status?: string }) => Promise<void> }, 'finishTestSend');
    finish.mockImplementation(async (_id, data) => {
      if (data.status === 'SENT') throw new Error('database unavailable');
    });
    const sentBefore = fake.sent.length;
    try {
      await testMessage('lost-record').expect(500);
    } finally {
      finish.mockRestore();
    }
    expect(fake.sent).toHaveLength(sentBefore + 1);
    const lost = await prisma.whatsappMessage.findFirstOrThrow({ where: { source: 'TEST', body: 'lost-record' } });
    expect(lost).toMatchObject({ status: 'SENDING', attempts: 1 });
    await queue.runOnce(at(600));
    expect(await message(lost.id)).toMatchObject({ status: 'FAILED', reason: 'INTERRUPTED' });
    expect((await owner.post('/whatsapp/messages/release', { ids: [lost.id] }).expect(200)).body).toEqual({ queued: 0, stillHeld: 0 });
    expect(await message(lost.id)).toMatchObject({ status: 'FAILED', reason: 'INTERRUPTED' });
    expect(fake.sent).toHaveLength(sentBefore + 1);
  });

  it('never sends a queued message again when WhatsApp took it but saving the result failed (WA-009)', async () => {
    const account = await prisma.whatsappAccount.findFirstOrThrow({ where: { isAutoSend: true, archivedAt: null } });
    await prisma.whatsappAccount.update({
      where: { id: account.id },
      data: { leaseOwner: app.get(WhatsappLease).instanceId, leaseExpiresAt: new Date(Date.now() + 90_000), nextSendAt: null },
    });
    await grant('+249912000012');
    const queued = await owner.post('/whatsapp/messages', { to: '+249912000012', kind: 'SERVICE', text: 'saved-once' }).expect(201);
    expect(queued.body.status).toBe('QUEUED');

    const markSent = jest.spyOn(queue as unknown as { markSent: () => Promise<void> }, 'markSent').mockRejectedValueOnce(new Error('database unavailable'));
    const sentBefore = fake.sent.length;
    try {
      expect(await queue.runOnce(at(800))).toBe(0);
    } finally {
      markSent.mockRestore();
    }
    // WhatsApp took it once; the failed save is not a failed send, so it is not queued for a retry.
    expect(fake.sent).toHaveLength(sentBefore + 1);
    expect(fake.sent[fake.sent.length - 1]).toEqual({ accountId: account.id, to: '+249912000012', text: 'saved-once' });
    expect(await message(queued.body.id)).toMatchObject({ status: 'FAILED', reason: 'INTERRUPTED', attempts: 1, claimedBy: null });

    // Later passes and a release by staff do not send it again.
    await prisma.whatsappAccount.update({ where: { id: account.id }, data: { nextSendAt: null } });
    await queue.runOnce(at(900));
    expect((await owner.post('/whatsapp/messages/release', { ids: [queued.body.id] }).expect(200)).body).toEqual({ queued: 0, stillHeld: 0 });
    await queue.runOnce(at(1000));
    expect(fake.sent).toHaveLength(sentBefore + 1);
    expect(await message(queued.body.id)).toMatchObject({ status: 'FAILED', reason: 'INTERRUPTED' });
  });
});
