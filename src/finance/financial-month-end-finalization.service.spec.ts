import { BadRequestException } from '@nestjs/common';
import { FinancialMonthEndFinalizationService } from './financial-month-end-finalization.service';
import type { StaffContext } from '../auth/staff-scope';

const staff: StaffContext = { userId: 'owner-1', roles: ['OWNER'], permissions: new Set(), branchScope: { kind: 'all' }, grants: [] };

describe('FinancialMonthEndFinalizationService', () => {
  const branch = { id: 'branch-1', timezone: 'Africa/Cairo', isActive: true };
  function setup() {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      branch: { findUnique: jest.fn().mockResolvedValue(branch) },
      financialPeriodSettings: { findUnique: jest.fn().mockResolvedValue({ mode: 'AUTO_DAILY', autoDailyEffectiveFrom: new Date('2026-01-01T00:00:00.000Z') }) },
      financialPeriod: { findMany: jest.fn().mockResolvedValue([
        { startsOn: new Date('2026-01-05T00:00:00Z'), endsOn: new Date('2026-01-05T00:00:00Z'), status: 'CLOSED', isAutomated: true },
      ]) },
      financialMonthEndFinalization: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'month-1', ...data })) },
      financialMonthPeriod: { findUnique: jest.fn().mockResolvedValue({ status: 'CLOSED' }) },
      manualJournalDraft: { count: jest.fn().mockResolvedValue(0) },
    };
    const prisma = { financialPeriodSettings: { findMany: jest.fn().mockResolvedValue([{ branch }]) }, $transaction: jest.fn((fn: (client: unknown) => unknown) => fn(tx)) };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const calendarHistory = {
      expectedOperatingDates: jest.fn().mockImplementation((_tx: unknown, _branchId: string, startsOn: Date, endsOn: Date): Promise<string[] | null> => {
        const count = Math.round((endsOn.getTime() - startsOn.getTime()) / 86_400_000) + 1;
        return Promise.resolve(Array.from({ length: count }, (_, index) =>
          new Date(startsOn.getTime() + index * 86_400_000).toISOString().slice(0, 10),
        ));
      }),
    };
    return {
      service: new FinancialMonthEndFinalizationService(prisma as never, audit as never, calendarHistory as never),
      tx, prisma, audit, calendarHistory,
    };
  }


  it('reports every historically expected operating date as financially expected', async () => {
    const { service } = setup();
    const result = await service.inspectMonth(staff, 'branch-1', 2026, 1);
    expect(result.eligible).toBe(false);
    expect(result.expectedFinancialDateCount).toBe(31);
    expect(result.missingExpectedDates).toHaveLength(30);
    expect(result.reasons).toContain('MISSING_OR_AMBIGUOUS_AUTOMATED_DAILY_PERIOD');
  });

  it('includes February 29 in the financial calendar for leap years', async () => {
    const { service } = setup();
    const result = await service.inspectMonth(staff, 'branch-1', 2028, 2);
    expect(result.expectedFinancialDateCount).toBe(29);
    expect(result.missingExpectedDates).toContain('2028-02-29');
  });

  it('blocks inspection when historical operating-calendar coverage is incomplete', async () => {
    const { service, calendarHistory } = setup();
    calendarHistory.expectedOperatingDates.mockResolvedValue(null);
    const result = await service.inspectMonth(staff, 'branch-1', 2026, 1);
    expect(result.eligible).toBe(false);
    expect(result.expectedFinancialDateCount).toBeNull();
    expect(result.reasons).toContain('OPERATING_CALENDAR_COVERAGE_INCOMPLETE');
  });

  it('does not require daily periods on weekly closed days or recorded closure dates', async () => {
    const { service, tx, calendarHistory, audit } = setup();
    const operatingDates = ['2026-01-01', '2026-01-02'];
    calendarHistory.expectedOperatingDates.mockResolvedValue(operatingDates);
    tx.financialPeriod.findMany.mockResolvedValue(operatingDates.map((date, index) => ({
      id: `operating-${index}`,
      startsOn: new Date(`${date}T00:00:00.000Z`),
      endsOn: new Date(`${date}T00:00:00.000Z`),
      status: 'CLOSED',
      isAutomated: true,
    })));

    const result = await service.runOnce(new Date('2026-02-01T12:00:00Z'));

    expect(result).toEqual({ branches: 1, finalized: 1, blocked: 0 });
    expect(calendarHistory.expectedOperatingDates).toHaveBeenCalledWith(
      tx, 'branch-1', new Date('2026-01-01T00:00:00.000Z'), new Date('2026-01-31T00:00:00.000Z'),
    );
    expect(tx.financialMonthEndFinalization.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ branchId: 'branch-1', year: 2026, month: 1, status: 'CLOSED' }),
    }));
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ expectedFinancialDates: 2 }),
    }), tx);
  });

  it('blocks month-end proof until the independent monthly period is closed', async () => {
    const { service, tx } = setup();
    tx.financialMonthPeriod.findUnique.mockResolvedValue({ status: 'OPEN' });
    const result = await service.inspectMonth(staff, 'branch-1', 2026, 1);
    expect(result.reasons).toContain('MONTH_FINANCIAL_PERIOD_NOT_CLOSED');
  });

  it('rejects invalid month inspection input', async () => {
    const { service } = setup();
    await expect(service.inspectMonth(staff, 'branch-1', 2026, 13)).rejects.toThrow(BadRequestException);
  });

  it('finalizes a completed local month once after daily periods are closed', async () => {
    const { service, tx, audit } = setup();
    const result = await service.runOnce(new Date('2026-02-01T12:00:00Z'));
    expect(tx.financialPeriod.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { branchId: 'branch-1', startsOn: { lte: new Date('2026-01-31T00:00:00.000Z') }, endsOn: { gte: new Date('2026-01-01T00:00:00.000Z') } },
    }));
    expect(result.finalized).toBe(0);
    expect(result.blocked).toBe(1);
    expect(tx.financialMonthEndFinalization.create).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('recovers eligible past months in chronological order after worker downtime', async () => {
    const { service, tx } = setup();
    tx.financialPeriod.findMany.mockResolvedValueOnce([
      { startsOn: new Date('2025-12-03T00:00:00Z'), endsOn: new Date('2025-12-03T00:00:00Z'), status: 'CLOSED' },
      { startsOn: new Date('2026-01-05T00:00:00Z'), endsOn: new Date('2026-01-05T00:00:00Z'), status: 'CLOSED' },
      { startsOn: new Date('2026-02-05T00:00:00Z'), endsOn: new Date('2026-02-05T00:00:00Z'), status: 'CLOSED' },
    ]);
    const result = await service.runOnce(new Date('2026-03-01T12:00:00Z'));
    expect(result.finalized).toBe(0);
    expect(result.blocked).toBe(1);
    expect(tx.financialMonthEndFinalization.create).not.toHaveBeenCalled();
  });

  it('uses the branch-local calendar boundary when UTC has already entered the next month', async () => {
    const { service, tx } = setup();
    tx.branch.findUnique.mockResolvedValue({ id: 'branch-1', timezone: 'America/New_York', isActive: true });
    tx.financialPeriod.findMany.mockResolvedValue([
      { startsOn: new Date('2026-01-05T00:00:00Z'), endsOn: new Date('2026-01-05T00:00:00Z'), status: 'CLOSED' },
      { startsOn: new Date('2026-02-05T00:00:00Z'), endsOn: new Date('2026-02-05T00:00:00Z'), status: 'CLOSED' },
    ]);

    // 04:30Z on March 1 is still February 28 in New York (23:30 local).
    const result = await service.runOnce(new Date('2026-03-01T04:30:00Z'));

    expect(result.finalized).toBe(0);
    expect(result.blocked).toBe(1);
    expect(tx.financialMonthEndFinalization.create).not.toHaveBeenCalled();
  });

  it('finalizes an elapsed month with no daily periods after the branch has entered automatic operation', async () => {
    const { service, tx } = setup();
    tx.financialPeriod.findMany.mockResolvedValueOnce([
      { startsOn: new Date('2026-01-05T00:00:00Z'), endsOn: new Date('2026-01-05T00:00:00Z'), status: 'CLOSED' },
      { startsOn: new Date('2026-03-05T00:00:00Z'), endsOn: new Date('2026-03-05T00:00:00Z'), status: 'CLOSED' },
    ]).mockResolvedValueOnce([{ status: 'CLOSED' }]).mockResolvedValueOnce([]);
    const result = await service.runOnce(new Date('2026-04-01T12:00:00Z'));
    expect(result.finalized).toBe(0);
    expect(result.blocked).toBe(1);
    expect(tx.financialMonthEndFinalization.create).not.toHaveBeenCalled();
  });


  type CoverageTestPeriod = { id?: string; startsOn: Date; endsOn: Date; status: string; isAutomated: boolean };
  const invalidCoverageCases: Array<{ label: string; mutate: (periods: CoverageTestPeriod[]) => CoverageTestPeriod[] }> = [
    { label: 'a missing date', mutate: periods => periods.filter(period => period.startsOn.toISOString().slice(0, 10) !== '2026-01-12') },
    { label: 'a duplicate date', mutate: periods => [...periods, { ...periods[4], id: 'period-duplicate' }] },
    { label: 'a manual substitute', mutate: periods => periods.map(period =>
      period.startsOn.toISOString().slice(0, 10) === '2026-01-12' ? { ...period, isAutomated: false } : period,
    ) },
    { label: 'an overlapping multi-day period', mutate: periods => [...periods, {
      id: 'period-multiday',
      startsOn: new Date('2026-01-12T00:00:00Z'),
      endsOn: new Date('2026-01-13T00:00:00Z'),
      status: 'CLOSED',
      isAutomated: false,
    }] },
  ];

  it.each(invalidCoverageCases)('blocks finalization with $label', async ({ mutate }) => {
    const { service, tx, audit } = setup();
    const complete = Array.from({ length: 31 }, (_, index) => {
      const day = String(index + 1).padStart(2, '0');
      const date = new Date(`2026-01-${day}T00:00:00Z`);
      return { id: `period-${day}`, startsOn: date, endsOn: date, status: 'CLOSED', isAutomated: true };
    });
    tx.financialPeriod.findMany.mockResolvedValue(mutate(complete));
    const result = await service.runOnce(new Date('2026-02-01T12:00:00Z'));
    expect(result).toEqual({ branches: 1, finalized: 0, blocked: 1 });
    expect(tx.financialMonthEndFinalization.create).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('finalizes only when every expected operating date has one closed automated daily period', async () => {
    const { service, tx, audit } = setup();
    tx.financialPeriod.findMany.mockResolvedValue(Array.from({ length: 31 }, (_, index) => {
      const day = String(index + 1).padStart(2, '0');
      const date = new Date(`2026-01-${day}T00:00:00Z`);
      return { id: `period-${day}`, startsOn: date, endsOn: date, status: 'CLOSED', isAutomated: true };
    }));
    const result = await service.runOnce(new Date('2026-02-01T12:00:00Z'));
    expect(result.finalized).toBe(1);
    expect(result.blocked).toBe(0);
    expect(tx.financialMonthEndFinalization.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ branchId: 'branch-1', year: 2026, month: 1, status: 'CLOSED' }),
    }));
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'FINANCIAL_MONTH_END_AUTO_FINALIZED' }), tx);
  });


  it('skips a partial activation month and finalizes a later fully covered month', async () => {
    const { service, tx } = setup();
    tx.financialPeriodSettings.findUnique.mockResolvedValue({
      mode: 'AUTO_DAILY', autoDailyEffectiveFrom: new Date('2026-01-15T00:00:00.000Z'),
    });
    tx.financialPeriod.findMany.mockResolvedValue(Array.from({ length: 28 }, (_, index) => {
      const day = String(index + 1).padStart(2, '0');
      const date = new Date(`2026-02-${day}T00:00:00Z`);
      return { id: `feb-${day}`, startsOn: date, endsOn: date, status: 'CLOSED', isAutomated: true };
    }));
    const result = await service.runOnce(new Date('2026-03-01T12:00:00Z'));
    expect(result.finalized).toBe(1);
    expect(tx.financialMonthEndFinalization.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ year: 2026, month: 2 }),
    }));
  });

  it('does not finalize the current local month', async () => {
    const { service, tx } = setup();
    await service.runOnce(new Date('2026-01-20T12:00:00Z'));
    expect(tx.financialMonthEndFinalization.create).not.toHaveBeenCalled();
  });

  it('blocks finalization while a daily period is open', async () => {
    const { service, tx } = setup();
    tx.financialPeriod.findMany.mockResolvedValueOnce([
      { startsOn: new Date('2026-01-05T00:00:00Z'), endsOn: new Date('2026-01-05T00:00:00Z'), status: 'OPEN' },
    ]).mockResolvedValueOnce([{ status: 'OPEN' }]);
    const result = await service.runOnce(new Date('2026-02-01T12:00:00Z'));
    expect(result.blocked).toBe(1);
    expect(tx.financialMonthEndFinalization.create).not.toHaveBeenCalled();
  });

  it('blocks finalization while a submitted or approved manual journal exists', async () => {
    const { service, tx } = setup();
    tx.manualJournalDraft.count.mockResolvedValue(1);
    const result = await service.runOnce(new Date('2026-02-01T12:00:00Z'));
    expect(result.blocked).toBe(1);
    expect(tx.manualJournalDraft.count).toHaveBeenCalledWith({ where: { branchId: 'branch-1', status: { in: ['SUBMITTED', 'APPROVED'] } } });
    expect(tx.financialMonthEndFinalization.create).not.toHaveBeenCalled();
  });

  it('stops chronological recovery at the first incomplete month after skipping an existing finalization marker', async () => {
    const { service, tx, audit } = setup();
    const previousMarker = {
      id: 'month-2026-01',
      branchId: 'branch-1',
      year: 2026,
      month: 1,
      status: 'CLOSED',
      source: 'AUTO_MONTH_END_WORKER',
    };
    // January was already finalized before the outage. February is incomplete.
    // March may be complete, but recovery must not jump over February to inspect it.
    tx.financialMonthEndFinalization.findUnique
      .mockResolvedValueOnce(previousMarker)
      .mockResolvedValueOnce(null);
    tx.financialPeriod.findMany.mockResolvedValueOnce([
      {
        id: 'feb-open',
        startsOn: new Date('2026-02-05T00:00:00.000Z'),
        endsOn: new Date('2026-02-05T00:00:00.000Z'),
        status: 'OPEN',
        isAutomated: true,
      },
    ]);

    const result = await service.runOnce(new Date('2026-04-01T12:00:00.000Z'));

    expect(result).toEqual({ branches: 1, finalized: 0, blocked: 1 });
    // Existing January marker is skipped without creating a duplicate or audit event.
    expect(tx.financialMonthEndFinalization.findUnique).toHaveBeenCalledTimes(2);
    expect(tx.financialMonthEndFinalization.create).not.toHaveBeenCalled();
    // February is the first blocker; March is never queried or finalized.
    expect(tx.financialPeriod.findMany).toHaveBeenCalledTimes(1);
    expect(tx.financialPeriod.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        branchId: 'branch-1',
        startsOn: { lte: new Date('2026-02-28T00:00:00.000Z') },
        endsOn: { gte: new Date('2026-02-01T00:00:00.000Z') },
      },
    }));
    expect(audit.record).not.toHaveBeenCalled();
  });
});
