import type { StaffContext } from '../auth/staff-scope';
import type { Permission } from '../common/permissions';
import type { PrismaService } from '../prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import type { LedgerService } from '../finance/ledger.service';
import type { InvoicesService } from '../finance/invoices.service';
import type { OutboxService } from '../events/outbox.service';
import { SubscriptionsService } from './subscriptions.service';

const B1 = '11111111-1111-4111-8111-111111111111';
const manager: StaffContext = {
  userId: 'manager-1',
  roles: ['BRANCH_MANAGER'],
  permissions: new Set<Permission>(['plan.manage']),
  branchScope: { kind: 'some', branchIds: [B1] },
  grants: [{ branchId: B1, permissions: new Set<Permission>(['plan.manage']) }],
};

describe('package counter statistics scope', () => {
  const plan = {
    id: 'plan-1', branchId: null, name: 'All branches', maxSales: 100,
    isActive: true, archivedAt: null, showInApp: true, type: { name: 'Monthly' },
  };
  const prisma = {
    branch: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
    plan: { findMany: jest.fn() },
    $queryRaw: jest.fn(),
    subscription: { count: jest.fn(), groupBy: jest.fn() },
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
    prisma.branch.findMany.mockResolvedValue([{ id: B1, timezone: 'Africa/Khartoum' }]);
    prisma.plan.findMany.mockResolvedValue([plan]);
    prisma.$queryRaw.mockResolvedValue([{ plan_id: 'plan-1', sold: 3n, active: 2n, active_members: 2n, remaining_sessions: 5n }]);
    prisma.subscription.count.mockResolvedValue(7);
  });

  it('allows branch-scoped plan managers to read statistics only for their branch', async () => {
    const result = await service.planStats(manager, B1, { dataScope: 'accessibleBranches', period: '30d' });
    expect(result).toMatchObject({
      branchIds: [B1], dataScope: 'accessibleBranches', period: '30d',
      totalPlans: 1, activePlanCount: 1, archivedCount: 0,
      items: [{ sold: 3, active: 2, activeMembers: 2, remainingSessions: 5, seatsLeft: null }],
    });
    expect(prisma.branch.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: { in: [B1] } },
    }));
    // Organization-wide capacity is hidden from a manager whose scope is only one branch.
    expect(prisma.subscription.count).not.toHaveBeenCalled();
  });

  it('calculates branch-owned package capacity only from the manager accessible branches', async () => {
    prisma.plan.findMany.mockResolvedValue([{ ...plan, branchId: B1 }]);
    prisma.subscription.groupBy.mockResolvedValue([{ planId: 'plan-1', _count: { _all: 7 } }]);
    const result = await service.planStats(manager, B1, { dataScope: 'currentBranch' });
    expect(result.items[0]).toMatchObject({ seatsLeft: 93, seatsLeftAvailable: true });
    expect(prisma.subscription.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ soldAtBranchId: { in: [B1] } }),
    }));
  });
});
