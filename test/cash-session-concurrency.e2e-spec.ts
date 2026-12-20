import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// Cash and the drawer close never interleave: every cash payment or refund either lands in an open
// session that its close then counts, or is refused because the session closed first.
// Covers the point-of-sale sale and cancellation and the existing collection and refund routes.
describe('cash session vs cash payments (PostgreSQL concurrency)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;
  let ownerId: string;
  const ids: Record<string, string> = {};
  const http = () => request(app.getHttpServer());
  const post = (url: string, body: object, key: string | null = idem()) => {
    const r = http().post(url).set('Authorization', `Bearer ${token}`);
    return (key ? r.set('Idempotency-Key', key) : r).send(body);
  };

  jest.setTimeout(60_000);

  // Waits until another backend is blocked on a lock running a statement that contains `fragment`.
  const waitUntilBlocked = async (fragment: string) => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND state = 'active' AND query ILIKE $1`,
        `%${fragment}%`,
      );
      if (rows[0]?.n) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`no backend blocked on "${fragment}"`);
  };

  const openSession = async () =>
    (await post('/cash-sessions/open', { branchId: ids.branch, openingFloat: '0.00' }, null).expect(201)).body.id as string;

  // Holds a close of the open session in its own transaction (locked FOR UPDATE and marked closed, as
  // closeSession does) while `operation` runs, then commits the close. Returns the operation's response.
  async function closeWhile(sessionId: string, operation: () => request.Test) {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let locked!: () => void;
    const closing = new Promise<void>((resolve) => { locked = resolve; });
    const close = prisma.$transaction(async (tx) => {
      await tx.$queryRawUnsafe('SELECT 1 FROM "cash_sessions" WHERE "id" = $1::uuid FOR UPDATE', sessionId);
      await tx.$executeRawUnsafe(
        `UPDATE "cash_sessions" SET "open_marker" = NULL, "closed_at" = now(), "closed_by_id" = $2::uuid,
           "expected_cash" = "opening_float", "counted_cash" = "opening_float", "difference" = 0 WHERE "id" = $1::uuid`,
        sessionId, ownerId,
      );
      locked();
      await gate;
    }, { timeout: 30_000 });
    await closing;
    const pending = Promise.resolve().then(() => operation());
    try {
      await waitUntilBlocked('FROM "cash_sessions"');
    } finally {
      release();
    }
    await close;
    return pending;
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249900000971', [{ role: 'OWNER' }]);
    token = owner.token;
    ownerId = (await prisma.user.findFirstOrThrow({ where: { phone: '+249900000971' } })).id;
    ids.branch = (await post('/branches', { code: 'CSHA', name: 'Cash A' }, null).expect(201)).body.id;
    const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Khartoum', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    await post('/finance/periods', { branchId: ids.branch, name: 'Cash concurrency test period', startsOn: localDate, endsOn: localDate }, null).expect(201);
    const units = await http().get('/catalog/units').set('Authorization', `Bearer ${token}`).expect(200);
    const piece = units.body.find((unit: { code: string }) => unit.code === 'piece').id;
    ids.product = (await post('/catalog/products', { branchId: ids.branch, name: 'Towel', price: '1000', baseUnitId: piece }, null).expect(201)).body.id;
    ids.member = (await post('/members', { fullName: 'Cash Member', phone: '+249912000971', homeBranchId: ids.branch }, null).expect(201)).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const cashSale = () => post('/pos/sales', { branchId: ids.branch, method: 'CASH', items: [{ productId: ids.product, quantity: '1' }] });

  it('refuses a point-of-sale cash sale that waited for a drawer close, and writes nothing', async () => {
    const session = await openSession();
    const before = await prisma.posSale.count();
    const res = await closeWhile(session, cashSale);
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('Open a cash session');
    expect(await prisma.posSale.count()).toBe(before);
    expect(await prisma.payment.count({ where: { cashSessionId: session } })).toBe(0);
  });

  it('refuses a point-of-sale cash refund that waited for a drawer close, and keeps the sale', async () => {
    await openSession();
    const sale = (await cashSale().expect(201)).body;
    const session = (await prisma.cashSession.findFirstOrThrow({ where: { branchId: ids.branch, closedAt: null } })).id;
    const res = await closeWhile(session, () =>
      post(`/pos/sales/${sale.id}/cancel`, { reason: 'drawer race', refundConfirmed: true }));
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('Open a cash session');
    expect((await prisma.posSale.findUniqueOrThrow({ where: { id: sale.id } })).status).toBe('COMPLETED');
    expect(await prisma.payment.count({ where: { posSaleId: sale.id, kind: 'REFUND' } })).toBe(0);
  });

  it('refuses a member cash collection and a manual cash refund that waited for a drawer close', async () => {
    const first = await openSession();
    const collect = () => post('/payments', { memberId: ids.member, branchId: ids.branch, amount: '500.00', method: 'CASH' });
    const refused = await closeWhile(first, collect);
    expect(refused.status).toBe(409);
    expect(await prisma.payment.count({ where: { cashSessionId: first } })).toBe(0);

    await openSession();
    const paid = (await collect().expect(201)).body;
    const second = (await prisma.cashSession.findFirstOrThrow({ where: { branchId: ids.branch, closedAt: null } })).id;
    const refund = await closeWhile(second, () => post(`/payments/${paid.id}/refund`, { reason: 'drawer race' }));
    expect(refund.status).toBe(409);
    expect(await prisma.payment.count({ where: { refundOfId: paid.id } })).toBe(0);
  });

  it('counts every cash sale that lands in a session when sales and closes race', async () => {
    for (let round = 0; round < 8; round += 1) {
      const session = await openSession();
      const close = () => post(`/cash-sessions/${session}/close`, { countedCash: '0.00' }, null);
      const results = await Promise.all([cashSale(), close(), cashSale()]);
      expect(results[1]?.status).toBe(200);
      const closed = await prisma.cashSession.findUniqueOrThrow({ where: { id: session } });
      const linked = await prisma.payment.aggregate({ where: { cashSessionId: session, method: 'CASH', kind: 'PAYMENT' }, _sum: { amount: true } });
      // What the close expected is exactly the cash that ended up in its session.
      expect(closed.expectedCash?.toString()).toBe((linked._sum.amount ?? 0).toString());
      for (const sale of [results[0], results[2]]) expect([201, 409]).toContain(sale?.status);
    }
  });
});
