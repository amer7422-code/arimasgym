    const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Khartoum', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    await post(tok.owner, '/finance/periods', { branchId: ids.a, name: 'POS attempts test period', startsOn: localDate, endsOn: localDate }).expect(201);
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PosService } from '../src/pos/pos.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// Settling a sale attempt whose result the screen does not know (APP-007 phase 3). The sale transaction and
// the settling request take the same per-attempt advisory lock, and a settled "not sold" key never sells.
describe('point-of-sale sale attempts (PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const post = (token: string, url: string, body: object, key?: string) => {
    const r = http().post(url).set('Authorization', `Bearer ${token}`);
    return (key ? r.set('Idempotency-Key', key) : r).send(body);
  };
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const saleBody = () => ({ branchId: ids.a, method: 'CARD', items: [{ productId: ids.towel, quantity: '1' }] });
  const sell = (token: string, key: string) => post(token, '/pos/sales', saleBody(), key);
  const resolveOwn = (token: string, key: string, branchId = ids.a) => post(token, `/pos/sales/attempts/${key}/resolve`, { branchId });
  const salesWithKey = (key: string) => prisma.posSale.count({ where: { idempotencyKey: key } });

  jest.setTimeout(60_000);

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

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249900000981', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.a = (await post(tok.owner, '/branches', { code: 'ATTA', name: 'Attempts A' }).expect(201)).body.id;
    ids.b = (await post(tok.owner, '/branches', { code: 'ATTB', name: 'Attempts B' }).expect(201)).body.id;
    const manager = await staffWithToken(app, prisma, '+249900000982', [{ role: 'BRANCH_MANAGER', branchId: ids.a }]);
    const cashier = await staffWithToken(app, prisma, '+249900000983', [{ role: 'RECEPTIONIST', branchId: ids.a }]);
    const other = await staffWithToken(app, prisma, '+249900000984', [{ role: 'RECEPTIONIST', branchId: ids.a }]);
    const accountant = await staffWithToken(app, prisma, '+249900000985', [{ role: 'ACCOUNTANT', branchId: ids.a }]);
    const managerB = await staffWithToken(app, prisma, '+249900000986', [{ role: 'BRANCH_MANAGER', branchId: ids.b }]);
    Object.assign(tok, { manager: manager.token, cashier: cashier.token, other: other.token, accountant: accountant.token, managerB: managerB.token });
    Object.assign(ids, { cashier: cashier.userId, accountant: accountant.userId });
    const units = await http().get('/catalog/units').set('Authorization', `Bearer ${tok.owner}`).expect(200);
    const piece = units.body.find((unit: { code: string }) => unit.code === 'piece').id;
    ids.towel = (await post(tok.owner, '/catalog/products', { branchId: ids.a, name: 'Towel', price: '1000', baseUnitId: piece }).expect(201)).body.id;
    // The first sale creates the branch's number counters, which the in-flight test below holds.
    await sell(tok.cashier, idem()).expect(201);
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await app.close();
  });

  it('settles a committed sale whose response was lost as SOLD, with that sale', async () => {
    jest.spyOn(app.get(PosService), 'get').mockRejectedValueOnce(new Error('response lost after commit'));
    const key = idem();
    await sell(tok.cashier, key).expect(500);
    const res = await resolveOwn(tok.cashier, key).expect(200);
    const stored = await prisma.posSale.findFirstOrThrow({ where: { idempotencyKey: key } });
    expect(res.body).toMatchObject({ outcome: 'SOLD', sale: { id: stored.id, status: 'COMPLETED' } });
    expect(await prisma.posSaleAttemptVoid.count({ where: { idempotencyKey: key } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: 'POS_SALE_ATTEMPT_RESOLVED', entityId: stored.id } })).toBe(1);
  });

  it('settles an attempt that made no sale as NOT_SOLD, finally: the key never sells afterwards', async () => {
    const key = idem();
    const before = await prisma.posSale.count();
    const res = await resolveOwn(tok.cashier, key).expect(200);
    expect(res.body).toEqual({ outcome: 'NOT_SOLD', sale: null });
    // A request with that key arriving late is refused and writes nothing.
    const late = await sell(tok.cashier, key).expect(409);
    expect(late.body.message).toContain('settled as not sold');
    expect(await prisma.posSale.count()).toBe(before);
    // Settling again gives the same answer and does not record it twice.
    await resolveOwn(tok.cashier, key).expect(200, { outcome: 'NOT_SOLD', sale: null });
    expect(await prisma.posSaleAttemptVoid.count({ where: { idempotencyKey: key } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'POS_SALE_ATTEMPT_VOIDED', data: { path: ['idempotencyKey'], equals: key } } })).toBe(1);
  });

  it('waits for a sale of the same attempt that is still running, then returns it as SOLD', async () => {
    const key = idem();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let held!: () => void;
    const holding = new Promise<void>((resolve) => { held = resolve; });
    // Hold the branch's number counters so the sale stops inside its transaction, after taking the attempt lock.
    const blocker = prisma.$transaction(async (tx) => {
      await tx.$queryRawUnsafe('SELECT 1 FROM "branch_counters" WHERE "branch_id" = $1::uuid FOR UPDATE', ids.a);
      held();
      await gate;
    }, { timeout: 30_000 });
    await holding;
    const sale = Promise.resolve().then(() => sell(tok.cashier, key));
    let resolution: Promise<request.Response> | undefined;
    try {
      await waitUntilBlocked('branch_counters');
      resolution = Promise.resolve().then(() => resolveOwn(tok.cashier, key));
      await waitUntilBlocked('pg_advisory_xact_lock');
    } finally {
      release();
    }
    await blocker;
    const [sold, settled] = await Promise.all([sale, resolution]);
    expect(sold.status).toBe(201);
    expect(settled?.status).toBe(200);
    expect(settled?.body).toMatchObject({ outcome: 'SOLD', sale: { id: sold.body.id } });
    expect(await prisma.posSaleAttemptVoid.count({ where: { idempotencyKey: key } })).toBe(0);
  });

  it('never both sells and settles NOT_SOLD when a sale and its settling race', async () => {
    for (let round = 0; round < 12; round += 1) {
      const key = idem();
      const [sold, settled] = await Promise.all([sell(tok.cashier, key), resolveOwn(tok.cashier, key)]);
      const sales = await salesWithKey(key);
      const voids = await prisma.posSaleAttemptVoid.count({ where: { idempotencyKey: key } });
      expect(sales + voids).toBe(1);
      if (settled.body.outcome === 'SOLD') {
        expect([sold.status, sales, voids]).toEqual([201, 1, 0]);
      } else {
        expect(settled.body.outcome).toBe('NOT_SOLD');
        expect([sold.status, sales, voids]).toEqual([409, 0, 1]);
      }
    }
  });

  it('lets only the cashier settle their own attempt, without needing pos.sell', async () => {
    jest.spyOn(app.get(PosService), 'get').mockRejectedValueOnce(new Error('response lost after commit'));
    const key = idem();
    await sell(tok.cashier, key).expect(500);
    // Another cashier's own route looks in their own attempts: it cannot see or settle this one.
    await resolveOwn(tok.other, key).expect(200, { outcome: 'NOT_SOLD', sale: null });
    await resolveOwn(tok.cashier, key).expect(200);
    expect((await resolveOwn(tok.cashier, key)).body.outcome).toBe('SOLD');
    // No pos.sell (accountant) still settles its own attempt; no access to the branch is refused.
    await resolveOwn(tok.accountant, idem()).expect(200, { outcome: 'NOT_SOLD', sale: null });
    await resolveOwn(tok.cashier, idem(), ids.b).expect(403);
    await resolveOwn(tok.cashier, 'bad key!').expect(400);
  });

  it("lets a manager with pos.cancel in the branch settle a cashier's attempt", async () => {
    jest.spyOn(app.get(PosService), 'get').mockRejectedValueOnce(new Error('response lost after commit'));
    const key = idem();
    await sell(tok.cashier, key).expect(500);
    const body = { branchId: ids.a, cashierId: ids.cashier, idempotencyKey: key };
    await post(tok.other, '/pos/sales/attempts/resolve', body).expect(403);
    await post(tok.managerB, '/pos/sales/attempts/resolve', body).expect(403);
    const res = await post(tok.manager, '/pos/sales/attempts/resolve', body).expect(200);
    expect(res.body.outcome).toBe('SOLD');
    // The attempt is tied to its branch.
    await post(tok.owner, '/pos/sales/attempts/resolve', { ...body, branchId: ids.b }).expect(422);

    const unsold = { branchId: ids.a, cashierId: ids.cashier, idempotencyKey: idem() };
    await post(tok.manager, '/pos/sales/attempts/resolve', unsold).expect(200, { outcome: 'NOT_SOLD', sale: null });
    const voided = await prisma.posSaleAttemptVoid.findUniqueOrThrow({
      where: { cashierId_idempotencyKey: { cashierId: ids.cashier, idempotencyKey: unsold.idempotencyKey } },
    });
    expect(voided.branchId).toBe(ids.a);
    await sell(tok.cashier, unsold.idempotencyKey).expect(409);
  });

  it('keeps settled attempts final in the database', async () => {
    const row = await prisma.posSaleAttemptVoid.findFirstOrThrow();
    await expect(prisma.posSaleAttemptVoid.delete({ where: { cashierId_idempotencyKey: { cashierId: row.cashierId, idempotencyKey: row.idempotencyKey } } }))
      .rejects.toThrow();
    await expect(prisma.$executeRawUnsafe('UPDATE "pos_sale_attempt_voids" SET "voided_at" = now() WHERE "idempotency_key" = $1', row.idempotencyKey))
      .rejects.toThrow();
  });
});
