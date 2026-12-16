import type { INestApplication } from '@nestjs/common';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase } from './helpers';

describe('HR-02A employee profile persistence (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('keeps employee numbers unique and allows profiles without login accounts', async () => {
    const first = await prisma.employeeProfile.create({ data: { fullName: 'Employee One' } });
    const second = await prisma.employeeProfile.create({ data: { fullName: 'Employee Two' } });

    expect(first.employeeNo).toEqual(expect.any(Number));
    expect(second.employeeNo).toBeGreaterThan(first.employeeNo);
    expect(first.userId).toBeNull();
    expect(second.userId).toBeNull();

    await expect(prisma.employeeProfile.create({
      data: { employeeNo: first.employeeNo, fullName: 'Duplicate Number' },
    })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('allows at most one employee profile per login account', async () => {
    const user = await prisma.user.create({
      data: { phone: '+249911000101', fullName: 'Login Identity' },
    });
    const profile = await prisma.employeeProfile.create({
      data: { fullName: 'Employee Linked To Login', user: { connect: { id: user.id } } },
    });

    expect(profile.userId).toBe(user.id);
    await expect(prisma.employeeProfile.create({
      data: { fullName: 'Second Profile For Same Login', user: { connect: { id: user.id } } },
    })).rejects.toMatchObject({ code: 'P2002' });
    expect(await prisma.employeeProfile.count({ where: { userId: user.id } })).toBe(1);
  });

  it('preserves the employee profile and clears only the optional login link when the user is deleted', async () => {
    const user = await prisma.user.create({
      data: { phone: '+249911000102', fullName: 'Removable Login' },
    });
    const profile = await prisma.employeeProfile.create({
      data: { fullName: 'Employee Record Survives', user: { connect: { id: user.id } } },
    });

    await prisma.user.delete({ where: { id: user.id } });

    await expect(prisma.employeeProfile.findUniqueOrThrow({ where: { id: profile.id } }))
      .resolves.toMatchObject({
        id: profile.id,
        employeeNo: profile.employeeNo,
        fullName: 'Employee Record Survives',
        userId: null,
      });
  });
});
