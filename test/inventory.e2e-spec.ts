import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

describe('store inventory (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let owner: string;
  let manager: string;
  let reception: string;
  let branchA: string;
  let branchB: string;
  let productId: string;
  let productInB: string;

  const api = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const adjust = (token: string, id: string, body: Record<string, string>) =>
    api().post(`/inventory/products/${id}/adjustments`).set(auth(token)).send(body);
  const inventorySnapshot = async (id: string) => ({
    stock: await prisma.productStock.findUnique({ where: { productId: id } }),
    movements: await prisma.stockMovement.findMany({ where: { productId: id }, orderBy: { id: "asc" } }),
    audit: await prisma.auditLog.findMany({ where: { entity: "product", entityId: id, action: { startsWith: "STOCK_" } }, orderBy: { id: "asc" } }),
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    owner = (await staffWithToken(app, prisma, '+249900000911', [{ role: 'OWNER' }])).token;
    branchA = (await api().post('/branches').set(auth(owner)).send({ code: 'INVA', name: 'Inventory A' }).expect(201)).body.id;
    branchB = (await api().post('/branches').set(auth(owner)).send({ code: 'INVB', name: 'Inventory B' }).expect(201)).body.id;
    manager = (await staffWithToken(app, prisma, '+249900000912', [{ role: 'BRANCH_MANAGER', branchId: branchA }])).token;
    reception = (await staffWithToken(app, prisma, '+249900000913', [{ role: 'RECEPTIONIST', branchId: branchA }])).token;
    const units = await api().get('/catalog/units').set(auth(owner)).expect(200);
    const piece = units.body.find((unit: { code: string }) => unit.code === 'piece').id;
    productId = (await api().post('/catalog/products').set(auth(manager)).send({ branchId: branchA, name: 'مياه معدنية', price: '2500', baseUnitId: piece }).expect(201)).body.id;
    productInB = (await api().post('/catalog/products').set(auth(owner)).send({ branchId: branchB, name: 'Water', price: '2500', baseUnitId: piece }).expect(201)).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('starts tracking with an opening balance that only stock.adjust in the branch may set', async () => {
    const before = await api().get(`/catalog/products/${productId}`).set(auth(reception)).expect(200);
    expect(before.body.stock).toBeNull();
    const beforeDeniedOpening = await inventorySnapshot(productId);
    await api().post(`/inventory/products/${productId}/opening`).set(auth(reception)).send({ quantity: '10' }).expect(403);
    expect(await inventorySnapshot(productId)).toEqual(beforeDeniedOpening);
    const beforeForeignOpening = await inventorySnapshot(productInB);
    await api().post(`/inventory/products/${productInB}/opening`).set(auth(manager)).send({ quantity: '10' }).expect(403);
    expect(await inventorySnapshot(productInB)).toEqual(beforeForeignOpening);
    await api().post(`/inventory/products/${productId}/opening`).set(auth(manager)).send({ quantity: '-1' }).expect(400);
    const opened = await api().post(`/inventory/products/${productId}/opening`).set(auth(manager)).send({ quantity: '10', lowStockThreshold: '3' }).expect(201);
    expect(opened.body).toMatchObject({ productId, branchId: branchA, quantity: '10', lowStockThreshold: '3', status: 'IN_STOCK' });
    await api().post(`/inventory/products/${productId}/opening`).set(auth(manager)).send({ quantity: '5' }).expect(409);
    const listed = await api().get(`/catalog/products?branchId=${branchA}`).set(auth(reception)).expect(200);
    expect(listed.body.items[0].stock).toEqual({ quantity: '10', lowStockThreshold: '3', status: 'IN_STOCK' });
  });

  it('adjusts with reason rules and never lets the balance go below zero', async () => {
    await adjust(manager, productId, { delta: '2', reason: 'DAMAGED' }).expect(400);
    await adjust(manager, productId, { delta: '-1', reason: 'RECEIVED' }).expect(400);
    await adjust(manager, productId, { delta: '1', reason: 'OPENING' }).expect(400);
    await adjust(manager, productId, { delta: '1', reason: 'OTHER' }).expect(400);
    const beforeDeniedAdjustment = await inventorySnapshot(productId);
    await adjust(reception, productId, { delta: '-1', reason: 'DAMAGED' }).expect(403);
    expect(await inventorySnapshot(productId)).toEqual(beforeDeniedAdjustment);
    expect((await adjust(manager, productId, { delta: '-2', reason: 'DAMAGED', note: 'bottles cracked' }).expect(200)).body.quantity).toBe('8');
    expect((await adjust(manager, productId, { delta: '5.5', reason: 'RECEIVED' }).expect(200)).body.quantity).toBe('13.5');
    const empty = await adjust(manager, productId, { delta: '-13.5', reason: 'COUNT_CORRECTION' }).expect(200);
    expect(empty.body).toMatchObject({ quantity: '0', status: 'OUT' });
    const refused = await adjust(manager, productId, { delta: '-1', reason: 'LOST' }).expect(409);
    expect(refused.body.message).toContain('Not enough stock');
    const beforeForeignAdjustment = await inventorySnapshot(productInB);
    await adjust(manager, productInB, { delta: '1', reason: 'RECEIVED' }).expect(403);
    expect(await inventorySnapshot(productInB)).toEqual(beforeForeignAdjustment);
  });

  it('reports low and out-of-stock products and filters the product list', async () => {
    await api().put(`/inventory/products/${productId}/threshold`).set(auth(manager)).send({ lowStockThreshold: '5' }).expect(200);
    const low = await adjust(manager, productId, { delta: '4', reason: 'RECEIVED' }).expect(200);
    expect(low.body).toMatchObject({ quantity: '4', lowStockThreshold: '5', status: 'LOW' });
    const report = await api().get(`/inventory/low-stock?branchId=${branchA}`).set(auth(reception)).expect(200);
    expect(report.body).toEqual({ count: 1, items: [expect.objectContaining({ productId, name: 'مياه معدنية', status: 'LOW' })] });
    await api().get(`/inventory/low-stock?branchId=${branchB}`).set(auth(reception)).expect(403);
    const lowList = await api().get(`/catalog/products?branchId=${branchA}&stock=LOW`).set(auth(reception)).expect(200);
    expect(lowList.body.items.map((item: { id: string }) => item.id)).toEqual([productId]);
    const outList = await api().get(`/catalog/products?branchId=${branchA}&stock=OUT`).set(auth(reception)).expect(200);
    expect(outList.body.total).toBe(0);
  });

  it('serialises concurrent removals so only one can take the last units', async () => {
    const results = await Promise.all([
      adjust(manager, productId, { delta: '-3', reason: 'LOST' }),
      adjust(manager, productId, { delta: '-3', reason: 'LOST' }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    const stock = await prisma.productStock.findUniqueOrThrow({ where: { productId } });
    expect(stock.quantity.toString()).toBe('1');
  });

  it('keeps an append-only movement history with the actor', async () => {
    const page = await api().get(`/inventory/products/${productId}/movements`).set(auth(reception)).expect(200);
    expect(page.body.total).toBe(6);
    expect(page.body.items[0]).toMatchObject({ reason: 'LOST', delta: '-3', balanceAfter: '1' });
    expect(page.body.items.at(-1)).toMatchObject({ reason: 'OPENING', delta: '10', balanceAfter: '10' });
    expect(page.body.items[0].actor.id).toBeDefined();
    await expect(prisma.$executeRawUnsafe('UPDATE stock_movements SET note = $1', 'tamper')).rejects.toThrow();
    await expect(prisma.$executeRawUnsafe('DELETE FROM stock_movements')).rejects.toThrow();
    const audit = await prisma.auditLog.findMany({ where: { entity: 'product', entityId: productId, action: { startsWith: 'STOCK_' } } });
    expect(audit.map((row) => row.action)).toEqual(expect.arrayContaining(['STOCK_OPENED', 'STOCK_ADJUSTED', 'STOCK_THRESHOLD_SET']));
  });

  it('refuses stock changes on a deleted (archived) product', async () => {
    await api().post(`/catalog/products/${productId}/archive`).set(auth(manager)).expect(200);
    await adjust(manager, productId, { delta: '1', reason: 'RECEIVED' }).expect(409);
    await api().post(`/catalog/products/${productId}/restore`).set(auth(manager)).expect(200);
  });

  it('keeps a low-stock level of zero instead of dropping it', async () => {
    const units = await api().get('/catalog/units').set(auth(owner)).expect(200);
    const piece = units.body.find((unit: { code: string }) => unit.code === 'piece').id;
    const id = (await api().post('/catalog/products').set(auth(manager)).send({ branchId: branchA, name: 'Zero level', price: '100', baseUnitId: piece }).expect(201)).body.id;
    const opened = await api().post(`/inventory/products/${id}/opening`).set(auth(manager)).send({ quantity: '1', lowStockThreshold: '0' }).expect(201);
    expect(opened.body).toMatchObject({ quantity: '1', lowStockThreshold: '0', status: 'IN_STOCK' });
    const stored = await prisma.productStock.findUniqueOrThrow({ where: { productId: id } });
    expect(stored.lowStockThreshold?.toString()).toBe('0');
    await api().put(`/inventory/products/${id}/threshold`).set(auth(manager)).send({ lowStockThreshold: null }).expect(200);
    const reset = await api().put(`/inventory/products/${id}/threshold`).set(auth(manager)).send({ lowStockThreshold: '0' }).expect(200);
    expect(reset.body.lowStockThreshold).toBe('0');
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: id, action: 'STOCK_OPENED' } });
    expect(audit.data).toMatchObject({ lowStockThreshold: '0' });
  });

  it('lets the database refuse stock rows that disagree with the product branch', async () => {
    await expect(prisma.$executeRawUnsafe('UPDATE product_stocks SET branch_id = $1::uuid WHERE product_id = $2::uuid', branchB, productId))
      .rejects.toThrow(/must match the product's branch/);
    await expect(prisma.$executeRawUnsafe(
      `INSERT INTO stock_movements (id, branch_id, product_id, reason, delta, balance_after, actor_user_id)
       SELECT gen_random_uuid(), $1::uuid, product_id, 'RECEIVED', 1, 2, (SELECT actor_user_id FROM stock_movements LIMIT 1)
       FROM product_stocks WHERE product_id = $2::uuid`, branchB, productId,
    )).rejects.toThrow(/must match the stock row's branch/);
    await expect(prisma.$executeRawUnsafe('UPDATE products SET branch_id = $1::uuid WHERE id = $2::uuid', branchB, productId))
      .rejects.toThrow(/cannot change branch/);
    const stock = await prisma.productStock.findUniqueOrThrow({ where: { productId } });
    expect(stock.branchId).toBe(branchA);
  });

  describe('branch integrity under concurrency', () => {
    jest.setTimeout(30_000);

    // Waits until another backend is blocked on a row lock running a statement that starts with `prefix`.
    const waitUntilBlocked = async (prefix: string) => {
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(
          `SELECT count(*)::int AS n FROM pg_stat_activity
           WHERE wait_event_type = 'Lock' AND state = 'active' AND query ILIKE $1`, `${prefix}%`,
        );
        if (rows[0]?.n) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(`no backend blocked on "${prefix}"`);
    };

    const freshProduct = async (name: string) => {
      const units = await api().get('/catalog/units').set(auth(owner)).expect(200);
      const piece = units.body.find((unit: { code: string }) => unit.code === 'piece').id;
      return (await api().post('/catalog/products').set(auth(owner)).send({ branchId: branchA, name, price: '100', baseUnitId: piece }).expect(201)).body.id as string;
    };

    // Prisma queries are lazy: start one now and keep its outcome (error or null) without an unhandled rejection.
    const started = (query: () => PromiseLike<unknown>) => Promise.resolve().then(query).then(() => null, (error: unknown) => error);
    type RawDb = { $executeRawUnsafe: (query: string, ...values: unknown[]) => Promise<number> };
    const insertStock = (db: RawDb, id: string, branch: string) =>
      db.$executeRawUnsafe(
        'INSERT INTO product_stocks (product_id, branch_id, quantity, updated_at) VALUES ($1::uuid, $2::uuid, 1, now())', id, branch,
      );
    const moveProduct = (db: RawDb, id: string, branch: string) =>
      db.$executeRawUnsafe('UPDATE products SET branch_id = $1::uuid WHERE id = $2::uuid', branch, id);

    it('blocks a branch move while a stock row for the old branch is being created', async () => {
      const id = await freshProduct('Race stock first');
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      let inserted!: () => void;
      const stockInserted = new Promise<void>((resolve) => { inserted = resolve; });
      const creating = prisma.$transaction(async (tx) => {
        await insertStock(tx, id, branchA);
        inserted();
        await gate;
      }, { timeout: 20_000 });
      await stockInserted;
      const moving = started(() => moveProduct(prisma, id, branchB));
      try {
        await waitUntilBlocked('UPDATE products');
      } finally {
        release();
      }
      await creating;
      expect(String(await moving)).toMatch(/cannot change branch/);
      const product = await prisma.product.findUniqueOrThrow({ where: { id } });
      const stock = await prisma.productStock.findUniqueOrThrow({ where: { productId: id } });
      expect([product.branchId, stock.branchId]).toEqual([branchA, branchA]);
    });

    it('blocks a stock row for the old branch while the product is being moved', async () => {
      const id = await freshProduct('Race move first');
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      let moved!: () => void;
      const productMoved = new Promise<void>((resolve) => { moved = resolve; });
      const moving = prisma.$transaction(async (tx) => {
        await moveProduct(tx, id, branchB);
        moved();
        await gate;
      }, { timeout: 20_000 });
      await productMoved;
      const creating = started(() => insertStock(prisma, id, branchA));
      try {
        await waitUntilBlocked('INSERT INTO product_stocks');
      } finally {
        release();
      }
      await moving;
      expect(String(await creating)).toMatch(/must match the product's branch/);
      expect(await prisma.productStock.findUnique({ where: { productId: id } })).toBeNull();
    });

    it('blocks a movement for the old branch while the stock row is being re-pointed', async () => {
      const id = await freshProduct('Race movement');
      await api().post(`/inventory/products/${id}/opening`).set(auth(owner)).send({ quantity: '5' }).expect(201);
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      let held!: () => void;
      const stockHeld = new Promise<void>((resolve) => { held = resolve; });
      // Simulates a writer that changes the stock row's branch (allowed only together with its product, so both move here).
      const repointing = prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe('ALTER TABLE products DISABLE TRIGGER products_branch_locked_by_stock');
        await moveProduct(tx, id, branchB);
        await tx.$executeRawUnsafe('UPDATE product_stocks SET branch_id = $1::uuid WHERE product_id = $2::uuid', branchB, id);
        await tx.$executeRawUnsafe('ALTER TABLE products ENABLE TRIGGER products_branch_locked_by_stock');
        held();
        await gate;
      }, { timeout: 20_000 });
      await stockHeld;
      const recording = started(() => prisma.$executeRawUnsafe(
        `INSERT INTO stock_movements (id, branch_id, product_id, reason, delta, balance_after, actor_user_id)
         SELECT gen_random_uuid(), $1::uuid, $2::uuid, 'RECEIVED', 1, 6, (SELECT actor_user_id FROM stock_movements LIMIT 1)`,
        branchA, id,
      ));
      try {
        await waitUntilBlocked('INSERT INTO stock_movements');
      } finally {
        release();
      }
      await repointing;
      expect(String(await recording)).toMatch(/must match the stock row's branch/);
    });
  });
});
