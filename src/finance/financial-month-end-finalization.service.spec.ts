import { BadRequestException } from '@nestjs/common';
import { FinancialMonthEndFinalizationService } from './financial-month-end-finalization.service';
import type { StaffContext } from '../auth/staff-scope';

const staff: StaffContext = { userId: 'owner-1', roles: ['OWNER'], permissions: new Set(), branchScope: { kind: 'all' }, grants: [] };

describe('FinancialMonthEndFinalizationService', () => {
  const branch = { id: 'branch-1', timezone: 'Africa/Cairo', isActive: true };
  const closedDays = (year: number, month: number) => Array.from(
    { length: new Date(Date.UTC(year, month, 0)).getUTCDate() },
    (_, index) => {
      const date = new Date(Date.UTC(year, month - 1, index + 1));
      return { id: `period-${index + 1}`, startsOn: date, endsOn: date, status: 'CLOSED', isAutomated: true };
    },
  );

  function setup() {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      branch: { findUnique: jest.fn().mockResolvedValue(branch) },
      financialPeriodSettings: { findUnique: jest.fn().mockResolvedValue({ mode: 'AUTO_DAILY', autoDailyEffectiveFrom: new Date('2026-01-01T00:00:00.000Z') }) },
      financialPeriod: { findMany: jest.fn().mockResolvedValue(closedDays(2026, 1)) },
      financialMonthEndFinalization: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'month-1', ...data })) },
      manualJournalDraft: { count: jest.fn().mockResolvedValue(0) },
    };
    const prisma = {
      financialPeriodSettings: { findMany: jest.fn().mockResolvedValue([{ branch }]) },
      $transaction: jest.fn((fn: (client: unknown) => unknown) => fn(tx)),
      financialMonthEndFinalization: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    return { service: new FinancialMonthEndFinalizationService(prisma as never, audit as never), tx, prisma, audit };
  }

  it('requires every calendar day, including weekends and branch holidays, to have one closed automated daily period', async () => {
    const { service, tx, audit } = setup();
    const result = await service.runOnce(new Date('2026-02-01T12:00:00Z'));
    expect(result).toEqual({ branches: 1, finalized: 1, blocked: 0 });
    expect(tx.financialPeriod.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { branchId: 'branch-1', startsOn: { lte: new Date('2026-01-31T00:00:00.000Z') }, endsOn: { gte: new Date('2026-01-01T00:00:00.000Z') } },
    }));
    expect(tx.financialMonthEndFinalization.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ branchId: 'branch-1', year: 2026, month: 1, status: 'CLOSED' }),
    }));
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({
      action: 'FINANCIAL_MONTH_END_AUTO_FINALIZED',
      data: expect.objectContaining({ expectedCalendarDays: 31 }),
    }), tx);
  });

  it('blocks a month when even one calendar date is missing', async () => {
    const { service, tx } = setup();
    tx.financialPeriod.findMany.mockResolvedValue(closedDays(2026, 1).filter(period => period.startsOn.toISOString().slice(0, 10) !== '2026-01-04'));
    const result = await service.runOnce(new Date('2026-02-01T12:00:00Z'));
    expect(result).toEqual({ branches: 1, finalized: 0, blocked: 1 });
    expect(tx.financialMonthEndFinalization.create).not.toHaveBeenCalled();
  });

  it('does not finalize the activation month, but can finalize the following complete month', async () => {
    const { service, tx } = setup();
    tx.financialPeriodSettings.findUnique.mockResolvedValue({
      mode: 'AUTO_DAILY', autoDailyEffectiveFrom: new Date('2026-01-15T00:00:00.000Z'),
    });
    tx.financialPeriod.findMany.mockResolvedValue(closedDays(2026, 2));
    const result = await service.runOnce(new Date('2026-03-01T12:00:00Z'));
    expect(result.finalized).toBe(1);
    expect(tx.financialMonthEndFinalization.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ year: 2026, month: 2 }),
    }));
  });

  it('uses the branch-local month boundary and finalizes only elapsed local months', async () => {
    const { service, tx } = setup();
    tx.branch.findUnique.mockResolvedValue({ id: 'branch-1', timezone: 'America/New_York', isActive: true });
    const result = await service.runOnce(new Date('2026-03-01T04:30:00Z')); // still February locally
    expect(result.finalized).toBe(1);
    expect(tx.financialMonthEndFinalization.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ year: 2026, month: 1 }),
    }));
    // February is still the current local month and is not finalized.
  });

  it('blocks finalization while a daily period is open or a journal is pending', async () => {
    const { service, tx } = setup();
    tx.financialPeriod.findMany.mockResolvedValue([{ ...closedDays(2026, 1)[0], status: 'OPEN' }]);
    const result = await service.runOnce(new Date('2026-02-01T12:00:00Z'));
    expect(result.blocked).toBe(1);
    expect(tx.financialMonthEndFinalization.create).not.toHaveBeenCalled();

    tx.financialPeriod.findMany.mockResolvedValue(closedDays(2026, 1));
    tx.manualJournalDraft.count.mockResolvedValue(1);
    const pending = await service.runOnce(new Date('2026-02-01T12:00:00Z'));
    expect(pending.blocked).toBe(1);
    expect(tx.manualJournalDraft.count).toHaveBeenCalledWith({
      where: { branchId: 'branch-1', status: { in: ['SUBMITTED', 'APPROVED'] } },
    });
  });

  it('exposes missing calendar dates in the read-only inspection response', async () => {
    const { service, tx } = setup();
    tx.financialPeriod.findMany.mockResolvedValue(closedDays(2026, 1).filter(period => period.startsOn.toISOString().slice(0, 10) !== '2026-01-12'));
    const result = await service.inspectMonth(staff, 'branch-1', 2026, 1);
    expect(result.eligible).toBe(false);
    expect(result.missingExpectedDates).toEqual(['2026-01-12']);
    expect(result.expectedOperatingDateCount).toBe(31);
  });

  it('rejects invalid month inspection input', async () => {
    const { service } = setup();
    await expect(service.inspectMonth(staff, 'branch-1', 2026, 13)).rejects.toThrow(BadRequestException);
  });
});
