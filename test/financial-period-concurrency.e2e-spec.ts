import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

describe('financial period overlap protection (PostgreSQL concurrency)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;
  let branchId: string;

  const http = () => request(app.getHttpServer());
  const post = (body: object) => http().post('/finance/periods').set('Authorization', `Bearer ${token}`).send(body);

  jest.setTimeout(60_000);

  async function waitForBlockedPeriodWrites(expected: number) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS n
           FROM pg_stat_activity
          WHERE wait_event_type = 'Lock'
            AND state = 'active'
            AND query ILIKE '%pg_advisory_xact_lock%'`,
      );
      if ((rows[0]?.n ?? 0) >= expected) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`expected ${expected} requests waiting on the financial-period branch lock`);
  }

  async function whileBranchLockHeld<T>(operation: () => Promise<T>) {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let locked!: () => void;
    const acquired = new Promise<void>((resolve) => { locked = resolve; });
    const lockTransaction = prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${branchId}, 71031))`;
      locked();
      await gate;
    }, { timeout: 30_000 });

    await acquired;
    const pending = Promise.resolve().then(operation);
    try {
      await waitForBlockedPeriodWrites(1);
    } finally {
      release();
    }
    await lockTransaction;
    return pending;
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249900000991', [{ role: 'OWNER' }]);
    token = owner.token;
    branchId = (await http().post('/branches')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'FPCA', name: 'Financial Period Concurrency A' })
      .expect(201)).body.id as string;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('allows only one of two concurrent overlapping periods in the same branch', async () => {
    const results = await whileBranchLockHeld(() => Promise.all([
      post({ branchId, name: 'January period A', startsOn: '2026-01-01', endsOn: '2026-01-31' }),
      post({ branchId, name: 'January period B', startsOn: '2026-01-15', endsOn: '2026-02-15' }),
    ]));

    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    expect(await prisma.financialPeriod.count({ where: { branchId } })).toBe(1);
  });

  it('allows adjacent non-overlapping periods in the same branch', async () => {
    const existingCount = await prisma.financialPeriod.count({ where: { branchId } });
    await post({ branchId, name: 'February period', startsOn: '2027-01-01', endsOn: '2027-01-31' }).expect(201);
    await post({ branchId, name: 'March period', startsOn: '2027-02-01', endsOn: '2027-02-28' }).expect(201);
    expect(await prisma.financialPeriod.count({ where: { branchId } })).toBe(existingCount + 2);
  });
});
