import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

describe('moving a member to another branch (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};

  const as = (token: string) => ({
    post: (url: string, data: object = {}, key?: string) => {
      const r = request(app.getHttpServer()).post(url).set('Authorization', `Bearer ${token}`);
      return (key ? r.set('Idempotency-Key', key) : r).send(data);
    },
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (await staffWithToken(app, prisma, '+249980000001', [{ role: 'OWNER' }])).token;
    ids.b1 = (await as(tok.owner).post('/branches', { code: 'MVA', name: 'فرع أ' }).expect(201)).body.id;
    ids.b2 = (await as(tok.owner).post('/branches', { code: 'MVB', name: 'فرع ب' }).expect(201)).body.id;
    tok.rec1 = (await staffWithToken(app, prisma, '+249980000002', [{ role: 'RECEPTIONIST', branchId: ids.b1 }])).token;
    tok.manager1 = (await staffWithToken(app, prisma, '+249980000004', [{ role: 'BRANCH_MANAGER', branchId: ids.b1 }])).token;
    tok.manager2 = (await staffWithToken(app, prisma, '+249980000003', [{ role: 'BRANCH_MANAGER', branchId: ids.b2 }])).token;
  });

  afterAll(async () => {
    await app.close();
  });

  // BR-LINK-01: a home-branch subscription follows the member, so the new branch's door lets them in.
  it('moves the home-branch subscription with the member, unless told not to', async () => {
    const plan = async (name: string, over: object) => (await as(tok.owner).post('/plans', {
      name, durationDays: 30, price: '10000.00', access: 'HOME_BRANCH', ...over,
    }).expect(201)).body.id as string;
    const homePlan = await plan('الفرع الأساسي فقط', {});
    const chosenPlan = await plan('فرع محدد', { access: 'SELECTED_BRANCHES', allowedBranchIds: [ids.b1] });
    const sold = async (phone: string, planId: string) => {
      const member = (await as(tok.rec1).post('/members', { fullName: 'عضو منقول', phone, homeBranchId: ids.b1 }).expect(201)).body.id as string;
      const sale = (await as(tok.owner).post('/subscriptions', { memberId: member, planId, branchId: ids.b1 }, idem()).expect(201)).body;
      return { member, sub: sale.id as string };
    };
    const row = (id: string) => prisma.subscription.findUniqueOrThrow({ where: { id } });

    const moved = await sold('+249912000021', homePlan);
    const before = await row(moved.sub);
    expect(before.allowedBranchIds).toEqual([ids.b1]);
    await as(tok.owner).post(`/members/${moved.member}/transfer`, { homeBranchId: ids.b2 }).expect(201);
    const after = await row(moved.sub);
    expect(after.allowedBranchIds).toEqual([ids.b2]);
    expect({ start: after.startDate, end: after.endDate, price: after.price.toString(), soldAt: after.soldAtBranchId })
      .toEqual({ start: before.startDate, end: before.endDate, price: before.price.toString(), soldAt: ids.b1 });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'MEMBER_TRANSFERRED', entityId: moved.member } });
    expect(audit.data).toMatchObject({ from: ids.b1, to: ids.b2, movedSubscriptionIds: [moved.sub] });

    const kept = await sold('+249912000022', homePlan);
    await as(tok.owner).post(`/members/${kept.member}/transfer`, { homeBranchId: ids.b2, moveSubscriptions: false }).expect(201);
    expect((await row(kept.sub)).allowedBranchIds).toEqual([ids.b1]);

    const chosen = await sold('+249912000023', chosenPlan);
    await as(tok.owner).post(`/members/${chosen.member}/transfer`, { homeBranchId: ids.b2 }).expect(201);
    expect((await row(chosen.sub)).allowedBranchIds).toEqual([ids.b1]);
  });

  it('rejects member transfers from staff without source and target branch scope without side effects', async () => {
    const plan = (await as(tok.owner).post('/plans', {
      name: 'خطة اختبار رفض النقل', durationDays: 30, price: '10000.00', access: 'HOME_BRANCH',
    }).expect(201)).body.id as string;
    const memberId = (await as(tok.rec1).post('/members', {
      fullName: 'عضو لا يجوز نقله', phone: '+249912000024', homeBranchId: ids.b1,
    }).expect(201)).body.id as string;
    const subscriptionId = (await as(tok.owner).post('/subscriptions', {
      memberId, planId: plan, branchId: ids.b1,
    }, idem()).expect(201)).body.id as string;

    const snapshot = async () => ({
      member: await prisma.member.findUniqueOrThrow({
        where: { id: memberId },
        select: { id: true, homeBranchId: true, updatedAt: true },
      }),
      subscriptions: await prisma.subscription.findMany({
        where: { memberId },
        orderBy: { id: 'asc' },
        select: { id: true, allowedBranchIds: true, status: true, startDate: true, endDate: true, price: true, updatedAt: true },
      }),
      audit: await prisma.auditLog.findMany({
        where: { entity: 'member', entityId: memberId },
        orderBy: { createdAt: 'asc' },
        select: { id: true, action: true, branchId: true, data: true },
      }),
      outbox: await prisma.outboxEvent.findMany({
        where: { aggregateType: 'member', aggregateId: memberId },
        orderBy: { createdAt: 'asc' },
        select: { id: true, eventType: true, branchId: true, payload: true },
      }),
    });

    const before = await snapshot();
    expect(before.subscriptions.map((row) => row.id)).toContain(subscriptionId);

    await as(tok.rec1).post(`/members/${memberId}/transfer`, { homeBranchId: ids.b2 }).expect(403);
    await as(tok.manager1).post(`/members/${memberId}/transfer`, { homeBranchId: ids.b2 }).expect(403);
    await as(tok.manager2).post(`/members/${memberId}/transfer`, { homeBranchId: ids.b2 }).expect(404);

    expect(await snapshot()).toEqual(before);
  });

});
