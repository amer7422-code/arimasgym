import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { addDays, localMidnightUtc, todayIn } from '../src/common/dates';
import { parseEnv } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';
import { WhatsappAutomationsService } from '../src/whatsapp/automations.service';
import { WhatsappDailySummaryService } from '../src/whatsapp/daily-summary.service';
import { WhatsappMessagesService } from '../src/whatsapp/messages.service';
import type { LinkMethod, LinkSnapshot, ProviderHandlers, WhatsappChannelProvider } from '../src/whatsapp/providers/provider';
import { WebQrProvider } from '../src/whatsapp/providers/web-qr.provider';
import { resetDatabase, staffWithToken } from './helpers';

// WA-007: the club's daily summary to staff the owner chooses. The background passes are stopped; the test runs
// each pass itself with a chosen time. CI never connects to WhatsApp.

const TZ = 'Africa/Khartoum';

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
  async sendImage(): Promise<{ providerMessageId: string | null }> {
    throw new Error('the daily summary sends no image');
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

// A moment tomorrow at the given local hour, so the summary covers today (when the test data was made).
function tomorrowAt(hour: number): Date {
  const tomorrow = addDays(todayIn(TZ), 1);
  return new Date(localMidnightUtc(tomorrow, TZ).getTime() + hour * 3_600_000);
}

describe('whatsapp daily summary (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let summary: WhatsappDailySummaryService;
  let queue: WhatsappMessagesService;
  const fake = new FakeWebQr();
  let owner: ReturnType<typeof client>;
  let ownerId: string;
  let managerId: string;
  let kioskId: string;
  let receptionist: ReturnType<typeof client>;
  let mainId: string;
  let northId: string;

  beforeAll(async () => {
    const parsed = parseEnv(process.env);
    if (!parsed.ok) throw new Error(parsed.errors.join('; '));
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(WebQrProvider).useValue(fake).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, parsed.env);
    await app.init();
    prisma = app.get(PrismaService);
    summary = app.get(WhatsappDailySummaryService);
    queue = app.get(WhatsappMessagesService);
    await app.get(WhatsappAutomationsService).onModuleDestroy(); // the test runs each pass itself
    queue.onModuleDestroy();
    await resetDatabase(prisma);
    const ownerStaff = await staffWithToken(app, prisma, '+249900000971', [{ role: 'OWNER' }]);
    ownerId = ownerStaff.userId;
    owner = client(app, ownerStaff.token);
    mainId = (await owner.post('/branches', { code: 'DS1', name: 'الرئيسي' }).expect(201)).body.id as string;
    northId = (await owner.post('/branches', { code: 'DS2', name: 'الشمال' }).expect(201)).body.id as string;
    managerId = (await staffWithToken(app, prisma, '+249900000972', [{ role: 'BRANCH_MANAGER', branchId: northId }])).userId;
    kioskId = (await staffWithToken(app, prisma, '+249900000973', [{ role: 'KIOSK', branchId: mainId }])).userId;
    receptionist = client(app, (await staffWithToken(app, prisma, '+249900000974', [{ role: 'RECEPTIONIST', branchId: mainId }])).token);
    await owner
      .put('/whatsapp/settings', { defaultCountryCode: '249', timezone: TZ, quietStartHour: 0, quietEndHour: 0, minGapSeconds: 5, maxGapSeconds: 5 })
      .expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  it('starts off with nobody chosen, lists active staff without kiosks, and checks the choice', async () => {
    const read = await owner.get('/whatsapp/daily-summary').expect(200);
    expect(read.body).toMatchObject({ enabled: false, hour: 9, timezone: TZ, sentLast30Days: 0, waiting: 0 });
    expect(read.body.preview).toContain('فرع الرئيسي:');
    expect(read.body.preview).toContain('فرع الشمال:');
    const ids = (read.body.recipients as { userId: string }[]).map((r) => r.userId);
    expect(ids).toEqual(expect.arrayContaining([ownerId, managerId]));
    expect(ids).not.toContain(kioskId);
    expect(read.body.recipients).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: ownerId, allBranches: true, branchNames: [], roles: ['OWNER'], phoneEnding: '0971', selected: false }),
        expect.objectContaining({ userId: managerId, allBranches: false, branchNames: ['الشمال'], roles: ['BRANCH_MANAGER'] }),
      ]),
    );

    expect((await owner.put('/whatsapp/daily-summary', { userIds: [kioskId] }).expect(422)).body.error).toBe('RECIPIENT_NOT_STAFF');
    await owner.put('/whatsapp/daily-summary', { hour: 24 }).expect(400);
    await owner.put('/whatsapp/daily-summary', { userIds: ['not-a-uuid'] }).expect(400);
    await receptionist.get('/whatsapp/daily-summary').expect(403);
    await receptionist.put('/whatsapp/daily-summary', { enabled: true }).expect(403);

    // Off, nothing is queued whatever the time.
    expect(await summary.runOnce(tomorrowAt(12), true)).toBe(0);
  });

  it('sends each chosen person one summary a day of their own branches, from the summary hour', async () => {
    await owner.post('/members', { fullName: 'عضو الرئيسي', phone: '+249912700001', homeBranchId: mainId }).expect(201);
    await owner.post('/members', { fullName: 'عضو الشمال 1', phone: '+249912700002', homeBranchId: northId }).expect(201);
    await owner.post('/members', { fullName: 'عضو الشمال 2', phone: '+249912700003', homeBranchId: northId }).expect(201);

    const accountId = (await owner.post('/whatsapp/accounts', { label: 'Auto', isAutoSend: true }).expect(201)).body.id as string;
    await owner.post(`/whatsapp/accounts/${accountId}/link`, { method: 'QR' }).expect(200);
    await fake.handlers?.onStatus({ accountId, status: 'CONNECTED', phoneNumber: '+249955555556' });

    const on = await owner.put('/whatsapp/daily-summary', { enabled: true, hour: 9, userIds: [ownerId, managerId, ownerId] }).expect(200);
    expect(on.body.enabled).toBe(true);
    expect((on.body.recipients as { userId: string; selected: boolean }[]).filter((r) => r.selected).map((r) => r.userId).sort()).toEqual([managerId, ownerId].sort());
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'WHATSAPP_DAILY_SUMMARY_UPDATED' }, orderBy: { createdAt: 'desc' } });
    expect(audit.actorUserId).toBe(ownerId);

    // Before the hour nothing goes; from the hour one message per person, and a second pass adds nothing.
    expect(await summary.runOnce(tomorrowAt(8), true)).toBe(0);
    expect(await summary.runOnce(tomorrowAt(10), true)).toBe(2);
    expect(await summary.runOnce(tomorrowAt(11), true)).toBe(0);

    const day = todayIn(TZ);
    const ownerMessage = await prisma.whatsappMessage.findUniqueOrThrow({ where: { automationKey: `DAILY_SUMMARY:${ownerId}:${day}` } });
    const managerMessage = await prisma.whatsappMessage.findUniqueOrThrow({ where: { automationKey: `DAILY_SUMMARY:${managerId}:${day}` } });
    expect(ownerMessage).toMatchObject({ toPhone: '+249900000971', source: 'SUMMARY', consentKind: 'SERVICE', status: 'QUEUED', accountId });
    expect(ownerMessage.body).toContain(`ملخص ARIMAS GYM ليوم ${day}`);
    expect(ownerMessage.body).toContain('فرع الرئيسي:\n• أعضاء جدد: 1');
    expect(ownerMessage.body).toContain('فرع الشمال:\n• أعضاء جدد: 2');
    expect(managerMessage.body).toContain('فرع الشمال:\n• أعضاء جدد: 2');
    expect(managerMessage.body).not.toContain('الرئيسي');

    // Staff numbers need no recorded consent; a recorded refusal stops it.
    await owner.put('/whatsapp/consents', { phone: '+249900000972', kind: 'SERVICE', status: 'REVOKED' }).expect(200);
    for (let i = 0; i < 3; i += 1) {
      await prisma.whatsappAccount.update({ where: { id: accountId }, data: { nextSendAt: null } });
      await queue.runOnce(new Date(tomorrowAt(10).getTime() + 60_000 * (i + 1)));
    }
    const outcomes = await prisma.whatsappMessage.findMany({ where: { source: 'SUMMARY' }, select: { toPhone: true, status: true, reason: true } });
    expect(outcomes).toEqual(
      expect.arrayContaining([
        { toPhone: '+249900000971', status: 'SENT', reason: null },
        { toPhone: '+249900000972', status: 'CANCELLED', reason: 'CONSENT_WITHDRAWN' },
      ]),
    );
    expect(fake.sent).toEqual([{ accountId, to: '+249900000971', text: expect.stringContaining('ملخص ARIMAS GYM') }]);

    const read = await owner.get('/whatsapp/daily-summary').expect(200);
    expect(read.body).toMatchObject({ sentLast30Days: 1, waiting: 0 });
  });
});
