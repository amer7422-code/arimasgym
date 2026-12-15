import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { parseEnv } from '../src/config/env';
import type { ClaimedOutboxEvent } from '../src/events/outbox.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { WhatsappAutomationsService } from '../src/whatsapp/automations.service';
import { WhatsappMessagesService } from '../src/whatsapp/messages.service';
import type { LinkMethod, LinkSnapshot, ProviderHandlers, WhatsappChannelProvider } from '../src/whatsapp/providers/provider';
import { WebQrProvider } from '../src/whatsapp/providers/web-qr.provider';
import { resetDatabase, staffWithToken } from './helpers';

// WA-004 phase 4: automatic messages from outbox events, consumed inside the web service. The background passes
// are stopped; the test runs each pass itself. CI never connects to WhatsApp.

class FakeWebQr implements WhatsappChannelProvider {
  readonly kind = 'WEB_QR' as const;
  handlers: ProviderHandlers | null = null;
  readonly sent: { accountId: string; to: string; text: string }[] = [];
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
    this.sent.push({ accountId, to, text });
    return { providerMessageId: `fake-${this.sent.length}` };
  }
}

function client(app: INestApplication, token: string) {
  const http = () => request(app.getHttpServer());
  return {
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}) => http().post(url).set('Authorization', `Bearer ${token}`).send(body),
    put: (url: string, body: object = {}) => http().put(url).set('Authorization', `Bearer ${token}`).send(body),
  };
}

describe('whatsapp automations on events (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let automations: WhatsappAutomationsService;
  let queue: WhatsappMessagesService;
  const fake = new FakeWebQr();
  let owner: ReturnType<typeof client>;
  let branchId: string;
  let welcomeId: string;
  let paymentId: string;

  beforeAll(async () => {
    const parsed = parseEnv(process.env);
    if (!parsed.ok) throw new Error(parsed.errors.join('; '));
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(WebQrProvider).useValue(fake).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, parsed.env);
    await app.init();
    prisma = app.get(PrismaService);
    automations = app.get(WhatsappAutomationsService);
    queue = app.get(WhatsappMessagesService);
    await automations.onModuleDestroy(); // the test runs each pass itself
    queue.onModuleDestroy();
    await resetDatabase(prisma);
    owner = client(app, (await staffWithToken(app, prisma, '+249900000921', [{ role: 'OWNER' }])).token);
    branchId = (await owner.post('/branches', { code: 'WA4', name: 'فرع الأتمتة' }).expect(201)).body.id as string;
    await owner
      .put('/whatsapp/settings', { defaultCountryCode: '249', timezone: 'Africa/Khartoum', quietStartHour: 0, quietEndHour: 0, minGapSeconds: 5, maxGapSeconds: 5 })
      .expect(200);
    welcomeId = (await owner.post('/whatsapp/templates', { name: 'ترحيب', category: 'WELCOME', body: 'أهلاً {name} في {gym_name}، رقم عضويتك {barcode}' }).expect(201)).body.id as string;
    paymentId = (await owner.post('/whatsapp/templates', { name: 'تأكيد الدفع', category: 'PAYMENT_CONFIRMATION', body: 'تم تفعيل {package} حتى {end_date}' }).expect(201)).body.id as string;
  });

  afterAll(async () => {
    await app.close();
  });

  const createMember = async (fullName: string, phone: string) =>
    (await owner.post('/members', { fullName, phone, homeBranchId: branchId }).expect(201)).body.id as string;

  it('lists both automations off, and checks the template before turning one on', async () => {
    const listed = await owner.get('/whatsapp/automations').expect(200);
    expect(listed.body).toEqual([
      expect.objectContaining({ trigger: 'MEMBER_CREATED', eventType: 'member.created', category: 'WELCOME', enabled: false, templateId: null, delayMinutes: 10 }),
      expect.objectContaining({ trigger: 'SUBSCRIPTION_SOLD', eventType: 'membership.subscription.sold', category: 'PAYMENT_CONFIRMATION', enabled: false }),
    ]);
    expect((await owner.put('/whatsapp/automations/MEMBER_CREATED', { enabled: true }).expect(422)).body.error).toBe('TEMPLATE_REQUIRED');
    expect((await owner.put('/whatsapp/automations/MEMBER_CREATED', { enabled: true, templateId: paymentId }).expect(422)).body.error).toBe('TEMPLATE_CATEGORY_MISMATCH');
    await owner.put('/whatsapp/automations/NOT_A_TRIGGER', { enabled: false }).expect(400);
    await owner.put('/whatsapp/automations/MEMBER_CREATED', { delayMinutes: 5000 }).expect(400);
    const payment = await owner.put('/whatsapp/automations/SUBSCRIPTION_SOLD', { templateId: paymentId }).expect(200);
    expect(payment.body).toMatchObject({ enabled: false, templateId: paymentId, templateName: 'تأكيد الدفع', enabledAt: null });
    expect(await automations.runOnce()).toBe(0);
  });

  it('welcomes only members registered after it was turned on, once per event, and the queue checks consent when due', async () => {
    const before = await createMember('عضو قديم', '+249912100001');
    const on = await owner.put('/whatsapp/automations/MEMBER_CREATED', { enabled: true, templateId: welcomeId, delayMinutes: 0 }).expect(200);
    expect(on.body).toMatchObject({ enabled: true, templateName: 'ترحيب' });
    expect(on.body.enabledAt).not.toBeNull();
    // Staying on keeps the original time.
    const again = await owner.put('/whatsapp/automations/MEMBER_CREATED', { enabled: true }).expect(200);
    expect(again.body.enabledAt).toBe(on.body.enabledAt);

    const noConsent = await createMember('سارة أحمد', '+249912100002');
    expect(await automations.runOnce()).toBe(2);
    const oldEvent = await prisma.outboxEvent.findFirstOrThrow({ where: { eventType: 'member.created', aggregateId: before } });
    expect(oldEvent.status).toBe('DELIVERED');
    expect(await prisma.whatsappMessage.count({ where: { toPhone: '+249912100001' } })).toBe(0);

    const queued = await prisma.whatsappMessage.findFirstOrThrow({ where: { toPhone: '+249912100002' } });
    const memberNo = (await prisma.member.findUniqueOrThrow({ where: { id: noConsent } })).memberNo;
    expect(queued).toMatchObject({
      source: 'AUTOMATION',
      automationTrigger: 'MEMBER_CREATED',
      consentKind: 'SERVICE',
      templateId: welcomeId,
      status: 'HELD',
      reason: 'NO_AUTO_SEND_ACCOUNT',
      body: `أهلاً سارة في ARIMAS GYM، رقم عضويتك ${memberNo}`,
    });

    // A redelivered event adds nothing.
    const event = await prisma.outboxEvent.findFirstOrThrow({ where: { eventType: 'member.created', aggregateId: noConsent } });
    await automations.handle('MEMBER_CREATED', { ...event, leaseToken: 'x', leaseExpiresAt: new Date() } as unknown as ClaimedOutboxEvent);
    expect(await prisma.whatsappMessage.count({ where: { toPhone: '+249912100002' } })).toBe(1);

    // With a connected number: the member without consent is cancelled when due, the one with consent receives it.
    const accountId = (await owner.post('/whatsapp/accounts', { label: 'Auto', isAutoSend: true }).expect(201)).body.id as string;
    await owner.post(`/whatsapp/accounts/${accountId}/link`, { method: 'QR' }).expect(200);
    await fake.handlers?.onStatus({ accountId, status: 'CONNECTED', phoneNumber: '+249955555555' });
    await owner.put('/whatsapp/consents', { phone: '+249912100003', kind: 'SERVICE', status: 'GRANTED' }).expect(200);
    await createMember('عمر', '+249912100003');
    expect(await automations.runOnce()).toBe(1);
    expect((await prisma.whatsappMessage.findFirstOrThrow({ where: { toPhone: '+249912100003' } })).status).toBe('QUEUED');

    await owner.post('/whatsapp/messages/release', {}).expect(200);
    const later = new Date(Date.now() + 60_000);
    await queue.runOnce(later);
    await prisma.whatsappAccount.update({ where: { id: accountId }, data: { nextSendAt: null } });
    await queue.runOnce(new Date(later.getTime() + 10_000));
    const outcomes = await prisma.whatsappMessage.findMany({ where: { source: 'AUTOMATION' }, select: { toPhone: true, status: true, reason: true } });
    expect(outcomes).toEqual(
      expect.arrayContaining([
        { toPhone: '+249912100002', status: 'CANCELLED', reason: 'NO_CONSENT' },
        { toPhone: '+249912100003', status: 'SENT', reason: null },
      ]),
    );
    expect(fake.sent).toEqual([{ accountId, to: '+249912100003', text: expect.stringContaining('أهلاً عمر في ARIMAS GYM') }]);

    // Turned off: new members' events wait in the outbox and nothing is queued.
    await owner.put('/whatsapp/automations/MEMBER_CREATED', { enabled: false }).expect(200);
    const afterOff = await createMember('بعد الإيقاف', '+249912100004');
    expect(await automations.runOnce()).toBe(0);
    expect((await prisma.outboxEvent.findFirstOrThrow({ where: { eventType: 'member.created', aggregateId: afterOff } })).status).toBe('PENDING');

    const audit = await prisma.auditLog.count({ where: { action: 'WHATSAPP_AUTOMATION_UPDATED' } });
    expect(audit).toBe(4);
  });
});
