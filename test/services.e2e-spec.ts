import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// SRV-01: services, categories, services included in packages, and their use at the desk (PKG-02 D7-D10, D13).
describe('services and included services (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}, key?: string) => {
      const r = http().post(url).set('Authorization', `Bearer ${token}`);
      return (key ? r.set('Idempotency-Key', key) : r).send(body);
    },
    put: (url: string, body: object) => http().put(url).set('Authorization', `Bearer ${token}`).send(body),
    patch: (url: string, body: object) => http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
    del: (url: string) => http().delete(url).set('Authorization', `Bearer ${token}`),
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (await staffWithToken(app, prisma, '+249950000001', [{ role: 'OWNER' }])).token;
    ids.a = (await as(tok.owner).post('/branches', { code: 'SRVA', name: 'فرع أ' }).expect(201)).body.id;
    ids.b = (await as(tok.owner).post('/branches', { code: 'SRVB', name: 'فرع ب' }).expect(201)).body.id;
    const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Khartoum', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    await as(tok.owner).post('/finance/periods', { branchId: ids.a, name: 'Services test period', startsOn: localDate, endsOn: localDate }).expect(201);
    await as(tok.owner).post('/finance/periods', { branchId: ids.b, name: 'Services test period', startsOn: localDate, endsOn: localDate }).expect(201);
    tok.manager = (await staffWithToken(app, prisma, '+249950000002', [{ role: 'BRANCH_MANAGER', branchId: ids.a }])).token;
    tok.rec = (await staffWithToken(app, prisma, '+249950000003', [{ role: 'RECEPTIONIST', branchId: ids.a }])).token;
    tok.recB = (await staffWithToken(app, prisma, '+249950000004', [{ role: 'RECEPTIONIST', branchId: ids.b }])).token;
    ids.plan = (await as(tok.owner).post('/plans', { name: 'شهري مع خدمات', durationDays: 30, price: '30000.00', access: 'HOME_BRANCH' }).expect(201)).body.id;
    ids.branchPlan = (await as(tok.owner).post('/plans', { name: 'باقة الفرع أ', durationDays: 30, price: '20000.00', access: 'HOME_BRANCH', branchId: ids.a }).expect(201)).body.id;
    ids.member = (await as(tok.rec).post('/members', { fullName: 'عضو الخدمات', phone: '+249950000101', homeBranchId: ids.a }).expect(201)).body.id;
    ids.member2 = (await as(tok.rec).post('/members', { fullName: 'عضو ثان', phone: '+249950000102', homeBranchId: ids.a }).expect(201)).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('is off until the owner turns it on in Settings', async () => {
    expect((await as(tok.rec).get('/service-settings').expect(200)).body).toMatchObject({ enabled: false, layout: { rules: { useNoteRequired: false } } });
    await as(tok.owner).post('/services', { name: 'InBody', price: '5000.00' }).expect(409);
    await as(tok.manager).put('/service-settings', { enabled: true }).expect(403);
    await as(tok.owner).put('/service-settings', { formLayout: { fields: { capacity: 'REQUIRED' } } }).expect(400);
    const on = await as(tok.owner).put('/service-settings', { enabled: true, formLayout: { fields: { description: 'REQUIRED' } } }).expect(200);
    expect(on.body).toMatchObject({ enabled: true, layout: { fields: { description: 'REQUIRED', image: 'OPTIONAL' } } });
    expect(await prisma.auditLog.count({ where: { action: 'SERVICE_SETTINGS_UPDATED' } })).toBe(1);
  });

  it('categories are the owner\'s and unique by name', async () => {
    await as(tok.manager).post('/service-categories', { name: 'علاج طبيعي' }).expect(403);
    ids.cat = (await as(tok.owner).post('/service-categories', { name: 'علاج طبيعي', color: '#0f766e' }).expect(201)).body.id;
    await as(tok.owner).post('/service-categories', { name: 'علاج طبيعي ' }).expect(409);
    const list = await as(tok.rec).get('/service-categories').expect(200);
    expect(list.body).toEqual([expect.objectContaining({ id: ids.cat, name: 'علاج طبيعي', activeServices: 0 })]);
  });

  it('services for every branch are the owner\'s; a manager manages their own branch\'s', async () => {
    await as(tok.owner).post('/services', { name: 'InBody', price: '5000.00' }).expect(400); // description required by the layout
    const inbody = await as(tok.owner).post('/services', { name: 'InBody', price: '5000.00', description: 'قياس تركيب الجسم', slotIntervalMinutes: 15, categoryId: ids.cat }).expect(201);
    ids.inbody = inbody.body.id;
    expect(inbody.body).toMatchObject({ branchId: null, kind: 'SESSION', effectiveSessionMinutes: 15, currency: 'SDG', bookable: true, category: { name: 'علاج طبيعي' } });
    await as(tok.owner).post('/services', { name: 'inbody', price: '1.00', description: 'x' }).expect(409);
    await as(tok.manager).post('/services', { name: 'مساج', price: '15000.00', description: 'x' }).expect(403);
    await as(tok.manager).post('/services', { name: 'مساج', price: '15000.00', description: 'x', branchId: ids.b }).expect(403);
    ids.massage = (await as(tok.manager).post('/services', { name: 'مساج', price: '15000.00', description: 'جلسة مساج', branchId: ids.a, sessionMinutes: 50 }).expect(201)).body.id;
    await as(tok.rec).post('/services', { name: 'حجامة', price: '17000.00', description: 'x', branchId: ids.a }).expect(403);
    await as(tok.owner).post('/services', { name: 'تجميد إضافي', price: '7600.00', description: 'x', kind: 'FREEZE_DAYS' }).expect(400);
    const freeze = await as(tok.owner).post('/services', { name: 'تجميد إضافي', price: '7600.00', description: '+10 أيام', kind: 'FREEZE_DAYS', freezeDays: 10 }).expect(201);
    expect(freeze.body).toMatchObject({ kind: 'FREEZE_DAYS', freezeDays: 10, bookable: false });

    const atA = (await as(tok.rec).get(`/services?branchId=${ids.a}`).expect(200)).body as { id: string; priceAtBranch: unknown }[];
    expect(atA.map((s) => s.id).sort()).toEqual([ids.inbody, ids.massage, freeze.body.id].sort());
    expect(atA.find((s) => s.id === ids.inbody)?.priceAtBranch).toEqual({ branchId: ids.a, price: '5000.00', currency: 'SDG' });
    const atB = (await as(tok.recB).get(`/services?branchId=${ids.b}`).expect(200)).body as { id: string }[];
    expect(atB.map((s) => s.id)).not.toContain(ids.massage);
    await as(tok.recB).get(`/services/${ids.massage}`).expect(404);
    await as(tok.recB).get(`/services?branchId=${ids.a}`).expect(403);

    await as(tok.manager).put(`/services/${ids.inbody}/branch-prices/${ids.a}`, { price: '4000.00' }).expect(403);
    await as(tok.owner).put(`/services/${ids.inbody}/branch-prices/${ids.b}`, { price: '4500.00' }).expect(200);
    expect((await as(tok.recB).get(`/services/${ids.inbody}?branchId=${ids.b}`).expect(200)).body.priceAtBranch).toEqual({ branchId: ids.b, price: '4500.00', currency: 'SDG' });
    const summary = await as(tok.rec).get(`/services/summary?branchId=${ids.a}`).expect(200);
    expect(summary.body).toMatchObject({ enabled: true, activeServices: 3, inactiveServices: 0, activeCategories: 1 });
  });

  it('a package for every branch includes only services for every branch', async () => {
    await as(tok.owner).put(`/plans/${ids.plan}/services`, { services: [{ serviceId: ids.massage, quantity: 2 }] }).expect(400);
    await as(tok.manager).put(`/plans/${ids.plan}/services`, { services: [{ serviceId: ids.inbody, quantity: 2 }] }).expect(403);
    await as(tok.owner).put(`/plans/${ids.plan}/services`, { services: [{ serviceId: ids.inbody, quantity: 2 }, { serviceId: ids.inbody, quantity: 1 }] }).expect(400);
    const set = await as(tok.owner).put(`/plans/${ids.plan}/services`, { services: [{ serviceId: ids.inbody, quantity: 2 }] }).expect(200);
    expect(set.body.services).toEqual([expect.objectContaining({ serviceId: ids.inbody, name: 'InBody', quantity: 2 })]);
    await as(tok.owner).put(`/plans/${ids.branchPlan}/services`, { services: [{ serviceId: ids.inbody, quantity: 1 }, { serviceId: ids.massage, quantity: 3 }] }).expect(200);
    const plans = (await as(tok.rec).get(`/plans?branchId=${ids.a}`).expect(200)).body as { id: string; includedServices: unknown[] }[];
    expect(plans.find((p) => p.id === ids.plan)?.includedServices).toEqual([{ serviceId: ids.inbody, name: 'InBody', quantity: 2 }]);
    expect((await as(tok.rec).get(`/plans/${ids.plan}/services`).expect(200)).body.services).toHaveLength(1);
  });

  it('a sale copies the package\'s services; later package edits never change it', async () => {
    const sale = await as(tok.rec).post('/subscriptions', { memberId: ids.member, planId: ids.plan, branchId: ids.a }, idem()).expect(201);
    ids.sub = sale.body.id;
    await as(tok.owner).put(`/plans/${ids.plan}/services`, { services: [{ serviceId: ids.inbody, quantity: 5 }] }).expect(200);
    const balances = await as(tok.rec).get(`/members/${ids.member}/service-balances?branchId=${ids.a}`).expect(200);
    expect(balances.body).toMatchObject({ enabled: true, can: { redeem: true, reverse: false }, redeemOnProfile: true });
    expect(balances.body.subscriptions).toEqual([
      expect.objectContaining({ subscriptionId: ids.sub, state: 'ACTIVE', services: [expect.objectContaining({ serviceId: ids.inbody, total: 2, used: 0, remaining: 2, blockedReason: null })] }),
    ]);
  });

  it('the desk records a use; the balance and the rules decide (D8, D13)', async () => {
    await as(tok.recB).post(`/subscriptions/${ids.sub}/service-uses`, { serviceId: ids.inbody, branchId: ids.b }, idem()).expect(404);
    await as(tok.rec).post(`/subscriptions/${ids.sub}/service-uses`, { serviceId: ids.massage, branchId: ids.a }, idem()).expect(400);
    const key = idem();
    const first = await as(tok.rec).post(`/subscriptions/${ids.sub}/service-uses`, { serviceId: ids.inbody, branchId: ids.a, note: 'قياس شهري' }, key).expect(201);
    expect(first.body).toMatchObject({ serviceName: 'InBody', remaining: 1, note: 'قياس شهري', reversedAt: null });
    const replay = await as(tok.rec).post(`/subscriptions/${ids.sub}/service-uses`, { serviceId: ids.inbody, branchId: ids.a, note: 'قياس شهري' }, key).expect(201);
    expect(replay.headers['idempotent-replay']).toBe('true');
    ids.use = first.body.id;
    await as(tok.rec).post(`/subscriptions/${ids.sub}/service-uses`, { serviceId: ids.inbody, branchId: ids.a }, idem()).expect(201);
    const none = await as(tok.rec).post(`/subscriptions/${ids.sub}/service-uses`, { serviceId: ids.inbody, branchId: ids.a }, idem()).expect(409);
    expect(none.body.message).toContain('NO_UNITS_LEFT');
    expect(await prisma.auditLog.count({ where: { action: 'SERVICE_USED' } })).toBe(2);
    // Entry sessions are not consumed by a use.
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: ids.sub } })).remainingSessions).toBeNull();
  });

  it('a manager reverses a use once, with a reason', async () => {
    await as(tok.rec).post(`/service-uses/${ids.use}/reverse`, { reason: 'سجل خطأ' }).expect(403);
    await as(tok.manager).post(`/service-uses/${ids.use}/reverse`, { reason: '' }).expect(400);
    const back = await as(tok.manager).post(`/service-uses/${ids.use}/reverse`, { reason: 'سجل خطأ' }).expect(200);
    expect(back.body).toMatchObject({ remaining: 1, reversalReason: 'سجل خطأ' });
    await as(tok.manager).post(`/service-uses/${ids.use}/reverse`, { reason: 'مرة أخرى' }).expect(409);
    await expect(prisma.$executeRawUnsafe(`DELETE FROM "service_uses" WHERE "id" = '${ids.use}'`)).rejects.toThrow();
    await expect(prisma.$executeRawUnsafe(`UPDATE "service_uses" SET "note" = 'x' WHERE "id" = '${ids.use}'`)).rejects.toThrow();
  });

  it('a frozen or cancelled subscription cannot use its services; a branch service only at its branch', async () => {
    await as(tok.manager).post(`/subscriptions/${ids.sub}/freeze`, {}).expect(200);
    const frozen = await as(tok.rec).post(`/subscriptions/${ids.sub}/service-uses`, { serviceId: ids.inbody, branchId: ids.a }, idem()).expect(409);
    expect(frozen.body.message).toContain('SUBSCRIPTION_FROZEN');
    const view = await as(tok.rec).get(`/members/${ids.member}/service-balances?branchId=${ids.a}`).expect(200);
    expect(view.body.subscriptions[0].services[0].blockedReason).toBe('SUBSCRIPTION_FROZEN');

    const sale = await as(tok.rec).post('/subscriptions', { memberId: ids.member2, planId: ids.branchPlan, branchId: ids.a }, idem()).expect(201);
    await as(tok.rec).post(`/subscriptions/${sale.body.id}/service-uses`, { serviceId: ids.massage, branchId: ids.a }, idem()).expect(201);
    await as(tok.manager).post(`/subscriptions/${sale.body.id}/cancel`, { reason: 'طلب العضو' }).expect(200);
    const cancelled = await as(tok.rec).post(`/subscriptions/${sale.body.id}/service-uses`, { serviceId: ids.massage, branchId: ids.a }, idem()).expect(409);
    expect(cancelled.body.message).toContain('NO_VALID_SUBSCRIPTION');
  });

  it('a service an active package includes cannot be turned off', async () => {
    const refused = await as(tok.owner).patch(`/services/${ids.inbody}`, { isActive: false }).expect(409);
    expect(refused.body.message).toContain('شهري مع خدمات');
    await as(tok.owner).put(`/plans/${ids.plan}/services`, { services: [] }).expect(200);
    await as(tok.owner).put(`/plans/${ids.branchPlan}/services`, { services: [{ serviceId: ids.massage, quantity: 3 }] }).expect(200);
    await as(tok.owner).patch(`/services/${ids.inbody}`, { isActive: false }).expect(200);
    await as(tok.owner).put(`/plans/${ids.plan}/services`, { services: [{ serviceId: ids.inbody, quantity: 1 }] }).expect(400);
    // Turning services off stops new uses but keeps every balance.
    await as(tok.owner).put('/service-settings', { enabled: false }).expect(200);
    await as(tok.rec).post(`/subscriptions/${ids.sub}/service-uses`, { serviceId: ids.inbody, branchId: ids.a }, idem()).expect(409);
    expect(await prisma.subscriptionServiceBalance.count()).toBe(3);
  });
});
