import type { StaffContext } from '../auth/staff-scope';
import type { PrismaService } from '../prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import type { LedgerService } from '../finance/ledger.service';
import type { InvoicesService } from '../finance/invoices.service';
import type { OutboxService } from '../events/outbox.service';
import { SubscriptionsService } from './subscriptions.service';

const B1 = '11111111-1111-4111-8111-111111111111';
const B2 = '22222222-2222-4222-8222-222222222222';

describe('subscription register counters', () => {
  const staff: StaffContext = {
    userId: 'u1',
    roles: ['BRANCH_MANAGER'],
    permissions: new Set(),
    branchScope: { kind: 'some', branchIds: [B1, B2] },
    grants: [],
  };
  const prisma = {
    branch: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
    subscription: { count: jest.fn() },
  };
  const service = new SubscriptionsService(
    prisma as unknown as PrismaService,
    {} as AuditService,
    {} as LedgerService,
    {} as InvoicesService,
    {} as OutboxService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.branch.findUnique.mockResolvedValue({ id: B1, timezone: 'Africa/Khartoum' });
    prisma.branch.findMany.mockResolvedValue([
      { id: B1, timezone: 'Africa/Khartoum' },
      { id: B2, timezone: 'Pacific/Auckland' },
    ]);
    prisma.subscription.count.mockResolvedValue(1);
  });

  it('counts the six computed states, renewals and returning customers using each branch local date and only the selected branch by default', async () => {
    const result = await service.registerStats(staff, { branchId: B1 } as never);
    expect(result).toMatchObject({ branchId: B1, branchIds: [B1], dataScope: 'currentBranch', total: 1 });
    expect(prisma.branch.findMany).not.toHaveBeenCalled();
    // SUB-RENEW-01: two more counters, renewals and sales to returning customers.
    expect(prisma.subscription.count).toHaveBeenCalledTimes(8);
    expect(result).toMatchObject({ renewals: 1, returning: 1 });
    expect(prisma.subscription.count).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ AND: expect.arrayContaining([
        expect.objectContaining({ member: { homeBranchId: B1 } }),
      ]) }),
    }));
  });

  it('aggregates only branches in the caller scope when accessible-branches scope is selected', async () => {
    const result = await service.registerStats(staff, {
      branchId: B1, dataScope: 'accessibleBranches', period: '7d',
    } as never);
    expect(result.branchIds).toEqual([B1, B2]);
    expect(result.total).toBe(2);
    expect(prisma.branch.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: { in: [B1, B2] } },
    }));
    expect(prisma.subscription.count).toHaveBeenCalledTimes(16);
    const createdAtWindows = prisma.subscription.count.mock.calls
      .map(([args]) => (args as { where: { AND: [{ createdAt?: { gte: Date; lt: Date } }] } }).where.AND[0].createdAt)
      .filter((range): range is { gte: Date; lt: Date } => Boolean(range));
    expect(createdAtWindows).toHaveLength(16);
    expect(createdAtWindows[0]?.gte.getTime()).not.toBe(createdAtWindows[8]?.gte.getTime());
  });

  it('applies the register search, status, plan and date filters to every counter query', async () => {
    await service.registerStats(staff, {
      branchId: B1,
      q: 'Ali',
      status: 'FROZEN',
      planId: '33333333-3333-4333-8333-333333333333',
      startDateFrom: '2026-01-01',
      endDateTo: '2026-01-31',
    } as never);

    expect(prisma.subscription.count).toHaveBeenCalledTimes(8);
    for (const [args] of prisma.subscription.count.mock.calls) {
      const where = (args as { where: { AND: [Record<string, unknown>, Record<string, unknown>] } }).where.AND[0];
      expect(where).toMatchObject({
        member: {
          homeBranchId: B1,
          OR: [
            { fullName: { contains: 'Ali', mode: 'insensitive' } },
            { phone: { contains: 'Ali' } },
          ],
        },
        status: 'FROZEN',
        planId: '33333333-3333-4333-8333-333333333333',
        startDate: { gte: expect.any(Date) },
        endDate: { lte: expect.any(Date) },
      });
    }
  });

  it('rejects an incomplete custom date range before querying subscription data', async () => {
    await expect(service.registerStats(staff, { branchId: B1, period: 'custom' } as never))
      .rejects.toThrow('Custom period needs periodFrom and periodTo');
    expect(prisma.subscription.count).not.toHaveBeenCalled();
  });
});
