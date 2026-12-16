import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase } from './helpers';

describe('HR-02B employment periods and placements (PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let branchA: string;
  let branchB: string;

  const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
  const profile = (fullName = 'HR-02B Employee') =>
    prisma.employeeProfile.create({ data: { fullName } });
  const period = (employeeProfileId: string, startsOn: string, endsOn: string | null = null) =>
    prisma.employmentPeriod.create({
      data: { employeeProfileId, startsOn: day(startsOn), endsOn: endsOn ? day(endsOn) : null },
    });
  const placement = (input: {
    employeeProfileId: string;
    employmentPeriodId: string;
    branchId: string;
    startsOn: string;
    endsOn?: string | null;
    title?: string;
    isPrimary?: boolean;
  }) => prisma.employmentPlacement.create({
    data: {
      employeeProfileId: input.employeeProfileId,
      employmentPeriodId: input.employmentPeriodId,
      branchId: input.branchId,
      title: input.title ?? 'Receptionist',
      isPrimary: input.isPrimary ?? false,
      startsOn: day(input.startsOn),
      endsOn: input.endsOn ? day(input.endsOn) : null,
    },
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const suffix = randomUUID().slice(0, 8);
    const first = await prisma.branch.create({ data: { code: `HR2A${suffix}`, name: 'HR-02B Branch A' } });
    const second = await prisma.branch.create({ data: { code: `HR2B${suffix}`, name: 'HR-02B Branch B' } });
    branchA = first.id;
    branchB = second.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('allows adjacent employment periods but rejects overlapping periods for the same employee', async () => {
    const employee = await profile('Adjacent Period Employee');
    const first = await period(employee.id, '2026-01-01', '2026-01-31');
    const second = await period(employee.id, '2026-02-01');

    expect(first.employeeProfileId).toBe(employee.id);
    expect(second.employeeProfileId).toBe(employee.id);
    await expect(period(employee.id, '2026-01-31', '2026-02-10'))
      .rejects.toThrow('conflicting key value violates exclusion constraint');
    expect(await prisma.employmentPeriod.count({ where: { employeeProfileId: employee.id } })).toBe(2);
  });

  it('serializes concurrent overlapping employment-period inserts at the PostgreSQL exclusion constraint', async () => {
    const employee = await profile('Concurrent Period Employee');
    const results = await Promise.allSettled([
      period(employee.id, '2026-03-01'),
      period(employee.id, '2026-03-15'),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(await prisma.employmentPeriod.count({ where: { employeeProfileId: employee.id } })).toBe(1);
  });

  it('allows overlapping secondary placements but prevents overlapping primary placements across branches', async () => {
    const employee = await profile('Primary Placement Employee');
    const employment = await period(employee.id, '2026-01-01', '2026-12-31');

    await placement({
      employeeProfileId: employee.id, employmentPeriodId: employment.id, branchId: branchA,
      startsOn: '2026-01-01', endsOn: '2026-06-30', title: 'Trainer',
    });
    await placement({
      employeeProfileId: employee.id, employmentPeriodId: employment.id, branchId: branchB,
      startsOn: '2026-02-01', endsOn: '2026-08-31', title: 'Reception Support',
    });

    const primary = await placement({
      employeeProfileId: employee.id, employmentPeriodId: employment.id, branchId: branchA,
      startsOn: '2026-01-01', endsOn: '2026-06-30', title: 'Branch Manager', isPrimary: true,
    });
    await expect(placement({
      employeeProfileId: employee.id, employmentPeriodId: employment.id, branchId: branchB,
      startsOn: '2026-06-30', endsOn: '2026-12-31', title: 'Accountant', isPrimary: true,
    })).rejects.toThrow('conflicting key value violates exclusion constraint');

    await prisma.employmentPlacement.update({
      where: { id: primary.id }, data: { endsOn: day('2026-06-30') },
    });
    await expect(prisma.employmentPlacement.update({
      where: { id: primary.id }, data: { endsOn: day('2026-07-01') },
    })).rejects.toThrow('a closed employment placement cannot be reopened or rewritten');
  });

  it('serializes concurrent overlapping primary placements and permits a transfer after closing the previous placement', async () => {
    const employee = await profile('Concurrent Placement Employee');
    const employment = await period(employee.id, '2026-01-01');
    const results = await Promise.allSettled([
      placement({
        employeeProfileId: employee.id, employmentPeriodId: employment.id, branchId: branchA,
        startsOn: '2026-01-01', title: 'Trainer', isPrimary: true,
      }),
      placement({
        employeeProfileId: employee.id, employmentPeriodId: employment.id, branchId: branchB,
        startsOn: '2026-01-01', title: 'Branch Manager', isPrimary: true,
      }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    const current = await prisma.employmentPlacement.findFirstOrThrow({
      where: { employeeProfileId: employee.id, isPrimary: true },
    });
    await prisma.employmentPlacement.update({
      where: { id: current.id }, data: { endsOn: day('2026-03-31') },
    });
    const transferred = await placement({
      employeeProfileId: employee.id, employmentPeriodId: employment.id,
      branchId: current.branchId === branchA ? branchB : branchA,
      startsOn: '2026-04-01', title: 'New Placement', isPrimary: true,
    });
    expect(transferred.id).toBeTruthy();
    expect(await prisma.employmentPlacement.count({ where: { employeeProfileId: employee.id, isPrimary: true } })).toBe(2);
  });

  it('keeps placements inside their employee period and prevents shortening a period past its placements', async () => {
    const employee = await profile('Placement Boundary Employee');
    const employment = await period(employee.id, '2026-01-01');

    await expect(placement({
      employeeProfileId: employee.id, employmentPeriodId: employment.id, branchId: branchA,
      startsOn: '2025-12-31', endsOn: '2026-01-31',
    })).rejects.toThrow('employment placement dates must be contained within its employment period');

    const existing = await placement({
      employeeProfileId: employee.id, employmentPeriodId: employment.id, branchId: branchA,
      startsOn: '2026-01-01', endsOn: '2026-06-30', isPrimary: true,
    });
    await expect(prisma.employmentPeriod.update({
      where: { id: employment.id }, data: { endsOn: day('2026-05-31') },
    })).rejects.toThrow('employment period dates cannot exclude an existing placement');
    expect(await prisma.employmentPlacement.findUniqueOrThrow({ where: { id: existing.id } }))
      .toMatchObject({ endsOn: day('2026-06-30') });
  });

  it('serializes period shortening against a concurrent placement insert in both lock orders', async () => {
    const firstEmployee = await profile('Period First Lock Employee');
    const firstPeriod = await period(firstEmployee.id, '2026-01-01');

    let periodUpdated!: () => void;
    const periodUpdateStarted = new Promise<void>((resolve) => { periodUpdated = resolve; });
    const shortenFirst = prisma.$transaction(async (tx) => {
      await tx.employmentPeriod.update({
        where: { id: firstPeriod.id }, data: { endsOn: day('2026-05-31') },
      });
      periodUpdated();
      await tx.$queryRawUnsafe('SELECT 1 FROM pg_sleep(0.25)');
    });
    await periodUpdateStarted;
    await expect(placement({
      employeeProfileId: firstEmployee.id, employmentPeriodId: firstPeriod.id, branchId: branchA,
      startsOn: '2026-06-01', endsOn: '2026-06-30',
    })).rejects.toThrow('employment placement dates must be contained within its employment period');
    await shortenFirst;

    const secondEmployee = await profile('Placement First Lock Employee');
    const secondPeriod = await period(secondEmployee.id, '2026-01-01');
    let placementInserted!: () => void;
    const placementInsertStarted = new Promise<void>((resolve) => { placementInserted = resolve; });
    const insertFirst = prisma.$transaction(async (tx) => {
      await tx.employmentPlacement.create({
        data: {
          employeeProfileId: secondEmployee.id, employmentPeriodId: secondPeriod.id, branchId: branchA,
          title: 'Trainer', isPrimary: false, startsOn: day('2026-01-01'), endsOn: day('2026-06-30'),
        },
      });
      placementInserted();
      await tx.$queryRawUnsafe('SELECT 1 FROM pg_sleep(0.25)');
    });
    await placementInsertStarted;
    await expect(prisma.employmentPeriod.update({
      where: { id: secondPeriod.id }, data: { endsOn: day('2026-05-31') },
    })).rejects.toThrow('employment period dates cannot exclude an existing placement');
    await insertFirst;
    expect((await prisma.employmentPeriod.findUniqueOrThrow({ where: { id: secondPeriod.id } })).endsOn).toBeNull();
  });

  it('rejects a placement linked to another employee period and preserves historical rows', async () => {
    const firstEmployee = await profile('First Period Owner');
    const secondEmployee = await profile('Second Period Owner');
    const employment = await period(firstEmployee.id, '2026-01-01');

    await expect(placement({
      employeeProfileId: secondEmployee.id, employmentPeriodId: employment.id, branchId: branchA,
      startsOn: '2026-01-01',
    })).rejects.toMatchObject({ code: 'P2003' });

    await expect(prisma.employmentPeriod.delete({ where: { id: employment.id } }))
      .rejects.toThrow('employment periods are historical records and cannot be deleted');
  });
});
