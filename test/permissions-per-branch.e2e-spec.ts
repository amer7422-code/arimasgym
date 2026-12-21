import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { todayIn } from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// One person: BRANCH_MANAGER in KRT1 and RECEPTIONIST in OMD1.
// Manager-only permissions must apply in KRT1 only; receptionist permissions apply in both.
describe('permissions are held per branch (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const ids: Record<string, string> = {};
  const tok: Record<string, string> = {};
  let today = '';
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}, key?: string) => {
      const r = http().post(url).set('Authorization', `Bearer ${token}`);
      return (key ? r.set('Idempotency-Key', key) : r).send(body);
    },
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    today = todayIn('Africa/Khartoum');
    const owner = await staffWithToken(app, prisma, '+249900000101', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.b1 = (await as(tok.owner).post('/branches', { code: 'KRT1', name: 'Khartoum 1' }).expect(201)).body.id;
    ids.b2 = (await as(tok.owner).post('/branches', { code: 'OMD1', name: 'Omdurman 1' }).expect(201)).body.id;
    await as(tok.owner).post('/finance/periods', { branchId: ids.b1, name: 'Permission test period', startsOn: today, endsOn: today }).expect(201);
    await as(tok.owner).post('/finance/periods', { branchId: ids.b2, name: 'Permission test period', startsOn: today, endsOn: today }).expect(201);
    const mixed = await staffWithToken(app, prisma, '+249900000102', [
      { role: 'BRANCH_MANAGER', branchId: ids.b1 },
      { role: 'RECEPTIONIST', branchId: ids.b2 },
    ]);
    tok.mixed = mixed.token;
    ids.mixed = mixed.userId;
    ids.rec1 = (await staffWithToken(app, prisma, '+249900000103', [{ role: 'RECEPTIONIST', branchId: ids.b1 }])).userId;
    ids.rec2 = (await staffWithToken(app, prisma, '+249900000104', [{ role: 'RECEPTIONIST', branchId: ids.b2 }])).userId;
    ids.m1 = (await as(tok.owner).post('/members', { fullName: 'Member One', phone: '+249912100001', homeBranchId: ids.b1 }).expect(201)).body.id;
    ids.m2 = (await as(tok.owner).post('/members', { fullName: 'Member Two', phone: '+249912100002', homeBranchId: ids.b2 }).expect(201)).body.id;
    ids.plan = (await as(tok.owner).post('/plans', { name: 'Monthly', durationDays: 30, price: '15000.00', access: 'ALL_BRANCHES' }).expect(201)).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /auth/me reports permissions per branch', async () => {
    const me = await as(tok.mixed).get('/auth/me').expect(200);
    const b1 = me.body.branchPermissions.find((e: { branchId: string }) => e.branchId === ids.b1);
    const b2 = me.body.branchPermissions.find((e: { branchId: string }) => e.branchId === ids.b2);
    expect(b1.permissions).toEqual(expect.arrayContaining(['report.view', 'staff.manage', 'discount.apply', 'checkin.record']));
    expect(b2.permissions).toEqual(expect.arrayContaining(['checkin.record', 'member.write']));
    expect(b2.permissions).not.toContain('report.view');
    expect(b2.permissions).not.toContain('staff.manage');
    expect(b2.permissions).not.toContain('discount.apply');
    const owner = await as(tok.owner).get('/auth/me').expect(200);
    expect(owner.body.branchPermissions).toEqual([{ branchId: null, permissions: expect.arrayContaining(['branch.manage', 'payment.refund']) }]);
  });

  it('reports: only the branch where report.view is held', async () => {
    await as(tok.mixed).get(`/reports/summary?from=${today}&to=${today}&branchId=${ids.b1}`).expect(200);
    await as(tok.mixed).get(`/reports/summary?from=${today}&to=${today}&branchId=${ids.b2}`).expect(403);
    await as(tok.mixed).get(`/reports/trial-balance?branchId=${ids.b2}`).expect(403);
  });

  it('staff management: only staff of the branch where staff.manage is held', async () => {
    const temp = 'temporary-pass-123';
    await as(tok.mixed).post(`/staff/${ids.rec1}/password`, { password: temp }).expect(200);
    await as(tok.mixed).post(`/staff/${ids.rec2}/password`, { password: temp }).expect(404);
    const staff = await as(tok.mixed).get('/staff').expect(200);
    const listed = (staff.body.items ?? staff.body).map((u: { id: string }) => u.id);
    expect(listed).toContain(ids.rec1);
    expect(listed).not.toContain(ids.rec2);
  });

  it('receptionist permissions still apply in the receptionist branch', async () => {
    await as(tok.mixed).get(`/members/${ids.m2}`).expect(200);
    await as(tok.mixed).post('/members', { fullName: 'Walk In', phone: '+249912100003', homeBranchId: ids.b2 }).expect(201);
  });

  it('discounts: only where discount.apply is held', async () => {
    await as(tok.mixed).post('/subscriptions', { memberId: ids.m2, planId: ids.plan, branchId: ids.b2, price: '10000.00' }, idem()).expect(403);
    const full = await as(tok.mixed).post('/subscriptions', { memberId: ids.m2, planId: ids.plan, branchId: ids.b2 }, idem()).expect(201);
    expect(full.body.price).toBe('15000.00');
    const discounted = await as(tok.mixed).post('/subscriptions', { memberId: ids.m1, planId: ids.plan, branchId: ids.b1, price: '10000.00' }, idem()).expect(201);
    expect(discounted.body.price).toBe('10000.00');
  });

  it('financial period controls are owner-only by default and remain branch-scoped', async () => {
    await as(tok.mixed).get(`/finance/periods?branchId=${ids.b1}`).expect(403);
    await as(tok.mixed).get(`/finance/periods/settings/${ids.b2}`).expect(403);
    await as(tok.mixed).post('/finance/periods', {
      branchId: ids.b1, name: 'Unauthorized period', startsOn: '2030-01-01', endsOn: '2030-01-01',
    }).expect(403);
    const ownerPeriods = await as(tok.owner).get(`/finance/periods?branchId=${ids.b1}`).expect(200);
    expect(ownerPeriods.body).toHaveLength(1);
  });

  it('audit logs: only the branch where audit.read is held', async () => {
    await as(tok.mixed).get(`/audit-logs?branchId=${ids.b2}`).expect(403);
    const rows = await as(tok.mixed).get('/audit-logs').expect(200);
    const branches = new Set((rows.body.items ?? rows.body).map((r: { branchId: string | null }) => r.branchId));
    expect(branches.has(ids.b2)).toBe(false);
  });
});
