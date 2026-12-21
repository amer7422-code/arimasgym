import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { localClock } from '../src/org/branch-schedule';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// F-52: branch opening hours and closures, and their effect on check-in.
describe('branch hours and closures (e2e)', () => {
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
    del: (url: string) => http().delete(url).set('Authorization', `Bearer ${token}`),
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (await staffWithToken(app, prisma, '+249930000001', [{ role: 'OWNER' }])).token;
    ids.b1 = (await as(tok.owner).post('/branches', { code: 'SCH1', name: 'فرع الجدول' }).expect(201)).body.id;
    ids.b2 = (await as(tok.owner).post('/branches', { code: 'SCH2', name: 'فرع آخر' }).expect(201)).body.id;
    tok.manager = (await staffWithToken(app, prisma, '+249930000002', [{ role: 'BRANCH_MANAGER', branchId: ids.b1 }])).token;
    tok.rec1 = (await staffWithToken(app, prisma, '+249930000003', [{ role: 'RECEPTIONIST', branchId: ids.b1 }])).token;
    tok.rec2 = (await staffWithToken(app, prisma, '+249930000004', [{ role: 'RECEPTIONIST', branchId: ids.b2 }])).token;

    ids.member = (await as(tok.rec1).post('/members', { fullName: 'عضو الجدول', phone: '+249930000101', homeBranchId: ids.b1 }).expect(201)).body.id;
    // A free session pack: no balance is owed, so an open branch admits the member and uses a session.
    ids.plan = (await as(tok.owner).post('/plans', { name: 'باقة مجانية', durationDays: 30, sessions: 5, price: '0.00', access: 'ALL_BRANCHES' }).expect(201)).body.id;
    ids.sub = (await as(tok.rec1).post('/subscriptions', { memberId: ids.member, planId: ids.plan, branchId: ids.b1 }, idem()).expect(201)).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const sessionsLeft = async () => (await prisma.subscription.findUniqueOrThrow({ where: { id: ids.sub } })).remainingSessions;

  it('a branch without hours is always open, as before F-52', async () => {
    const schedule = await as(tok.rec1).get(`/branches/${ids.b1}/schedule`).expect(200);
    expect(schedule.body).toMatchObject({ branchId: ids.b1, timezone: 'Africa/Khartoum', openNow: true, weeklyHours: [], closures: [] });
    const d = await as(tok.rec1).post('/check-ins', { branchId: ids.b1, memberId: ids.member }).expect(201);
    expect(d.body.result).toBe('ALLOWED');
    expect(await sessionsLeft()).toBe(4);
  });

  it('only branch.manage may change hours; reception may read; other branches are out of scope', async () => {
    const week = { intervals: [{ weekday: 1, opens: '06:00', closes: '23:00' }] };
    await as(tok.rec1).put(`/branches/${ids.b1}/hours`, week).expect(403);
    await as(tok.manager).put(`/branches/${ids.b1}/hours`, week).expect(403);
    await as(tok.rec2).get(`/branches/${ids.b1}/schedule`).expect(403);
    await as(tok.owner).get(`/branches/00000000-0000-4000-8000-000000000000/schedule`).expect(404);
  });

  it('validates times and overlaps', async () => {
    const put = (intervals: object[]) => as(tok.owner).put(`/branches/${ids.b1}/hours`, { intervals });
    await put([{ weekday: 1, opens: '10:00', closes: '09:00' }]).expect(400);
    await put([{ weekday: 1, opens: '24:00', closes: '24:00' }]).expect(400);
    await put([{ weekday: 7, opens: '10:00', closes: '11:00' }]).expect(400);
    await put([{ weekday: 1, opens: '9:00', closes: '11:00' }]).expect(400);
    await put([{ weekday: 1, opens: '08:00', closes: '12:00' }, { weekday: 1, opens: '11:00', closes: '13:00' }]).expect(400);
  });

  it('denies check-in with BRANCH_CLOSED outside hours, without using a session', async () => {
    const now = localClock('Africa/Khartoum');
    // Open every day except today: today is outside the hours.
    const intervals = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== now.weekday).map((weekday) => ({ weekday, opens: '00:00', closes: '24:00' }));
    const saved = await as(tok.owner).put(`/branches/${ids.b1}/hours`, { intervals }).expect(200);
    expect(saved.body.openNow).toBe(false);
    expect(saved.body.weeklyHours).toHaveLength(6);
    expect(await prisma.auditLog.count({ where: { action: 'BRANCH_HOURS_UPDATED', entityId: ids.b1 } })).toBe(1);
    const hoursEvent = await prisma.outboxEvent.findFirstOrThrow({
      where: { eventType: 'organization.branch.hours_updated', aggregateId: ids.b1 },
      orderBy: { aggregateVersion: 'desc' },
    });
    expect(hoursEvent.payload).toMatchObject({ branchId: ids.b1 });
    expect((hoursEvent.payload as { intervals: unknown[] }).intervals).toHaveLength(6);

    const before = await sessionsLeft();
    const d = await as(tok.rec1).post('/check-ins', { branchId: ids.b1, memberId: ids.member }).expect(201);
    expect(d.body).toMatchObject({ result: 'DENIED', reason: 'BRANCH_CLOSED', reasonText: 'الفرع مغلق الآن' });
    expect(await sessionsLeft()).toBe(before);

    // Other branches are not affected.
    expect((await as(tok.rec2).get(`/branches/${ids.b2}/schedule`).expect(200)).body.openNow).toBe(true);

    // Open all day today: admitted again (after the duplicate window, which is per branch and only counts ALLOWED).
    await as(tok.owner).put(`/branches/${ids.b1}/hours`, { intervals: [...intervals, { weekday: now.weekday, opens: '00:00', closes: '24:00' }] }).expect(200);
    const ok = await as(tok.rec1).post('/check-ins', { branchId: ids.b1, memberId: ids.member }).expect(201);
    expect(ok.body.result).toBe('ALLOWED');
  });

  it('a closure covering today closes the branch; removing it reopens', async () => {
    const today = localClock('Africa/Khartoum').date;
    await as(tok.owner).post(`/branches/${ids.b1}/closures`, { startsOn: today, endsOn: '2026-01-01', reason: 'x' }).expect(400);
    await as(tok.owner).post(`/branches/${ids.b1}/closures`, { startsOn: today, endsOn: today, reason: '   ' }).expect(400);
    await as(tok.manager).post(`/branches/${ids.b1}/closures`, { startsOn: today, endsOn: today, reason: 'صيانة' }).expect(403);

    const closure = await as(tok.owner).post(`/branches/${ids.b1}/closures`, { startsOn: today, endsOn: today, reason: 'صيانة' }).expect(201);
    expect(closure.body).toMatchObject({ startsOn: today, endsOn: today, reason: 'صيانة' });
    const schedule = await as(tok.rec1).get(`/branches/${ids.b1}/schedule`).expect(200);
    expect(schedule.body.openNow).toBe(false);
    expect(schedule.body.closures).toEqual([closure.body]);

    const d = await as(tok.rec1).post('/check-ins', { branchId: ids.b1, memberId: ids.member }).expect(201);
    expect(d.body.reason).toBe('BRANCH_CLOSED');

    await as(tok.owner).del(`/branches/${ids.b2}/closures/${closure.body.id}`).expect(404);
    await as(tok.owner).del(`/branches/${ids.b1}/closures/${closure.body.id}`).expect(204);
    expect((await as(tok.rec1).get(`/branches/${ids.b1}/schedule`).expect(200)).body.openNow).toBe(true);
    expect(await prisma.auditLog.count({ where: { action: { in: ['BRANCH_CLOSURE_CREATED', 'BRANCH_CLOSURE_DELETED'] } } })).toBe(2);
    const closureCreated = await prisma.outboxEvent.findFirstOrThrow({
      where: { eventType: 'organization.branch.closure_created', aggregateId: ids.b1 },
    });
    const closureDeleted = await prisma.outboxEvent.findFirstOrThrow({
      where: { eventType: 'organization.branch.closure_deleted', aggregateId: ids.b1 },
    });
    expect(closureCreated.payload).toMatchObject({ branchId: ids.b1, closureId: closure.body.id, startsOn: today, endsOn: today });
    expect(closureDeleted.payload).toMatchObject({ branchId: ids.b1, closureId: closure.body.id, startsOn: today, endsOn: today });
    expect(JSON.stringify([closureCreated.payload, closureDeleted.payload])).not.toContain('صيانة');
  });


  it('requires AUTO_DAILY to be disabled before changing the branch timezone', async () => {
    await prisma.financialPeriodSettings.upsert({
      where: { branchId: ids.b2 },
      update: { mode: 'AUTO_DAILY', autoDailyEffectiveFrom: null },
      create: { branchId: ids.b2, mode: 'AUTO_DAILY', autoDailyEffectiveFrom: null },
    });
    try {
      await http().patch(`/branches/${ids.b2}`).set('Authorization', `Bearer ${tok.owner}`).send({ timezone: 'America/New_York' }).expect(409);
      expect((await prisma.branch.findUniqueOrThrow({ where: { id: ids.b2 } })).timezone).toBe('Africa/Khartoum');
    } finally {
      await prisma.financialPeriodSettings.update({ where: { branchId: ids.b2 }, data: { mode: 'DISABLED' } });
    }
  });

  it('an empty week restores always-open', async () => {
    const res = await as(tok.owner).put(`/branches/${ids.b1}/hours`, { intervals: [] }).expect(200);
    expect(res.body).toMatchObject({ openNow: true, weeklyHours: [] });
  });
});
