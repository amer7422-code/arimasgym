import type { StaffContext } from '../auth/staff-scope';
import type { Permission } from '../common/permissions';
import type { PrismaService } from '../prisma/prisma.service';
import type { FinanceService } from '../finance/finance.service';
import type { InvoicesService } from '../finance/invoices.service';
import type { InventoryService } from '../catalog/inventory.service';
import type { AuditService } from '../audit/audit.service';
import type { OutboxService } from '../events/outbox.service';
import { BadRequestException } from '@nestjs/common';
import { PosService, saleMemberIdFor } from './pos.service';

// A held order may name a member. Its list and claim responses show the member's id, number and name only
// to a caller holding member.read in the order's branch. Every role that holds pos.sell today also
// holds member.read, so this cannot be reached over HTTP with real roles yet; the service is tested
// directly with the staff context the guard would pass.

const B1 = '11111111-1111-4111-8111-111111111111';
const B2 = '22222222-2222-4222-8222-222222222222';
const ORDER = '33333333-3333-4333-8333-333333333333';

function staffWith(grants: { branchId: string; permissions: Permission[] }[]): StaffContext {
  const all = new Set<Permission>(grants.flatMap((grant) => grant.permissions));
  return {
    userId: 'cashier',
    roles: ['RECEPTIONIST'],
    permissions: all,
    branchScope: { kind: 'some', branchIds: [B1] },
    grants: grants.map((grant) => ({ branchId: grant.branchId, permissions: new Set(grant.permissions) })),
  };
}

const row = {
  id: ORDER,
  branchId: B1,
  heldById: 'holder',
  createdAt: new Date('2026-12-14T10:00:00.000Z'),
  consumedAt: null,
  finalizedAt: null,
  claimToken: null,
  claimedById: null,
  claimExpiresAt: null,
  payload: {
    lines: [{ productId: 'p1', name: 'مياه', quantity: '1' }],
    member: { id: 'member-1', memberNo: 1042, fullName: 'عضو المتجر' },
    discount: null,
    method: 'CASH',
    reference: '',
  },
};

function service() {
  const claimedRow = { ...row, claimToken: 'token-1', claimedById: 'cashier', claimExpiresAt: new Date(Date.now() + 120_000) };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ locked: 1 }]),
    posHeldOrder: {
      findFirst: jest.fn().mockResolvedValue(row),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn().mockResolvedValue(claimedRow),
      findUniqueOrThrow: jest.fn().mockResolvedValue(claimedRow),
    },
  };
  const prisma = {
    posHeldOrder: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }), findMany: jest.fn().mockResolvedValue([row]) },
    user: { findMany: jest.fn().mockResolvedValue([{ id: 'holder', fullName: 'كاشير أول' }]) },
    $transaction: jest.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  return new PosService(
    prisma as unknown as PrismaService,
    {} as FinanceService,
    {} as InvoicesService,
    {} as InventoryService,
    {} as AuditService,
    {} as OutboxService,
  );
}

const hidden = { id: null, memberNo: null, fullName: null, hidden: true };
const shown = { id: 'member-1', memberNo: 1042, fullName: 'عضو المتجر', hidden: false };

describe('held order member privacy', () => {
  const sellerOnly = staffWith([{ branchId: B1, permissions: ['pos.sell'] }]);
  const seller = staffWith([{ branchId: B1, permissions: ['pos.sell', 'member.read'] }]);
  // member.read held only in another branch does not count for this branch's orders.
  const readerElsewhere = staffWith([{ branchId: B1, permissions: ['pos.sell'] }, { branchId: B2, permissions: ['member.read'] }]);

  it('list: hides the member id, number and name without member.read in the branch', async () => {
    const result = await service().listHeldOrders(sellerOnly, B1);
    expect(result.orders[0]?.member).toEqual(hidden);
    expect(JSON.stringify(result)).not.toContain('عضو المتجر');
    expect(JSON.stringify(result)).not.toContain('1042');
    expect(JSON.stringify(result)).not.toContain('member-1');
  });

  it('list: hides them when member.read is held only in another branch', async () => {
    const result = await service().listHeldOrders(readerElsewhere, B1);
    expect(result.orders[0]?.member).toEqual(hidden);
  });

  it('list: shows them with member.read in the branch', async () => {
    const result = await service().listHeldOrders(seller, B1);
    expect(result.orders[0]?.member).toEqual(shown);
  });

  it('claim: hides the member id, number and name without member.read in the branch', async () => {
    const result = await service().claimHeldOrder(sellerOnly, ORDER, B1, 'token-1');
    expect(result.member).toEqual(hidden);
    expect(JSON.stringify(result)).not.toContain('عضو المتجر');
    expect(JSON.stringify(result)).not.toContain('member-1');
  });

  it('claim: shows them with member.read in the branch', async () => {
    const result = await service().claimHeldOrder(seller, ORDER, B1, 'token-1');
    expect(result.member).toEqual(shown);
  });
});

describe('sale member from a held order', () => {
  const HELD = ORDER;

  it('uses the member id sent with the sale when keepHeldMember is not asked', () => {
    expect(saleMemberIdFor({ memberId: 'member-2' }, 'member-1')).toBe('member-2');
    expect(saleMemberIdFor({}, 'member-1')).toBeNull();
  });

  it('takes the member from the held order when keepHeldMember is asked', () => {
    expect(saleMemberIdFor({ keepHeldMember: true, heldOrderId: HELD }, 'member-1')).toBe('member-1');
    expect(saleMemberIdFor({ keepHeldMember: true, heldOrderId: HELD }, null)).toBeNull();
  });

  it('refuses keepHeldMember with a member id or without a held order', () => {
    expect(() => saleMemberIdFor({ keepHeldMember: true, heldOrderId: HELD, memberId: 'member-2' }, 'member-1')).toThrow(BadRequestException);
    expect(() => saleMemberIdFor({ keepHeldMember: true }, 'member-1')).toThrow(BadRequestException);
  });
});
