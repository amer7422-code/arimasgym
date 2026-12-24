import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// TRN-SESS-01: a package that takes trainer sessions on completion loses one when the desk or the member's own trainer
// records the session, never at the door; a manager takes a wrong one back once.
describe('completed trainer sessions (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) =>
      http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}, key?: string) => {
      const r = http().post(url).set('Authorization', `Bearer ${token}`);
      return (key ? r.set('Idempotency-Key', key) : r).send(body);
    },
  });
  const complete = (
    token: string,
    sub: string,
    body: object = {},
    key = idem(),
  ) =>
    as(token).post(
      `/subscriptions/${sub}/trainer-sessions`,
      { branchId: ids.a, ...body },
      key,
    );
  const left = async (sub: string) =>
    (await prisma.subscription.findUniqueOrThrow({ where: { id: sub } }))
      .remainingTrainerSessions;
  const view = async (token = tok.rec) =>
    (
      await as(token)
        .get(`/members/${ids.member}/trainer-sessions?branchId=${ids.a}`)
        .expect(200)
    ).body;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (
      await staffWithToken(app, prisma, '+249970000001', [{ role: 'OWNER' }])
    ).token;
    ids.a = (
      await as(tok.owner)
        .post('/branches', { code: 'TSA', name: 'فرع أ' })
        .expect(201)
    ).body.id;
    ids.b = (
      await as(tok.owner)
        .post('/branches', { code: 'TSB', name: 'فرع ب' })
        .expect(201)
    ).body.id;
    tok.manager = (
      await staffWithToken(app, prisma, '+249970000002', [
        { role: 'BRANCH_MANAGER', branchId: ids.a },
      ])
    ).token;
    tok.rec = (
      await staffWithToken(app, prisma, '+249970000003', [
        { role: 'RECEPTIONIST', branchId: ids.a },
      ])
    ).token;
    tok.recB = (
      await staffWithToken(app, prisma, '+249970000004', [
        { role: 'RECEPTIONIST', branchId: ids.b },
      ])
    ).token;
    tok.accountant = (
      await staffWithToken(app, prisma, '+249970000005', [
        { role: 'ACCOUNTANT', branchId: ids.a },
      ])
    ).token;
    const coach = await staffWithToken(app, prisma, '+249970000006', [
      { role: 'TRAINER', branchId: ids.a },
    ]);
    tok.coach = coach.token;
    ids.coach = coach.userId;
    tok.otherCoach = (
      await staffWithToken(app, prisma, '+249970000007', [
        { role: 'TRAINER', branchId: ids.a },
      ])
    ).token;
    const plan = async (name: string, over: object) =>
      (
        await as(tok.owner)
          .post('/plans', {
            name,
            durationDays: 30,
            price: '30000.00',
            access: 'HOME_BRANCH',
            branchId: ids.a,
            trainerSessions: 3,
            ...over,
          })
          .expect(201)
      ).body.id as string;
    // One entry only: a visit uses it, and the trainer session of that visit must still be recorded.
    ids.plan = await plan('تدريب خاص', { sessions: 1 });
    ids.doorPlan = await plan('تدريب مع الحضور', {
      trainerSessionDeductionMode: 'ON_EACH_CHECK_IN',
    });
    ids.member = (
      await as(tok.rec)
        .post('/members', {
          fullName: 'عضو التدريب',
          phone: '+249970000101',
          homeBranchId: ids.a,
        })
        .expect(201)
    ).body.id;
    ids.member2 = (
      await as(tok.rec)
        .post('/members', {
          fullName: 'عضو الحضور',
          phone: '+249970000102',
          homeBranchId: ids.a,
        })
        .expect(201)
    ).body.id;
    const sell = async (memberId: string, planId: string) =>
      (
        await as(tok.rec)
          .post('/subscriptions', { memberId, planId, branchId: ids.a }, idem())
          .expect(201)
      ).body.id as string;
    ids.sub = await sell(ids.member, ids.plan);
    ids.doorSub = await sell(ids.member2, ids.doorPlan);
    await prisma.subscription.update({
      where: { id: ids.sub },
      data: { trainerId: ids.coach },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('shows the balance to the desk and the trainer, and who may record', async () => {
    const desk = await view();
    expect(desk).toMatchObject({ canReverse: false, entries: [] });
    expect(desk.subscriptions).toEqual([
      expect.objectContaining({
        subscriptionId: ids.sub,
        trainerId: ids.coach,
        mode: 'ON_TRAINING_COMPLETION',
        remaining: 3,
        completedToday: 0,
        canComplete: true,
        blockedReason: null,
      }),
    ]);
    expect((await view(tok.coach)).subscriptions[0].canComplete).toBe(true);
    expect((await view(tok.otherCoach)).subscriptions[0].canComplete).toBe(
      false,
    );
    expect((await view(tok.accountant)).subscriptions[0].canComplete).toBe(
      false,
    );
    await as(tok.recB)
      .get(`/members/${ids.member}/trainer-sessions?branchId=${ids.b}`)
      .expect(404);
    const mine = (await as(tok.coach).get('/hr/trainer/me').expect(200)).body;
    expect(mine.members).toEqual([
      expect.objectContaining({
        subscriptionId: ids.sub,
        trainerSessions: 3,
        sessionsByCompletion: true,
      }),
    ]);
  });

  it('takes one when the trainer records the session, even after the visit used the last entry', async () => {
    await prisma.subscription.update({
      where: { id: ids.sub },
      data: { remainingSessions: 0 },
    });
    expect(await left(ids.sub)).toBe(3);
    const key = idem();
    const done = await complete(tok.coach, ids.sub, {}, key).expect(201);
    expect(done.body).toEqual({
      id: expect.any(String),
      subscriptionId: ids.sub,
      remaining: 2,
    });
    ids.first = done.body.id;
    // The same request again answers the same and takes nothing.
    expect(
      (await complete(tok.coach, ids.sub, {}, key).expect(201)).body,
    ).toEqual(done.body);
    expect(await left(ids.sub)).toBe(2);
    const row = await prisma.trainerSessionConsumption.findUniqueOrThrow({
      where: { id: ids.first },
    });
    expect(row).toMatchObject({
      sourceType: 'TRAINING_COMPLETED',
      sourceReference: ids.coach,
      branchId: ids.a,
      accessDecisionId: null,
    });
    expect(
      await prisma.auditLog.findFirst({
        where: {
          action: 'SUBSCRIPTION_TRAINER_SESSION_COMPLETED',
          entityId: ids.first,
        },
      }),
    ).toMatchObject({ actorUserId: ids.coach });
  });

  it('asks before a second session on the same day, and refuses those who may not record', async () => {
    const twice = await complete(tok.rec, ids.sub).expect(409);
    expect(twice.body.message).toContain('ALREADY_TODAY');
    expect(await left(ids.sub)).toBe(2);
    expect(
      (await complete(tok.rec, ids.sub, { again: true }).expect(201)).body
        .remaining,
    ).toBe(1);
    expect((await view()).subscriptions[0]).toMatchObject({
      remaining: 1,
      completedToday: 2,
    });
    await complete(tok.otherCoach, ids.sub, { again: true }).expect(403);
    await complete(tok.accountant, ids.sub, { again: true }).expect(403);
    await complete(tok.recB, ids.sub, { again: true, branchId: ids.b }).expect(
      404,
    );
    await complete(tok.recB, ids.sub, { again: true }).expect(403);
  });

  it('a manager takes a wrong session back once, with a reason', async () => {
    await as(tok.rec)
      .post(`/trainer-sessions/${ids.first}/reverse`, { reason: 'سُجلت بالخطأ' })
      .expect(403);
    await as(tok.coach)
      .post(`/trainer-sessions/${ids.first}/reverse`, { reason: 'سُجلت بالخطأ' })
      .expect(403);
    await as(tok.manager)
      .post(`/trainer-sessions/${ids.first}/reverse`, { reason: ' ' })
      .expect(400);
    expect(
      (
        await as(tok.manager)
          .post(`/trainer-sessions/${ids.first}/reverse`, {
            reason: 'سُجلت بالخطأ',
          })
          .expect(200)
      ).body.remaining,
    ).toBe(2);
    expect(
      (
        await as(tok.manager)
          .post(`/trainer-sessions/${ids.first}/reverse`, {
            reason: 'مرة ثانية',
          })
          .expect(409)
      ).body.message,
    ).toContain('ALREADY_REVERSED');
    expect(await left(ids.sub)).toBe(2);
    const seen = await view(tok.manager);
    expect(seen).toMatchObject({
      canReverse: true,
      subscriptions: [
        expect.objectContaining({ remaining: 2, completedToday: 1 }),
      ],
    });
    expect(seen.entries).toHaveLength(2);
    expect(
      seen.entries.find((e: { id: string }) => e.id === ids.first),
    ).toMatchObject({
      reversedAt: expect.any(String),
      reversalReason: 'سُجلت بالخطأ',
      trainerName: expect.any(String),
    });
  });

  it('never goes below zero, and two at once take the last session only once', async () => {
    expect(
      (await complete(tok.rec, ids.sub, { again: true }).expect(201)).body
        .remaining,
    ).toBe(1);
    const both = await Promise.all([
      complete(tok.rec, ids.sub, { again: true }),
      complete(tok.coach, ids.sub, { again: true }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await left(ids.sub)).toBe(0);
    expect(
      (await complete(tok.rec, ids.sub, { again: true }).expect(409)).body
        .message,
    ).toContain('NO_TRAINER_SESSIONS');
    expect((await view()).subscriptions[0].blockedReason).toBe(
      'NO_TRAINER_SESSIONS',
    );
  });

  it('refuses a package whose sessions the door takes, and a frozen or closed subscription', async () => {
    expect(
      (await complete(tok.rec, ids.doorSub).expect(409)).body.message,
    ).toContain('DEDUCTED_AT_CHECK_IN');
    expect(await left(ids.doorSub)).toBe(3);
    const last = await prisma.trainerSessionConsumption.findFirstOrThrow({
      where: {
        subscriptionId: ids.sub,
        sourceType: 'TRAINING_COMPLETED',
        id: { not: ids.first },
      },
    });
    await prisma.subscription.update({
      where: { id: ids.sub },
      data: { status: 'FROZEN' },
    });
    expect(
      (await complete(tok.rec, ids.sub, { again: true }).expect(409)).body
        .message,
    ).toContain('SUBSCRIPTION_FROZEN');
    await prisma.subscription.update({
      where: { id: ids.sub },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });
    expect(
      (await complete(tok.rec, ids.sub, { again: true }).expect(409)).body
        .message,
    ).toContain('NO_VALID_SUBSCRIPTION');
    expect(
      (
        await as(tok.manager)
          .post(`/trainer-sessions/${last.id}/reverse`, {
            reason: 'اشتراك مغلق',
          })
          .expect(409)
      ).body.message,
    ).toContain('SUBSCRIPTION_CLOSED');
    expect(await left(ids.sub)).toBe(0);
  });
});
