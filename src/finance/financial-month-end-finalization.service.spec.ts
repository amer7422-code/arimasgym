import { FinancialMonthEndFinalizationService } from './financial-month-end-finalization.service';

describe('FinancialMonthEndFinalizationService', () => {
  const branch = { id: 'branch-1', timezone: 'Africa/Cairo', isActive: true };
  function setup() {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      branch: { findUnique: jest.fn().mockResolvedValue(branch) },
      financialPeriodSettings: { findUnique: jest.fn().mockResolvedValue({ mode: 'AUTO_DAILY' }) },
      financialPeriod: { findMany: jest.fn().mockResolvedValue([
        { startsOn: new Date('2026-01-05T00:00:00Z'), endsOn: new Date('2026-01-05T00:00:00Z'), status: 'CLOSED' },
      ]) },
      financialMonthEndFinalization: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'month-1', ...data })) },
      manualJournalDraft: { count: jest.fn().mockResolvedValue(0) },
    };
    const prisma = { financialPeriodSettings: { findMany: jest.fn().mockResolvedValue([{ branch }]) }, $transaction: jest.fn((fn: (client: unknown) => unknown) => fn(tx)) };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    return { service: new FinancialMonthEndFinalizationService(prisma as never, audit as never), tx, prisma, audit };
  }

  it('finalizes a completed local month once after daily periods are closed', async () => {
    const { service, tx, audit } = setup();
    const result = await service.runOnce(new Date('2026-02-01T12:00:00Z'));
    expect(tx.financialPeriod.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { branchId: 'branch-1', isAutomated: true, startsOn: { lt: new Date('2026-02-01T00:00:00.000Z') } },
    }));
    expect(result.finalized).toBe(1);
    expect(tx.financialMonthEndFinalization.create).toHaveBeenCalledWith({ data: expect.objectContaining({ year: 2026, month: 1 }) });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'FINANCIAL_MONTH_END_AUTO_CLOSED' }), tx);
  });

  it('recovers eligible past months in chronological order after worker downtime', async () => {
    const { service, tx } = setup();
    tx.financialPeriod.findMany.mockResolvedValueOnce([
      { startsOn: new Date('2025-12-03T00:00:00Z'), endsOn: new Date('2025-12-03T00:00:00Z'), status: 'CLOSED' },
      { startsOn: new Date('2026-01-05T00:00:00Z'), endsOn: new Date('2026-01-05T00:00:00Z'), status: 'CLOSED' },
      { startsOn: new Date('2026-02-05T00:00:00Z'), endsOn: new Date('2026-02-05T00:00:00Z'), status: 'CLOSED' },
    ]);
    const result = await service.runOnce(new Date('2026-03-01T12:00:00Z'));
    expect(result.finalized).toBe(1);
    expect(tx.financialMonthEndFinalization.create.mock.calls.map(([arg]) => [arg.data.year, arg.data.month]))
      .toEqual([[2025, 12], [2026, 1], [2026, 2]]);
  });

  it('uses the branch-local calendar boundary when UTC has already entered the next month', async () => {
    const { service, tx } = setup();
    tx.branch.findUnique.mockResolvedValue({ id: 'branch-1', timezone: 'America/New_York', isActive: true });
    tx.financialPeriod.findMany.mockResolvedValue([
      { startsOn: new Date('2026-01-05T00:00:00Z'), endsOn: new Date('2026-01-05T00:00:00Z'), status: 'CLOSED' },
      { startsOn: new Date('2026-02-05T00:00:00Z'), endsOn: new Date('2026-02-05T00:00:00Z'), status: 'CLOSED' },
    ]);

    // 04:30Z on March 1 is still February 28 in New York (23:30 local).
    await service.runOnce(new Date('2026-03-01T04:30:00Z'));

    expect(tx.financialMonthEndFinalization.create.mock.calls.map(([arg]) => [arg.data.year, arg.data.month]))
      .toEqual([[2026, 1]]);
  });

  it('finalizes an elapsed month with no daily periods after the branch has entered automatic operation', async () => {
    const { service, tx } = setup();
    tx.financialPeriod.findMany.mockResolvedValueOnce([
      { startsOn: new Date('2026-01-05T00:00:00Z'), endsOn: new Date('2026-01-05T00:00:00Z'), status: 'CLOSED' },
      { startsOn: new Date('2026-03-05T00:00:00Z'), endsOn: new Date('2026-03-05T00:00:00Z'), status: 'CLOSED' },
    ]).mockResolvedValueOnce([{ status: 'CLOSED' }]).mockResolvedValueOnce([]);
    await service.runOnce(new Date('2026-04-01T12:00:00Z'));
    expect(tx.financialMonthEndFinalization.create.mock.calls.map(([arg]) => [arg.data.year, arg.data.month]))
      .toEqual([[2026, 1], [2026, 2], [2026, 3]]);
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
});
