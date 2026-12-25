import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDays, localMidnightUtc, todayIn } from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// PKG-DAYS-01: a package may limit the days a member attends per week, per month or over the subscription. The limit is
// copied when it is sold, the door refuses a new day once they are used, and a transfer takes over what is left.
describe('attendance-day limits (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let timezone = '';
  let today = '';
  let phone = 101;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    put: (url: string, body: object) => http().put(url).set('Authorization', `Bearer ${token}`).send(body),
    patch: (url: string, body: object) => http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
    post: (url: string, body: object = {}, key?: string) => {
      const r = http().post(url).set('Authorization', `Bearer ${token}`);
      return (key ? r.set('Idempotency-Key', key) : r).send(body);
    },
  });
  const plan = (name: string, over: object) =>
    as(tok.owner).post('/plans', { name, durationDays: 30, price: '10000.00', access: 'HOME_BRANCH', branchId: ids.branch, ...over });
  const newMember = async (fullName: string) =>
    (await as(tok.owner).post('/members', { fullName, phone: `+249971000${phone++}`, homeBranchId: ids.branch }).expect(201)).body.id as string;
  const sell = async (memberId: string, planId: string, startDate: string) =>
    (await as(tok.owner).post('/subscriptions', { memberId, planId, branchId: ids.branch, startDate }, idem()).expect(201)).body;
  // An entry at noon, branch time, on a day before today.
  const entered = (memberId: string, subscriptionId: string, day: string) =>
    prisma.accessDecision.create({
      data: {
        branchId: ids.branch!, memberId, subscriptionId, method: 'MANUAL', result: 'ALLOWED', reason: 'OK',
        decidedAt: new Date(localMidnightUtc(day, timezone).getTime() + 12 * 3_600_000),
      },
    });
  const door = async (memberId: string) => (await as(tok.owner).post('/check-ins', { branchId: ids.branch, memberId }).expect(201)).body;
  const profileDays = async (memberId: string) => (await as(tok.owner).get(`/members/${memberId}`).expect(200)).body.subscriptions[0].visitDays;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (await staffWithToken(app, prisma, '+249971000001', [{ role: 'OWNER' }])).token;
    ids.branch = (await as(tok.owner).post('/branches', { code: 'DAYS', name: 'فرع أيام الحضور' }).expect(201)).body.id;
    timezone = (await prisma.branch.findUniqueOrThrow({ where: { id: ids.branch } })).timezone;
    today = todayIn(timezone);
    // Unpaid sales would stop everyone at the door; this file is about days.
    await prisma.memberEntrySettings.create({ data: { branchId: ids.branch!, debtMode: 'IGNORE' } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('keeps the limit and its period together on a package, and copies them to new sales only', async () => {
    await plan('بلا فترة', { visitDaysLimit: 3 }).expect(400);
    await plan('ثمانية أيام', { visitDaysLimit: 8, visitDaysPeriod: 'WEEK' }).expect(400);
    await plan('أكثر من المدة', { visitDaysLimit: 31, visitDaysPeriod: 'SUBSCRIPTION' }).expect(400);
    const open = (await plan('بلا حد', {}).expect(201)).body;
    expect(open).toMatchObject({ visitDaysLimit: null, visitDaysPeriod: null });

    const before = await sell(await newMember('قبل الحد'), open.id, today);
    expect(before).toMatchObject({ visitDaysLimit: null, visitDaysPeriod: null });
    await as(tok.owner).patch(`/plans/${open.id}`, { visitDaysLimit: 2, visitDaysPeriod: 'WEEK' }).expect(200);
    expect(await sell(await newMember('بعد الحد'), open.id, today)).toMatchObject({ visitDaysLimit: 2, visitDaysPeriod: 'WEEK' });
    expect(await prisma.subscription.findUniqueOrThrow({ where: { id: before.id } })).toMatchObject({ visitDaysLimit: null, visitDaysPeriod: null });
    const cleared = await as(tok.owner).patch(`/plans/${open.id}`, { visitDaysLimit: null, visitDaysPeriod: null }).expect(200);
    expect(cleared.body).toMatchObject({ visitDaysLimit: null, visitDaysPeriod: null });
  });

  it('counts each day once, lets the last day in and refuses the next one', async () => {
    ids.weekly = (await plan('يومان في الأسبوع', { visitDaysLimit: 2, visitDaysPeriod: 'WEEK' }).expect(201)).body.id;
    const start = addDays(today, -3);

    const member = await newMember('عضو يومين');
    const sub = await sell(member, ids.weekly!, start);
    await entered(member, sub.id, addDays(today, -2));
    await entered(member, sub.id, addDays(today, -2));
    expect(await profileDays(member)).toEqual({ limit: 2, period: 'WEEK', used: 1, left: 1, countedToday: false, renewsOn: addDays(start, 7) });
    const second = await door(member);
    expect(second).toMatchObject({ result: 'ALLOWED', reason: 'OK', subscription: { visitDays: { used: 2, left: 0, countedToday: true } } });

    const full = await newMember('عضو استخدم أيامه');
    const fullSub = await sell(full, ids.weekly!, start);
    await entered(full, fullSub.id, addDays(today, -3));
    await entered(full, fullSub.id, addDays(today, -1));
    expect(await door(full)).toMatchObject({ result: 'DENIED', reason: 'VISIT_DAYS_USED', subscription: { visitDays: { used: 2, left: 0, countedToday: false, renewsOn: addDays(start, 7) } } });
  });

  it('starts a new count with the next week of the subscription', async () => {
    const member = await newMember('عضو الأسبوع الثاني');
    const sub = await sell(member, ids.weekly!, addDays(today, -7));
    await entered(member, sub.id, addDays(today, -7));
    await entered(member, sub.id, addDays(today, -1));
    expect(await door(member)).toMatchObject({ result: 'ALLOWED', reason: 'OK', subscription: { visitDays: { used: 1, left: 1 } } });
  });

  it('counts nobody while the package policy switches the limit off', async () => {
    const member = await newMember('عضو والحد متوقف');
    const sub = await sell(member, ids.weekly!, addDays(today, -3));
    await entered(member, sub.id, addDays(today, -2));
    await entered(member, sub.id, addDays(today, -1));
    await as(tok.owner).put('/subscription-settings', { visitDaysEnabled: false }).expect(200);
    expect(await profileDays(member)).toBeNull();
    expect(await door(member)).toMatchObject({ result: 'ALLOWED', reason: 'OK', subscription: { visitDays: null } });
    expect((await as(tok.owner).put('/subscription-settings', { visitDaysEnabled: true }).expect(200)).body).toMatchObject({ visitDaysEnabled: true });
  });

  it('transfers only the days left of a limit over the whole subscription', async () => {
    await as(tok.owner).put('/subscription-settings', { transferEnabled: true, transferBlockDebt: false }).expect(200);
    const planId = (await plan('عشرة أيام', { visitDaysLimit: 10, visitDaysPeriod: 'SUBSCRIPTION' }).expect(201)).body.id;
    const giver = await newMember('عضو يحوّل أيامه');
    const receiver = await newMember('عضو يستلم الأيام');
    const sub = await sell(giver, planId, addDays(today, -5));
    for (const back of [-5, -3, -1]) await entered(giver, sub.id, addDays(today, back));
    const moved = await as(tok.owner).post(`/subscriptions/${sub.id}/transfer`, { toMemberId: receiver }, idem()).expect(200);
    expect(await prisma.subscription.findUniqueOrThrow({ where: { id: moved.body.toSubscriptionId } })).toMatchObject({ visitDaysLimit: 7, visitDaysPeriod: 'SUBSCRIPTION' });
  });
});
