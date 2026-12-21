import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PosService } from '../src/pos/pos.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// Point of sale (APP-007 phase 3). Tests run in order and share state.
describe('point of sale (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}, key?: string) => {
      const r = http().post(url).set('Authorization', `Bearer ${token}`);
      return (key ? r.set('Idempotency-Key', key) : r).send(body);
    },
    delete: (url: string) => http().delete(url).set('Authorization', `Bearer ${token}`),
  });

  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const sell = (token: string, body: object, key = idem()) => as(token).post('/pos/sales', body, key);
  const stockOf = async (productId: string) => (await prisma.productStock.findUniqueOrThrow({ where: { productId } })).quantity.toString();
  const counts = async () => ({
    sales: await prisma.posSale.count(),
    invoices: await prisma.invoice.count(),
    payments: await prisma.payment.count(),
    entries: await prisma.journalEntry.count(),
    movements: await prisma.stockMovement.count(),
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249900000951', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.a = (await as(tok.owner).post('/branches', { code: 'POSA', name: 'POS A' }).expect(201)).body.id;
    ids.b = (await as(tok.owner).post('/branches', { code: 'POSB', name: 'POS B' }).expect(201)).body.id;
    const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Khartoum', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    await as(tok.owner).post('/finance/periods', { branchId: ids.a, name: 'POS test period', startsOn: localDate, endsOn: localDate }).expect(201);
    await as(tok.owner).post('/finance/periods', { branchId: ids.b, name: 'POS test period', startsOn: localDate, endsOn: localDate }).expect(201);
    tok.manager = (await staffWithToken(app, prisma, '+249900000952', [{ role: 'BRANCH_MANAGER', branchId: ids.a }])).token;
    tok.reception = (await staffWithToken(app, prisma, '+249900000953', [{ role: 'RECEPTIONIST', branchId: ids.a }])).token;
    tok.receptionB = (await staffWithToken(app, prisma, '+249900000956', [{ role: 'RECEPTIONIST', branchId: ids.b }])).token;
    tok.accountant = (await staffWithToken(app, prisma, '+249900000954', [{ role: 'ACCOUNTANT', branchId: ids.a }])).token;
    tok.trainer = (await staffWithToken(app, prisma, '+249900000955', [{ role: 'TRAINER', branchId: ids.a }])).token;

    const units = await as(tok.owner).get('/catalog/units').expect(200);
    const piece = units.body.find((unit: { code: string }) => unit.code === 'piece').id;
    const product = async (branchId: string, name: string, price: string, extra: object = {}) =>
      (await as(tok.owner).post('/catalog/products', { branchId, name, price, baseUnitId: piece, ...extra }).expect(201)).body.id as string;
    ids.water = await product(ids.a, 'مياه', '2500');
    ids.towel = await product(ids.a, 'منشفة', '10000');
    ids.hidden = await product(ids.a, 'Back office', '100', { showInPos: false });
    ids.waterB = await product(ids.b, 'Water B', '2500');
    await as(tok.owner).post(`/inventory/products/${ids.water}/opening`, { quantity: '5' }).expect(201);
    await as(tok.owner).post(`/inventory/products/${ids.waterB}/opening`, { quantity: '5' }).expect(201);
    ids.member = (await as(tok.reception).post('/members', { fullName: 'عضو المتجر', phone: '+249912000951', homeBranchId: ids.a }).expect(201)).body.id;
    await as(tok.reception).post('/cash-sessions/open', { branchId: ids.a, openingFloat: '0.00' }).expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  it('sells only with pos.sell in the branch and an Idempotency-Key', async () => {
    const body = { branchId: ids.a, items: [{ productId: ids.towel, quantity: '1' }], method: 'CASH' };
    await sell(tok.accountant, body).expect(403);
    await sell(tok.trainer, body).expect(403);
    await as(tok.reception).post('/pos/sales', body).expect(400);
    await sell(tok.reception, { ...body, branchId: ids.b, items: [{ productId: ids.waterB, quantity: '1' }] }).expect(403);
  });

  it('records a walk-in cash sale as one invoice, one payment and stock movements, all balanced', async () => {
    const res = await sell(tok.reception, {
      branchId: ids.a, method: 'CASH',
      items: [{ productId: ids.water, quantity: '1' }, { productId: ids.towel, quantity: '1' }, { productId: ids.water, quantity: '1' }],
    }).expect(201);
    ids.walkIn = res.body.id;
    expect(res.body).toMatchObject({
      channel: 'IN_BRANCH', status: 'COMPLETED', member: null, method: 'CASH', subtotal: '15000.00', discountTotal: '0.00', total: '15000.00', itemCount: 2,
      discount: null, cancellation: null,
    });
    expect(res.body.invoiceNo).toMatch(/^INV-POSA-/);
    expect(res.body.lines).toEqual([
      expect.objectContaining({ productId: ids.water, name: 'مياه', quantity: '2', unitPrice: '2500.00', total: '5000.00' }),
      expect.objectContaining({ productId: ids.towel, name: 'منشفة', quantity: '1', total: '10000.00' }),
    ]);
    expect(await stockOf(ids.water)).toBe('3');
    const movement = await prisma.stockMovement.findFirstOrThrow({ where: { posSaleId: ids.walkIn } });
    expect(movement).toMatchObject({ reason: 'SALE', productId: ids.water });
    expect(movement.delta.toString()).toBe('-2');
    // The untracked towel is sold without a movement.
    expect(await prisma.stockMovement.count({ where: { posSaleId: ids.walkIn } })).toBe(1);

    const invoice = await as(tok.reception).get(`/invoices/${res.body.invoiceId}`).expect(200);
    expect(invoice.body).toMatchObject({ source: 'POS_SALE', memberId: null, member: null, posSaleId: ids.walkIn, total: '15000.00', outstanding: '0.00', isSettled: true });
    const payment = await prisma.payment.findFirstOrThrow({ where: { posSaleId: ids.walkIn } });
    expect(payment).toMatchObject({ kind: 'PAYMENT', memberId: null, method: 'CASH' });
    expect(payment.cashSessionId).not.toBeNull();

    const lines = await prisma.journalLine.findMany({ where: { entry: { sourceId: { in: [res.body.invoiceId, payment.id] } } } });
    const sum = (code: string, side: 'debit' | 'credit') =>
      lines.filter((line) => line.accountCode === code).reduce((total, line) => total + Number(line[side]), 0);
    expect(sum('4100', 'credit')).toBe(15000);
    expect(sum('1000', 'debit')).toBe(15000);
    expect(sum('1100', 'debit') - sum('1100', 'credit')).toBe(0);
  });

  it('does not sell twice for a repeated Idempotency-Key', async () => {
    const before = await counts();
    const key = idem();
    const body = { branchId: ids.a, items: [{ productId: ids.towel, quantity: '1' }], method: 'CARD' };
    const first = await sell(tok.reception, body, key).expect(201);
    const second = await sell(tok.reception, body, key).expect(201);
    expect(second.body.id).toBe(first.body.id);
    expect((await counts()).sales).toBe(before.sales + 1);
  });

  it('applies a whole-sale discount only with pos.discount, and keeps the member balance at zero', async () => {
    const body = {
      branchId: ids.a, memberId: ids.member, method: 'CARD', reference: 'POS-123',
      items: [{ productId: ids.towel, quantity: '2' }, { productId: ids.water, quantity: '1' }],
      discount: { type: 'PERCENT', value: '10' },
    };
    await sell(tok.reception, body).expect(403);
    await sell(tok.manager, { ...body, discount: { type: 'AMOUNT', value: '22500.00' } }).expect(400);
    const res = await sell(tok.manager, body).expect(201);
    ids.memberSale = res.body.id;
    expect(res.body).toMatchObject({
      member: { id: ids.member, fullName: 'عضو المتجر' }, method: 'CARD', reference: 'POS-123',
      subtotal: '22500.00', discount: { type: 'PERCENT', value: '10.00' }, discountTotal: '2250.00', total: '20250.00',
    });
    const lineTotal = res.body.lines.reduce((total: number, line: { total: string }) => total + Number(line.total), 0);
    expect(lineTotal).toBe(20250);
    // Invoice and payment both touch the member's receivables, so the member owes nothing afterwards.
    const owed = await prisma.journalLine.aggregate({ where: { memberId: ids.member, accountCode: '1100' }, _sum: { debit: true, credit: true } });
    expect(Number(owed._sum.debit)).toBe(20250);
    expect(Number(owed._sum.debit) - Number(owed._sum.credit)).toBe(0);
  });

  it('refuses a sale that cannot be completed and writes nothing', async () => {
    const before = await counts();
    const tooMany = await sell(tok.reception, { branchId: ids.a, method: 'CASH', items: [{ productId: ids.towel, quantity: '1' }, { productId: ids.water, quantity: '9' }] }).expect(409);
    expect(tooMany.body.message).toContain('Not enough stock for مياه');
    await sell(tok.reception, { branchId: ids.a, method: 'CASH', items: [{ productId: ids.hidden, quantity: '1' }] }).expect(409);
    await sell(tok.reception, { branchId: ids.a, method: 'CASH', items: [{ productId: ids.waterB, quantity: '1' }] }).expect(404);
    await sell(tok.reception, { branchId: ids.a, method: 'CASH', items: [{ productId: ids.water, quantity: '0' }] }).expect(400);
    await sell(tok.reception, { branchId: ids.a, method: 'CASH', items: [] }).expect(400);
    // Beyond what the invoice columns hold: a clear 400, not a database error.
    const huge = await sell(tok.reception, { branchId: ids.a, method: 'CARD', items: [{ productId: ids.towel, quantity: '9999999999' }] }).expect(400);
    expect(huge.body.message).toContain('too large');
    // Branch B has no open cash drawer.
    const noDrawer = await sell(tok.owner, { branchId: ids.b, method: 'CASH', items: [{ productId: ids.waterB, quantity: '1' }] }).expect(409);
    expect(noDrawer.body.message).toContain('Open a cash session');
    expect(await counts()).toEqual(before);
    expect(await stockOf(ids.water)).toBe('2');
    expect(await stockOf(ids.waterB)).toBe('5');
  });

  it('lets only one of two concurrent sales take the last units', async () => {
    const body = { branchId: ids.a, method: 'CARD', items: [{ productId: ids.water, quantity: '2' }] };
    const results = await Promise.all([sell(tok.reception, body), sell(tok.manager, body)]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    expect(await stockOf(ids.water)).toBe('0');
    ids.lastUnits = (results.find((result) => result.status === 201) as { body: { id: string } }).body.id;
  });

  it('keeps sale money out of manual refunds, allocations and allocation reversals', async () => {
    const payment = await prisma.payment.findFirstOrThrow({ where: { posSaleId: ids.walkIn }, include: { allocations: true } });
    await as(tok.owner).post(`/payments/${payment.id}/refund`, { reason: 'manual' }, idem()).expect(409);
    await as(tok.owner).post(`/payments/${payment.id}/allocations`, {}, idem()).expect(409);
    await as(tok.owner).post(`/payment-allocations/${payment.allocations[0]?.id}/reverse`, {}, idem()).expect(409);
    await as(tok.owner).post(`/inventory/products/${ids.towel}/adjustments`, { delta: '-1', reason: 'SALE' }).expect(400);
  });

  it('lists and shows orders with order.read in the branch only', async () => {
    const list = await as(tok.accountant).get(`/pos/sales?branchId=${ids.a}`).expect(200);
    expect(list.body.total).toBe(4);
    expect(list.body.items[0]).toMatchObject({ id: ids.lastUnits, status: 'COMPLETED' });
    const walkIn = list.body.items.find((item: { id: string }) => item.id === ids.walkIn);
    expect(walkIn).toMatchObject({ member: null, itemCount: 2, total: '15000.00', cashier: { name: expect.any(String) } });
    const byInvoice = await as(tok.reception).get(`/pos/sales?branchId=${ids.a}&q=${encodeURIComponent(walkIn.invoiceNo)}`).expect(200);
    expect(byInvoice.body.items.map((item: { id: string }) => item.id)).toEqual([ids.walkIn]);
    const byMember = await as(tok.reception).get(`/pos/sales?branchId=${ids.a}&q=${encodeURIComponent('عضو المتجر')}`).expect(200);
    expect(byMember.body.items.map((item: { id: string }) => item.id)).toEqual([ids.memberSale]);
    await as(tok.reception).get(`/pos/sales?branchId=${ids.b}`).expect(403);
    await as(tok.trainer).get(`/pos/sales?branchId=${ids.a}`).expect(403);
    await as(tok.reception).get(`/pos/sales/${ids.walkIn}`).expect(200);
  });

  it('cancels a whole sale: credit note, refund the same way, and the stock comes back', async () => {
    const body = { reason: 'خطأ في الطلب', refundConfirmed: true };
    await as(tok.reception).post(`/pos/sales/${ids.walkIn}/cancel`, body, idem()).expect(403);
    await as(tok.manager).post(`/pos/sales/${ids.walkIn}/cancel`, body).expect(400);
    // The refund is done outside the system first; cancelling must confirm it.
    const unconfirmed = await as(tok.manager).post(`/pos/sales/${ids.walkIn}/cancel`, { reason: 'خطأ في الطلب' }, idem()).expect(400);
    expect(JSON.stringify(unconfirmed.body)).toContain('actually refunded');
    await as(tok.manager).post(`/pos/sales/${ids.walkIn}/cancel`, { ...body, refundConfirmed: false }, idem()).expect(400);
    const res = await as(tok.manager).post(`/pos/sales/${ids.walkIn}/cancel`, body, idem()).expect(200);
    expect(res.body).toMatchObject({ status: 'CANCELLED', cancellation: { reason: 'خطأ في الطلب', creditNoteNo: expect.stringMatching(/^CN-POSA-/), refundReceiptNo: expect.any(String) } });
    expect(await stockOf(ids.water)).toBe('2');
    const back = await prisma.stockMovement.findFirstOrThrow({ where: { posSaleId: ids.walkIn, reason: 'SALE_CANCELLED' } });
    expect(back.delta.toString()).toBe('2');

    const invoice = await as(tok.manager).get(`/invoices/${res.body.invoiceId}`).expect(200);
    expect(invoice.body).toMatchObject({ credited: '15000.00', allocated: '0.00', outstanding: '0.00' });
    const refund = await prisma.payment.findFirstOrThrow({ where: { posSaleId: ids.walkIn, kind: 'REFUND' } });
    expect(refund).toMatchObject({ method: 'CASH', memberId: null });
    expect(refund.amount.toString()).toBe('15000');
    expect(refund.cashSessionId).not.toBeNull();

    await as(tok.manager).post(`/pos/sales/${ids.walkIn}/cancel`, { reason: 'again', refundConfirmed: true }, idem()).expect(409);
    const cancelled = await as(tok.reception).get(`/pos/sales?branchId=${ids.a}&status=CANCELLED`).expect(200);
    expect(cancelled.body.items.map((item: { id: string }) => item.id)).toEqual([ids.walkIn]);
    const audit = await prisma.auditLog.findMany({ where: { entityId: ids.walkIn }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((row) => row.action)).toEqual(['POS_SALE_COMPLETED', 'POS_SALE_CANCELLED']);
  });

  it('keeps the books balanced and the sale records consistent in the database', async () => {
    const trial = await as(tok.owner).get(`/reports/trial-balance?branchId=${ids.a}`).expect(200);
    const rows = trial.body as { balanced: boolean; lines: { account: string; credit: string; debit: string }[] }[];
    expect(rows.every((row) => row.balanced)).toBe(true);
    const store = rows.flatMap((row) => row.lines).find((line) => line.account === '4100');
    // Sold 15000 + 10000 + 20250 + 5000, cancelled 15000.
    expect(Number(store?.credit) - Number(store?.debit)).toBe(35250);
    const receivables = await prisma.journalLine.aggregate({ where: { accountCode: '1100', memberId: null }, _sum: { debit: true, credit: true } });
    expect(Number(receivables._sum.debit) - Number(receivables._sum.credit)).toBe(0);

    await expect(prisma.$executeRawUnsafe('DELETE FROM pos_sales WHERE id = $1::uuid', ids.walkIn)).rejects.toThrow();
    await expect(prisma.$executeRawUnsafe(`UPDATE pos_sales SET cancel_reason = 'changed' WHERE id = $1::uuid`, ids.walkIn))
      .rejects.toThrow(/cancelled sale cannot change/);
    await expect(prisma.$executeRawUnsafe('UPDATE pos_sales SET branch_id = $1::uuid WHERE id = $2::uuid', ids.b, ids.memberSale))
      .rejects.toThrow(/cannot be re-assigned/);
    // Money of a sale keeps the sale's member; only point-of-sale money may have no member.
    // (Invoices cannot be updated at all, so these go through payment inserts.)
    const insertPayment = (receiptNo: string, branchId: string, saleId: string | null) => prisma.$executeRawUnsafe(
      `INSERT INTO payments (id, kind, receipt_no, branch_id, journal_entry_id, amount, currency, method, pos_sale_id)
       SELECT gen_random_uuid(), 'PAYMENT', $1, $2::uuid, journal_entry_id, 1, 'SDG', 'CARD', $3::uuid FROM invoices LIMIT 1`,
      receiptNo, branchId, saleId,
    );
    await expect(insertPayment('X-1', ids.a, ids.memberSale)).rejects.toThrow(/must carry the member of its point-of-sale sale/);
    await expect(insertPayment('X-2', ids.a, null)).rejects.toThrow(/payments_member_or_pos_sale_or_booking_chk/);
    await expect(prisma.$executeRawUnsafe(
      `INSERT INTO stock_movements (id, branch_id, product_id, reason, delta, balance_after, actor_user_id)
       SELECT gen_random_uuid(), branch_id, product_id, 'SALE', -1, 1, (SELECT actor_user_id FROM stock_movements LIMIT 1)
       FROM product_stocks WHERE product_id = $1::uuid`, ids.water,
    )).rejects.toThrow(/stock_movements_pos_sale_reason_chk/);
    await expect(insertPayment('X-3', ids.b, ids.memberSale)).rejects.toThrow(/branch of its point-of-sale sale/);
  });

  it('cancels a sale only once when two cancellations race', async () => {
    const cancel = () => as(tok.manager).post(`/pos/sales/${ids.memberSale}/cancel`, { reason: 'duplicate', refundConfirmed: true, refundReference: 'CARD-RF-77' }, idem());
    const results = await Promise.all([cancel(), cancel()]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    expect(await prisma.payment.count({ where: { posSaleId: ids.memberSale, kind: 'REFUND' } })).toBe(1);
    const cardRefund = await prisma.payment.findFirstOrThrow({ where: { posSaleId: ids.memberSale, kind: 'REFUND' } });
    expect(cardRefund).toMatchObject({ method: 'CARD', reference: 'CARD-RF-77' });
    expect(await prisma.creditNote.count({ where: { invoice: { posSaleId: ids.memberSale } } })).toBe(1);
    expect(await prisma.stockMovement.count({ where: { posSaleId: ids.memberSale, reason: 'SALE_CANCELLED' } })).toBe(1);
    const owed = await prisma.journalLine.aggregate({ where: { memberId: ids.member, accountCode: '1100' }, _sum: { debit: true, credit: true } });
    expect(Number(owed._sum.debit) - Number(owed._sum.credit)).toBe(0);
  });

  describe('a failure after the money committed', () => {
    afterEach(() => jest.restoreAllMocks());

    it('never sells twice when the sale committed but its response was lost', async () => {
      const pos = app.get(PosService);
      jest.spyOn(pos, 'get').mockRejectedValueOnce(new Error('response lost after commit'));
      const key = idem();
      const body = { branchId: ids.a, method: 'CARD', items: [{ productId: ids.towel, quantity: '1' }] };
      const before = await counts();
      await sell(tok.reception, body, key).expect(500);
      // The sale committed; the HTTP idempotency record was dropped by the failure.
      expect((await counts()).sales).toBe(before.sales + 1);
      // With the HTTP record gone, the same key for a different cart is refused by the sale itself.
      const other = await sell(tok.reception, { ...body, items: [{ productId: ids.towel, quantity: '2' }] }, key).expect(422);
      expect(other.body.message).toContain('different sale');
      const retry = await sell(tok.reception, body, key).expect(201);
      expect(await counts()).toMatchObject({ sales: before.sales + 1, invoices: before.invoices + 1, payments: before.payments + 1 });
      const stored = await prisma.posSale.findFirstOrThrow({ where: { idempotencyKey: key } });
      expect(retry.body.id).toBe(stored.id);
    });

    it('rejects a lost-sale retry when the payment reference changes', async () => {
      const pos = app.get(PosService);
      jest.spyOn(pos, 'get').mockRejectedValueOnce(new Error('response lost after commit'));
      const key = idem();
      const body = { branchId: ids.a, method: 'CARD', reference: 'CARD-ORIGINAL', items: [{ productId: ids.towel, quantity: '1' }] };
      const before = await counts();
      await sell(tok.manager, body, key).expect(500);
      const mismatch = await sell(tok.manager, { ...body, reference: 'CARD-OTHER' }, key).expect(422);
      expect(mismatch.body.message).toContain('different sale');
      const retry = await sell(tok.manager, body, key).expect(201);
      expect(retry.body.reference).toBe('CARD-ORIGINAL');
      expect(await counts()).toMatchObject({ sales: before.sales + 1, invoices: before.invoices + 1, payments: before.payments + 1 });
    });
    it('replays a lost discounted sale with a fractional quantity by the same key', async () => {
      const pos = app.get(PosService);
      jest.spyOn(pos, 'get').mockRejectedValueOnce(new Error('response lost after commit'));
      const key = idem();
      const body = { branchId: ids.a, method: 'CARD', discount: { type: 'PERCENT', value: '10' }, items: [{ productId: ids.towel, quantity: '1.5' }] };
      const before = await counts();
      await sell(tok.manager, body, key).expect(500);
      // Values written differently but meaning the same sale still match the stored one.
      const retry = await sell(tok.manager, { ...body, discount: { type: 'PERCENT', value: '10.0' }, items: [{ productId: ids.towel, quantity: '1.500' }] }, key).expect(201);
      expect(retry.body.discount).toEqual({ type: 'PERCENT', value: '10.00' });
      expect((await counts()).sales).toBe(before.sales + 1);
      expect(retry.body.id).toBe((await prisma.posSale.findFirstOrThrow({ where: { idempotencyKey: key } })).id);
    });

    it('never refunds twice when the cancellation committed but its response was lost', async () => {
      const sale = (await sell(tok.manager, { branchId: ids.a, method: 'CARD', items: [{ productId: ids.towel, quantity: '1' }] }).expect(201)).body;
      const pos = app.get(PosService);
      jest.spyOn(pos, 'get').mockRejectedValueOnce(new Error('response lost after commit'));
      const key = idem();
      const body = { reason: 'lost response', refundConfirmed: true };
      await as(tok.manager).post(`/pos/sales/${sale.id}/cancel`, body, key).expect(500);
      // The same key with a different reason is refused, not answered with the first cancellation.
      await as(tok.manager).post(`/pos/sales/${sale.id}/cancel`, { ...body, reason: 'another reason' }, key).expect(422);
      const retry = await as(tok.manager).post(`/pos/sales/${sale.id}/cancel`, body, key).expect(200);
      expect(retry.body).toMatchObject({ id: sale.id, status: 'CANCELLED' });
      expect(await prisma.payment.count({ where: { posSaleId: sale.id, kind: 'REFUND' } })).toBe(1);
      expect(await prisma.creditNote.count({ where: { invoice: { posSaleId: sale.id } } })).toBe(1);
      // A different key for the same, already cancelled sale is still a conflict.
      await as(tok.manager).post(`/pos/sales/${sale.id}/cancel`, body, idem()).expect(409);
    });

    it('rejects a lost-cancellation retry when the refund reference changes', async () => {
      const sale = (await sell(tok.manager, { branchId: ids.a, method: 'CARD', items: [{ productId: ids.towel, quantity: '1' }] }).expect(201)).body;
      const pos = app.get(PosService);
      jest.spyOn(pos, 'get').mockRejectedValueOnce(new Error('response lost after commit'));
      const key = idem();
      const body = { reason: 'reference retry', refundConfirmed: true, refundReference: 'CARD-REF-100' };
      await as(tok.manager).post(`/pos/sales/${sale.id}/cancel`, body, key).expect(500);
      const mismatch = await as(tok.manager).post(`/pos/sales/${sale.id}/cancel`, { ...body, refundReference: 'CARD-REF-200' }, key).expect(422);
      expect(mismatch.body.message).toContain('different cancellation');
      const retry = await as(tok.manager).post(`/pos/sales/${sale.id}/cancel`, body, key).expect(200);
      expect(retry.body.status).toBe('CANCELLED');
      expect(await prisma.payment.count({ where: { posSaleId: sale.id, kind: 'REFUND' } })).toBe(1);
      const refund = await prisma.payment.findFirstOrThrow({ where: { posSaleId: sale.id, kind: 'REFUND' } });
      expect(refund.reference).toBe('CARD-REF-100');
    });

    it('shares held orders across devices in the same branch without financial or stock effects', async () => {
      const before = await counts();
      const stockBefore = await stockOf(ids.water);
      const id = randomUUID();
      const body = { id, branchId: ids.a, lines: [{ productId: ids.water, quantity: '2' }], memberId: ids.member, method: 'CARD', reference: 'AUTH-ONLY' };
      const created = await as(tok.reception).post('/pos/held-orders', body).expect(201);
      expect(created.body).toMatchObject({
        id, branchId: ids.a, heldBy: { id: expect.any(String) },
        lines: [{ productId: ids.water, name: 'مياه', quantity: '2' }],
        member: { id: ids.member, fullName: 'عضو المتجر' }, method: 'CARD', reference: 'AUTH-ONLY',
      });

      // A different cashier/device in the same branch sees the same held order.
      const listed = await as(tok.manager).get(`/pos/held-orders?branchId=${ids.a}`).expect(200);
      expect(listed.body.orders).toHaveLength(1);
      expect(listed.body.orders[0].id).toBe(id);
      expect(await counts()).toEqual(before);
      expect(await prisma.posSale.count()).toBe(before.sales);
      expect(await stockOf(ids.water)).toBe(stockBefore);
      await as(tok.reception).delete(`/pos/held-orders/${id}?branchId=${ids.a}`).expect(200);
    });

    it('returns the saved held order when a hold is retried after a lost response, and refuses the id for a different cart', async () => {
      const id = randomUUID();
      const body = { id, branchId: ids.a, lines: [{ productId: ids.water, quantity: '1' }, { productId: ids.water, quantity: '1' }], method: 'CASH' };
      const before = await prisma.posHeldOrder.count({ where: { branchId: ids.a } });
      // First attempt: the server saves it (the client never sees this answer).
      const first = await as(tok.reception).post('/pos/held-orders', body).expect(201);
      // Retry with the same id and content: the same order comes back, nothing new is saved.
      const retry = await as(tok.reception).post('/pos/held-orders', { ...body, lines: [{ productId: ids.water, quantity: '2' }] }).expect(201);
      expect(retry.body).toEqual(first.body);
      expect(await prisma.posHeldOrder.count({ where: { branchId: ids.a } })).toBe(before + 1);
      // The same id with a different cart is not a retry.
      const other = await as(tok.reception).post('/pos/held-orders', { ...body, lines: [{ productId: ids.water, quantity: '3' }] }).expect(409);
      expect(other.body.message).toContain('different cart');
      await as(tok.reception).post('/pos/held-orders', { ...body, method: 'CARD', reference: 'X-1' }).expect(409);
      expect(await prisma.posHeldOrder.count({ where: { branchId: ids.a } })).toBe(before + 1);
      await as(tok.reception).delete(`/pos/held-orders/${id}?branchId=${ids.a}`).expect(200);
    });

    it('rejects held carts that violate the actual sale quantity or discount rules', async () => {
      const before = await prisma.posHeldOrder.count({ where: { branchId: ids.a } });
      const base = {
        id: randomUUID(), branchId: ids.a,
        lines: [{ productId: ids.water, quantity: '1' }],
        method: 'CARD',
      };
      await as(tok.reception).post('/pos/held-orders', {
        ...base, discount: { type: 'PERCENT', value: '10' },
      }).expect(403);
      await as(tok.manager).post('/pos/held-orders', {
        ...base, discount: { type: 'PERCENT', value: '100' },
      }).expect(400);
      await as(tok.manager).post('/pos/held-orders', {
        ...base, id: randomUUID(), discount: { type: 'AMOUNT', value: '2500.00' },
      }).expect(400);
      await as(tok.manager).post('/pos/held-orders', {
        ...base, id: randomUUID(), lines: [{ productId: ids.water, quantity: '99999999' }],
      }).expect(400);
      expect(await prisma.posHeldOrder.count({ where: { branchId: ids.a } })).toBe(before);
    });

    it('enforces POS permission and branch isolation for shared held orders', async () => {
      const id = randomUUID();
      await as(tok.reception).post('/pos/held-orders', {
        id, branchId: ids.a, lines: [{ productId: ids.water, quantity: '1' }], method: 'CASH',
      }).expect(201);
      await as(tok.accountant).get(`/pos/held-orders?branchId=${ids.a}`).expect(403);
      await as(tok.receptionB).get(`/pos/held-orders?branchId=${ids.a}`).expect(403);
      await as(tok.reception).get(`/pos/held-orders?branchId=${ids.b}`).expect(403);
      await as(tok.receptionB).delete(`/pos/held-orders/${id}?branchId=${ids.b}`).expect(404);
      await as(tok.accountant).post(`/pos/held-orders/${id}/claim`, { branchId: ids.a, claimToken: randomUUID() }).expect(403);
      await as(tok.receptionB).post(`/pos/held-orders/${id}/claim`, { branchId: ids.a, claimToken: randomUUID() }).expect(403);
      await as(tok.reception).delete(`/pos/held-orders/${id}?branchId=${ids.a}`).expect(200);
    });

    it('leases a held order to one device and confirms consumption idempotently', async () => {
      const id = randomUUID();
      const tokenA = randomUUID();
      const tokenB = randomUUID();
      await as(tok.reception).post('/pos/held-orders', {
        id, branchId: ids.a, lines: [{ productId: ids.water, quantity: '1' }], method: 'CASH',
      }).expect(201);

      const [first, second] = await Promise.all([
        as(tok.reception).post(`/pos/held-orders/${id}/claim`, { branchId: ids.a, claimToken: tokenA }),
        as(tok.manager).post(`/pos/held-orders/${id}/claim`, { branchId: ids.a, claimToken: tokenB }),
      ]);
      expect([first.status, second.status].sort()).toEqual([200, 409]);
      const ownerToken = first.status === 200 ? tokenA : tokenB;
      const owner = first.status === 200 ? tok.reception : tok.manager;
      expect((first.status === 200 ? first.body : second.body).lines).toHaveLength(1);

      await as(owner).delete(`/pos/held-orders/${id}?branchId=${ids.a}`).expect(409);
      await as(owner).post(`/pos/held-orders/${id}/confirm`, { branchId: ids.a, claimToken: ownerToken }).expect(200).expect({ confirmed: true });
      // A retry after a lost HTTP response is safe; confirmed carts remain visible as recovery candidates.
      await as(owner).post(`/pos/held-orders/${id}/confirm`, { branchId: ids.a, claimToken: ownerToken }).expect(200).expect({ confirmed: true });
      expect((await as(tok.reception).get(`/pos/held-orders?branchId=${ids.a}`).expect(200)).body.orders.map((order: { id: string }) => order.id)).toContain(id);

      // Another device can take over only after the first device's lease expires, then explicitly discard.
      const nextToken = randomUUID();
      await prisma.posHeldOrder.update({ where: { id }, data: { claimExpiresAt: new Date(Date.now() - 1_000) } });
      await as(tok.manager).post(`/pos/held-orders/${id}/claim`, { branchId: ids.a, claimToken: nextToken }).expect(200);
      await as(tok.manager).post(`/pos/held-orders/${id}/confirm`, { branchId: ids.a, claimToken: nextToken }).expect(200);
      await as(tok.manager).delete(`/pos/held-orders/${id}?branchId=${ids.a}&claimToken=${nextToken}`).expect(200);
      expect((await as(tok.reception).get(`/pos/held-orders?branchId=${ids.a}`).expect(200)).body.orders).toHaveLength(0);
      expect(await prisma.posHeldOrder.findUniqueOrThrow({ where: { id } })).toMatchObject({ finalizedStatus: 'DISCARDED', finalizedById: expect.any(String) });
    });

    it('finalizes a recovered held cart as SOLD in the same transaction as the sale', async () => {
      const id = randomUUID();
      const claimToken = randomUUID();
      await as(tok.reception).post('/pos/held-orders', {
        id, branchId: ids.a, lines: [{ productId: ids.water, quantity: '1' }], method: 'CARD',
      }).expect(201);
      await as(tok.reception).post(`/pos/held-orders/${id}/claim`, { branchId: ids.a, claimToken }).expect(200);
      await as(tok.reception).post(`/pos/held-orders/${id}/confirm`, { branchId: ids.a, claimToken }).expect(200);

      const before = await counts();
      const saleKey = idem();
      const saleBody = {
        branchId: ids.a, method: 'CARD', items: [{ productId: ids.water, quantity: '1' }],
        heldOrderId: id, heldOrderClaimToken: claimToken,
      };
      const sold = await sell(tok.reception, saleBody, saleKey).expect(201);
      expect((await counts()).sales).toBe(before.sales + 1);
      expect(await prisma.posSale.findUniqueOrThrow({ where: { id: sold.body.id } })).toMatchObject({ heldOrderId: id });
      // The same key cannot be replayed as a different (non-recovery) sale intent.
      await sell(tok.reception, { ...saleBody, heldOrderId: undefined, heldOrderClaimToken: undefined }, saleKey).expect(422);
      expect((await as(tok.manager).get(`/pos/held-orders?branchId=${ids.a}`).expect(200)).body.orders).toHaveLength(0);
      expect(await prisma.posHeldOrder.findUniqueOrThrow({ where: { id } })).toMatchObject({ finalizedStatus: 'SOLD', finalizedById: expect.any(String) });
      await as(tok.manager).post(`/pos/held-orders/${id}/claim`, { branchId: ids.a, claimToken: randomUUID() }).expect(409);
    });

    it('allows a new cashier to take over only after a claim lease expires', async () => {
      const id = randomUUID();
      const firstToken = randomUUID();
      const nextToken = randomUUID();
      await as(tok.reception).post('/pos/held-orders', {
        id, branchId: ids.a, lines: [{ productId: ids.water, quantity: '1' }], method: 'CASH',
      }).expect(201);
      await as(tok.reception).post(`/pos/held-orders/${id}/claim`, {
        branchId: ids.a, claimToken: firstToken,
      }).expect(200);
      await prisma.posHeldOrder.update({
        where: { id },
        data: { claimExpiresAt: new Date(Date.now() - 1_000) },
      });
      await as(tok.manager).post(`/pos/held-orders/${id}/claim`, {
        branchId: ids.a, claimToken: nextToken,
      }).expect(200);
      await as(tok.reception).post(`/pos/held-orders/${id}/confirm`, {
        branchId: ids.a, claimToken: firstToken,
      }).expect(409);
      await as(tok.manager).post(`/pos/held-orders/${id}/confirm`, {
        branchId: ids.a, claimToken: nextToken,
      }).expect(200);
      await as(tok.manager).delete(`/pos/held-orders/${id}?branchId=${ids.a}&claimToken=${nextToken}`).expect(200);
    });

    it('lets the cashier holding an unconfirmed claim delete the held order at once, and no one else', async () => {
      // The browser keeps its claim when nothing in the order can be sold, so the cashier can delete it now.
      const id = randomUUID();
      const token = randomUUID();
      await as(tok.reception).post('/pos/held-orders', {
        id, branchId: ids.a, lines: [{ productId: ids.water, quantity: '1' }], method: 'CASH',
      }).expect(201);
      await as(tok.reception).post(`/pos/held-orders/${id}/claim`, { branchId: ids.a, claimToken: token }).expect(200);
      await as(tok.manager).delete(`/pos/held-orders/${id}?branchId=${ids.a}`).expect(409);
      await as(tok.manager).delete(`/pos/held-orders/${id}?branchId=${ids.a}&claimToken=${token}`).expect(409);
      await as(tok.reception).delete(`/pos/held-orders/${id}?branchId=${ids.a}&claimToken=${randomUUID()}`).expect(409);
      await as(tok.reception).delete(`/pos/held-orders/${id}?branchId=${ids.a}&claimToken=${token}`).expect(200);
      expect(await prisma.posHeldOrder.findUnique({ where: { id } })).toBeNull();
    });

    it('allows only one device to consume a shared held order', async () => {
      const id = randomUUID();
      await as(tok.reception).post('/pos/held-orders', {
        id, branchId: ids.a, lines: [{ productId: ids.water, quantity: '1' }], method: 'CASH',
      }).expect(201);
      const results = await Promise.all([
        as(tok.reception).delete(`/pos/held-orders/${id}?branchId=${ids.a}`),
        as(tok.manager).delete(`/pos/held-orders/${id}?branchId=${ids.a}`),
      ]);
      expect(results.map((result) => result.status).sort()).toEqual([200, 404]);
      expect((await as(tok.reception).get(`/pos/held-orders?branchId=${ids.a}`).expect(200)).body.orders).toHaveLength(0);
    });
  });
});
