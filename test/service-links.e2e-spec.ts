import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// SRV-03: services linked to the rest of the app — freeze-days services raise the freeze limit (included or sold on
// their own), a specialist on approved leave has no free times, the bell shows bookings waiting or not marked,
// confirmed bookings feed WhatsApp, and the period report.
describe('service links (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};

  const dayPlus = (n: number) => new Date(Date.now() + 2 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
  const D = dayPlus(2);
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}, key?: string) => {
      const r = http().post(url).set('Authorization', `Bearer ${token}`);
      return (key ? r.set('Idempotency-Key', key) : r).send(body);
    },
    put: (url: string, body: object) => http().put(url).set('Authorization', `Bearer ${token}`).send(body),
  });
  const sell = (token: string, body: object = {}) => as(token).post(`/subscriptions/${ids.sub}/freeze-days`, {
    branchId: ids.a, serviceId: ids.freeze, payments: [{ method: 'CARD', amount: '7600.00' }], ...body,
  }, idem());
  const maxFreeze = async () => (await prisma.subscription.findUniqueOrThrow({ where: { id: ids.sub } })).maxFreezeDays;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (await staffWithToken(app, prisma, '+249961000001', [{ role: 'OWNER' }])).token;
    ids.a = (await as(tok.owner).post('/branches', { code: 'LNK', name: 'فرع الربط' }).expect(201)).body.id;
    const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Khartoum', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    await as(tok.owner).post('/finance/periods', { branchId: ids.a, name: 'Service links test period', startsOn: localDate, endsOn: localDate }).expect(201);
    const manager = await staffWithToken(app, prisma, '+249961000002', [{ role: 'BRANCH_MANAGER', branchId: ids.a }]);
    tok.manager = manager.token;
    ids.manager = manager.userId;
    tok.rec = (await staffWithToken(app, prisma, '+249961000003', [{ role: 'RECEPTIONIST', branchId: ids.a }])).token;
    const trainer = await staffWithToken(app, prisma, '+249961000004', [{ role: 'TRAINER', branchId: ids.a }]);
    tok.trainer = trainer.token;
    ids.trainer = trainer.userId;
    tok.accountant = (await staffWithToken(app, prisma, '+249961000005', [{ role: 'ACCOUNTANT', branchId: ids.a }])).token;
    await as(tok.owner).put('/service-settings', { enabled: true }).expect(200);
    ids.freeze = (await as(tok.owner).post('/services', { name: 'تجميد إضافي', price: '7600.00', kind: 'FREEZE_DAYS', freezeDays: 10 }).expect(201)).body.id;
    ids.massage = (await as(tok.manager).post('/services', {
      name: 'مساج', price: '15000.00', branchId: ids.a, slotIntervalMinutes: 60, sessionMinutes: 60, capacity: 1,
    }).expect(201)).body.id;
    ids.plan = (await as(tok.owner).post('/plans', { name: 'باقة مع تجميد', durationDays: 30, price: '20000.00', access: 'HOME_BRANCH', branchId: ids.a }).expect(201)).body.id;
    await as(tok.owner).put(`/plans/${ids.plan}/services`, { services: [{ serviceId: ids.freeze, quantity: 1 }] }).expect(200);
    ids.member = (await as(tok.rec).post('/members', { fullName: 'عضو الربط', phone: '+249961000101', homeBranchId: ids.a }).expect(201)).body.id;
    ids.sub = (await as(tok.rec).post('/subscriptions', { memberId: ids.member, planId: ids.plan, branchId: ids.a }, idem()).expect(201)).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('raises the freeze limit when an included freeze-days service is used, and lowers it when the use is undone', async () => {
    const before = await maxFreeze();
    const use = await as(tok.rec).post(`/subscriptions/${ids.sub}/service-uses`, { serviceId: ids.freeze, branchId: ids.a }, idem()).expect(201);
    expect(await maxFreeze()).toBe(before + 10);
    expect((await prisma.serviceUse.findUniqueOrThrow({ where: { id: use.body.id } })).freezeDaysAdded).toBe(10);
    await as(tok.manager).post(`/service-uses/${use.body.id}/reverse`, { reason: 'سُجّل بالخطأ' }).expect(200);
    expect(await maxFreeze()).toBe(before);
  });

  it('refuses to undo an included freeze-days use once those days were already used', async () => {
    const before = await maxFreeze();
    const use = await as(tok.rec).post(`/subscriptions/${ids.sub}/service-uses`, { serviceId: ids.freeze, branchId: ids.a }, idem()).expect(201);
    await prisma.subscription.update({ where: { id: ids.sub }, data: { frozenDaysUsed: before + 5 } });
    const refused = await as(tok.manager).post(`/service-uses/${use.body.id}/reverse`, { reason: 'تجربة' }).expect(409);
    expect(refused.body.message).toContain('FREEZE_DAYS_USED');
    expect(await maxFreeze()).toBe(before + 10);
    await prisma.subscription.update({ where: { id: ids.sub }, data: { frozenDaysUsed: 0 } });
  });

  it('sells freeze days on their own: invoice to service revenue, payment in full, raised limit', async () => {
    const before = await maxFreeze();
    await sell(tok.trainer).expect(403);
    await sell(tok.accountant).expect(403);
    await sell(tok.rec, { payments: [{ method: 'CARD', amount: '7000.00' }] }).expect(400);
    await sell(tok.rec, { discount: '600.00', payments: [{ method: 'CARD', amount: '7000.00' }] }).expect(403);
    const sold = await sell(tok.rec);
    expect(sold.status).toBe(201);
    expect(sold.body).toMatchObject({ serviceName: 'تجميد إضافي', freezeDaysAdded: 10, maxFreezeDays: before + 10, total: '7600.00', currency: 'SDG' });
    expect(sold.body.invoiceNo).toEqual(expect.any(String));
    const sale = await prisma.serviceSale.findUniqueOrThrow({ where: { id: sold.body.saleId }, include: { invoice: true } });
    expect(sale.invoice).toMatchObject({ source: 'SERVICE_SALE', memberId: ids.member });
    expect(await maxFreeze()).toBe(before + 10);

    const discounted = await sell(tok.manager, { discount: '600.00', payments: [{ method: 'BANK_TRANSFER', amount: '3000.00' }, { method: 'CARD', amount: '4000.00' }] }).expect(201);
    expect(discounted.body).toMatchObject({ total: '7000.00', maxFreezeDays: before + 20 });

    await as(tok.owner).put('/service-settings', { formLayout: { buttons: { freezeSale: 'HIDDEN' } } }).expect(200);
    await sell(tok.rec).expect(403);
    await as(tok.owner).put('/service-settings', { formLayout: { buttons: { freezeSale: 'SHOWN' } } }).expect(200);
  });

  it('shows no free times with a specialist on approved leave that day', async () => {
    await as(tok.manager).put(`/services/${ids.massage}/specialists`, { userIds: [ids.trainer] }).expect(200);
    const url = `/service-bookings/availability?branchId=${ids.a}&serviceId=${ids.massage}&date=${D}&specialistId=${ids.trainer}`;
    expect((await as(tok.rec).get(url).expect(200)).body.slots[10]).toMatchObject({ available: true });
    const profile = await prisma.employeeProfile.create({ data: { fullName: 'مدرب الربط', userId: ids.trainer } });
    const type = await prisma.leaveType.create({ data: { name: 'Annual (links test)', color: '#0ea5e9' } });
    const leave = await prisma.leaveRequest.create({ data: {
      employeeProfileId: profile.id, branchId: ids.a, leaveTypeId: type.id, startsOn: new Date(`${D}T00:00:00Z`), endsOn: new Date(`${D}T00:00:00Z`),
      days: 1, paid: true, reason: 'إجازة', status: 'APPROVED', requestedById: ids.trainer, decidedById: ids.manager, decidedAt: new Date(),
    } });
    const away = await as(tok.rec).get(url).expect(200);
    expect(away.body.slots[10]).toMatchObject({ available: false, reason: 'SPECIALIST_AWAY' });
    await as(tok.rec).post('/service-bookings', { branchId: ids.a, serviceId: ids.massage, date: D, memberId: ids.member, start: '10:00', specialistId: ids.trainer }, idem()).expect(409);
    await prisma.leaveRequest.delete({ where: { id: leave.id } });
    expect((await as(tok.rec).get(url).expect(200)).body.slots[10]).toMatchObject({ available: true });
  });

  it('announces a confirmed member booking for WhatsApp and lists app bookings waiting in the bell', async () => {
    const booked = await as(tok.rec).post('/service-bookings', { branchId: ids.a, serviceId: ids.massage, date: D, memberId: ids.member, start: '12:00' }, idem()).expect(201);
    const events = await prisma.outboxEvent.findMany({ where: { eventType: 'services.booking.confirmed' } });
    expect(events.map((e) => (e.payload as { bookingId: string }).bookingId)).toContain(booked.body.id);

    await prisma.serviceBooking.update({ where: { id: booked.body.id }, data: { status: 'PENDING', source: 'MEMBER_APP' } });
    const bell = await as(tok.rec).get('/notifications').expect(200);
    const waiting = (bell.body.items as { kind: string; count?: number; branchId: string | null }[]).find((i) => i.kind === 'bookings.waiting_confirmation');
    expect(waiting).toMatchObject({ count: 1, branchId: ids.a });
    const accountant = await as(tok.accountant).get('/notifications').expect(200);
    expect((accountant.body.items as { kind: string }[]).some((i) => i.kind.startsWith('bookings.'))).toBe(false);

    await as(tok.rec).post(`/service-bookings/${booked.body.id}/confirm`).expect(200);
    const after = await prisma.outboxEvent.count({ where: { eventType: 'services.booking.confirmed' } });
    expect(after).toBe(events.length + 1);
  });

  it('reports bookings, revenue and freeze sales for a period to those who may see reports', async () => {
    const from = dayPlus(-1);
    const to = dayPlus(3);
    await as(tok.rec).get(`/service-bookings/report?branchId=${ids.a}&from=${from}&to=${to}`).expect(403);
    await as(tok.accountant).get(`/service-bookings/report?branchId=${ids.a}&from=${from}&to=${to}`).expect(403);
    await as(tok.manager).get(`/service-bookings/report?branchId=${ids.a}&from=${dayPlus(-200)}&to=${to}`).expect(400);
    const report = await as(tok.manager).get(`/service-bookings/report?branchId=${ids.a}&from=${from}&to=${to}`).expect(200);
    expect(report.body).toMatchObject({ from, to, currency: 'SDG', byStatus: { CONFIRMED: 1 }, revenue: '15000.00', freezeSales: { count: 2, days: 20, total: '14600.00' } });
    expect(report.body.byService).toEqual([expect.objectContaining({ serviceId: ids.massage, bookings: 1, completed: 0, revenue: '15000.00' })]);
  });
});
