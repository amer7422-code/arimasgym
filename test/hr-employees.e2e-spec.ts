import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

describe('HR-02D employee APIs and branch isolation (PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerToken: string;
  let ownerId: string;
  let branchManagerToken: string;
  let branchA: string;
  let branchB: string;
  const api = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249900009301', [{ role: 'OWNER' }]);
    ownerToken = owner.token;
    ownerId = owner.userId;
    const suffix = randomUUID().slice(0, 8);
    const a = await prisma.branch.create({ data: { code: `HRD-A-${suffix}`, name: 'HR-02D Branch A' } });
    const b = await prisma.branch.create({ data: { code: `HRD-B-${suffix}`, name: 'HR-02D Branch B' } });
    branchA = a.id;
    branchB = b.id;
    const manager = await staffWithToken(app, prisma, '+249900009302', [{ role: 'BRANCH_MANAGER', branchId: branchA }]);
    branchManagerToken = manager.token;
    for (const permission of ['hr.employee.read', 'hr.employee.manage', 'hr.employment.manage']) {
      await prisma.rolePermissionSetting.create({
        data: { role: 'BRANCH_MANAGER', branchId: null, permission, granted: true, updatedById: ownerId },
      });
    }
  });

  afterAll(async () => { await app.close(); });

  it('creates an employee with an initial employment period and primary placement', async () => {
    const created = await api().post('/hr/employees').set(auth(ownerToken)).send({
      fullName: 'HR-02D Employee', branchId: branchA, title: 'Receptionist', startsOn: '2026-01-01',
    }).expect(201);
    expect(created.body.employeeNo).toEqual(expect.any(Number));
    expect(created.body.employmentPeriods).toHaveLength(1);
    expect(created.body.employmentPeriods[0].placements[0]).toMatchObject({ branchId: branchA, title: 'Receptionist', isPrimary: true });
  });

  it('limits employee list and detail to placements in the caller branch scope', async () => {
    const inScope = await api().post('/hr/employees').set(auth(ownerToken)).send({
      fullName: 'HR-02D In Scope', branchId: branchA, title: 'Trainer', startsOn: '2026-01-01',
    }).expect(201);
    const outside = await api().post('/hr/employees').set(auth(ownerToken)).send({
      fullName: 'HR-02D Outside Scope', branchId: branchB, title: 'Trainer', startsOn: '2026-01-01',
    }).expect(201);

    const list = await api().get('/hr/employees').set(auth(branchManagerToken)).expect(200);
    expect(list.body.map((row: { id: string }) => row.id)).toContain(inScope.body.id);
    expect(list.body.map((row: { id: string }) => row.id)).not.toContain(outside.body.id);
    await api().get(`/hr/employees/${inScope.body.id}`).set(auth(branchManagerToken)).expect(200);
    await api().get(`/hr/employees/${outside.body.id}`).set(auth(branchManagerToken)).expect(404);
  });

  it('rejects a caller changing the requested branch id to escape their assignment', async () => {
    await api().post('/hr/employees').set(auth(branchManagerToken)).send({
      fullName: 'Cross Branch Attempt', branchId: branchB, title: 'Trainer', startsOn: '2026-01-01',
    }).expect(403);
  });

  it('rejects access without the required HR permission', async () => {
    const receptionist = await staffWithToken(app, prisma, '+249900009303', [{ role: 'RECEPTIONIST', branchId: branchA }]);
    await api().get('/hr/employees').set(auth(receptionist.token)).expect(403);
  });
});
