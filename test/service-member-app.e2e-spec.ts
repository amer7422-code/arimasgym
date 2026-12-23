import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { MemoryOtpSender, OTP_SENDER } from '../src/member-app/otp-sender';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// SRV-04: members book services in the member app. Off until the owner turns it on; a booking waits for reception,
// which issues the invoice when it confirms; a member cancels only what has nothing to settle.
describe('service bookings in the member app (e2e)', () => {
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
  const login = async (phone: string) => {
    await http().post('/member/auth/otp/request').send({ phone }).expect(202);
    const code = app.get<MemoryOtpSender>(OTP_SENDER).sent.get(phone);
    return (await http().post('/member/auth/otp/verify').send({ phone, code }).expect(200)).body.accessToken as string;
  };
  const book = (token: string, body: object) => as(token).post('/member/service-bookings', { serviceId: ids.massage, date: D, ...body }, idem());
  // The settings form sends the whole rule set, so the test keeps what it turned on.
  const current: Record<string, boolean> = {};
  const rules = (r: Record<string, boolean>) => as(tok.owner).put('/service-settings', { formLayout: { rules: Object.assign(current, r) } }).expect(200);
  const reserved = async () => (await prisma.subscriptionServiceBalance.findFirstOrThrow({ where: { subscriptionId: ids.sub, serviceId: ids.massage } })).reserved;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (await staffWithToken(app, prisma, '+249962000001', [{ role: 'OWNER' }])).token;
    ids.a = (await as(tok.owner).post('/branches', { code: 'APP', name: 'فرع التطبيق' }).expect(201)).body.id;
    tok.rec = (await staffWithToken(app, prisma, '+249962000003', [{ role: 'RECEPTIONIST', branchId: ids.a }])).token;
    await as(tok.owner).put('/service-settings', { enabled: true }).expect(200);
    ids.massage = (await as(tok.owner).post('/services', {
      name: 'مساج', price: '15000.00', branchId: ids.a, slotIntervalMinutes: 60, sessionMinutes: 60, capacity: 1, showInApp: true,
    }).expect(201)).body.id;
    ids.hidden = (await as(tok.owner).post('/services', { name: 'سونا', price: '5000.00', branchId: ids.a, slotIntervalMinutes: 60 }).expect(201)).body.id;
    ids.plan = (await as(tok.owner).post('/plans', { name: 'باقة مع مساج', durationDays: 30, price: '20000.00', access: 'HOME_BRANCH', branchId: ids.a }).expect(201)).body.id;
    await as(tok.owner).put(`/plans/${ids.plan}/services`, { services: [{ serviceId: ids.massage, quantity: 1 }] }).expect(200);
    ids.member = (await as(tok.rec).post('/members', { fullName: 'عضو التطبيق', phone: '+249962000101', homeBranchId: ids.a }).expect(201)).body.id;
    ids.other = (await as(tok.rec).post('/members', { fullName: 'عضو آخر', phone: '+249962000102', homeBranchId: ids.a }).expect(201)).body.id;
    ids.sub = (await as(tok.rec).post('/subscriptions', { memberId: ids.member, planId: ids.plan, branchId: ids.a }, idem()).expect(201)).body.id;
    tok.member = await login('+249962000101');
    tok.other = await login('+249962000102');
  });

  afterAll(async () => {
    await app.close();
  });

  it('stays closed until the owner turns booking in the app on, and only for members', async () => {
    const off = await as(tok.member).get('/member/services').expect(409);
    expect(off.body.message).toContain('APP_BOOKING_OFF');
    await as(tok.rec).get('/member/services').expect(401);
    await rules({ memberAppBooking: true });
    const list = await as(tok.member).get('/member/services').expect(200);
    expect(list.body).toEqual([expect.objectContaining({
      id: ids.massage, name: 'مساج', price: '15000.00', currency: 'SDG', sessionMinutes: 60,
      freeUnits: [{ subscriptionId: ids.sub, planName: 'باقة مع مساج', remaining: 1 }],
    })]);
    await as(tok.member).get(`/member/services/${ids.hidden}/availability?date=${D}`).expect(404);
    await as(tok.member).get(`/member/services/${ids.massage}/availability?date=${dayPlus(31)}`).expect(400);
    const day = await as(tok.member).get(`/member/services/${ids.massage}/availability?date=${D}`).expect(200);
    expect(day.body.slots[10]).toMatchObject({ start: '10:00', available: true });
  });

  it('books a paid appointment that waits for reception, with no invoice yet, and holds the slot', async () => {
    const res = await book(tok.member, { start: '10:00' }).expect(201);
    ids.paid = res.body.id;
    expect(res.body).toMatchObject({ status: 'PENDING', source: 'MEMBER_APP', total: '15000.00', invoiceNo: null, member: { id: ids.member } });
    expect(await prisma.invoice.count({ where: { serviceBookingId: ids.paid } })).toBe(0);
    const day = await as(tok.other).get(`/member/services/${ids.massage}/availability?date=${D}`).expect(200);
    expect(day.body.slots[10]).toMatchObject({ available: false, reason: 'FULL' });
    await book(tok.other, { start: '10:00' }).expect(409);
    const mine = await as(tok.member).get('/member/service-bookings').expect(200);
    expect((mine.body as { id: string }[]).map((b) => b.id)).toEqual([ids.paid]);
    expect((await as(tok.other).get('/member/service-bookings').expect(200)).body).toEqual([]);
    await as(tok.other).post(`/member/service-bookings/${ids.paid}/cancel`, {}).expect(404);
  });

  it('holds a free unit from the package and gives it back when the member cancels', async () => {
    const free = await book(tok.member, { start: '11:00', subscriptionId: ids.sub }).expect(201);
    expect(free.body).toMatchObject({ status: 'PENDING', total: '0.00', freeUnit: expect.objectContaining({ planName: 'باقة مع مساج' }) });
    expect(await reserved()).toBe(1);
    await book(tok.member, { start: '12:00', subscriptionId: ids.sub }).expect(409);
    const cancelled = await as(tok.member).post(`/member/service-bookings/${free.body.id}/cancel`, { reason: 'تغيّر موعدي' }).expect(200);
    expect(cancelled.body).toMatchObject({ status: 'CANCELLED', cancelReason: 'تغيّر موعدي' });
    expect(await reserved()).toBe(0);
    const row = await prisma.serviceBooking.findUniqueOrThrow({ where: { id: free.body.id } });
    expect(row).toMatchObject({ cancelledByMember: true, cancelledById: null, createdById: null });
  });

  it('keeps a member to three upcoming app bookings', async () => {
    const extra = [];
    for (const start of ['13:00', '14:00']) extra.push((await book(tok.member, { start }).expect(201)).body.id);
    const fourth = await book(tok.member, { start: '15:00' }).expect(409);
    expect(fourth.body.message).toContain('TOO_MANY_BOOKINGS');
    for (const id of extra) await as(tok.member).post(`/member/service-bookings/${id}/cancel`, {}).expect(200);
  });

  it('follows the limits the owner sets in Settings, and refuses a limit out of range', async () => {
    // SET-SRV-LIMITS-03: one upcoming app booking and one day ahead. The booking from the earlier test is still open.
    const limited = await as(tok.owner).put('/service-settings', { formLayout: { rules: current, limits: { memberAppOpenLimit: 1 } } }).expect(200);
    expect(limited.body.layout.limits).toEqual({ memberAppOpenLimit: 1, memberAppDaysAhead: 30 });
    const full = await book(tok.member, { start: '16:00' }).expect(409);
    expect(full.body.message).toContain('you already have 1 upcoming bookings');
    await as(tok.owner).put('/service-settings', { formLayout: { rules: current, limits: { memberAppOpenLimit: 1, memberAppDaysAhead: 1 } } }).expect(200);
    const tooFar = await as(tok.other).post('/member/service-bookings', { serviceId: ids.massage, date: dayPlus(2), start: '16:00' }, idem()).expect(400);
    expect(tooFar.body.message).toContain('1 days ahead');
    await as(tok.owner).put('/service-settings', { formLayout: { rules: current, limits: { memberAppOpenLimit: 0 } } }).expect(400);
    // Back to the defaults (3 bookings, 30 days): the rules helper sends no limits.
    const back = await rules({});
    expect(back.body.layout.limits).toEqual({ memberAppOpenLimit: 3, memberAppDaysAhead: 30 });
  });

  it('issues the invoice when reception confirms, takes the payment then when the rule says so, and leaves the cancel to reception', async () => {
    await rules({ paymentAtBooking: true });
    await as(tok.rec).post(`/service-bookings/${ids.paid}/confirm`, {}).expect(400);
    const confirmed = await as(tok.rec).post(`/service-bookings/${ids.paid}/confirm`, { payments: [{ method: 'CARD', amount: '15000.00' }] }).expect(200);
    expect(confirmed.body).toMatchObject({ status: 'CONFIRMED', paid: '15000.00', due: '0.00', invoiceNo: expect.any(String) });
    const invoice = await prisma.invoice.findFirstOrThrow({ where: { serviceBookingId: ids.paid } });
    expect(invoice).toMatchObject({ source: 'SERVICE_BOOKING', memberId: ids.member });
    const refused = await as(tok.member).post(`/member/service-bookings/${ids.paid}/cancel`, {}).expect(409);
    expect(refused.body.message).toContain('CANCEL_AT_RECEPTION');
    await rules({ paymentAtBooking: false, memberAppCancel: false });
    const pending = await book(tok.member, { start: '16:00' }).expect(201);
    await as(tok.member).post(`/member/service-bookings/${pending.body.id}/cancel`, {}).expect(409);
    const unpaid = await as(tok.rec).post(`/service-bookings/${pending.body.id}/confirm`, {}).expect(200);
    expect(unpaid.body).toMatchObject({ status: 'CONFIRMED', due: '15000.00' });
  });
});
