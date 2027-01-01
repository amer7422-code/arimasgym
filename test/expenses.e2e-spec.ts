import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { fromDbDate, todayIn } from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// EXP-01: what a branch spends. The manager and the accountant record, the owner approves what is above the branch's
// limit, cash leaves the open drawer, and taking an expense back posts the opposite entry.
describe('expenses (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let today = '';
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    put: (url: string, body: object = {}) => http().put(url).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', idem()).send(body),
    patch: (url: string, body: object = {}) => http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
    post: (url: string, body: object = {}, key = idem()) => http().post(url).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', key).send(body),
  });
  const expense = (over: Record<string, unknown> = {}) => ({
    branchId: ids.b1, categoryId: ids.rent, amount: '300.00', method: 'BANK_TRANSFER', reference: 'TR-1', spentOn: today, ...over,
  });
  const lines = async (entryId: string) => (await prisma.journalLine.findMany({ where: { entryId }, orderBy: { accountCode: 'asc' } }))
    .map((l) => ({ account: l.accountCode, debit: l.debit.toFixed(2), credit: l.credit.toFixed(2) }));

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (await staffWithToken(app, prisma, '+249900009401', [{ role: 'OWNER' }])).token;
    ids.b1 = (await as(tok.owner).post('/branches', { code: 'EX1', name: 'Expenses 1' }).expect(201)).body.id;
    ids.b2 = (await as(tok.owner).post('/branches', { code: 'EX2', name: 'Expenses 2' }).expect(201)).body.id;
    tok.manager = (await staffWithToken(app, prisma, '+249900009402', [{ role: 'BRANCH_MANAGER', branchId: ids.b1 }])).token;
    tok.accountant = (await staffWithToken(app, prisma, '+249900009403', [{ role: 'ACCOUNTANT', branchId: ids.b1 }])).token;
    tok.manager2 = (await staffWithToken(app, prisma, '+249900009404', [{ role: 'BRANCH_MANAGER', branchId: ids.b2 }])).token;
    tok.receptionist = (await staffWithToken(app, prisma, '+249900009405', [{ role: 'RECEPTIONIST', branchId: ids.b1 }])).token;
    // The ready categories come with the migration; the reset above emptied them like every other table.
    ids.rent = (await as(tok.owner).post('/expenses/categories', { nameAr: 'إيجار', nameEn: 'Rent', accountCode: '5200' }).expect(201)).body.id;
    ids.other = (await as(tok.owner).post('/expenses/categories', { nameAr: 'أخرى', accountCode: '5290' }).expect(201)).body.id;
    const branch = await prisma.branch.findUniqueOrThrow({ where: { id: ids.b1 } });
    today = todayIn(branch.timezone);
  });

  afterAll(async () => {
    await app.close();
  });

  it('starts switched on, with every expense waiting until the owner sets a limit', async () => {
    const res = await as(tok.manager).get(`/expenses/options?branchId=${ids.b1}`).expect(200);
    expect(res.body).toMatchObject({
      branchId: ids.b1, enabled: true, approvalLimit: '0.00', referenceRequired: true, payeeRequired: false, noteRequired: false, backdateDays: 31,
      today, drawerOpen: false, approves: false,
    });
    expect((res.body.categories as { id: string }[]).map((c) => c.id)).toEqual([ids.rent, ids.other]);
    expect((await as(tok.owner).get(`/expenses/options?branchId=${ids.b1}`).expect(200)).body.approves).toBe(true);
  });

  it('is closed to staff without the permissions and to other branches', async () => {
    await as(tok.receptionist).get(`/expenses?branchId=${ids.b1}`).expect(403);
    await as(tok.receptionist).post('/expenses', expense()).expect(403);
    await as(tok.manager2).get(`/expenses?branchId=${ids.b1}`).expect(403);
    await as(tok.manager2).post('/expenses', expense()).expect(403);
    await as(tok.manager).get(`/expenses/settings?branchId=${ids.b1}`).expect(403);
    await as(tok.manager).post('/expenses/categories', { nameAr: 'فئة', accountCode: '5290' }).expect(403);
  });

  it('keeps salaries and cash differences out of the categories', async () => {
    const accounts = (await as(tok.owner).get('/expenses/accounts').expect(200)).body as { code: string }[];
    expect(accounts.map((a) => a.code)).toEqual(['5200', '5210', '5220', '5230', '5240', '5250', '5260', '5270', '5290', '5300', '5310']);
    await as(tok.owner).post('/expenses/categories', { nameAr: 'نقد', accountCode: '1000' }).expect(400);
  });

  it('refuses a wrong amount, a late or future receipt and a missing reference', async () => {
    await as(tok.manager).post('/expenses', expense({ amount: '0' })).expect(400);
    await as(tok.manager).post('/expenses', expense({ amount: '-5' })).expect(400);
    await as(tok.manager).post('/expenses', expense({ spentOn: '2999-01-01' })).expect(400);
    await as(tok.manager).post('/expenses', expense({ spentOn: '2020-01-01' })).expect(400);
    await as(tok.manager).post('/expenses', expense({ reference: undefined })).expect(400);
    await as(tok.manager).post('/expenses', expense({ method: 'CARD' })).expect(400);
    expect(await prisma.expense.count()).toBe(0);
  });

  it('holds an expense above the limit, and only another person who approves decides it', async () => {
    const recorded = (await as(tok.manager).post('/expenses', expense()).expect(201)).body;
    expect(recorded).toMatchObject({
      expenseNo: 'EX1-EXP-000001', status: 'PENDING', amount: '300.00', spentOn: today, decidedBy: null,
      actions: { approve: false, reject: false, withdraw: true, reverse: false },
    });
    expect(await prisma.journalEntry.count({ where: { sourceType: 'EXPENSE' } })).toBe(0);

    await as(tok.accountant).post(`/expenses/${recorded.id}/approve`).expect(403);
    await as(tok.accountant).post(`/expenses/${recorded.id}/withdraw`).expect(403);
    const bell = (await as(tok.owner).get('/notifications').expect(200)).body.items as { kind: string; branchId: string; count: number }[];
    expect(bell.find((i) => i.kind === 'expenses.approval_pending')).toMatchObject({ branchId: ids.b1, count: 1 });
    const center = (await as(tok.owner).get('/approvals').expect(200)).body.items as { type: string; id: string }[];
    expect(center.filter((i) => i.type === 'EXPENSE')).toHaveLength(1);

    const approved = (await as(tok.owner).post(`/expenses/${recorded.id}/approve`, { note: 'ok' }).expect(200)).body;
    expect(approved).toMatchObject({ status: 'APPROVED', decisionNote: 'ok', actions: { approve: false, reject: false, withdraw: false, reverse: true } });
    const row = await prisma.expense.findUniqueOrThrow({ where: { id: recorded.id } });
    expect(row.cashSessionId).toBeNull();
    expect(await lines(row.entryId as string)).toEqual([
      { account: '1020', debit: '0.00', credit: '300.00' },
      { account: '5200', debit: '300.00', credit: '0.00' },
    ]);
    await as(tok.owner).post(`/expenses/${recorded.id}/reject`, { note: 'late' }).expect(409);
  });

  it('rejects and withdraws without touching the accounts', async () => {
    const entries = await prisma.journalEntry.count();
    const first = (await as(tok.accountant).post('/expenses', expense({ amount: '80' })).expect(201)).body;
    const second = (await as(tok.accountant).post('/expenses', expense({ amount: '90' })).expect(201)).body;
    await as(tok.owner).post(`/expenses/${first.id}/reject`, {}).expect(400);
    expect((await as(tok.owner).post(`/expenses/${first.id}/reject`, { note: 'not ours' }).expect(200)).body).toMatchObject({ status: 'REJECTED', decisionNote: 'not ours' });
    expect((await as(tok.accountant).post(`/expenses/${second.id}/withdraw`).expect(200)).body.status).toBe('CANCELLED');
    expect(await prisma.journalEntry.count()).toBe(entries);
  });

  it('takes cash out of the open drawer and expects that much less when it closes', async () => {
    await as(tok.owner).put('/expenses/settings', { branchId: ids.b1, approvalLimit: '200' }).expect(200);
    const cash = expense({ amount: '150.00', method: 'CASH', reference: undefined, categoryId: ids.other });
    await as(tok.manager).post('/expenses', cash).expect(409);

    const session = (await as(tok.owner).post('/cash-sessions/open', { branchId: ids.b1, openingFloat: '1000.00' }).expect(201)).body.id as string;
    const key = idem();
    const recorded = (await as(tok.manager).post('/expenses', cash, key).expect(201)).body;
    expect(recorded).toMatchObject({ status: 'APPROVED', decidedBy: null });
    // The same request sent again answers with the same expense.
    expect((await as(tok.manager).post('/expenses', cash, key)).body.id).toBe(recorded.id);
    const row = await prisma.expense.findUniqueOrThrow({ where: { id: recorded.id } });
    expect(row.cashSessionId).toBe(session);
    expect(fromDbDate(row.spentOn)).toBe(today);
    expect(await lines(row.entryId as string)).toEqual([
      { account: '1000', debit: '0.00', credit: '150.00' },
      { account: '5290', debit: '150.00', credit: '0.00' },
    ]);

    // Taken back into the same drawer, then spent again: only one of the two leaves it.
    await as(tok.manager).post(`/expenses/${recorded.id}/reverse`, { reason: 'wrong branch' }).expect(403);
    expect((await as(tok.owner).post(`/expenses/${recorded.id}/reverse`, { reason: 'wrong branch' }).expect(200)).body).toMatchObject({ status: 'REVERSED', reversalReason: 'wrong branch' });
    await as(tok.owner).post(`/expenses/${recorded.id}/reverse`, { reason: 'wrong branch' }).expect(409);
    await as(tok.manager).post('/expenses', cash).expect(201);

    const closed = (await as(tok.owner).post(`/cash-sessions/${session}/close`, { countedCash: '850.00' }).expect(200)).body;
    expect(closed).toMatchObject({ expectedCash: '850.00' });
  });

  it('lists with filters, totals of what is approved, and nothing from other branches', async () => {
    const all = (await as(tok.manager).get(`/expenses?branchId=${ids.b1}`).expect(200)).body;
    expect(all.total).toBe(5);
    expect(all.pendingCount).toBe(0);
    expect((all.totals as { categoryId: string; amount: string; count: number }[]).map((t) => ({ id: t.categoryId, amount: t.amount, count: t.count }))).toEqual([
      { id: ids.rent, amount: '300.00', count: 1 },
      { id: ids.other, amount: '150.00', count: 1 },
    ]);
    expect((await as(tok.manager).get(`/expenses?branchId=${ids.b1}&status=REVERSED`).expect(200)).body.total).toBe(1);
    expect((await as(tok.manager).get(`/expenses?branchId=${ids.b1}&q=000001`).expect(200)).body.total).toBe(1);
    expect((await as(tok.manager2).get('/expenses').expect(200)).body).toMatchObject({ total: 0, items: [], totals: [] });
  });

  it('stops new expenses when the branch switches them off, and hides a category that is off', async () => {
    await as(tok.owner).patch(`/expenses/categories/${ids.other}`, { isActive: false }).expect(200);
    await as(tok.manager).post('/expenses', expense({ categoryId: ids.other })).expect(400);
    await as(tok.owner).put('/expenses/settings', { branchId: ids.b1, enabled: false }).expect(200);
    await as(tok.manager).post('/expenses', expense()).expect(409);
    const audits = await prisma.auditLog.findMany({ where: { action: 'EXPENSE_SETTINGS_UPDATED', entityId: ids.b1 }, orderBy: { createdAt: 'asc' } });
    expect(audits[0]?.data).toMatchObject({ before: { approvalLimit: '0.00' }, after: { approvalLimit: '200.00' } });
    expect(audits[1]?.data).toMatchObject({ before: { enabled: true }, after: { enabled: false } });
  });
  it('[P0-A07..A09] enforces expense separation of duties and hides foreign direct IDs', async () => {
    await as(tok.owner).put('/expenses/settings', { branchId: ids.b1, enabled: true, approvalLimit: '0' }).expect(200);
    const pending = (await as(tok.manager).post('/expenses', expense({ amount: '45.00' })).expect(201)).body;
    expect(pending.status).toBe('PENDING');

    // Grant decision permissions only after recording, otherwise a permitted recorder can post immediately.
    await as(tok.owner).put('/roles/BRANCH_MANAGER/permissions', {
      branchId: ids.b1,
      changes: [{ permission: 'expense.approve', granted: true }],
      reason: 'Exercise requester self-approval denial',
    }).expect(200);
    await as(tok.owner).put('/roles/BRANCH_MANAGER/permissions', {
      branchId: ids.b2,
      changes: [
        { permission: 'expense.approve', granted: true },
        { permission: 'expense.record', granted: true },
        { permission: 'expense.reverse', granted: true },
      ],
      reason: 'Exercise persisted-resource branch isolation',
    }).expect(200);
    const journalBefore = await prisma.journalEntry.count({ where: { sourceType: 'EXPENSE' } });

    await as(tok.manager).post(`/expenses/${pending.id}/approve`, { note: 'Self approval must fail' }).expect(403);
    await as(tok.manager).post(`/expenses/${pending.id}/reject`, { note: 'Self rejection must fail' }).expect(403);
    await as(tok.accountant).post(`/expenses/${pending.id}/withdraw`).expect(403);
    await as(tok.manager2).post(`/expenses/${pending.id}/approve`, { note: 'Foreign resource' }).expect(404);
    await as(tok.manager2).post(`/expenses/${pending.id}/reject`, { note: 'Foreign resource' }).expect(404);
    await as(tok.manager2).post(`/expenses/${pending.id}/withdraw`).expect(404);
    await as(tok.manager2).post(`/expenses/${pending.id}/reverse`, { reason: 'Foreign resource' }).expect(404);

    const unchanged = await prisma.expense.findUniqueOrThrow({ where: { id: pending.id } });
    expect(unchanged).toMatchObject({ status: 'PENDING', decidedById: null });
    expect(await prisma.journalEntry.count({ where: { sourceType: 'EXPENSE' } })).toBe(journalBefore);
  });

});
