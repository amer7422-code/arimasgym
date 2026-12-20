import { ConflictException } from '@nestjs/common';
import { FinancialPeriodService } from './financial-period.service';
import type { StaffContext } from '../auth/staff-scope';

const staff: StaffContext = {
  userId: 'owner-1',
  roles: ['OWNER'],
  permissions: new Set(),
  branchScope: { kind: 'all' },
  grants: [],
};

function setup(mode: 'AUTO_DAILY' | 'MANUAL' | 'DISABLED', activePeriods: number, currentOrFuturePeriods = 0) {
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    branch: { findUnique: jest.fn().mockResolvedValue({ id: 'branch-1', timezone: 'Africa/Cairo' }) },
    branchOpeningHours: { count: jest.fn().mockResolvedValue(7) },
    financialPeriodSettings: {
      findUnique: jest.fn().mockResolvedValue({ branchId: 'branch-1', mode }),
      upsert: jest.fn().mockImplementation(async ({ create, update }) => ({ ...create, ...update })),
    },
    financialPeriod: { count: jest.fn().mockImplementation(({ where }: { where: Record<string, unknown> }) => Promise.resolve('status' in where ? activePeriods : currentOrFuturePeriods)) },
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const prisma = { $transaction: jest.fn(async (fn: (client: unknown) => unknown) => fn(tx)) };
  const calendarHistory = { appendCurrentSnapshot: jest.fn().mockResolvedValue({ id: 'revision-1' }) };
  return { service: new FinancialPeriodService(prisma as never, audit as never, calendarHistory as never), tx, audit, calendarHistory };
}

describe('financial period mode transitions', () => {
  it('rejects switching to AUTO_DAILY while an OPEN or REVIEW period exists', async () => {
    const { service, tx } = setup('MANUAL', 1);
    await expect(service.updateSettings(staff, 'branch-1', { mode: 'AUTO_DAILY' }))
      .rejects.toThrow(ConflictException);
    expect(tx.financialPeriodSettings.upsert).not.toHaveBeenCalled();
  });

  it('rejects switching to MANUAL while an automated period is still active', async () => {
    const { service, tx } = setup('AUTO_DAILY', 1);
    await expect(service.updateSettings(staff, 'branch-1', { mode: 'MANUAL' }))
      .rejects.toThrow(ConflictException);
    expect(tx.financialPeriodSettings.upsert).not.toHaveBeenCalled();
  });

  it('allows DISABLED immediately even when periods are active', async () => {
    const { service, tx } = setup('MANUAL', 2);
    await service.updateSettings(staff, 'branch-1', { mode: 'DISABLED' });
    expect(tx.financialPeriod.count).not.toHaveBeenCalled();
    expect(tx.financialPeriodSettings.upsert).toHaveBeenCalled();
  });

  it('rejects AUTO_DAILY when a closed manual period still covers today or a future date', async () => {
    const { service, tx } = setup('MANUAL', 0, 1);
    await expect(service.updateSettings(staff, 'branch-1', { mode: 'AUTO_DAILY' }))
      .rejects.toThrow('Resolve all current and future financial periods');
    expect(tx.financialPeriodSettings.upsert).not.toHaveBeenCalled();
  });


  it('requires and records an explicit activation date for legacy AUTO_DAILY settings without history', async () => {
    const { service, tx, calendarHistory } = setup('AUTO_DAILY', 0, 0);
    await service.updateSettings(staff, 'branch-1', { mode: 'AUTO_DAILY', effectiveFrom: '2026-12-21' });
    expect(calendarHistory.appendCurrentSnapshot).toHaveBeenCalledWith(
      tx, 'branch-1', '2026-12-21', staff.userId, 'AUTO_DAILY_ACTIVATION',
      'Initial verified operating calendar for AUTO_DAILY activation.',
    );
    expect(tx.financialPeriodSettings.upsert).toHaveBeenCalled();
  });

  it('allows a mode transition after all active and future periods are resolved', async () => {
    const { service, tx } = setup('MANUAL', 0, 0);
    await service.updateSettings(staff, 'branch-1', { mode: 'AUTO_DAILY', effectiveFrom: '2026-12-21' });
    expect(tx.financialPeriodSettings.upsert).toHaveBeenCalled();
  });
});
