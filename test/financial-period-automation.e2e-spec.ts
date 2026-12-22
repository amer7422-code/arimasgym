import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import { LedgerService } from '../src/finance/ledger.service';
import { FinancialPeriodAutomationService } from '../src/finance/financial-period-automation.service';
import { addDays, localMidnightUtc } from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';


async function seedVerifiedAutoDaily(prisma: PrismaService, branchId: string, effectiveFrom: string) {
  const branch = await prisma.branch.findUniqueOrThrow({ where: { id: branchId }, select: { timezone: true } });
  const [weeklyHours, closures] = await Promise.all([
    prisma.branchOpeningHours.findMany({
      where: { branchId }, orderBy: [{ weekday: 'asc' }, { openMinute: 'asc' }],
      select: { weekday: true, openMinute: true, closeMinute: true },
    }),
    prisma.branchClosure.findMany({
      where: { branchId }, orderBy: [{ startsOn: 'asc' }, { endsOn: 'asc' }],
      select: { startsOn: true, endsOn: true, reason: true },
    }),
  ]);
  await prisma.financialPeriodSettings.create({
    data: { branchId, mode: 'AUTO_DAILY', autoDailyEffectiveFrom: new Date(`${effectiveFrom}T00:00:00.000Z`) },
  });
  await prisma.operatingCalendarRevision.create({
    data: {
      branchId, effectiveFrom: new Date(`${effectiveFrom}T00:00:00.000Z`), timezone: branch.timezone,
      weeklyHours: weeklyHours as unknown as Prisma.InputJsonValue,
      closures: closures.map(c => ({
        startsOn: c.startsOn.toISOString().slice(0, 10),
        endsOn: c.endsOn.toISOString().slice(0, 10),
        reason: c.reason,
      })) as unknown as Prisma.InputJsonValue,
      source: 'AUTO_DAILY_ACTIVATION', reason: 'Verified operating calendar seeded for E2E coverage.',
    },
  });
}

describe('financial period AUTO_DAILY worker (PostgreSQL concurrency)', () => {
  jest.setTimeout(60_000);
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
    await seedVerifiedAutoDaily(prisma, branchId, '2026-12-01');
    automation = app.get(FinancialPeriodAutomationService);
  });

  afterAll(async () => { await app?.close(); });



  it('serializes concurrent legacy calendar reconciliation and records only one overlapping revision', async () => {
    const branch = await prisma.branch.create({
      data: { code: 'CALRCN', name: 'Calendar reconciliation concurrency', timezone: 'Africa/Khartoum' },
    });
    const payload = {
      startsOn: '2026-11-01',
      endsOn: '2026-11-07',
      timezone: 'Africa/Khartoum',
      weeklyHours: [{ weekday: 0, openMinute: 600, closeMinute: 1080 }],
      closures: [],
      evidenceReference: 'archive:CALRCN:2026-11',
      reason: 'Reconciled from signed historical operating records',
      confirmed: true,
    };
    const results = await Promise.all([
      request(app.getHttpServer())
        .post(`/finance/periods/calendar-history/${branch.id}/reconciliation/confirm`)
        .set('Authorization', `Bearer ${ownerToken}`).send(payload),
      request(app.getHttpServer())
        .post(`/finance/periods/calendar-history/${branch.id}/reconciliation/confirm`)
        .set('Authorization', `Bearer ${ownerToken}`).send(payload),
    ]);
    expect(results.map(result => result.status).sort()).toEqual([201, 409]);
    expect(await prisma.operatingCalendarRevision.count({ where: { branchId: branch.id } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'OPERATING_CALENDAR_LEGACY_RECONCILED', branchId: branch.id } })).toBe(1);
  });

  it('keeps legacy AUTO_DAILY settings inert until a verified activation date is recorded', async () => {
    // runOnce reconciles every AUTO_DAILY branch, so isolate the shared fixture branch.
    await prisma.financialPeriodSettings.update({ where: { branchId }, data: { mode: 'DISABLED' } });
    const legacy = await prisma.branch.create({ data: { code: 'LEGACY', name: 'Legacy activation evidence test', timezone: 'Africa/Khartoum' } });
    await prisma.branchOpeningHours.create({ data: { branchId: legacy.id, weekday: 0, openMinute: 600, closeMinute: 1080 } });
    await prisma.financialPeriodSettings.create({ data: { branchId: legacy.id, mode: 'AUTO_DAILY', autoDailyEffectiveFrom: null } });
    try {
      const result = await automation.runOnce(new Date('2026-12-20T10:00:00.000Z'));
      expect(result.opened).toBe(0);
      expect(await prisma.financialPeriod.count({ where: { branchId: legacy.id } })).toBe(0);
    } finally {
      await prisma.financialPeriodSettings.update({ where: { branchId: legacy.id }, data: { mode: 'DISABLED' } });
      await prisma.financialPeriodSettings.update({ where: { branchId }, data: { mode: 'AUTO_DAILY' } });
    }
  });



  it('creates financial periods regardless of operating schedule edits', async () => {
    await prisma.financialPeriodSettings.update({ where: { branchId }, data: { mode: 'DISABLED' } });
    const branch = await request(app.getHttpServer())
      .post('/branches').set('Authorization', `Bearer ${ownerToken}`)
      .send({ code: 'EFFCAL', name: 'Effective calendar automation test', timezone: 'Africa/Khartoum' }).expect(201);
    const effectiveBranchId = branch.body.id;
    const effectiveFrom = addDays(new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Khartoum', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date()), 1);
    try {
      // Seed an operating schedule; financial automation must not depend on or snapshot it.
      await prisma.branchOpeningHours.create({
        data: { branchId: effectiveBranchId, weekday: 1, openMinute: 600, closeMinute: 1080 },
      });
      await request(app.getHttpServer())
        .put(`/finance/periods/settings/${effectiveBranchId}`).set('Authorization', `Bearer ${ownerToken}`)
        .send({ mode: 'AUTO_DAILY', effectiveFrom }).expect(200);
      // The mutable current schedule now says Sunday, but this change is effective tomorrow.
      await request(app.getHttpServer())
        .put(`/branches/${effectiveBranchId}/hours`).set('Authorization', `Bearer ${ownerToken}`)
        .send({ intervals: [{ weekday: 0, opens: '10:00', closes: '18:00' }] }).expect(200);
      const result = await automation.runOnce(new Date(`${effectiveFrom}T10:00:00.000Z`));
      expect(result.opened).toBe(1);
      const period = await prisma.financialPeriod.findFirstOrThrow({ where: { branchId: effectiveBranchId } });
      expect(period.startsOn.toISOString().slice(0, 10)).toBe(effectiveFrom);
      expect(period.isAutomated).toBe(true);
    } finally {
      await prisma.financialPeriodSettings.update({ where: { branchId: effectiveBranchId }, data: { mode: 'DISABLED' } });
      await prisma.financialPeriodSettings.update({ where: { branchId }, data: { mode: 'AUTO_DAILY' } });
    }
  });

  it('does not reconcile automated periods dated before the verified activation date', async () => {
    await prisma.financialPeriodSettings.update({ where: { branchId }, data: { mode: 'DISABLED' } });
    const legacy = await prisma.branch.create({ data: { code: 'LEGACYPR', name: 'Pre-activation period preservation', timezone: 'Africa/Khartoum' } });
    await prisma.branchOpeningHours.create({ data: { branchId: legacy.id, weekday: 1, openMinute: 600, closeMinute: 1080 } });
    await seedVerifiedAutoDaily(prisma, legacy.id, '2026-12-21');
    const historical = await prisma.financialPeriod.create({
      data: {
        branchId: legacy.id, name: 'Legacy automated period',
        startsOn: new Date('2026-12-20T00:00:00.000Z'),
        endsOn: new Date('2026-12-20T00:00:00.000Z'),
        isAutomated: true,
      },
    });
    try {
      await automation.runOnce(new Date('2026-12-21T10:00:00.000Z'));
      expect((await prisma.financialPeriod.findUniqueOrThrow({ where: { id: historical.id } })).status).toBe('OPEN');
    } finally {
      await prisma.financialPeriodSettings.update({ where: { branchId: legacy.id }, data: { mode: 'DISABLED' } });
      await prisma.financialPeriodSettings.update({ where: { branchId }, data: { mode: 'AUTO_DAILY' } });
    }
  });

  it('allows manual period creation only in MANUAL mode', async () => {
    await request(app.getHttpServer())
      .post('/finance/periods')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ branchId, name: 'Manual period in auto mode', startsOn: '2026-12-20', endsOn: '2026-12-20' })
      .expect(409);

    const disabled = await prisma.branch.create({ data: { code: 'DISPM', name: 'Disabled periods test' } });
    await prisma.financialPeriodSettings.create({ data: { branchId: disabled.id, mode: 'DISABLED' } });
    await request(app.getHttpServer())
      .post('/finance/periods')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ branchId: disabled.id, name: 'Manual period while disabled', startsOn: '2026-12-20', endsOn: '2026-12-20' })
      .expect(409);

    const manual = await prisma.branch.create({ data: { code: 'MANPM', name: 'Manual periods test' } });
    const created = await request(app.getHttpServer())
      .post('/finance/periods')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ branchId: manual.id, name: 'Manual monthly period', startsOn: '2026-12-01', endsOn: '2026-12-31' })
      .expect(201);
    expect(created.body.branchId).toBe(manual.id);
    expect(created.body.isAutomated).toBe(false);
  });

  it('opens and closes exactly once when multiple workers race at the daily boundaries', async () => {
    const opening = new Date('2026-12-20T10:00:00.000Z'); // 12:00 branch-local; scheduled 10:00–18:00
    const opened = await Promise.all([automation.runOnce(opening), automation.runOnce(opening)]);
    expect(opened.reduce((sum, item) => sum + item.opened, 0)).toBe(1);
    expect(await prisma.financialPeriod.count({ where: { branchId } })).toBe(20);
    expect(await prisma.auditLog.count({ where: { action: 'FINANCIAL_PERIOD_AUTO_OPENED', branchId } })).toBe(1);

    const closing = new Date('2026-12-21T10:00:00.000Z'); // Next branch-local midnight
    const closed = await Promise.all([automation.runOnce(closing), automation.runOnce(closing)]);
    expect(closed.reduce((sum, item) => sum + item.closed, 0)).toBe(1);
    const period = await prisma.financialPeriod.findUniqueOrThrow({
      where: { branchId_startsOn: { branchId, startsOn: new Date('2026-12-20T00:00:00.000Z') } },
    });
    expect(period.status).toBe('CLOSED');
    expect(await prisma.auditLog.count({ where: { action: 'FINANCIAL_PERIOD_AUTO_CLOSED', entityId: period.id } })).toBe(1);

    // DISABLED must bypass both the service gate and the database trigger, even when a CLOSED period covers today.
    await prisma.financialPeriodSettings.update({ where: { branchId }, data: { mode: 'DISABLED' } });
    const accounts = await prisma.ledgerAccount.findMany({ where: { isActive: true, isPosting: true }, orderBy: { code: 'asc' }, take: 2, select: { code: true } });
    expect(accounts).toHaveLength(2);
    const ledger = app.get(LedgerService);
    const entryId = await prisma.$transaction((tx) => ledger.post(tx, {
      branchId, currency: 'SDG', sourceType: 'ACC_01D_DISABLED_MODE_TEST',
      lines: [
        { account: accounts[0].code, debit: new Prisma.Decimal(10) },
        { account: accounts[1].code, credit: new Prisma.Decimal(10) },
      ],
    }));
    expect(await prisma.journalEntry.findUnique({ where: { id: entryId } })).toBeTruthy();
  });


  it('creates daily periods even when the branch is between operating intervals', async () => {
    const split = await prisma.branch.create({ data: { code: 'SPLIT', name: 'Split schedule test', timezone: 'Africa/Khartoum' } });
    await prisma.branchOpeningHours.createMany({ data: [
      { branchId: split.id, weekday: 0, openMinute: 480, closeMinute: 720 },
      { branchId: split.id, weekday: 0, openMinute: 840, closeMinute: 1080 },
    ] });
    await seedVerifiedAutoDaily(prisma, split.id, '2026-12-01');
    const result = await automation.runOnce(new Date('2026-12-20T11:00:00.000Z'));
    expect(result.opened).toBe(1);
    expect(await prisma.financialPeriod.count({ where: { branchId: split.id } })).toBe(20);
    expect(await prisma.financialPeriod.count({ where: { branchId: split.id, status: 'OPEN' } })).toBe(1);
    await prisma.financialPeriodSettings.update({ where: { branchId: split.id }, data: { mode: 'DISABLED' } });
  });

  it('uses the branch-local calendar date across UTC midnight and DST changes', async () => {
    const tokyo = await prisma.branch.create({ data: { code: 'TZTOK', name: 'Tokyo timezone test', timezone: 'Asia/Tokyo' } });
    await prisma.branchOpeningHours.create({ data: { branchId: tokyo.id, weekday: 0, openMinute: 0, closeMinute: 60 } });
    await seedVerifiedAutoDaily(prisma, tokyo.id, '2026-12-01');
    const tokyoOpen = await automation.runOnce(new Date('2026-12-19T15:30:00.000Z')); // Sunday 00:30 in Tokyo, still Saturday UTC.
    expect(tokyoOpen.opened).toBe(1);
    const tokyoPeriod = await prisma.financialPeriod.findUniqueOrThrow({
      where: { branchId_startsOn: { branchId: tokyo.id, startsOn: new Date('2026-12-20T00:00:00.000Z') } },
    });
    expect(tokyoPeriod.status).toBe('OPEN');
    await automation.runOnce(new Date('2026-12-19T16:00:00.000Z')); // 01:00 Tokyo close.
    await prisma.financialPeriodSettings.update({ where: { branchId: tokyo.id }, data: { mode: 'DISABLED' } });

    const dst = await prisma.branch.create({ data: { code: 'TZDST', name: 'DST timezone test', timezone: 'America/New_York' } });
    await prisma.branchOpeningHours.create({ data: { branchId: dst.id, weekday: 0, openMinute: 60, closeMinute: 240 } });
    await seedVerifiedAutoDaily(prisma, dst.id, '2026-03-01');
    const dstOpen = await automation.runOnce(new Date('2026-03-08T07:30:00.000Z')); // 03:30 after the spring-forward jump.
    expect(dstOpen.opened).toBe(1);
    const stillOpen = await automation.runOnce(new Date('2026-03-08T08:00:00.000Z')); // 04:00 local; finance closes at midnight, not branch closing.
    expect(stillOpen.closed).toBe(0);
    const dstClose = await automation.runOnce(new Date('2026-03-09T04:00:00.000Z')); // Next local midnight.
    expect(dstClose.closed).toBe(1);
    const dstPeriod = await prisma.financialPeriod.findUniqueOrThrow({
      where: { branchId_startsOn: { branchId: dst.id, startsOn: new Date('2026-03-08T00:00:00.000Z') } },
    });
    expect(dstPeriod.status).toBe('CLOSED');
    await prisma.financialPeriodSettings.update({ where: { branchId: dst.id }, data: { mode: 'DISABLED' } });
  });

  it('closes the prior 24:00 period at local midnight and opens the next day', async () => {
    const overnight = await prisma.branch.create({ data: { code: 'OVERN', name: 'Overnight schedule test', timezone: 'Africa/Khartoum' } });
    await prisma.branchOpeningHours.createMany({ data: [
      { branchId: overnight.id, weekday: 0, openMinute: 1320, closeMinute: 1440 },
      { branchId: overnight.id, weekday: 1, openMinute: 0, closeMinute: 120 },
    ] });
    await seedVerifiedAutoDaily(prisma, overnight.id, '2026-12-01');
    const sunday = await automation.runOnce(new Date('2026-12-20T21:00:00.000Z')); // Sunday 23:00 local.
    expect(sunday.opened).toBe(1);
    const monday = await automation.runOnce(new Date('2026-12-20T22:00:00.000Z')); // Monday 00:00 local.
    expect(monday.closed).toBe(1);
    expect(monday.opened).toBe(1);
    const sundayPeriod = await prisma.financialPeriod.findUniqueOrThrow({
      where: { branchId_startsOn: { branchId: overnight.id, startsOn: new Date('2026-12-20T00:00:00.000Z') } },
    });
    const mondayPeriod = await prisma.financialPeriod.findUniqueOrThrow({
      where: { branchId_startsOn: { branchId: overnight.id, startsOn: new Date('2026-12-21T00:00:00.000Z') } },
    });
    expect(sundayPeriod.status).toBe('CLOSED');
    expect(mondayPeriod.status).toBe('OPEN');
    await prisma.financialPeriodSettings.update({ where: { branchId: overnight.id }, data: { mode: 'DISABLED' } });
  });

  it('reconciles a missed non-midnight close on the next worker run', async () => {
    const missed = await prisma.branch.create({ data: { code: 'MISSED', name: 'Missed close recovery', timezone: 'Africa/Khartoum' } });
    await prisma.branchOpeningHours.create({ data: { branchId: missed.id, weekday: 0, openMinute: 600, closeMinute: 1080 } });
    await seedVerifiedAutoDaily(prisma, missed.id, '2026-12-01');

    const opened = await automation.runOnce(new Date('2026-12-20T10:00:00.000Z')); // Sunday 12:00 local.
    expect(opened.opened).toBe(1);
    // Simulate worker downtime through Sunday 18:00; Monday has no opening schedule.
    const recovered = await automation.runOnce(new Date('2026-12-21T10:00:00.000Z'));
    expect(recovered.closed).toBe(1);
    const period = await prisma.financialPeriod.findUniqueOrThrow({
      where: { branchId_startsOn: { branchId: missed.id, startsOn: new Date('2026-12-20T00:00:00.000Z') } },
    });
    expect(period.status).toBe('CLOSED');
    expect(period.closeReason).toContain('next branch-local financial day boundary');
    expect(await prisma.auditLog.count({ where: { action: 'FINANCIAL_PERIOD_AUTO_CLOSED', entityId: period.id } })).toBe(1);
    await prisma.financialPeriodSettings.update({ where: { branchId: missed.id }, data: { mode: 'DISABLED' } });
  });

  it('reconciles every missed daily close after a multi-day worker outage', async () => {
    const missed = await prisma.branch.create({ data: { code: 'MULTI', name: 'Multi-day recovery', timezone: 'Africa/Khartoum' } });
    await prisma.branchOpeningHours.createMany({ data: [0, 1, 2].map((weekday) => ({
      branchId: missed.id, weekday, openMinute: 600, closeMinute: 1080,
    })) });
    await seedVerifiedAutoDaily(prisma, missed.id, '2026-12-01');
    for (const day of ['2026-12-20', '2026-12-21', '2026-12-22'] as const) {
      await prisma.financialPeriod.create({
        data: { branchId: missed.id, name: `Daily ${day}`, startsOn: new Date(`${day}T00:00:00.000Z`), endsOn: new Date(`${day}T00:00:00.000Z`), isAutomated: true },
      });
    }
    const recovered = await automation.runOnce(new Date('2026-12-23T10:00:00.000Z'));
    expect(recovered.closed).toBe(22);
    expect(recovered.opened).toBe(1);
    expect(await prisma.financialPeriod.count({ where: { branchId: missed.id, status: 'OPEN' } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'FINANCIAL_PERIOD_AUTO_CLOSED', branchId: missed.id } })).toBe(22);
    await prisma.financialPeriodSettings.update({ where: { branchId: missed.id }, data: { mode: 'DISABLED' } });
  });

  it('never reconciles a manually created one-day period as an automated daily period', async () => {
    const manual = await prisma.branch.create({ data: { code: 'MANUAL1', name: 'Manual one-day period', timezone: 'Africa/Khartoum' } });
    await prisma.branchOpeningHours.createMany({ data: [0, 1, 2].map((weekday) => ({
      branchId: manual.id, weekday, openMinute: 600, closeMinute: 1080,
    })) });
    await seedVerifiedAutoDaily(prisma, manual.id, '2026-12-01');
    const period = await prisma.financialPeriod.create({
      data: {
        branchId: manual.id, name: 'Manual one-day period',
        startsOn: new Date('2026-12-20T00:00:00.000Z'),
        endsOn: new Date('2026-12-20T00:00:00.000Z'),
        createdById: null,
      },
    });
    // Neither the scheduled end-of-day close nor a branch closure may close a manually created one-day period.
    await automation.runOnce(new Date('2026-12-20T16:00:00.000Z')); // 18:00 branch-local scheduled close.
    await prisma.branchClosure.create({
      data: { branchId: manual.id, startsOn: new Date('2026-12-20T00:00:00.000Z'), endsOn: new Date('2026-12-20T00:00:00.000Z'), reason: 'Manual period preservation test' },
    });
    await automation.runOnce(new Date('2026-12-20T16:00:00.000Z'));
    await automation.runOnce(new Date('2026-12-23T10:00:00.000Z'));
    const unchanged = await prisma.financialPeriod.findUniqueOrThrow({ where: { id: period.id } });
    expect(unchanged.isAutomated).toBe(false);
    expect(unchanged.status).toBe('OPEN');
    expect(await prisma.auditLog.count({ where: { action: 'FINANCIAL_PERIOD_AUTO_CLOSED', entityId: period.id } })).toBe(0);
    await prisma.financialPeriodSettings.update({ where: { branchId: manual.id }, data: { mode: 'DISABLED' } });
  });

  it('does not auto-close a daily period after an owner manually reopens it', async () => {
    const reopened = await prisma.branch.create({ data: { code: 'REOPEN', name: 'Reopened daily period', timezone: 'Africa/Khartoum' } });
    await prisma.branchOpeningHours.create({ data: { branchId: reopened.id, weekday: 0, openMinute: 600, closeMinute: 1080 } });
    await seedVerifiedAutoDaily(prisma, reopened.id, '2026-12-01');
    await automation.runOnce(new Date('2026-12-20T10:00:00.000Z')); // Sunday 12:00 local.
    const period = await prisma.financialPeriod.findUniqueOrThrow({
      where: { branchId_startsOn: { branchId: reopened.id, startsOn: new Date('2026-12-20T00:00:00.000Z') } },
    });
    await automation.runOnce(new Date('2026-12-21T10:00:00.000Z')); // Monday local midnight has closed Sunday.
    await request(app.getHttpServer()).post(`/finance/periods/${period.id}/reopen`)
      .set('Authorization', `Bearer ${ownerToken}`).send({ reason: 'Owner correction after daily close' }).expect(201);

    await automation.runOnce(new Date('2026-12-21T17:00:00.000Z')); // Later on Monday.
    await automation.runOnce(new Date('2026-12-22T10:00:00.000Z')); // Tuesday reconciliation.
    const unchanged = await prisma.financialPeriod.findUniqueOrThrow({ where: { id: period.id } });
    expect(unchanged.status).toBe('OPEN');
    expect(unchanged.reopenedAt).not.toBeNull();
    expect(await prisma.auditLog.count({ where: { action: 'FINANCIAL_PERIOD_AUTO_CLOSED', entityId: period.id } })).toBe(1);
    await prisma.financialPeriodSettings.update({ where: { branchId: reopened.id }, data: { mode: 'DISABLED' } });
  });

  it('does not auto-close a manually reopened period on a branch-closure date', async () => {
    const reopened = await prisma.branch.create({ data: { code: 'REOPCL', name: 'Reopened during branch closure', timezone: 'Africa/Khartoum' } });
    await prisma.branchOpeningHours.create({ data: { branchId: reopened.id, weekday: 0, openMinute: 600, closeMinute: 1080 } });
    await seedVerifiedAutoDaily(prisma, reopened.id, '2026-12-01');
    await automation.runOnce(new Date('2026-12-20T10:00:00.000Z'));
    const period = await prisma.financialPeriod.findUniqueOrThrow({
      where: { branchId_startsOn: { branchId: reopened.id, startsOn: new Date('2026-12-20T00:00:00.000Z') } },
    });
    await automation.runOnce(new Date('2026-12-21T10:00:00.000Z'));
    await request(app.getHttpServer()).post(`/finance/periods/${period.id}/reopen`)
      .set('Authorization', `Bearer ${ownerToken}`).send({ reason: 'Owner reopened for correction' }).expect(201);
    await prisma.branchClosure.create({
      data: { branchId: reopened.id, startsOn: new Date('2026-12-20T00:00:00.000Z'), endsOn: new Date('2026-12-20T00:00:00.000Z'), reason: 'Emergency closure' },
    });

    await automation.runOnce(new Date('2026-12-21T17:00:00.000Z'));
    const unchanged = await prisma.financialPeriod.findUniqueOrThrow({ where: { id: period.id } });
    expect(unchanged.status).toBe('OPEN');
    expect(unchanged.reopenedAt).not.toBeNull();
    expect(await prisma.auditLog.count({ where: { action: 'FINANCIAL_PERIOD_AUTO_CLOSED', entityId: period.id } })).toBe(1);
    await prisma.financialPeriodSettings.update({ where: { branchId: reopened.id }, data: { mode: 'DISABLED' } });
  });

  it('closes stale automated periods after the weekly schedule changes', async () => {
    const changed = await prisma.branch.create({ data: { code: 'SCHCH', name: 'Changed schedule recovery', timezone: 'Africa/Khartoum' } });
    await prisma.branchOpeningHours.create({ data: { branchId: changed.id, weekday: 0, openMinute: 600, closeMinute: 1080 } });
    await seedVerifiedAutoDaily(prisma, changed.id, '2026-12-01');
    await automation.runOnce(new Date('2026-12-20T10:00:00.000Z')); // Sunday 12:00 local.
    const sunday = await prisma.financialPeriod.findUniqueOrThrow({
      where: { branchId_startsOn: { branchId: changed.id, startsOn: new Date('2026-12-20T00:00:00.000Z') } },
    });

    await request(app.getHttpServer()).put(`/branches/${changed.id}/hours`)
      .set('Authorization', `Bearer ${ownerToken}`)
      // The edit is effective from the next branch-local date (Tuesday, Dec 22).
      .send({ intervals: [{ weekday: 2, opens: '10:00', closes: '18:00' }] }).expect(200);
    const tuesday = await automation.runOnce(new Date('2026-12-22T10:00:00.000Z'));
    expect(tuesday.closed).toBe(2);
    expect(tuesday.opened).toBe(1);
    expect((await prisma.financialPeriod.findUniqueOrThrow({ where: { id: sunday.id } })).status).toBe('CLOSED');
    expect(await prisma.auditLog.count({ where: { action: 'FINANCIAL_PERIOD_AUTO_CLOSED', entityId: sunday.id } })).toBe(1);
    const nextDayPeriod = await prisma.financialPeriod.findUniqueOrThrow({ where: { branchId_startsOn: { branchId: changed.id, startsOn: new Date('2026-12-22T00:00:00.000Z') } } });
    expect(nextDayPeriod.isAutomated).toBe(true);
    await prisma.financialPeriodSettings.update({ where: { branchId: changed.id }, data: { mode: 'DISABLED' } });
  });

  it('rechecks branch activation after acquiring the worker lock', async () => {
    const inactive = await prisma.branch.create({
      data: { code: 'INACT', name: 'Inactive branch automation test', timezone: 'Africa/Khartoum', isActive: false },
    });
    await prisma.branchOpeningHours.create({ data: { branchId: inactive.id, weekday: 0, openMinute: 600, closeMinute: 1080 } });
    await seedVerifiedAutoDaily(prisma, inactive.id, '2026-12-01');
    const result = await automation.runOnce(new Date('2026-12-20T10:00:00.000Z'));
    expect(result.opened).toBe(0);
    expect(await prisma.financialPeriod.count({ where: { branchId: inactive.id } })).toBe(0);
    await prisma.financialPeriodSettings.update({ where: { branchId: inactive.id }, data: { mode: 'DISABLED' } });
  });

  it('recovers every calendar-day period after multi-day downtime during a branch closure with no operating hours', async () => {
    const activationDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Khartoum', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date());
    const recoveryDate = addDays(activationDate, 3);
    const [year, month] = activationDate.split('-').map(Number);
    const closed = await prisma.branch.create({ data: { code: 'CLOSE', name: 'Closure date test', timezone: 'Africa/Khartoum' } });
    // Activate on the permitted current date, then simulate three days of worker downtime.
    // The branch has no opening-hours rows and remains closed throughout the recovery window.
    await prisma.branchClosure.create({
      data: {
        branchId: closed.id,
        startsOn: new Date(`${activationDate}T00:00:00.000Z`),
        endsOn: new Date(`${recoveryDate}T00:00:00.000Z`),
        reason: 'Branch closed throughout financial-calendar recovery window',
      },
    });
    await request(app.getHttpServer())
      .put(`/finance/periods/settings/${closed.id}`).set('Authorization', `Bearer ${ownerToken}`)
      .send({ mode: 'AUTO_DAILY', effectiveFrom: activationDate }).expect(200);
    expect(await prisma.operatingCalendarRevision.count({ where: { branchId: closed.id } })).toBe(1);

    // Advance only the worker's test clock; the activation API still receives today's date.
    await automation.runOnce(new Date(`${recoveryDate}T10:00:00.000Z`));
    const periods = await prisma.financialPeriod.findMany({
      where: { branchId: closed.id }, orderBy: { startsOn: 'asc' },
    });
    expect(periods).toHaveLength(4);
    expect(periods.map(period => period.startsOn.toISOString().slice(0, 10))).toEqual([
      activationDate, addDays(activationDate, 1), addDays(activationDate, 2), recoveryDate,
    ]);
    expect(periods.every(period => period.isAutomated)).toBe(true);
    expect(periods.slice(0, 3).every(period => period.status === 'CLOSED')).toBe(true);
    expect(periods[3].status).toBe('OPEN');

    const activationMonth = await prisma.financialMonthPeriod.findUniqueOrThrow({
      where: { branchId_year_month: { branchId: closed.id, year, month } },
    });
    const recoveryMonth = recoveryDate.slice(0, 7);
    expect(activationMonth.status).toBe(recoveryMonth === activationDate.slice(0, 7) ? 'OPEN' : 'CLOSED');
    expect(activationMonth.openedAt.toISOString()).toBe(
      localMidnightUtc(activationDate, 'Africa/Khartoum').toISOString(),
    );
    await prisma.financialPeriodSettings.update({ where: { branchId: closed.id }, data: { mode: 'DISABLED' } });
  });

  it('closes the previous monthly record and opens the new month at branch-local midnight', async () => {
    const monthly = await prisma.branch.create({ data: { code: 'MONTH', name: 'Monthly boundary test', timezone: 'Africa/Khartoum' } });
    await seedVerifiedAutoDaily(prisma, monthly.id, '2026-12-01');
    const result = await automation.runOnce(new Date('2026-12-31T22:00:00.000Z')); // 2027-01-01 00:00 local.
    expect(result.closed).toBe(31);
    expect(result.opened).toBe(1);
    const december = await prisma.financialMonthPeriod.findUniqueOrThrow({
      where: { branchId_year_month: { branchId: monthly.id, year: 2026, month: 12 } },
    });
    const january = await prisma.financialMonthPeriod.findUniqueOrThrow({
      where: { branchId_year_month: { branchId: monthly.id, year: 2027, month: 1 } },
    });
    expect(december.status).toBe('CLOSED');
    expect(december.closedAt?.toISOString()).toBe('2026-12-31T22:00:00.000Z');
    expect(january.status).toBe('OPEN');
    expect(january.openedAt.toISOString()).toBe('2026-12-31T22:00:00.000Z');
    await prisma.financialPeriodSettings.update({ where: { branchId: monthly.id }, data: { mode: 'DISABLED' } });
  });

  it('closes and opens monthly records at the DST-aware branch-local month boundary', async () => {
    const monthlyDst = await prisma.branch.create({
      data: { code: 'MONTHDST', name: 'Monthly DST boundary test', timezone: 'America/New_York' },
    });
    await seedVerifiedAutoDaily(prisma, monthlyDst.id, '2026-03-01');

    // New York enters April at 00:00 EDT (04:00Z) after the March DST transition.
    const result = await automation.runOnce(new Date('2026-04-01T04:00:00.000Z'));
    expect(result.closed).toBe(31);
    expect(result.opened).toBe(1);

    const march = await prisma.financialMonthPeriod.findUniqueOrThrow({
      where: { branchId_year_month: { branchId: monthlyDst.id, year: 2026, month: 3 } },
    });
    const april = await prisma.financialMonthPeriod.findUniqueOrThrow({
      where: { branchId_year_month: { branchId: monthlyDst.id, year: 2026, month: 4 } },
    });
    expect(march.status).toBe('CLOSED');
    expect(march.closedAt?.toISOString()).toBe('2026-04-01T04:00:00.000Z');
    expect(april.status).toBe('OPEN');
    expect(april.openedAt.toISOString()).toBe('2026-04-01T04:00:00.000Z');

    await prisma.financialPeriodSettings.update({ where: { branchId: monthlyDst.id }, data: { mode: 'DISABLED' } });
  });

  it('does not close a later month when an earlier month has incomplete daily coverage', async () => {
    const chronological = await prisma.branch.create({
      data: { code: 'CHRONO', name: 'Chronological monthly closure test', timezone: 'Africa/Khartoum' },
    });
    await seedVerifiedAutoDaily(prisma, chronological.id, '2026-01-01');
    const manualDate = new Date('2026-01-15T00:00:00.000Z');
    await prisma.financialPeriod.create({
      data: {
        branchId: chronological.id,
        name: 'Manual substitute blocks January completeness',
        startsOn: manualDate,
        endsOn: manualDate,
      },
    });

    try {
      await automation.runOnce(new Date('2026-03-01T10:00:00.000Z'));

      const january = await prisma.financialMonthPeriod.findUnique({
        where: { branchId_year_month: { branchId: chronological.id, year: 2026, month: 1 } },
      });
      const february = await prisma.financialMonthPeriod.findUnique({
        where: { branchId_year_month: { branchId: chronological.id, year: 2026, month: 2 } },
      });
      const march = await prisma.financialMonthPeriod.findUniqueOrThrow({
        where: { branchId_year_month: { branchId: chronological.id, year: 2026, month: 3 } },
      });

      expect(january).toBeNull();
      expect(february).toBeNull();
      expect(march.status).toBe('OPEN');
      expect(await prisma.financialPeriod.count({
        where: { branchId: chronological.id, startsOn: { gte: new Date('2026-02-01T00:00:00.000Z'), lte: new Date('2026-02-28T00:00:00.000Z') }, status: 'CLOSED', isAutomated: true },
      })).toBe(28);
    } finally {
      await prisma.financialPeriodSettings.update({ where: { branchId: chronological.id }, data: { mode: 'DISABLED' } });
    }
  });

  it('serializes a close against a ledger post so the post cannot pass after close', async () => {
    const branch = await request(app.getHttpServer()).post('/branches')
      .set('Authorization', `Bearer ${ownerToken}`).send({ code: 'RACEP', name: 'Period race test' }).expect(201);
    const raceBranchId = branch.body.id as string;
    const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Khartoum', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const created = await request(app.getHttpServer()).post('/finance/periods')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ branchId: raceBranchId, name: 'Race test period', startsOn: localDate, endsOn: localDate }).expect(201);
    const periodId = created.body.id as string;
    const accounts = await prisma.ledgerAccount.findMany({ where: { isActive: true, isPosting: true }, orderBy: { code: 'asc' }, take: 2, select: { code: true } });
    const ledger = app.get(LedgerService);
    let release!: () => void;
    let locked!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const acquired = new Promise<void>((resolve) => { locked = resolve; });
    const holder = prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${raceBranchId}, 71031))`;
      locked();
      await gate;
    }, { timeout: 30_000 });
    await acquired;

    const closeRequest = request(app.getHttpServer()).post(`/finance/periods/${periodId}/close`)
      .set('Authorization', `Bearer ${ownerToken}`).send({ reason: 'Race test close' });
    const waitForLockers = async (expected: number) => {
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND state = 'active' AND query ILIKE '%pg_advisory_xact_lock%'`);
        if ((rows[0]?.n ?? 0) >= expected) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(`Expected ${expected} transactions waiting for the branch advisory lock`);
    };
    let closePromise: Promise<{ status: number }> | undefined;
    let postPromise: Promise<string> | undefined;
    try {
      closePromise = Promise.resolve(closeRequest) as Promise<{ status: number }>;
      await waitForLockers(1);
      postPromise = prisma.$transaction((tx) => ledger.post(tx, {
        branchId: raceBranchId, currency: 'SDG', sourceType: 'ACC_01D_CLOSE_POST_RACE',
        lines: [
          { account: accounts[0].code, debit: new Prisma.Decimal(20) },
          { account: accounts[1].code, credit: new Prisma.Decimal(20) },
        ],
      }));
      await waitForLockers(2);
    } finally {
      // Never leave the lock-holder transaction open if a waiter assertion fails.
      release();
      await holder;
    }
    await closePromise?.then((response) => expect(response.status).toBe(201));
    await expect(postPromise).rejects.toThrow('requires exactly one OPEN financial period');
    expect(await prisma.journalEntry.count({ where: { branchId: raceBranchId, sourceType: 'ACC_01D_CLOSE_POST_RACE' } })).toBe(0);
  });
  it('database trigger rejects direct journal inserts into a REVIEW period', async () => {
    const reviewBranch = await prisma.branch.create({ data: { code: 'REVDB', name: 'Review period database guard' } });
    const postingDate = new Date('2026-12-20T12:00:00.000Z');
    await prisma.financialPeriod.create({
      data: {
        branchId: reviewBranch.id,
        name: 'Awaiting review',
        startsOn: new Date('2026-12-20T00:00:00.000Z'),
        endsOn: new Date('2026-12-20T00:00:00.000Z'),
        status: 'REVIEW',
      },
    });
    const accounts = await prisma.ledgerAccount.findMany({
      where: { isActive: true, isPosting: true },
      orderBy: { code: 'asc' },
      take: 2,
      select: { code: true },
    });
    await expect(prisma.journalEntry.create({
      data: {
        branchId: reviewBranch.id,
        currency: 'SDG',
        sourceType: 'ACC_01D_REVIEW_PERIOD_DIRECT_INSERT',
        postedAt: postingDate,
        lines: {
          create: [
            { accountCode: accounts[0].code, debit: new Prisma.Decimal(10) },
            { accountCode: accounts[1].code, credit: new Prisma.Decimal(10) },
          ],
        },
      },
    })).rejects.toThrow(/review or closed financial period/i);
  });

});
