import { ForbiddenException } from '@nestjs/common';
import type { StaffRole } from '@prisma/client';
import type { StaffContext } from '../auth/staff-scope';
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
const REACHED = new Error('authorization passed; the write was reached');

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
    plan: {
      create: jest.fn().mockRejectedValue(REACHED),
      findUnique: jest.fn().mockResolvedValue({ id: 'p1', branchId: existingPlanBranchId, branchPrices: [] }),
      update: jest.fn().mockRejectedValue(REACHED),
    },
    branch: { findUnique: jest.fn().mockRejectedValue(REACHED) },
    planBranchPrice: { findUnique: jest.fn().mockRejectedValue(REACHED) },
  };
  const prisma = {
    branch: { count: jest.fn().mockResolvedValue(1) },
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

    it('reach the write for an owner', async () => {
      const { service } = setup();
      await expect(service.setBranchPrice(owner, 'p1', B1, '10.00')).rejects.toBe(REACHED);
      await expect(service.removeBranchPrice(owner, 'p1', B1)).rejects.toBe(REACHED);
    });
  });
});
