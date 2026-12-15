import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { parseEnv } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';
import { WhatsappAutomationsService } from '../src/whatsapp/automations.service';
import { WhatsappMessagesService } from '../src/whatsapp/messages.service';
import type { LinkMethod, LinkSnapshot, ProviderHandlers, WhatsappChannelProvider } from '../src/whatsapp/providers/provider';
import { WebQrProvider } from '../src/whatsapp/providers/web-qr.provider';
import { resetDatabase, staffWithToken } from './helpers';

// WA-008: a WhatsApp number can belong to a branch; that branch's automatic messages go out from it while it is
// connected, and the auto-send number covers the rest. The background passes are stopped; the test runs each
// pass itself. CI never connects to WhatsApp.

class FakeWebQr implements WhatsappChannelProvider {
  readonly kind = 'WEB_QR' as const;
  handlers: ProviderHandlers | null = null;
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
  async sendText(): Promise<{ providerMessageId: string | null }> {
    return { providerMessageId: 'fake' };
  }
  async sendImage(): Promise<{ providerMessageId: string | null }> {
    return { providerMessageId: 'fake-image' };
  }
}

function client(app: INestApplication, token: string) {
  const http = () => request(app.getHttpServer());
  return {
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}) => http().post(url).set('Authorization', `Bearer ${token}`).send(body),
    put: (url: string, body: object = {}) => http().put(url).set('Authorization', `Bearer ${token}`).send(body),
    patch: (url: string, body: object = {}) => http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
  };
}

describe('whatsapp branch numbers (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let automations: WhatsappAutomationsService;
  const fake = new FakeWebQr();
  let owner: ReturnType<typeof client>;
  let mainId: string;
  let northId: string;
  let closedId: string;
  let autoId: string;
  let northNumberId: string;

  beforeAll(async () => {
    const parsed = parseEnv(process.env);
    if (!parsed.ok) throw new Error(parsed.errors.join('; '));
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(WebQrProvider).useValue(fake).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, parsed.env);
    await app.init();
    prisma = app.get(PrismaService);
    automations = app.get(WhatsappAutomationsService);
    await automations.onModuleDestroy(); // the test runs each pass itself
    app.get(WhatsappMessagesService).onModuleDestroy();
    await resetDatabase(prisma);
    owner = client(app, (await staffWithToken(app, prisma, '+249900000981', [{ role: 'OWNER' }])).token);
    mainId = (await owner.post('/branches', { code: 'BN1', name: 'الرئيسي' }).expect(201)).body.id as string;
    northId = (await owner.post('/branches', { code: 'BN2', name: 'الشمال' }).expect(201)).body.id as string;
    closedId = (await owner.post('/branches', { code: 'BN3', name: 'مغلق' }).expect(201)).body.id as string;
    await prisma.branch.update({ where: { id: closedId }, data: { isActive: false } });
    await owner
      .put('/whatsapp/settings', { defaultCountryCode: '249', timezone: 'Africa/Khartoum', quietStartHour: 0, quietEndHour: 0, minGapSeconds: 5, maxGapSeconds: 5 })
      .expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  const connect = async (accountId: string, phone: string) => {
    await owner.post(`/whatsapp/accounts/${accountId}/link`, { method: 'QR' }).expect(200);
    await fake.handlers?.onStatus({ accountId, status: 'CONNECTED', phoneNumber: phone });
  };

  // Several passes, since one pass handles a batch of events.
  const drain = async () => {
    for (let i = 0; i < 20; i += 1) if ((await automations.runOnce()) === 0) return;
  };

  it('assigns a number to an active branch only, and clears it', async () => {
    const created = await owner.post('/whatsapp/accounts', { label: 'الشمال', branchId: northId }).expect(201);
    northNumberId = created.body.id as string;
    expect(created.body).toMatchObject({ branchId: northId, isAutoSend: false });
    expect((await owner.post('/whatsapp/accounts', { label: 'مغلق', branchId: closedId }).expect(422)).body.error).toBe('BRANCH_NOT_FOUND');
    await owner.post('/whatsapp/accounts', { label: 'خطأ', branchId: 'not-a-uuid' }).expect(400);

    const cleared = await owner.patch(`/whatsapp/accounts/${northNumberId}`, { branchId: null }).expect(200);
    expect(cleared.body.branchId).toBeNull();
    const again = await owner.patch(`/whatsapp/accounts/${northNumberId}`, { branchId: northId }).expect(200);
    expect(again.body.branchId).toBe(northId);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'WHATSAPP_ACCOUNT_UPDATED', entityId: northNumberId }, orderBy: { createdAt: 'desc' } });
    expect(audit.data).toMatchObject({ changed: ['branchId'], branchId: northId });

    const listed = await owner.get('/whatsapp/accounts').expect(200);
    expect(listed.body.items).toEqual([expect.objectContaining({ id: northNumberId, branchId: northId })]);
  });

  it("sends a branch's automatic messages from its own connected number, else from the auto-send number", async () => {
    autoId = (await owner.post('/whatsapp/accounts', { label: 'تلقائي', isAutoSend: true }).expect(201)).body.id as string;
    await connect(autoId, '+249955000001');
    await connect(northNumberId, '+249955000002');
    const templateId = (await owner.post('/whatsapp/templates', { name: 'ترحيب', category: 'WELCOME', body: 'أهلاً {name} في {branch_name}' }).expect(201)).body.id as string;
    await owner.put('/whatsapp/automations/MEMBER_CREATED', { enabled: true, templateId, delayMinutes: 0 }).expect(200);

    await owner.post('/members', { fullName: 'عضو الشمال', phone: '+249912800001', homeBranchId: northId }).expect(201);
    await owner.post('/members', { fullName: 'عضو الرئيسي', phone: '+249912800002', homeBranchId: mainId }).expect(201);
    await drain();
    const north = await prisma.whatsappMessage.findFirstOrThrow({ where: { toPhone: '+249912800001' } });
    const main = await prisma.whatsappMessage.findFirstOrThrow({ where: { toPhone: '+249912800002' } });
    expect(north).toMatchObject({ accountId: northNumberId, status: 'QUEUED' });
    expect(north.body).toBe('أهلاً عضو في الشمال');
    expect(main).toMatchObject({ accountId: autoId, status: 'QUEUED' });

    // The branch number disconnected: its members' messages go out from the auto-send number instead.
    await fake.handlers?.onStatus({ accountId: northNumberId, status: 'DISCONNECTED', reason: 'connection_lost' });
    await owner.post('/members', { fullName: 'عضو آخر', phone: '+249912800003', homeBranchId: northId }).expect(201);
    await drain();
    expect(await prisma.whatsappMessage.findFirstOrThrow({ where: { toPhone: '+249912800003' } })).toMatchObject({ accountId: autoId, status: 'QUEUED' });
  });
});
