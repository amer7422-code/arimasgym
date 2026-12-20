import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// F-53: list prices of organization-wide plans per branch, in each branch's currency.
describe('plan prices per branch (e2e)', () => {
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
    tok.owner = (await staffWithToken(app, prisma, '+249940000001', [{ role: 'OWNER' }])).token;
    ids.sdg = (await as(tok.owner).post('/branches', { code: 'PRC1', name: 'فرع جنيه' }).expect(201)).body.id;
    ids.usd = (await as(tok.owner).post('/branches', { code: 'PRC2', name: 'فرع دولار', currency: 'USD' }).expect(201)).body.id;
    const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Khartoum', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    await as(tok.owner).post('/finance/periods', { branchId: ids.sdg, name: 'Plan price test period', startsOn: localDate, endsOn: localDate }).expect(201);
    await as(tok.owner).post('/finance/periods', { branchId: ids.usd, name: 'Plan price test period', startsOn: localDate, endsOn: localDate }).expect(201);
    tok.manager = (await staffWithToken(app, prisma, '+249940000002', [{ role: 'BRANCH_MANAGER', branchId: ids.sdg }])).token;
    tok.recUsd = (await staffWithToken(app, prisma, '+249940000003', [{ role: 'RECEPTIONIST', branchId: ids.usd }])).token;
    ids.plan = (await as(tok.owner).post('/plans', { name: 'شهري عام', durationDays: 30, price: '15000.00', access: 'HOME_BRANCH' }).expect(201)).body.id;
    ids.branchPlan = (await as(tok.owner).post('/plans', { name: 'خاص بالفرع', durationDays: 30, price: '9000.00', access: 'HOME_BRANCH', branchId: ids.sdg }).expect(201)).body.id;
    ids.member = (await as(tok.recUsd).post('/members', { fullName: 'عضو دولار', phone: '+249940000101', homeBranchId: ids.usd }).expect(201)).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const planAt = async (token: string, branchId: string) =>
    (await as(token).get(`/plans?branchId=${branchId}`).expect(200)).body.find((p: { id: string }) => p.id === ids.plan);

  it('without a branch price, a branch in another currency cannot sell the plan (as before)', async () => {
    const plan = await planAt(tok.recUsd, ids.usd);
    expect(plan).toMatchObject({ price: '15000.00', currency: 'SDG', branchPrices: [], priceAtBranch: null });
    expect((await planAt(tok.owner, ids.sdg)).priceAtBranch).toEqual({ branchId: ids.sdg, price: '15000.00', currency: 'SDG' });
    const sale = await as(tok.recUsd).post('/subscriptions', { memberId: ids.member, planId: ids.plan, branchId: ids.usd }, idem()).expect(400);
    expect(sale.body.message).toContain('no price in this branch currency');
  });

  it('only plan.manage sets branch prices, never on a branch-only plan, and validates the amount', async () => {
    await as(tok.manager).put(`/plans/${ids.plan}/branch-prices/${ids.sdg}`, { price: '12000.00' }).expect(403);
    await as(tok.owner).put(`/plans/${ids.branchPlan}/branch-prices/${ids.sdg}`, { price: '8000.00' }).expect(400);
    await as(tok.owner).put(`/plans/${ids.plan}/branch-prices/${ids.usd}`, { price: '-1' }).expect(400);
    await as(tok.owner).put(`/plans/${ids.plan}/branch-prices/${ids.usd}`, { price: 'abc' }).expect(400);
    await as(tok.owner).put(`/plans/00000000-0000-4000-8000-000000000000/branch-prices/${ids.usd}`, { price: '20.00' }).expect(404);
  });

  it('a branch price in the branch currency makes the plan sellable there; the sale, invoice and ledger use it', async () => {
    const set = await as(tok.owner).put(`/plans/${ids.plan}/branch-prices/${ids.usd}`, { price: '20.00' }).expect(200);
    expect(set.body.branchPrices).toEqual([{ branchId: ids.usd, price: '20.00', currency: 'USD' }]);
    expect(set.body.priceAtBranch).toEqual({ branchId: ids.usd, price: '20.00', currency: 'USD' });
    const priceSetEvent = await prisma.outboxEvent.findFirstOrThrow({
      where: { eventType: 'membership.plan.branch_price_set', aggregateId: ids.plan },
    });
    expect(priceSetEvent).toMatchObject({ branchId: ids.usd, currency: 'USD' });
    expect(priceSetEvent.payload).toMatchObject({ planId: ids.plan, branchId: ids.usd, price: '20.00', currency: 'USD', previousPrice: null });
    expect((await planAt(tok.recUsd, ids.usd)).priceAtBranch).toEqual({ branchId: ids.usd, price: '20.00', currency: 'USD' });
    // The plan's own price is unchanged elsewhere.
    expect((await planAt(tok.owner, ids.sdg)).priceAtBranch).toEqual({ branchId: ids.sdg, price: '15000.00', currency: 'SDG' });

    await as(tok.recUsd).post('/subscriptions', { memberId: ids.member, planId: ids.plan, branchId: ids.usd, price: '25.00' }, idem()).expect(400);
    const sale = await as(tok.recUsd).post('/subscriptions', { memberId: ids.member, planId: ids.plan, branchId: ids.usd }, idem()).expect(201);
    expect(sale.body).toMatchObject({ price: '20.00', balance: '20.00', balanceCurrency: 'USD' });
    const sub = await prisma.subscription.findUniqueOrThrow({ where: { id: sale.body.id } });
    expect({ list: sub.listPrice.toFixed(2), currency: sub.currency }).toEqual({ list: '20.00', currency: 'USD' });
    const invoice = await prisma.invoice.findFirstOrThrow({ where: { memberId: ids.member } });
    expect({ total: invoice.total.toFixed(2), currency: invoice.currency }).toEqual({ total: '20.00', currency: 'USD' });
    const entry = await prisma.journalEntry.findFirstOrThrow({ where: { sourceType: 'SUBSCRIPTION_SALE', sourceId: sub.id } });
    expect(entry.currency).toBe('USD');
    expect(await prisma.auditLog.count({ where: { action: 'PLAN_BRANCH_PRICE_SET', entityId: ids.plan } })).toBe(1);
  });

  it('changing a branch price is audited with before and after; removing it restores the old rule', async () => {
    await as(tok.owner).put(`/plans/${ids.plan}/branch-prices/${ids.usd}`, { price: '18.50' }).expect(200);
    const changed = await prisma.auditLog.findFirstOrThrow({ where: { action: 'PLAN_BRANCH_PRICE_SET', entityId: ids.plan }, orderBy: { createdAt: 'desc' } });
    expect(changed.data).toMatchObject({ before: { price: '20.00', currency: 'USD' }, after: { price: '18.50', currency: 'USD' } });

    await as(tok.owner).del(`/plans/${ids.plan}/branch-prices/${ids.usd}`).expect(204);
    await as(tok.owner).del(`/plans/${ids.plan}/branch-prices/${ids.usd}`).expect(404);
    expect((await planAt(tok.recUsd, ids.usd)).priceAtBranch).toBeNull();
    expect(await prisma.auditLog.count({ where: { action: 'PLAN_BRANCH_PRICE_REMOVED', entityId: ids.plan } })).toBe(1);
    const removedEvent = await prisma.outboxEvent.findFirstOrThrow({
      where: { eventType: 'membership.plan.branch_price_removed', aggregateId: ids.plan },
    });
    expect(removedEvent).toMatchObject({ branchId: ids.usd, currency: 'USD' });
    expect(removedEvent.payload).toMatchObject({ planId: ids.plan, branchId: ids.usd, removedPrice: '18.50', currency: 'USD' });
  });
});
