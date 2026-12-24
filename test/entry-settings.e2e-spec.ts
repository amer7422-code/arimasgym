import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

// SET-DEBT-06: the door's rule for members who owe money, per branch. A holder of membership.policy.manage in the
// branch reads and changes it; a branch that never saved it keeps F-37 (BLOCK at any amount).
describe('entry rule for members who owe money (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    put: (url: string, body: object = {}) => http().put(url).set('Authorization', `Bearer ${token}`).send(body),
    post: (url: string, body: object = {}) => http().post(url).set('Authorization', `Bearer ${token}`).send(body),
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249900009201', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.b1 = (await as(tok.owner).post('/branches', { code: 'DE1', name: 'Debt 1' }).expect(201)).body.id;
    ids.b2 = (await as(tok.owner).post('/branches', { code: 'DE2', name: 'Debt 2' }).expect(201)).body.id;
    const manager = await staffWithToken(app, prisma, '+249900009202', [{ role: 'BRANCH_MANAGER', branchId: ids.b1 }]);
    tok.manager = manager.token;
    ids.manager = manager.userId;
    tok.manager2 = (await staffWithToken(app, prisma, '+249900009203', [{ role: 'BRANCH_MANAGER', branchId: ids.b2 }])).token;
    tok.receptionist = (await staffWithToken(app, prisma, '+249900009204', [{ role: 'RECEPTIONIST', branchId: ids.b1 }])).token;
    // Branch managers do not hold membership.policy.manage by default; the owner grants it to the role, and each
    // manager then acts in their own branch only.
    await prisma.rolePermissionSetting.create({
      data: { role: 'BRANCH_MANAGER', branchId: null, permission: 'membership.policy.manage', granted: true, updatedById: owner.userId },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('starts as the old rule: block at any amount', async () => {
    const res = await as(tok.manager).get(`/entry-settings?branchId=${ids.b1}`).expect(200);
    expect(res.body).toEqual({ branchId: ids.b1, currency: 'SDG', debtMode: 'BLOCK', debtAllowance: '0.00' });
    expect(await prisma.memberEntrySettings.count()).toBe(0);
  });

  it('is closed to staff without membership.policy.manage and to other branches', async () => {
    await as(tok.receptionist).get(`/entry-settings?branchId=${ids.b1}`).expect(403);
    await as(tok.receptionist).put('/entry-settings', { branchId: ids.b1, debtMode: 'IGNORE' }).expect(403);
    await as(tok.manager2).get(`/entry-settings?branchId=${ids.b1}`).expect(403);
    await as(tok.manager2).put('/entry-settings', { branchId: ids.b1, debtMode: 'IGNORE' }).expect(403);
  });

  it('refuses an unknown mode or a malformed amount', async () => {
    await as(tok.manager).put('/entry-settings', { branchId: ids.b1, debtMode: 'ALLOW' }).expect(400);
    await as(tok.manager).put('/entry-settings', { branchId: ids.b1, debtAllowance: '-5' }).expect(400);
    await as(tok.manager).put('/entry-settings', { branchId: ids.b1, debtAllowance: '1.234' }).expect(400);
    await as(tok.manager).put('/entry-settings', { branchId: ids.b1, debtAllowance: 500 }).expect(400);
  });

  it('saves a branch on its own and records who changed what', async () => {
    const saved = await as(tok.manager).put('/entry-settings', { branchId: ids.b1, debtMode: 'WARN', debtAllowance: '500' }).expect(200);
    expect(saved.body).toEqual({ branchId: ids.b1, currency: 'SDG', debtMode: 'WARN', debtAllowance: '500.00' });
    const other = await as(tok.manager2).get(`/entry-settings?branchId=${ids.b2}`).expect(200);
    expect(other.body).toMatchObject({ debtMode: 'BLOCK', debtAllowance: '0.00' });

    const partial = await as(tok.owner).put('/entry-settings', { branchId: ids.b1, debtMode: 'IGNORE' }).expect(200);
    expect(partial.body).toMatchObject({ debtMode: 'IGNORE', debtAllowance: '500.00' });

    const audits = await prisma.auditLog.findMany({ where: { action: 'MEMBER_ENTRY_SETTINGS_UPDATED', entityId: ids.b1 }, orderBy: { createdAt: 'asc' } });
    expect(audits).toHaveLength(2);
    expect(audits[0]?.actorUserId).toBe(ids.manager);
    expect(audits[0]?.data).toMatchObject({
      before: { debtMode: 'BLOCK', debtAllowance: '0.00' },
      after: { debtMode: 'WARN', debtAllowance: '500.00' },
      currency: 'SDG',
    });
  });
});
