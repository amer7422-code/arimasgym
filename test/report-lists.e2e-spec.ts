import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDays, todayIn, toDbDate } from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// REP-LISTS-01: the lists behind the reports, each kept to the branches and sales the staff member may see.
describe('report lists (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let today = '';
  let phone = 300;

  const as = (token: string) => ({
    get: (url: string) => request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${token}`),
    put: (url: string, body: object) => request(app.getHttpServer()).put(url).set('Authorization', `Bearer ${token}`).send(body),
    post: (url: string, body: object, key = idem()) => request(app.getHttpServer()).post(url).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', key).send(body),
  });
  const list = async (token: string, name: string, query: string) => (await as(token).get(`/reports/lists/${name}?${query}`).expect(200)).body;
  const period = () => `from=${today}&to=${today}`;
  const newMember = async (fullName: string, homeBranchId = ids.a) =>
    (await as(tok.owner!).post('/members', { fullName, phone: `+249912000${(phone += 1)}`, homeBranchId }).expect(201)).body.id as string;
  const sell = async (token: string, memberId: string, branchId = ids.a, extra: object = {}) =>
    (await as(token).post('/subscriptions', { memberId, planId: ids.plan, branchId, ...extra }).expect(201)).body.id as string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249973000001', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    ids.a = (await as(tok.owner).post('/branches', { code: 'RLA', name: 'فرع أ' }).expect(201)).body.id;
    ids.b = (await as(tok.owner).post('/branches', { code: 'RLB', name: 'فرع ب' }).expect(201)).body.id;
    const manager = await staffWithToken(app, prisma, '+249973000002', [{ role: 'BRANCH_MANAGER', branchId: ids.a }]);
    tok.manager = manager.token;
    ids.manager = manager.userId;
    tok.reception = (await staffWithToken(app, prisma, '+249973000003', [{ role: 'RECEPTIONIST', branchId: ids.a }])).token;
    ids.plan = (await as(tok.owner).post('/plans', { name: 'شهري', durationDays: 90, price: '9000.00', access: 'ALL_BRANCHES' }).expect(201)).body.id;
    today = todayIn((await prisma.branch.findUniqueOrThrow({ where: { id: ids.a } })).timezone);
  });

  afterAll(async () => {
    await app.close();
  });

  it('opens only with report.view, in a branch the staff member works in', async () => {
    for (const name of ['instalments', 'absent', `refunds?${period()}`, `sellers?${period()}`, `subscriptions?${period()}`]) {
      await as(tok.reception!).get(`/reports/lists/${name}`).expect(403);
    }
    await as(tok.manager!).get(`/reports/lists/absent?branchId=${ids.b}`).expect(403);
    await as(tok.owner!).get(`/reports/lists/refunds?from=${today}&to=${addDays(today, -1)}`).expect(400);
    await as(tok.owner!).get(`/reports/lists/refunds?from=${addDays(today, -400)}&to=${today}`).expect(400);
    await as(tok.owner!).get('/reports/lists/absent?days=0').expect(400);
  });

  it('lists overdue instalments and those due in the days asked for', async () => {
    await as(tok.owner!).put('/subscription-settings', { instalmentsEnabled: true }).expect(200);
    const member = await newMember('عضو بالتقسيط');
    const sub = await sell(tok.owner!, member, ids.a, {
      instalments: [0, 30, 60].map((days) => ({ dueDate: addDays(today, days), amount: '3000.00' })),
    });
    await as(tok.owner!).post('/payments', { memberId: member, branchId: ids.a, amount: '3500.00', method: 'CARD', subscriptionId: sub }).expect(201);
    await prisma.subscriptionInstalment.update({ where: { subscriptionId_seq: { subscriptionId: sub, seq: 2 } }, data: { dueDate: toDbDate(addDays(today, -5)) } });

    const near = await list(tok.manager!, 'instalments', `branchId=${ids.a}&days=30`);
    expect(near).toMatchObject({ count: 1, truncated: false, totals: [{ overdue: '2500.00', overdueCount: 1, upcoming: '0.00', upcomingCount: 0 }] });
    expect(near.rows[0]).toMatchObject({ branch: 'RLA', member: { id: member, fullName: 'عضو بالتقسيط' }, seq: 2, daysOverdue: 5, remaining: '2500.00' });
    const far = await list(tok.manager!, 'instalments', 'days=60');
    expect(far.rows.map((row: { seq: number }) => row.seq)).toEqual([2, 3]);
    expect(far.totals[0]).toMatchObject({ overdue: '2500.00', upcoming: '3000.00', upcomingCount: 1 });
  });

  it('lists members who stopped coming, not those who came or are frozen', async () => {
    const started = toDbDate(addDays(today, -40));
    const visit = (memberId: string, daysAgo: number, result: 'ALLOWED' | 'DENIED' = 'ALLOWED') => prisma.accessDecision.create({
      data: { branchId: ids.b!, memberId, method: 'MANUAL', result, reason: result === 'ALLOWED' ? 'OK' : 'OUTSTANDING_BALANCE', decidedAt: new Date(Date.now() - daysAgo * 86_400_000) },
    });
    const running = async (name: string, data: object = {}) => {
      const member = await newMember(name);
      await prisma.subscription.update({ where: { id: await sell(tok.owner!, member) }, data: { startDate: started, ...data } });
      return member;
    };
    const away = await running('غائب');
    await visit(away, 20);
    await visit(away, 2, 'DENIED'); // turned away at the door is not a visit
    const never = await running('لم يحضر');
    await visit(await running('حضر قريباً'), 3); // another branch counts
    await running('مجمّد', { status: 'FROZEN' });
    await running('انتهى', { endDate: toDbDate(addDays(today, -1)) });

    const found = await list(tok.manager!, 'absent', `branchId=${ids.a}&days=14`);
    expect(found.rows.map((row: { member: { id: string } }) => row.member.id)).toEqual([never, away]);
    expect(found).toMatchObject({ count: 2, truncated: false });
    expect(found.rows[0]).toMatchObject({ lastVisit: null, daysAway: 40, plan: 'شهري' });
    expect(found.rows[1].daysAway).toBeGreaterThanOrEqual(19);
    expect((await list(tok.manager!, 'absent', `branchId=${ids.a}&days=30`)).rows.map((row: { member: { id: string } }) => row.member.id)).toEqual([never]);
  });

  it('lists refunds with their reason and receipt, and adds them up', async () => {
    const member = await newMember('عضو بمرتجع');
    // Money with nothing to settle stays as the member's credit, which can be given back.
    const payment = (await as(tok.owner!).post('/payments', { memberId: member, branchId: ids.a, amount: '9000.00', method: 'CARD' }).expect(201)).body;
    await as(tok.owner!).post(`/payments/${payment.id}/refund`, { amount: '1200.50', reason: 'دفعة زائدة' }).expect(201);
    const found = await list(tok.manager!, 'refunds', period());
    expect(found).toMatchObject({ count: 1, truncated: false, totals: [{ amount: '1200.50', count: 1 }] });
    expect(found.rows[0]).toMatchObject({
      branch: 'RLA', date: today, member: { id: member }, source: 'MEMBER', amount: '1200.50', method: 'CARD', reason: 'دفعة زائدة', refundOfReceiptNo: payment.receiptNo, staffName: 'Staff 0001',
    });
    expect((await list(tok.owner!, 'refunds', `${period()}&branchId=${ids.b}`)).rows).toEqual([]);
  });

  it('compares sellers over subscriptions and the shop, and leaves out a cancelled shop sale', async () => {
    const units = (await as(tok.owner!).get('/catalog/units').expect(200)).body as Array<{ id: string; code: string }>;
    const towel = (await as(tok.owner!).post('/catalog/products', { branchId: ids.a, name: 'منشفة', price: '700', baseUnitId: units.find((unit) => unit.code === 'piece')!.id }).expect(201)).body.id;
    const before = await list(tok.owner!, 'sellers', `${period()}&branchId=${ids.a}`);
    const rowOf = (answer: { rows: Array<{ sellerId: string | null }> }, id = ids.manager) => answer.rows.find((row) => row.sellerId === id);
    expect(rowOf(before)).toBeUndefined();

    await as(tok.manager!).post('/cash-sessions/open', { branchId: ids.a, openingFloat: '0.00' }).expect(201);
    const shopSale = () => as(tok.manager!).post('/pos/sales', { branchId: ids.a, items: [{ productId: towel, quantity: '2' }], method: 'CASH' }).expect(201);
    await shopSale();
    const cancelled = (await shopSale()).body.id;
    await as(tok.manager!).post(`/pos/sales/${cancelled}/cancel`, { reason: 'خطأ في الطلب', refundConfirmed: true }).expect(201);
    await sell(tok.manager!, await newMember('عضو باعه المدير'));

    const all = await list(tok.owner!, 'sellers', `${period()}&branchId=${ids.a}`);
    expect(all).toMatchObject({ view: 'all', mayChooseView: true });
    expect(rowOf(all)).toMatchObject({ sellerName: 'Staff 0002', subscriptions: { amount: '9000.00', count: 1 }, shop: { amount: '1400.00', count: 1 }, services: { amount: '0.00', count: 0 }, total: '10400.00' });
    const own = await list(tok.owner!, 'sellers', `${period()}&branchId=${ids.a}&view=own`);
    expect(own.view).toBe('own');
    expect(own.rows.map((row: { sellerId: string }) => row.sellerId)).toEqual([ids.owner]);
    // The cancelled sale's refund is on the refunds list, as the shop's.
    expect((await list(tok.owner!, 'refunds', period())).rows).toEqual(expect.arrayContaining([expect.objectContaining({ source: 'SHOP', amount: '1400.00', member: null })]));
  });

  it('lists the subscriptions the summary counts, in one branch or in every branch', async () => {
    await sell(tok.owner!, await newMember('عضو فرع ب', ids.b), ids.b);
    const summary = (await as(tok.owner!).get(`/reports/summary?${period()}`).expect(200)).body;
    const all = await list(tok.owner!, 'subscriptions', period());
    expect(all.count).toBe(summary.total.newSubscriptions);
    expect(all).toMatchObject({ renewals: 0, truncated: false });
    expect(all.rows[0]).toMatchObject({ branch: 'RLB', date: today, plan: 'شهري', price: '9000.00', isRenewal: false, sellerName: 'Staff 0001' });
    const own = await list(tok.manager!, 'subscriptions', period());
    expect(own.count).toBe(all.count - 1);
    expect(own.rows.every((row: { branch: string }) => row.branch === 'RLA')).toBe(true);
  });
});
