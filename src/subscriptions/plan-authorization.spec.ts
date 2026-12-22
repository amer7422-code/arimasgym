import { ForbiddenException } from '@nestjs/common';
import type { StaffRole } from '@prisma/client';
import { narrowScopeToPermissions, type StaffContext } from '../auth/staff-scope';
import type { Permission } from '../common/permissions';
import type { PrismaService } from '../prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import type { LedgerService } from '../finance/ledger.service';
import type { InvoicesService } from '../finance/invoices.service';
import type { OutboxService } from '../events/outbox.service';
import type { CreatePlanDto } from './subscriptions.dto';
import { SubscriptionsService } from './subscriptions.service';

// Server-side plan authorization (owner decision 2026-12-14). Today only the OWNER role holds
// plan.manage, so these cases cannot be reached through the HTTP API with real roles; the service is
// tested directly with a caller the guard has already let through with plan.manage.

const B1 = '11111111-1111-4111-8111-111111111111';
const B2 = '22222222-2222-4222-8222-222222222222';
// The mocked database rejects with this on the first read or write after the authorization checks,
// so a test that sees it knows every check passed.
const REACHED = new Error('authorization passed');

function caller(roles: StaffRole[], branchIds: string[] | 'all'): StaffContext {
  return {
    userId: 'u1',
    roles,
    permissions: new Set<Permission>(['plan.manage']),
    branchScope: branchIds === 'all' ? { kind: 'all' } : { kind: 'some', branchIds },
    grants: [],
  };
}

function setup(existingPlanBranchId: string | null = null) {
  const tx = {
    // Plan edits now take a PostgreSQL row lock before reading the current state.
    $queryRaw: jest.fn().mockResolvedValue([]),
    plan: {
      create: jest.fn().mockRejectedValue(REACHED),
      findUnique: jest.fn().mockResolvedValue({ id: 'p1', branchId: existingPlanBranchId, branchPrices: [] }),
      update: jest.fn().mockRejectedValue(REACHED),
    },
    branch: { findUnique: jest.fn().mockRejectedValue(REACHED) },
    planBranchPrice: { findUnique: jest.fn().mockRejectedValue(REACHED) },
    // SUB-FREEZE-01: a plan created without a freeze limit reads the default from the subscription settings.
    subscriptionSettings: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  const prisma = {
    branch: { count: jest.fn().mockResolvedValue(1) },
    planType: { findMany: jest.fn().mockResolvedValue([{ id: 'type-1', name: 'شهري' }]) },
    $transaction: jest.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const service = new SubscriptionsService(
    prisma as unknown as PrismaService,
    {} as AuditService,
    {} as LedgerService,
    {} as InvoicesService,
    {} as OutboxService,
  );
  return { service, prisma, tx };
}

const plan = (over: Partial<CreatePlanDto>): CreatePlanDto =>
  ({ name: 'شهري', durationDays: 30, price: '1000.00', access: 'HOME_BRANCH', ...over }) as CreatePlanDto;

describe('plan authorization (server side)', () => {
  const manager = caller(['BRANCH_MANAGER'], [B1]);
  const owner = caller(['OWNER'], 'all');

  describe('package type catalogue', () => {
    it('allows a non-owner with plan.manage to read package types', async () => {
      const { service, prisma } = setup();
      await expect(service.listPlanTypes(manager)).resolves.toEqual([{ id: 'type-1', name: 'شهري' }]);
      expect(prisma.planType.findMany).toHaveBeenCalledWith({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
    });

    it('refuses package type reads when plan.manage is absent', async () => {
      const { service, prisma } = setup();
      const withoutPermission = { ...manager, permissions: new Set<Permission>() };
      await expect(service.listPlanTypes(withoutPermission)).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.planType.findMany).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('refuses an organization-wide plan to anyone but an owner, before any write', async () => {
      const { service, prisma } = setup();
      await expect(service.createPlan(manager, plan({}))).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses a plan for a branch outside the caller\'s scope', async () => {
      const { service, prisma } = setup();
      await expect(service.createPlan(manager, plan({ branchId: B2 }))).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses multi-branch access to a non-owner even on their own branch', async () => {
      const { service, prisma } = setup();
      await expect(service.createPlan(manager, plan({ branchId: B1, access: 'ALL_BRANCHES' }))).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.createPlan(manager, plan({ branchId: B1, access: 'SELECTED_BRANCHES', allowedBranchIds: [B1, B2] }))).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('lets a non-owner create a home-branch plan for their own branch', async () => {
      const { service, tx } = setup();
      await expect(service.createPlan(manager, plan({ branchId: B1 }))).rejects.toBe(REACHED);
      expect(tx.plan.create).toHaveBeenCalledTimes(1);
    });

    it('lets an owner create organization-wide and multi-branch plans', async () => {
      const { service, tx } = setup();
      await expect(service.createPlan(owner, plan({ access: 'ALL_BRANCHES' }))).rejects.toBe(REACHED);
      await expect(service.createPlan(owner, plan({ branchId: B2 }))).rejects.toBe(REACHED);
      expect(tx.plan.create).toHaveBeenCalledTimes(2);
    });
  });

  describe('with the guard\'s scope narrowing', () => {
    // A caller holding plan.manage in B1 and only another role's permissions in B2. The guard lets the
    // request through (plan.manage is held somewhere) and narrows the scope to B1; the service must then
    // refuse B2. This is the case most likely to break if role permissions change.
    const mixed: StaffContext = {
      userId: 'u2',
      roles: ['BRANCH_MANAGER', 'RECEPTIONIST'],
      permissions: new Set<Permission>(['plan.manage', 'member.read']),
      branchScope: { kind: 'some', branchIds: [B1, B2] },
      grants: [
        { branchId: B1, permissions: new Set<Permission>(['plan.manage', 'member.read']) },
        { branchId: B2, permissions: new Set<Permission>(['member.read']) },
      ],
    };
    const narrowed = narrowScopeToPermissions(mixed, ['plan.manage']);

    it('narrows to the branch where plan.manage is held', () => {
      expect(narrowed.branchScope).toEqual({ kind: 'some', branchIds: [B1] });
    });

    it('refuses creating or editing a plan in the other branch, and allows the first', async () => {
      const other = setup(B2);
      await expect(other.service.createPlan(narrowed, plan({ branchId: B2 }))).rejects.toBeInstanceOf(ForbiddenException);
      await expect(other.service.updatePlan(narrowed, 'p1', { isActive: false })).rejects.toBeInstanceOf(ForbiddenException);
      expect(other.tx.plan.create).not.toHaveBeenCalled();
      expect(other.tx.plan.update).not.toHaveBeenCalled();
      const own = setup(B1);
      await expect(own.service.createPlan(narrowed, plan({ branchId: B1 }))).rejects.toBe(REACHED);
      await expect(own.service.updatePlan(narrowed, 'p1', { isActive: false })).rejects.toBe(REACHED);
    });
  });

  describe('update', () => {
    it('refuses changes to an organization-wide plan by a non-owner, before the update', async () => {
      const { service, tx } = setup(null);
      await expect(service.updatePlan(manager, 'p1', { isActive: false })).rejects.toBeInstanceOf(ForbiddenException);
      expect(tx.plan.update).not.toHaveBeenCalled();
    });

    it('refuses changes to another branch\'s plan', async () => {
      const { service, tx } = setup(B2);
      await expect(service.updatePlan(manager, 'p1', { price: '1.00' })).rejects.toBeInstanceOf(ForbiddenException);
      expect(tx.plan.update).not.toHaveBeenCalled();
    });

    it('allows changes to the caller\'s own branch plan, and an owner\'s changes to any plan', async () => {
      const own = setup(B1);
      await expect(own.service.updatePlan(manager, 'p1', { price: '1.00' })).rejects.toBe(REACHED);
      const org = setup(null);
      await expect(org.service.updatePlan(owner, 'p1', { isActive: false })).rejects.toBe(REACHED);
    });
  });

  describe('branch prices', () => {
    it('are owner-only, even for a branch in the caller\'s scope', async () => {
      const { service, prisma } = setup();
      await expect(service.setBranchPrice(manager, 'p1', B1, '10.00')).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.removeBranchPrice(manager, 'p1', B1)).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('pass authorization for an owner', async () => {
      const { service } = setup();
      await expect(service.setBranchPrice(owner, 'p1', B1, '10.00')).rejects.toBe(REACHED);
      await expect(service.removeBranchPrice(owner, 'p1', B1)).rejects.toBe(REACHED);
    });
  });
});
