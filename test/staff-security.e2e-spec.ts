import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

describe('staff security concurrency (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('serializes concurrent attempts to remove the last active OWNER', async () => {
    const ownerA = await staffWithToken(app, prisma, '+249900000301', [{ role: 'OWNER' }]);
    const ownerB = await staffWithToken(app, prisma, '+249900000302', [{ role: 'OWNER' }]);
    const branch = await http()
      .post('/branches')
      .set('Authorization', `Bearer ${ownerA.token}`)
      .send({ code: 'HR01', name: 'HR security test' })
      .expect(201);

    const removeOtherOwner = (token: string, targetId: string) => http()
      .put(`/staff/${targetId}/assignments`)
      .set('Authorization', `Bearer ${token}`)
      .send({ assignments: [{ role: 'TRAINER', branchId: branch.body.id }] });

    const attempts = await Promise.all([
      removeOtherOwner(ownerA.token, ownerB.userId),
      removeOtherOwner(ownerB.token, ownerA.userId),
    ]);

    expect(attempts.filter((response) => response.status === 200)).toHaveLength(1);
    expect(attempts.some((response) => response.status === 401 || response.status === 404)).toBe(true);
    const activeOwners = await prisma.staffAssignment.count({
      where: { role: 'OWNER', customRoleId: null, user: { status: 'ACTIVE' } },
    });
    expect(activeOwners).toBe(1);
  });
});
