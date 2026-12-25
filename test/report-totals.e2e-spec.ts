import type { INestApplication } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { todayIn } from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

// REP-BR-01: one revenue figure (subscriptions, shop and services) in the summary and the monthly statistics, for one
// branch or for every branch the staff member may see.
describe('report totals (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let today = '';

  const get = (token: string, url: string) => request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${token}`);
  const earn = (branchId: string, accountCode: string, amount: string) =>
    prisma.journalEntry.create({
      data: {
        branchId, currency: 'SDG', sourceType: 'REPORT_TOTALS_TEST',
        lines: { create: [{ accountCode: '1000', debit: new Prisma.Decimal(amount) }, { accountCode, credit: new Prisma.Decimal(amount) }] },
      },
    });
  const summary = async (token: string, branch = '') => (await get(token, `/reports/summary?from=${today}&to=${today}${branch}`).expect(200)).body;
  const monthly = async (token: string, branch = '') => (await get(token, `/reports/monthly?month=${today.slice(0, 7)}${branch}`).expect(200)).body;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (await staffWithToken(app, prisma, '+249972000001', [{ role: 'OWNER' }])).token;
    for (const [key, code] of [['a', 'RTA'], ['b', 'RTB']] as const) {
      ids[key] = (await request(app.getHttpServer()).post('/branches').set('Authorization', `Bearer ${tok.owner}`).send({ code, name: `فرع ${code}` }).expect(201)).body.id;
    }
    tok.manager = (await staffWithToken(app, prisma, '+249972000002', [{ role: 'BRANCH_MANAGER', branchId: ids.a }])).token;
    today = todayIn((await prisma.branch.findUniqueOrThrow({ where: { id: ids.a } })).timezone);
    await earn(ids.a!, '4000', '100.00');
    await earn(ids.a!, '4100', '30.00');
    await earn(ids.a!, '4200', '20.00');
    await earn(ids.b!, '4100', '7.00');
  });

  afterAll(async () => {
    await app.close();
  });

  it('counts shop and service revenue in the summary, as the monthly statistics do', async () => {
    const branch = `&branchId=${ids.a}`;
    expect((await summary(tok.owner!, branch)).total).toMatchObject({ revenue: '150.00', revenueByCurrency: { SDG: '150.00' } });
    expect((await monthly(tok.owner!, branch)).totalByCurrency.SDG).toMatchObject({ revenue: '150.00' });
  });

  it('adds up every branch without a branch, and only the branches the staff member may see', async () => {
    const all = await summary(tok.owner!);
    expect(all.branches).toHaveLength(2);
    expect(all.total.revenueByCurrency).toEqual({ SDG: '157.00' });
    expect((await monthly(tok.owner!)).totalByCurrency.SDG).toMatchObject({ revenue: '157.00' });
    const own = await summary(tok.manager!);
    expect(own.branches).toHaveLength(1);
    expect(own.total.revenueByCurrency).toEqual({ SDG: '150.00' });
  });
});
