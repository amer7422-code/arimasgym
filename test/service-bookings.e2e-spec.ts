import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// SRV-02: service bookings — free times, members and walk-ins, free units from packages, payment now or at arrival,
// completion, no-show and cancellation with the money and the unit handled (owner's "اعتمد التوصيات", 2026-12-17).
describe('service bookings (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};

  // Africa/Khartoum is UTC+2 all year; two days ahead is always a future local day.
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
  const book = (token: string, body: object) => as(token).post('/service-bookings', { branchId: ids.a, serviceId: ids.massage, date: D, ...body }, idem());
  // Moves a booking three days back so it can be completed (completion is refused for a later day).
  const toPast = async (id: string) => {
    const row = await prisma.serviceBooking.findUniqueOrThrow({ where: { id } });
    const back = (d: Date) => new Date(d.getTime() - 3 * 86_400_000);
    await prisma.serviceBooking.update({ where: { id }, data: { startsAt: back(row.startsAt), endsAt: back(row.endsAt), blockedUntil: back(row.blockedUntil) } });
  };
  const balance = async () => {
    const res = await as(tok.rec).get(`/members/${ids.member}/service-balances?branchId=${ids.a}`).expect(200);
    const sub = (res.body.subscriptions as { subscriptionId: string; services: { serviceId: string; total: number; used: number; reserved: number; remaining: number }[] }[])
      .find((s) => s.subscriptionId === ids.sub);
    return sub?.services.find((s) => s.serviceId === ids.massage);
  };

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (await staffWithToken(app, prisma, '+249960000001', [{ role: 'OWNER' }])).token;
    ids.a = (await as(tok.owner).post('/branches', { code: 'BKA', name: 'فرع الحجز' }).expect(201)).body.id;
    tok.manager = (await staffWithToken(app, prisma, '+249960000002', [{ role: 'BRANCH_MANAGER', branchId: ids.a }])).token;
    const rec = await staffWithToken(app, prisma, '+249960000003', [{ role: 'RECEPTIONIST', branchId: ids.a }]);
    tok.rec = rec.token;
    ids.recUser = rec.userId;
    const trainer = await staffWithToken(app, prisma, '+249960000004', [{ role: 'TRAINER', branchId: ids.a }]);
    tok.trainer = trainer.token;
    ids.trainer = trainer.userId;
    tok.accountant = (await staffWithToken(app, prisma, '+249960000005', [{ role: 'ACCOUNTANT', branchId: ids.a }])).token;
    await as(tok.owner).put('/service-settings', { enabled: true }).expect(200);
    ids.massage = (await as(tok.manager).post('/services', {
      name: 'مساج', price: '15000.00', branchId: ids.a, slotIntervalMinutes: 60, sessionMinutes: 60, capacity: 2,
    }).expect(201)).body.id;
    ids.plan = (await as(tok.owner).post('/plans', { name: 'باقة مع مساج', durationDays: 30, price: '20000.00', access: 'HOME_BRANCH', branchId: ids.a }).expect(201)).body.id;
    await as(tok.owner).put(`/plans/${ids.plan}/services`, { services: [{ serviceId: ids.massage, quantity: 2 }] }).expect(200);
    ids.member = (await as(tok.rec).post('/members', { fullName: 'عضو الحجز', phone: '+249960000101', homeBranchId: ids.a }).expect(201)).body.id;
    ids.member2 = (await as(tok.rec).post('/members', { fullName: 'عضو ثان', phone: '+249960000102', homeBranchId: ids.a }).expect(201)).body.id;
    ids.sub = (await as(tok.rec).post('/subscriptions', { memberId: ids.member, planId: ids.plan, branchId: ids.a }, idem()).expect(201)).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('lists free times from opening hours, closures and capacity; only staff who book see them', async () => {
    const day = await as(tok.rec).get(`/service-bookings/availability?branchId=${ids.a}&serviceId=${ids.massage}&date=${D}`).expect(200);
    expect(day.body).toMatchObject({ date: D, open: true, closedReason: null });
    expect(day.body.slots).toHaveLength(24);
    expect(day.body.slots[10]).toMatchObject({ start: '10:00', end: '11:00', available: true, placesLeft: 2, reason: null });
    await as(tok.trainer).get(`/service-bookings/availability?branchId=${ids.a}&serviceId=${ids.massage}&date=${D}`).expect(403);

    const weekday = new Date(`${D}T00:00:00Z`).getUTCDay();
    const hours = await prisma.branchOpeningHours.create({ data: { branchId: ids.a, weekday: (weekday + 1) % 7, openMinute: 480, closeMinute: 1200 } });
    const shut = await as(tok.rec).get(`/service-bookings/availability?branchId=${ids.a}&serviceId=${ids.massage}&date=${D}`).expect(200);
    expect(shut.body).toMatchObject({ open: false, closedReason: 'OUTSIDE_HOURS', slots: [] });
    await prisma.branchOpeningHours.update({ where: { id: hours.id }, data: { weekday } });
    const short = await as(tok.rec).get(`/service-bookings/availability?branchId=${ids.a}&serviceId=${ids.massage}&date=${D}`).expect(200);
    expect((short.body.slots as { start: string }[]).map((s) => s.start)).toEqual(['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00']);
    await prisma.branchOpeningHours.delete({ where: { id: hours.id } });
    const closure = await prisma.branchClosure.create({ data: { branchId: ids.a, startsOn: new Date(`${D}T00:00:00Z`), endsOn: new Date(`${D}T00:00:00Z`), reason: 'صيانة' } });
    await book(tok.rec, { memberId: ids.member2, start: '10:00' }).expect(409);
    await prisma.branchClosure.delete({ where: { id: closure.id } });
  });

  it('books a member to pay at arrival, fills the slot up to capacity, and issues an invoice', async () => {
    await book(tok.trainer, { memberId: ids.member2, start: '10:00' }).expect(403);
    await book(tok.rec, { memberId: ids.member2, start: '10:30' }).expect(400);
    const first = await book(tok.rec, { memberId: ids.member2, start: '10:00' }).expect(201);
    ids.unpaid = first.body.id;
    expect(first.body).toMatchObject({
      status: 'CONFIRMED', source: 'RECEPTION', start: '10:00', end: '11:00', date: D,
      price: '15000.00', discount: '0.00', total: '15000.00', paid: '0.00', due: '15000.00', currency: 'SDG', freeUnit: null,
      member: { id: ids.member2 }, lead: null,
    });
    expect(first.body.bookingNo).toBe('BK-BKA-000001');
    expect(first.body.invoiceNo).toEqual(expect.any(String));
    const invoice = await prisma.invoice.findFirstOrThrow({ where: { serviceBookingId: ids.unpaid } });
    expect(invoice).toMatchObject({ source: 'SERVICE_BOOKING', memberId: ids.member2 });

    ids.second = (await book(tok.rec, { memberId: ids.member2, start: '10:00' }).expect(201)).body.id;
    const full = await book(tok.rec, { memberId: ids.member2, start: '10:00' }).expect(409);
    expect(full.body.message).toContain('FULL');
    const day = await as(tok.rec).get(`/service-bookings/availability?branchId=${ids.a}&serviceId=${ids.massage}&date=${D}`).expect(200);
    expect(day.body.slots[10]).toMatchObject({ available: false, placesLeft: 0, reason: 'FULL' });
    await as(tok.rec).post(`/service-bookings/${ids.second}/cancel`, { reason: 'خطأ في الحجز' }).expect(200);
    const freed = await as(tok.rec).get(`/service-bookings/availability?branchId=${ids.a}&serviceId=${ids.massage}&date=${D}`).expect(200);
    expect(freed.body.slots[10]).toMatchObject({ available: true, placesLeft: 1 });
  });

  it('keeps a specialist to one booking at a time and to the services they give', async () => {
    await as(tok.rec).put(`/services/${ids.massage}/specialists`, { userIds: [ids.trainer] }).expect(403);
    await as(tok.manager).put(`/services/${ids.massage}/specialists`, { userIds: [ids.trainer] }).expect(200);
    const editor = await as(tok.manager).get(`/services/${ids.massage}/specialist-ids`).expect(200);
    expect(editor.body.userIds).toEqual([ids.trainer]);
    expect((editor.body.candidates as { id: string }[]).map((c) => c.id)).toEqual(expect.arrayContaining([ids.trainer, ids.recUser]));
    expect((await as(tok.rec).get(`/services/${ids.massage}/specialists?branchId=${ids.a}`).expect(200)).body).toEqual([{ id: ids.trainer, fullName: expect.any(String) }]);
    await book(tok.rec, { memberId: ids.member2, start: '11:00', specialistId: ids.recUser }).expect(400);
    const withTrainer = await book(tok.rec, {
      walkIn: { fullName: 'زائر أول', phone: '+249912345678' }, start: '11:00', specialistId: ids.trainer,
      payments: [{ method: 'CARD', amount: '15000.00' }],
    }).expect(201);
    ids.trainerBooking = withTrainer.body.id;
    expect(withTrainer.body).toMatchObject({ member: null, lead: { fullName: 'زائر أول' }, specialist: { id: ids.trainer }, paid: '15000.00', due: '0.00' });
    const busy = await as(tok.rec).get(`/service-bookings/availability?branchId=${ids.a}&serviceId=${ids.massage}&date=${D}&specialistId=${ids.trainer}`).expect(200);
    expect(busy.body.slots[11]).toMatchObject({ available: false, placesLeft: 1, reason: 'SPECIALIST_BUSY' });
    await book(tok.rec, { memberId: ids.member2, start: '11:00', specialistId: ids.trainer }).expect(409);
    await book(tok.rec, { memberId: ids.member2, start: '11:00' }).expect(201);
  });

  it('records a walk-in as a lead once, refuses a member\'s phone, and keeps discounts to those allowed', async () => {
    const leads = await prisma.lead.findMany({ where: { branchId: ids.a, source: 'service booking' } });
    expect(leads).toHaveLength(1);
    const again = await book(tok.rec, { walkIn: { fullName: 'زائر أول', phone: '+249912345678' }, start: '12:00' }).expect(201);
    expect(again.body.lead.id).toBe(leads[0].id);
    expect(await prisma.lead.count({ where: { branchId: ids.a, source: 'service booking' } })).toBe(1);
    await book(tok.rec, { walkIn: { fullName: 'شخص', phone: '+249960000101' }, start: '12:00' }).expect(409);
    await book(tok.rec, { memberId: ids.member2, walkIn: { fullName: 'شخص', phone: '+249911111111' }, start: '12:00' }).expect(400);

    await book(tok.rec, { memberId: ids.member2, start: '13:00', discount: '5000.00' }).expect(403);
    await book(tok.manager, { memberId: ids.member2, start: '13:00', discount: '16000.00' }).expect(400);
    const discounted = await book(tok.manager, { memberId: ids.member2, start: '13:00', discount: '5000.00' }).expect(201);
    expect(discounted.body).toMatchObject({ price: '15000.00', discount: '5000.00', total: '10000.00', due: '10000.00' });
    await book(tok.rec, { memberId: ids.member2, start: '13:00', payments: [{ method: 'CARD', amount: '1000.00' }] }).expect(400);
    await book(tok.rec, { memberId: ids.member2, start: '13:00', payments: [{ method: 'CASH', amount: '15000.00' }] }).expect(409);
  });

  it('holds a free unit at booking, gives it back on cancel, and uses it on completion or no-show', async () => {
    await book(tok.rec, { walkIn: { fullName: 'زائر', phone: '+249922222222' }, subscriptionId: ids.sub, start: '14:00' }).expect(400);
    await book(tok.rec, { memberId: ids.member2, subscriptionId: ids.sub, start: '14:00' }).expect(400);
    await book(tok.rec, { memberId: ids.member, subscriptionId: ids.sub, start: '14:00', payments: [{ method: 'CARD', amount: '1.00' }] }).expect(400);
    const free = await book(tok.rec, { memberId: ids.member, subscriptionId: ids.sub, start: '14:00' }).expect(201);
    expect(free.body).toMatchObject({ price: '15000.00', discount: '15000.00', total: '0.00', due: '0.00', invoiceNo: null, freeUnit: { subscriptionId: ids.sub } });
    expect(await balance()).toMatchObject({ total: 2, used: 0, reserved: 1, remaining: 1 });

    const second = await book(tok.rec, { memberId: ids.member, subscriptionId: ids.sub, start: '15:00' }).expect(201);
    expect(await balance()).toMatchObject({ reserved: 2, remaining: 0 });
    const none = await book(tok.rec, { memberId: ids.member, subscriptionId: ids.sub, start: '16:00' }).expect(409);
    expect(none.body.message).toContain('NO_UNITS_LEFT');
    await as(tok.rec).post(`/subscriptions/${ids.sub}/service-uses`, { serviceId: ids.massage, branchId: ids.a }, idem()).expect(409);

    await as(tok.rec).post(`/service-bookings/${second.body.id}/cancel`, { reason: 'العضو اعتذر' }).expect(200);
    expect(await balance()).toMatchObject({ reserved: 1, used: 0, remaining: 1 });

    await as(tok.rec).post(`/service-bookings/${free.body.id}/complete`, {}).expect(409); // a later day
    await toPast(free.body.id);
    const done = await as(tok.rec).post(`/service-bookings/${free.body.id}/complete`, {}).expect(200);
    expect(done.body.status).toBe('COMPLETED');
    expect(await balance()).toMatchObject({ reserved: 0, used: 1, remaining: 1 });
    const use = await prisma.serviceUse.findFirstOrThrow({ where: { bookingId: free.body.id } });
    await as(tok.manager).post(`/service-uses/${use.id}/reverse`, { reason: 'تجربة الإلغاء' }).expect(409);

    const missed = await book(tok.rec, { memberId: ids.member, subscriptionId: ids.sub, start: '16:00' }).expect(201);
    await toPast(missed.body.id);
    const noShow = await as(tok.rec).post(`/service-bookings/${missed.body.id}/complete`, { noShow: true }).expect(200);
    expect(noShow.body.status).toBe('NO_SHOW');
    expect(await balance()).toMatchObject({ reserved: 0, used: 2, remaining: 0 });
    expect(await prisma.serviceUse.count({ where: { bookingId: missed.body.id } })).toBe(1);
  });

  it('takes payment at arrival before completion; an unpaid no-show is credited', async () => {
    await toPast(ids.unpaid);
    const unpaid = await as(tok.rec).post(`/service-bookings/${ids.unpaid}/complete`, {}).expect(409);
    expect(unpaid.body.message).toContain('UNPAID');
    await as(tok.rec).post(`/service-bookings/${ids.unpaid}/payments`, { payments: [{ method: 'CARD', amount: '10000.00' }] }, idem()).expect(400);
    const paid = await as(tok.rec).post(`/service-bookings/${ids.unpaid}/payments`, {
      payments: [{ method: 'CARD', amount: '10000.00' }, { method: 'BANK_TRANSFER', amount: '5000.00', reference: 'TRX-1' }],
    }, idem()).expect(201);
    expect(paid.body).toMatchObject({ paid: '15000.00', due: '0.00' });
    await as(tok.rec).post(`/service-bookings/${ids.unpaid}/payments`, { payments: [{ method: 'CARD', amount: '1.00' }] }, idem()).expect(409);
    expect((await as(tok.rec).post(`/service-bookings/${ids.unpaid}/complete`, {}).expect(200)).body.status).toBe('COMPLETED');

    const later = await book(tok.rec, { memberId: ids.member2, start: '17:00' }).expect(201);
    await toPast(later.body.id);
    const gone = await as(tok.rec).post(`/service-bookings/${later.body.id}/complete`, { noShow: true }).expect(200);
    expect(gone.body).toMatchObject({ status: 'NO_SHOW', credited: '15000.00', due: '0.00', paid: '0.00' });
  });

  it('lets a specialist see and complete only their own bookings', async () => {
    const mine = await as(tok.trainer).get(`/service-bookings?branchId=${ids.a}&date=${D}`).expect(200);
    expect((mine.body as { id: string }[]).map((b) => b.id)).toEqual([ids.trainerBooking]);
    await as(tok.trainer).get(`/service-bookings/${ids.unpaid}`).expect(404);
    expect((await as(tok.trainer).get(`/service-bookings/counts?branchId=${ids.a}`).expect(200)).body).toEqual({ today: 0, upcoming: 1 });
    await as(tok.accountant).get(`/service-bookings?branchId=${ids.a}&date=${D}`).expect(403);
    await as(tok.trainer).post(`/service-bookings/${ids.trainerBooking}/cancel`, { reason: 'لا أستطيع' }).expect(403);
    await toPast(ids.trainerBooking);
    expect((await as(tok.trainer).post(`/service-bookings/${ids.trainerBooking}/complete`, {}).expect(200)).body.status).toBe('COMPLETED');
  });

  it('cancels a paid booking only with the manager\'s permission, refunding a walk-in and keeping a member\'s money', async () => {
    const walkIn = await book(tok.rec, { walkIn: { fullName: 'زائر ثالث', phone: '+249933333333' }, start: '18:00', payments: [{ method: 'CARD', amount: '15000.00' }] }).expect(201);
    await as(tok.rec).post(`/service-bookings/${walkIn.body.id}/cancel`, { reason: 'ظرف طارئ' }).expect(403);
    const cancelled = await as(tok.manager).post(`/service-bookings/${walkIn.body.id}/cancel`, { reason: 'ظرف طارئ' }).expect(200);
    expect(cancelled.body).toMatchObject({ status: 'CANCELLED', cancelReason: 'ظرف طارئ', credited: '15000.00' });
    expect(await prisma.payment.count({ where: { serviceBookingId: walkIn.body.id, kind: 'REFUND' } })).toBe(1);

    const member = await book(tok.rec, { memberId: ids.member2, start: '19:00', payments: [{ method: 'CARD', amount: '15000.00' }] }).expect(201);
    await as(tok.manager).post(`/service-bookings/${member.body.id}/cancel`, { reason: 'تغيير الموعد' }).expect(200);
    expect(await prisma.payment.count({ where: { serviceBookingId: member.body.id, kind: 'REFUND' } })).toBe(0);
    const refunded = await book(tok.rec, { memberId: ids.member2, start: '20:00', payments: [{ method: 'CARD', amount: '15000.00' }] }).expect(201);
    await as(tok.manager).post(`/service-bookings/${refunded.body.id}/cancel`, { reason: 'طلب استرداد', refund: true }).expect(200);
    expect(await prisma.payment.count({ where: { serviceBookingId: refunded.body.id, kind: 'REFUND' } })).toBe(1);
    await as(tok.manager).post(`/service-bookings/${refunded.body.id}/cancel`, { reason: 'مرة أخرى' }).expect(409);
  });

  it('follows the booking rules in Settings', async () => {
    await as(tok.owner).put('/service-settings', { formLayout: { rules: { paymentAtBooking: true }, fields: { bookingNote: 'REQUIRED' }, buttons: { bookingWalkIn: 'HIDDEN' } } }).expect(200);
    await book(tok.rec, { memberId: ids.member2, start: '21:00', note: 'أول مرة' }).expect(400);
    await book(tok.rec, { memberId: ids.member2, start: '21:00', payments: [{ method: 'CARD', amount: '15000.00' }] }).expect(400);
    await book(tok.rec, { walkIn: { fullName: 'زائر', phone: '+249944444444' }, start: '21:00', note: 'x', payments: [{ method: 'CARD', amount: '15000.00' }] }).expect(400);
    await book(tok.rec, { memberId: ids.member2, start: '21:00', note: 'أول مرة', payments: [{ method: 'CARD', amount: '15000.00' }] }).expect(201);
    await as(tok.owner).put('/service-settings', { enabled: false }).expect(200);
    await book(tok.rec, { memberId: ids.member2, start: '22:00' }).expect(409);
    await as(tok.owner).put('/service-settings', { enabled: true, formLayout: {} }).expect(200);
  });

  it('shows a member\'s bookings and the dashboard counts', async () => {
    const list = await as(tok.rec).get(`/members/${ids.member}/service-bookings?branchId=${ids.a}`).expect(200);
    expect((list.body as { member: { id: string } }[]).every((b) => b.member.id === ids.member)).toBe(true);
    expect(list.body).toHaveLength(3);
    await as(tok.trainer).get(`/members/${ids.member}/service-bookings?branchId=${ids.a}`).expect(403);
    const counts = await as(tok.rec).get(`/service-bookings/counts?branchId=${ids.a}`).expect(200);
    expect(counts.body.today).toBe(0);
    expect(counts.body.upcoming).toBeGreaterThan(0);
    expect(await prisma.auditLog.count({ where: { action: 'SERVICE_BOOKING_CREATED' } })).toBeGreaterThan(5);
    expect(await prisma.outboxEvent.count({ where: { eventType: 'services.booking.cancelled' } })).toBeGreaterThan(0);
  });

  it('pauses new bookings for a member whose instalment is late past the booking block', async () => {
    const lateDay = new Date(`${dayPlus(-12)}T00:00:00Z`);
    const instalment = await prisma.subscriptionInstalment.create({ data: { subscriptionId: ids.sub, seq: 1, dueDate: lateDay, amount: '5000.00', createdById: ids.recUser } });
    // Off by default: the late instalment changes nothing.
    await book(tok.rec, { memberId: ids.member, start: '06:00' }).expect(201);
    await as(tok.owner).put('/subscription-settings', { instalmentBookingBlock: true, instalmentBookingBlockDays: 7 }).expect(200);
    expect((await book(tok.rec, { memberId: ids.member, start: '07:00' }).expect(409)).body.message).toContain('INSTALMENT_LATE');
    // Other members book as usual, and the owner may override.
    await book(tok.rec, { memberId: ids.member2, start: '07:00' }).expect(201);
    await book(tok.owner, { memberId: ids.member, start: '08:00' }).expect(201);
    // The instalment is 9 days late after the 3 grace days: a 20-day block lets the member book again.
    await as(tok.owner).put('/subscription-settings', { instalmentBookingBlockDays: 20 }).expect(200);
    await book(tok.rec, { memberId: ids.member, start: '09:00' }).expect(201);
    await prisma.subscriptionInstalment.delete({ where: { id: instalment.id } });
    await as(tok.owner).put('/subscription-settings', { instalmentBookingBlock: false, instalmentBookingBlockDays: 7 }).expect(200);
  });
});
