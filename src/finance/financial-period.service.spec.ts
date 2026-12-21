import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { FinancialPeriodService } from './financial-period.service';
import type { StaffContext } from '../auth/staff-scope';

const staff: StaffContext = { userId: 'actor-1', roles: ['OWNER'], permissions: new Set(), branchScope: { kind: 'all' }, grants: [] };
const period = { id: 'period-1', branchId: 'branch-1', status: 'OPEN', startsOn: new Date('2026-01-01T00:00:00.000Z'), endsOn: new Date('2026-01-31T00:00:00.000Z') };

function setup(status: string = 'OPEN') {
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockResolvedValue([{ id: 'period-1' }]),
    branch: { findUnique: jest.fn().mockResolvedValue({ id: 'branch-1', isActive: true, timezone: 'Africa/Cairo' }) },

    financialPeriod: {
      count: jest.fn().mockResolvedValue(0),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ ...period, status }),
      findFirst: jest.fn().mockResolvedValue({ id: 'period-1' }),
      create: jest.fn().mockResolvedValue({ ...period, status: 'OPEN' }),
      update: jest.fn().mockResolvedValue({ ...period, status: 'CLOSED' }),
    },
    financialMonthEndFinalization: { findFirst: jest.fn().mockResolvedValue(null) },
    financialPeriodSettings: { findUnique: jest.fn().mockResolvedValue({ mode: 'MANUAL' }), upsert: jest.fn().mockResolvedValue({ branchId: 'branch-1', mode: 'AUTO_DAILY' }) },
    branchOpeningHours: { count: jest.fn().mockResolvedValue(0) },
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const prisma = { $transaction: jest.fn(async (fn: (client: unknown) => unknown) => fn(tx)) };
  const calendarHistory = { appendCurrentSnapshot: jest.fn().mockResolvedValue({ id: 'revision-1' }) };
  return { service: new FinancialPeriodService(prisma as never, audit as never, calendarHistory as never), tx, audit, prisma };
}

describe('FinancialPeriodService', () => {

  it('does not create a manual period intersecting an already finalized month', async () => {
    const { service, tx } = setup();
    tx.financialMonthEndFinalization.findFirst.mockResolvedValue({ id: 'month-end-1', year: 2026, month: 1 });
    await expect(service.create(staff, {
      branchId: 'branch-1', name: 'Late manual period',
      startsOn: '2026-01-10', endsOn: '2026-01-10',
    })).rejects.toThrow('A financial period intersecting a finalized month cannot be created');
    expect(tx.financialMonthEndFinalization.findFirst).toHaveBeenCalledWith({
      where: { branchId: 'branch-1', startsOn: { lte: new Date('2026-01-10T00:00:00.000Z') }, endsOn: { gte: new Date('2026-01-10T00:00:00.000Z') } },
      select: { id: true, year: true, month: true },
    });
    expect(tx.financialPeriod.create).not.toHaveBeenCalled();
  });

  it('closes a branch period with actor, reason, audit and branch-lock serialization', async () => {
    const { service, tx, audit, prisma } = setup();
    await service.close(staff, 'period-1', { reason: 'Month-end review completed' });
    expect(tx.financialPeriod.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'period-1' },
      data: expect.objectContaining({ status: 'CLOSED', closedById: 'actor-1', closeReason: 'Month-end review completed' }),
    }));
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'FINANCIAL_PERIOD_CLOSED', branchId: 'branch-1' }), tx);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  });

  it('rejects closing an already closed period', async () => {
    const { service, tx } = setup('CLOSED');
    await expect(service.close(staff, 'period-1', { reason: 'Retry close' })).rejects.toThrow(ConflictException);
    expect(tx.financialPeriod.update).not.toHaveBeenCalled();
  });

  it('reopens only the latest closed period', async () => {
    const { service, tx } = setup('CLOSED');
    tx.financialPeriod.findFirst.mockResolvedValue({ id: 'another-period' });
    await expect(service.reopen(staff, 'period-1', { reason: 'Correct prior close' })).rejects.toThrow('Only the latest closed period');
    expect(tx.financialPeriod.update).not.toHaveBeenCalled();
  });

  it('does not reopen a daily period inside a finalized month', async () => {
    const { service, tx } = setup('CLOSED');
    tx.financialMonthEndFinalization.findFirst.mockResolvedValue({ id: 'month-end-1', year: 2026, month: 1 });
    await expect(service.reopen(staff, 'period-1', { reason: 'Correct prior close' }))
      .rejects.toThrow('A period intersecting a finalized month cannot be reopened');
    expect(tx.financialMonthEndFinalization.findFirst).toHaveBeenCalledWith({
      where: { branchId: 'branch-1', startsOn: { lte: period.endsOn }, endsOn: { gte: period.startsOn } },
      select: { id: true, year: true, month: true },
    });
    expect(tx.financialPeriod.update).not.toHaveBeenCalled();
  });
  it('enables AUTO_DAILY without requiring branch operating hours', async () => {
    const { service, tx, audit } = setup();
    const effectiveFrom = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    await service.updateSettings(staff, 'branch-1', { mode: 'AUTO_DAILY', effectiveFrom });
    expect(tx.branchOpeningHours.count).not.toHaveBeenCalled();
    expect(tx.financialPeriodSettings.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ mode: 'AUTO_DAILY' }),
    }));
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({
      action: 'FINANCIAL_PERIOD_SETTINGS_UPDATED',
    }), tx);
  });

});
