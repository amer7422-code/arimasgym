import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { FinancialPeriodAutomationService } from '../src/finance/financial-period-automation.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

describe('financial period AUTO_DAILY worker (PostgreSQL concurrency)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let automation: FinancialPeriodAutomationService;
  let ownerToken: string;
  let branchId: string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    ownerToken = (await staffWithToken(app, prisma, '+249900000989', [{ role: 'OWNER' }])).token;
    const branch = await request(app.getHttpServer())
      .post('/branches').set('Authorization', `Bearer ${ownerToken}`).send({ code: 'AUTOD', name: 'Automatic period test' }).expect(201);
    branchId = branch.body.id;
    await prisma.branchOpeningHours.create({ data: { branchId, weekday: 0, openMinute: 600, closeMinute: 1080 } });
    await prisma.financialPeriodSettings.create({ data: { branchId, mode: 'AUTO_DAILY' } });
    automation = app.get(FinancialPeriodAutomationService);
  });

  afterAll(async () => { await app?.close(); });

  it('opens and closes exactly once when multiple workers race at the daily boundaries', async () => {
    const opening = new Date('2026-12-20T10:00:00.000Z'); // 12:00 branch-local; scheduled 10:00–18:00
    const opened = await Promise.all([automation.runOnce(opening), automation.runOnce(opening)]);
    expect(opened.reduce((sum, item) => sum + item.opened, 0)).toBe(1);
    expect(await prisma.financialPeriod.count({ where: { branchId } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'FINANCIAL_PERIOD_AUTO_OPENED', branchId } })).toBe(1);

    const closing = new Date('2026-12-20T16:00:00.000Z'); // 18:00 branch-local
    const closed = await Promise.all([automation.runOnce(closing), automation.runOnce(closing)]);
    expect(closed.reduce((sum, item) => sum + item.closed, 0)).toBe(1);
    const period = await prisma.financialPeriod.findUniqueOrThrow({
      where: { branchId_startsOn: { branchId, startsOn: new Date('2026-12-20T00:00:00.000Z') } },
    });
    expect(period.status).toBe('CLOSED');
    expect(await prisma.auditLog.count({ where: { action: 'FINANCIAL_PERIOD_AUTO_CLOSED', branchId } })).toBe(1);
  });
});
