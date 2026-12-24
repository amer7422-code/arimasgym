import type { INestApplication } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import {
  addDays,
  localMidnightUtc,
  toDbDate,
  todayIn,
} from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { glancePeriods } from '../src/reports/dashboard-look.rules';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

const ZONE = 'Africa/Khartoum';

// DASH-LOOK-01: the dashboard's revenue card and the numbers on its cards.
describe('dashboard look (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const ids: Record<string, string> = {};
  const tok: Record<string, string> = {};
  const get = (token: string, url: string) =>
    request(app.getHttpServer())
      .get(url)
      .set('Authorization', `Bearer ${token}`);
  const today = todayIn(ZONE);
  const periods = glancePeriods(today);
  const noon = (day: string) =>
    new Date(localMidnightUtc(day, ZONE).getTime() + 12 * 3_600_000);

  async function post(
    day: string,
    currency: string,
    account: string,
    side: 'debit' | 'credit',
    amount: string,
    branchId = ids.b1,
  ) {
    await prisma.journalEntry.create({
      data: {
        branchId: branchId,
        currency,
        sourceType: 'DASHBOARD_LOOK_TEST',
        postedAt: noon(day),
        lines: {
          create: [
            { accountCode: account, [side]: new Prisma.Decimal(amount) },
            {
              accountCode: '1000',
              [side === 'debit' ? 'credit' : 'debit']: new Prisma.Decimal(
                amount,
              ),
            },
          ],
        },
      },
    });
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (
      await staffWithToken(app, prisma, '+249900000001', [{ role: 'OWNER' }])
    ).token;
    const create = (body: object) =>
      request(app.getHttpServer())
        .post('/branches')
        .set('Authorization', `Bearer ${tok.owner}`)
        .send(body)
        .expect(201);
    ids.b1 = (await create({ code: 'KRT1', name: 'الخرطوم 1' })).body.id;
    ids.b2 = (await create({ code: 'OMD1', name: 'أم درمان 1' })).body.id;
    tok.manager = (
      await staffWithToken(app, prisma, '+249900000002', [
        { role: 'BRANCH_MANAGER', branchId: ids.b1 },
      ])
    ).token;
    tok.reception = (
      await staffWithToken(app, prisma, '+249900000003', [
        { role: 'RECEPTIONIST', branchId: ids.b1 },
      ])
    ).token;
    tok.trainer = (
      await staffWithToken(app, prisma, '+249900000004', [
        { role: 'TRAINER', branchId: ids.b1 },
      ])
    ).token;
    tok.kiosk = (
      await staffWithToken(app, prisma, '+249900000005', [
        { role: 'KIOSK', branchId: ids.b1 },
      ])
    ).token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('reads today, this month and last month from posted entries of the branch, in its own currency', async () => {
    await post(today, 'SDG', '4000', 'credit', '3000.00');
    await post(today, 'SDG', '5100', 'debit', '500.00');
    await post(periods.previousStart, 'SDG', '4000', 'credit', '2000.00');
    // Left out: another branch, another currency, and a day before last month.
    await post(today, 'SDG', '4000', 'credit', '9999.00', ids.b2);
    await post(today, 'USD', '4000', 'credit', '70.00');
    await post(
      addDays(periods.previousStart, -1),
      'SDG',
      '4000',
      'credit',
      '8888.00',
    );

    const { body } = await get(
      tok.owner,
      `/reports/revenue-glance?branchId=${ids.b1}`,
    ).expect(200);
    expect(body).toMatchObject({
      branchId: ids.b1,
      currency: 'SDG',
      today: {
        date: today,
        revenue: '3000.00',
        expenses: '500.00',
        net: '2500.00',
      },
      month: {
        from: periods.monthStart,
        to: today,
        revenue: '3000.00',
        expenses: '500.00',
        net: '2500.00',
      },
      previous: {
        from: periods.previousStart,
        to: periods.previousEnd,
        revenue: '2000.00',
        expenses: '0.00',
        net: '2000.00',
      },
      change: { revenue: 50, expenses: null, net: 25 },
      otherCurrencies: ['USD'],
    });
    expect(body.daily).toHaveLength(Number(today.slice(8)));
    expect(body.daily.at(-1)).toEqual({ date: today, revenue: '3000.00' });
  });

  it('gives the revenue card only with report.view in that branch', async () => {
    await get(
      tok.manager,
      `/reports/revenue-glance?branchId=${ids.b1}`,
    ).expect(200);
    await get(
      tok.manager,
      `/reports/revenue-glance?branchId=${ids.b2}`,
    ).expect(403);
    await get(
      tok.reception,
      `/reports/revenue-glance?branchId=${ids.b1}`,
    ).expect(403);
    await get(tok.owner, '/reports/revenue-glance').expect(400);
    await request(app.getHttpServer())
      .get(`/reports/revenue-glance?branchId=${ids.b1}`)
      .expect(401);
  });

  it('counts members, subscriptions, packages, leads and staff as their pages do', async () => {
    const plan = await prisma.plan.create({
      data: {
        name: 'شهري',
        durationDays: 30,
        price: new Prisma.Decimal('100.00'),
        currency: 'SDG',
      },
    });
    const member = (
      memberPhone: string,
      status: 'ACTIVE' | 'INACTIVE' = 'ACTIVE',
    ) =>
      prisma.member.create({
        data: {
          fullName: 'عضو',
          phone: memberPhone,
          homeBranchId: ids.b1,
          status,
        },
      });
    const first = await member('+249911000001');
    const second = await member('+249911000002');
    const third = await member('+249911000003', 'INACTIVE');
    const subscription = (
      memberId: string,
      start: string,
      end: string,
      status: 'ACTIVE' | 'FROZEN' | 'CANCELLED',
    ) =>
      prisma.subscription.create({
        data: {
          memberId,
          planId: plan.id,
          soldAtBranchId: ids.b1,
          status,
          startDate: toDbDate(start),
          endDate: toDbDate(end),
          listPrice: new Prisma.Decimal('100.00'),
        price: new Prisma.Decimal('100.00'),
          currency: 'SDG',
        access: 'HOME_BRANCH',
        maxFreezeDays: 30,
        },
      });
    await subscription(
      first.id,
      addDays(today, -28),
      addDays(today, 1),
      'ACTIVE',
    );
    await subscription(
      second.id,
      addDays(today, -5),
      addDays(today, 25),
      'FROZEN',
    );
    await subscription(
      third.id,
      addDays(today, -90),
      addDays(today, -60),
      'ACTIVE',
    );
    await subscription(
      third.id,
      addDays(today, -90),
      addDays(today, -60),
      'CANCELLED',
    );
    await prisma.lead.create({
      data: {
        branchId: ids.b1,
        fullName: 'مهتم',
        phone: '+249911000004',
        nextFollowUpAt: noon(addDays(today, -1)),
      },
    });

    const { body } = await get(
      tok.owner,
      `/dashboard-cards?branchId=${ids.b1}`,
    ).expect(200);
    expect(body).toMatchObject({
      members: { active: 2, inactive: 1, newThisMonth: 3, newLastMonth: 0 },
      subscriptions: {
        active: 1,
        soldThisMonth: 3,
        soldLastMonth: 0,
        endingSoon: 1,
        endingSoonDays: 7,
      },
      ended: { total: 1, thisMonth: 0 },
      frozen: { total: 1 },
      plans: { active: 1 },
      leads: { open: 1, followUpsDue: 1 },
      // The owner, the manager, reception and the trainer; the kiosk is a device.
      team: { staff: 4, trainers: 1 },
    });
    const register = await get(
      tok.owner,
      `/subscriptions/stats?branchId=${ids.b1}`,
    ).expect(200);
    expect(register.body).toMatchObject({ active: 1, frozen: 1, expired: 1 });
  });

  it('leaves out the numbers of screens the account may not open, and other branches', async () => {
    const kiosk = await get(
      tok.kiosk,
      `/dashboard-cards?branchId=${ids.b1}`,
    ).expect(200);
    expect(kiosk.body).toMatchObject({
      members: null,
      subscriptions: null,
      ended: null,
      frozen: null,
      plans: null,
      leads: null,
      team: null,
    });
    const reception = await get(
      tok.reception,
      `/dashboard-cards?branchId=${ids.b1}`,
    ).expect(200);
    expect(reception.body.members).toMatchObject({ active: 2 });
    expect(reception.body.plans).toBeNull();
    await get(tok.reception, `/dashboard-cards?branchId=${ids.b2}`).expect(
      403,
    );
    await get(tok.owner, '/dashboard-cards').expect(400);
  });
});
