import type { INestApplication } from '@nestjs/common';
import { Prisma } from '@prisma/client';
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

// WA-004 phase 4: automatic messages from outbox events, consumed inside the web service. WA-005: scheduled
// automatic messages, and a registered member's number counts as consenting. The background passes are stopped;
// the test runs each pass itself. CI never connects to WhatsApp.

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

  it('lists every automation off, and checks the template before turning one on', async () => {
    const listed = await owner.get('/whatsapp/automations').expect(200);
    expect(listed.body).toEqual([
      expect.objectContaining({ trigger: 'MEMBER_CREATED', kind: 'EVENT', eventType: 'member.created', category: 'WELCOME', enabled: false, templateId: null, delayMinutes: 10, sentLast30Days: 0, waiting: 0 }),
      expect.objectContaining({ trigger: 'SUBSCRIPTION_SOLD', kind: 'EVENT', eventType: 'membership.subscription.sold', category: 'PAYMENT_CONFIRMATION', enabled: false }),
      expect.objectContaining({ trigger: 'SUBSCRIPTION_EXPIRING', kind: 'SCHEDULE', eventType: null, category: 'RENEWAL_REMINDER', enabled: false }),
      expect.objectContaining({ trigger: 'SUBSCRIPTION_EXPIRED', kind: 'SCHEDULE', category: 'RENEWAL_REMINDER' }),
      expect.objectContaining({ trigger: 'MEMBER_WIN_BACK', kind: 'SCHEDULE', category: 'INVITATION' }),
      expect.objectContaining({ trigger: 'MEMBER_INACTIVE', kind: 'SCHEDULE', category: 'ATTENDANCE' }),
      expect.objectContaining({ trigger: 'MEMBER_BIRTHDAY', kind: 'SCHEDULE', category: 'GENERAL' }),
      expect.objectContaining({ trigger: 'BOOKING_CONFIRMED', kind: 'EVENT', eventType: 'services.booking.confirmed', category: 'BOOKING', enabled: false }),
      expect.objectContaining({ trigger: 'BOOKING_REMINDER', kind: 'SCHEDULE', category: 'BOOKING', enabled: false }),
      expect.objectContaining({ trigger: 'SUBSCRIPTION_TRANSFERRED_OUT', kind: 'EVENT', eventType: 'membership.subscription.transferred_out', category: 'GENERAL', enabled: false }),
      expect.objectContaining({ trigger: 'SUBSCRIPTION_TRANSFERRED_IN', kind: 'EVENT', eventType: 'membership.subscription.transferred_in', category: 'GENERAL', enabled: false }),
      expect.objectContaining({ trigger: 'SUBSCRIPTION_CHANGED', kind: 'EVENT', eventType: 'membership.subscription.changed', category: 'GENERAL', enabled: false }),
      expect.objectContaining({ trigger: 'SUBSCRIPTION_CANCELLED', kind: 'EVENT', eventType: 'membership.subscription.cancelled', category: 'GENERAL', enabled: false }),
      expect.objectContaining({ trigger: 'INSTALMENT_DUE_SOON', kind: 'SCHEDULE', eventType: null, category: 'INSTALMENT', enabled: false }),
      expect.objectContaining({ trigger: 'INSTALMENT_OVERDUE', kind: 'SCHEDULE', eventType: null, category: 'INSTALMENT', enabled: false }),
      expect.objectContaining({ trigger: 'INVITE_CREATED', kind: 'EVENT', eventType: 'crm.lead.invite_created', category: 'INVITATION', enabled: false, delayMinutes: 10 }),
      expect.objectContaining({ trigger: 'INVITE_VISITED', kind: 'EVENT', eventType: 'crm.lead.invite_visited', category: 'INVITATION', enabled: false }),
      expect.objectContaining({ trigger: 'INVITE_RATING', kind: 'EVENT', eventType: 'crm.lead.invite_rating', category: 'INVITATION', enabled: false, delayMinutes: 120 }),
    ]);
    expect((await owner.put('/whatsapp/automations/MEMBER_CREATED', { enabled: true }).expect(422)).body.error).toBe('TEMPLATE_REQUIRED');
    expect((await owner.put('/whatsapp/automations/MEMBER_CREATED', { enabled: true, templateId: paymentId }).expect(422)).body.error).toBe('TEMPLATE_CATEGORY_MISMATCH');
    await owner.put('/whatsapp/automations/NOT_A_TRIGGER', { enabled: false }).expect(400);
    await owner.put('/whatsapp/automations/MEMBER_CREATED', { delayMinutes: 5000 }).expect(400);
    const payment = await owner.put('/whatsapp/automations/SUBSCRIPTION_SOLD', { templateId: paymentId }).expect(200);
    expect(payment.body).toMatchObject({ enabled: false, templateId: paymentId, templateName: 'تأكيد الدفع', enabledAt: null });
    expect(await automations.runOnce()).toBe(0);
  });

  it('welcomes only members registered after it was turned on, once per event, and a stop withdraws consent when due', async () => {
    const before = await createMember('عضو قديم', '+249912100001');
    const on = await owner.put('/whatsapp/automations/MEMBER_CREATED', { enabled: true, templateId: welcomeId, delayMinutes: 0 }).expect(200);
    expect(on.body).toMatchObject({ enabled: true, templateName: 'ترحيب' });
    expect(on.body.enabledAt).not.toBeNull();
    // Staying on keeps the original time.
    const again = await owner.put('/whatsapp/automations/MEMBER_CREATED', { enabled: true }).expect(200);
    expect(again.body.enabledAt).toBe(on.body.enabledAt);

    const withdrawn = await createMember('سارة أحمد', '+249912100002');
    expect(await automations.runOnce()).toBe(2);
    const oldEvent = await prisma.outboxEvent.findFirstOrThrow({ where: { eventType: 'member.created', aggregateId: before } });
    expect(oldEvent.status).toBe('DELIVERED');
    expect(await prisma.whatsappMessage.count({ where: { toPhone: '+249912100001' } })).toBe(0);

    const queued = await prisma.whatsappMessage.findFirstOrThrow({ where: { toPhone: '+249912100002' } });
    const memberNo = (await prisma.member.findUniqueOrThrow({ where: { id: withdrawn } })).memberNo;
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
    const event = await prisma.outboxEvent.findFirstOrThrow({ where: { eventType: 'member.created', aggregateId: withdrawn } });
    await automations.handle('MEMBER_CREATED', { ...event, leaseToken: 'x', leaseExpiresAt: new Date() } as unknown as ClaimedOutboxEvent);
    expect(await prisma.whatsappMessage.count({ where: { toPhone: '+249912100002' } })).toBe(1);

    // With a connected number: a member's number counts as consenting with nothing recorded, and the member who
    // withdrew consent before the message was due is skipped.
    const accountId = (await owner.post('/whatsapp/accounts', { label: 'Auto', isAutoSend: true }).expect(201)).body.id as string;
    await owner.post(`/whatsapp/accounts/${accountId}/link`, { method: 'QR' }).expect(200);
    await fake.handlers?.onStatus({ accountId, status: 'CONNECTED', phoneNumber: '+249955555555' });
    await owner.put('/whatsapp/consents', { phone: '+249912100002', kind: 'SERVICE', status: 'REVOKED' }).expect(200);
    await createMember('عمر', '+249912100003');
    expect(await prisma.whatsappConsent.count({ where: { phone: '+249912100003' } })).toBe(0);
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
        { toPhone: '+249912100002', status: 'CANCELLED', reason: 'CONSENT_WITHDRAWN' },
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
  it('queues scheduled messages once per occasion: before and after a subscription ends, come-back, absence and birthday', async () => {
    const bad = await owner.put('/whatsapp/settings', { defaultCountryCode: '249', expiryReminderDays: 0 }).expect(400);
    expect(bad.body).toBeDefined();
    const settings = await owner
      .put('/whatsapp/settings', { defaultCountryCode: '249', expiryReminderDays: 5, winBackDays: 7, inactiveDays: 14, automationHour: 10 })
      .expect(200);
    expect(settings.body).toMatchObject({ expiryReminderDays: 5, winBackDays: 7, inactiveDays: 14, automationHour: 10 });

    const template = async (name: string, category: string, body: string) =>
      (await owner.post('/whatsapp/templates', { name, category, body }).expect(201)).body.id as string;
    const reminder = await template('قبل الانتهاء', 'RENEWAL_REMINDER', 'باقي {days} أيام على نهاية {package} يوم {end_date}');
    const ended = await template('بعد الانتهاء', 'RENEWAL_REMINDER', 'انتهى اشتراكك في {package} يا {name}');
    const comeBack = await template('العودة', 'INVITATION', 'نفتقدك يا {name}، جدد اشتراكك');
    const absence = await template('الغياب', 'ATTENDANCE', 'لم نرك منذ مدة يا {name}');
    const birthday = await template('الميلاد', 'GENERAL', 'كل عام وأنت بخير يا {name}');
    for (const [trigger, templateId] of [
      ['SUBSCRIPTION_EXPIRING', reminder],
      ['SUBSCRIPTION_EXPIRED', ended],
      ['MEMBER_WIN_BACK', comeBack],
      ['MEMBER_INACTIVE', absence],
      ['MEMBER_BIRTHDAY', birthday],
    ] as const) {
      await owner.put(`/whatsapp/automations/${trigger}`, { enabled: true, templateId }).expect(200);
    }

    const plan = await prisma.plan.create({ data: { name: 'شهري', durationDays: 30, price: new Prisma.Decimal(100) } });
    const subscribe = (memberId: string, start: string, end: string) =>
      prisma.subscription.create({
        data: {
          memberId,
          planId: plan.id,
          soldAtBranchId: branchId,
          startDate: new Date(`${start}T00:00:00.000Z`),
          endDate: new Date(`${end}T00:00:00.000Z`),
          listPrice: new Prisma.Decimal(100),
          price: new Prisma.Decimal(100),
          currency: 'SDG',
          access: 'HOME_BRANCH',
          allowedBranchIds: [],
          maxFreezeDays: 30,
        },
      });
    const visit = (memberId: string, subscriptionId: string, at: string) =>
      prisma.accessDecision.create({ data: { branchId, memberId, subscriptionId, method: 'MANUAL', result: 'ALLOWED', reason: 'OK', decidedAt: new Date(at) } });

    // "Today" is 2027-03-10 in Khartoum.
    const now = new Date('2027-03-10T09:00:00.000Z');
    const expiring = await createMember('ليلى', '+249912200001');
    const expiringSub = await subscribe(expiring, '2027-02-14', '2027-03-15');
    const renewed = await createMember('مجدي', '+249912200002');
    await subscribe(renewed, '2027-02-14', '2027-03-15');
    await subscribe(renewed, '2027-03-16', '2027-04-14');
    const expired = await createMember('هالة', '+249912200003');
    await subscribe(expired, '2027-02-08', '2027-03-09');
    const lapsed = await createMember('ياسر', '+249912200004');
    await subscribe(lapsed, '2027-02-01', '2027-03-02');
    const absent = await createMember('نادر', '+249912200005');
    const absentSub = await subscribe(absent, '2027-02-01', '2027-04-30');
    await visit(absent, absentSub.id, '2027-02-24T10:00:00.000Z');
    const back = await createMember('رنا', '+249912200006');
    const backSub = await subscribe(back, '2027-02-01', '2027-04-30');
    await visit(back, backSub.id, '2027-02-24T10:00:00.000Z');
    await visit(back, backSub.id, '2027-03-05T10:00:00.000Z');
    const born = await createMember('سلمى', '+249912200007');
    await prisma.member.update({ where: { id: born }, data: { birthDate: new Date('1995-03-10T00:00:00.000Z') } });

    expect(await automations.runScheduled(now)).toBe(5);
    // A second pass the same day adds nothing.
    expect(await automations.runScheduled(new Date(now.getTime() + 15 * 60_000))).toBe(0);

    const scheduledMessages = await prisma.whatsappMessage.findMany({
      where: { automationKey: { not: null } },
      select: { toPhone: true, automationTrigger: true, automationKey: true, consentKind: true, body: true },
      orderBy: { toPhone: 'asc' },
    });
    expect(scheduledMessages).toEqual([
      { toPhone: '+249912200001', automationTrigger: 'SUBSCRIPTION_EXPIRING', automationKey: `SUBSCRIPTION_EXPIRING:${expiringSub.id}:2027-03-15`, consentKind: 'SERVICE', body: 'باقي 5 أيام على نهاية شهري يوم 2027-03-15' },
      { toPhone: '+249912200003', automationTrigger: 'SUBSCRIPTION_EXPIRED', automationKey: expect.any(String), consentKind: 'SERVICE', body: 'انتهى اشتراكك في شهري يا هالة' },
      { toPhone: '+249912200004', automationTrigger: 'MEMBER_WIN_BACK', automationKey: expect.any(String), consentKind: 'MARKETING', body: 'نفتقدك يا ياسر، جدد اشتراكك' },
      { toPhone: '+249912200005', automationTrigger: 'MEMBER_INACTIVE', automationKey: `MEMBER_INACTIVE:${absent}:2027-02-24`, consentKind: 'SERVICE', body: 'لم نرك منذ مدة يا نادر' },
      { toPhone: '+249912200007', automationTrigger: 'MEMBER_BIRTHDAY', automationKey: `MEMBER_BIRTHDAY:${born}:2027`, consentKind: 'SERVICE', body: 'كل عام وأنت بخير يا سلمى' },
    ]);

    const listed = await owner.get('/whatsapp/automations').expect(200);
    const byTrigger = new Map((listed.body as { trigger: string; sentLast30Days: number; waiting: number }[]).map((item) => [item.trigger, item]));
    expect(byTrigger.get('MEMBER_CREATED')?.sentLast30Days).toBe(1);
    expect(byTrigger.get('MEMBER_BIRTHDAY')?.waiting).toBe(1);
  });

  it('sends the welcome with the member number as a QR image when asked, and only the welcome can', async () => {
    expect((await owner.put('/whatsapp/automations/SUBSCRIPTION_SOLD', { attachMemberCode: true }).expect(422)).body.error).toBe('MEMBER_CODE_NOT_SUPPORTED');
    await owner.put('/whatsapp/automations/MEMBER_CREATED', { attachMemberCode: 'yes' }).expect(400);
    const on = await owner.put('/whatsapp/automations/MEMBER_CREATED', { enabled: true, attachMemberCode: true, delayMinutes: 0 }).expect(200);
    expect(on.body).toMatchObject({ enabled: true, supportsMemberCode: true, attachMemberCode: true });
    const listed = (await owner.get('/whatsapp/automations').expect(200)).body as { trigger: string; supportsMemberCode: boolean; attachMemberCode: boolean }[];
    expect(listed.find((item) => item.trigger === 'SUBSCRIPTION_SOLD')).toMatchObject({ supportsMemberCode: false, attachMemberCode: false });

    // Earlier tests left member events waiting while the welcome was off; a pass takes ten, so drain them all.
    const drain = async () => {
      for (let pass = 0; pass < 20; pass += 1) if ((await automations.runOnce()) === 0) return;
    };
    const memberId = await createMember('ليلى حسن', '+249912300001');
    await drain();
    const memberNo = (await prisma.member.findUniqueOrThrow({ where: { id: memberId } })).memberNo;
    const queued = await prisma.whatsappMessage.findFirstOrThrow({ where: { toPhone: '+249912300001' } });
    expect(queued).toMatchObject({ automationTrigger: 'MEMBER_CREATED', memberCode: String(memberNo), status: 'QUEUED' });

    const account = await prisma.whatsappAccount.findFirstOrThrow({ where: { isAutoSend: true } });
    await prisma.whatsappAccount.update({ where: { id: account.id }, data: { nextSendAt: null } });
    const textsBefore = fake.sent.length;
    await queue.runOnce(new Date(Date.now() + 60_000));
    expect((await prisma.whatsappMessage.findUniqueOrThrow({ where: { id: queued.id } })).status).toBe('SENT');
    // One message: the image with the welcome text as its caption, and no separate text.
    expect(fake.sent).toHaveLength(textsBefore);
    expect(fake.images).toHaveLength(1);
    expect(fake.images[0]).toMatchObject({ accountId: account.id, to: '+249912300001', caption: `أهلاً ليلى في ARIMAS GYM، رقم عضويتك ${memberNo}` });
    const png = fake.images[0]?.image ?? Buffer.alloc(0);
    expect(png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);

    // Switched off, the next welcome is text only.
    const off = await owner.put('/whatsapp/automations/MEMBER_CREATED', { attachMemberCode: false }).expect(200);
    expect(off.body).toMatchObject({ enabled: true, attachMemberCode: false });
    await createMember('خالد', '+249912300002');
    await drain();
    expect((await prisma.whatsappMessage.findFirstOrThrow({ where: { toPhone: '+249912300002' } })).memberCode).toBeNull();
  });

  it('reaches every target of a scheduled message, past the first 500 (WA-009)', async () => {
    const count = 510;
    await prisma.member.createMany({
      data: Array.from({ length: count }, (_, i) => ({
        homeBranchId: branchId,
        fullName: `عضو ${i}`,
        phone: `+2499125${String(i).padStart(5, '0')}`,
        birthDate: new Date('1990-09-21T00:00:00.000Z'),
      })),
    });
    // "Today" is 2027-09-21 in Khartoum; only the birthday automation has targets then.
    expect(await automations.runScheduled(new Date('2027-09-21T09:00:00.000Z'))).toBe(count);
    const birthdays = await prisma.whatsappMessage.count({
      where: { automationTrigger: 'MEMBER_BIRTHDAY', automationKey: { endsWith: ':2027' }, toPhone: { startsWith: '+2499125' } },
    });
    expect(birthdays).toBe(count);
    // A second pass adds nothing.
    expect(await automations.runScheduled(new Date('2027-09-21T09:20:00.000Z'))).toBe(0);
  }, 120_000);

  it('reaches every subscription and absence target past the first 500, leaving out only renewals and returns (WA-009)', async () => {
    // "Today" is 2027-11-10 in Khartoum. Settings from the scheduled test: reminder 5 days before the end, absence
    // after 14 days, so the dates are: expiring 2027-11-15, expired 2027-11-09, last visit 2027-10-27.
    const count = 505;
    const renewedAt = new Set([0, 250, 499, 500, 504]); // spread across the first page and past it
    const returnedAt = new Set([1, 251, 498, 501, 502, 503, 504]);
    const plan = await prisma.plan.create({ data: { name: 'شهري 500', durationDays: 30, price: new Prisma.Decimal(100) } });
    const day = (date: string) => new Date(`${date}T00:00:00.000Z`);
    const sub = (memberId: string, start: string, end: string) => ({
      memberId,
      planId: plan.id,
      soldAtBranchId: branchId,
      startDate: day(start),
      endDate: day(end),
      listPrice: new Prisma.Decimal(100),
      price: new Prisma.Decimal(100),
      currency: 'SDG',
      access: 'HOME_BRANCH' as const,
      allowedBranchIds: [],
      maxFreezeDays: 30,
    });
    const members = async (prefix: string) =>
      prisma.member.createManyAndReturn({
        data: Array.from({ length: count }, (_, i) => ({ homeBranchId: branchId, fullName: `عضو ${prefix}${i}`, phone: `+249912${prefix}${String(i).padStart(5, '0')}` })),
        select: { id: true, phone: true },
      });
    const expiring = await members('6');
    const expired = await members('7');
    const absent = await members('8');
    await prisma.subscription.createMany({
      data: [
        ...expiring.map((member) => sub(member.id, '2027-10-17', '2027-11-15')),
        ...expiring.filter((_, i) => renewedAt.has(i)).map((member) => sub(member.id, '2027-11-16', '2027-12-15')),
        ...expired.map((member) => sub(member.id, '2027-10-11', '2027-11-09')),
        ...expired.filter((_, i) => renewedAt.has(i)).map((member) => sub(member.id, '2027-11-10', '2027-12-09')),
      ],
    });
    const absentSubs = await prisma.subscription.createManyAndReturn({
      data: absent.map((member) => sub(member.id, '2027-10-01', '2027-12-31')),
      select: { id: true, memberId: true },
    });
    const visit = (memberId: string, subscriptionId: string, at: string) => ({
      branchId,
      memberId,
      subscriptionId,
      method: 'MANUAL' as const,
      result: 'ALLOWED' as const,
      reason: 'OK' as const,
      decidedAt: new Date(at),
    });
    await prisma.accessDecision.createMany({
      data: [
        ...absentSubs.map((row) => visit(row.memberId, row.id, '2027-10-27T10:00:00.000Z')),
        ...absentSubs.filter((_, i) => returnedAt.has(i)).map((row) => visit(row.memberId, row.id, '2027-11-01T10:00:00.000Z')),
      ],
    });

    const expected = (list: { phone: string | null }[], skip: Set<number>) =>
      list.filter((_, i) => !skip.has(i)).map((member) => member.phone as string).sort();
    const queuedPhones = async (trigger: string, prefix: string) =>
      (
        await prisma.whatsappMessage.findMany({
          where: { automationTrigger: trigger as never, toPhone: { startsWith: `+249912${prefix}` } },
          select: { toPhone: true },
        })
      )
        .map((row) => row.toPhone)
        .sort();

    const total = (count - renewedAt.size) * 2 + (count - returnedAt.size);
    expect(await automations.runScheduled(new Date('2027-11-10T09:00:00.000Z'))).toBe(total);
    // Every target once, and no one else: renewals and members who came back are the only ones left out.
    expect(await queuedPhones('SUBSCRIPTION_EXPIRING', '6')).toEqual(expected(expiring, renewedAt));
    expect(await queuedPhones('SUBSCRIPTION_EXPIRED', '7')).toEqual(expected(expired, renewedAt));
    expect(await queuedPhones('MEMBER_INACTIVE', '8')).toEqual(expected(absent, returnedAt));
    // A second pass adds nothing.
    expect(await automations.runScheduled(new Date('2027-11-10T09:20:00.000Z'))).toBe(0);
  }, 300_000);
});
