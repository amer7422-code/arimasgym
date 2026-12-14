import type { StaffRole } from '@prisma/client';

// Fixed permission codes. Roles map to permissions in code; there are no
// custom roles in this release. Branch scope is checked separately.
export const PERMISSIONS = [
  'branch.manage',
  'staff.manage',
  'member.read',
  'member.finance.read',
  'member.write',
  'lead.manage',
  'plan.manage',
  'membership.policy.manage',
  'subscription.sell',
  'subscription.freeze',
  'subscription.cancel',
  'discount.apply',
  'payment.collect',
  'payment.refund',
  'invoice.read',
  'invoice.issue',
  'credit_note.issue',
  'payment.allocate',
  'cash.session',
  'checkin.record',
  'report.view',
  'import.run',
  'audit.read',
  // Store catalog (APP-007): one permission per action.
  'product.read',
  'product.create',
  'product.update',
  'product.delete',
  'category.manage',
  'unit.manage',
  // Store inventory (APP-007 phase 2).
  'stock.read',
  'stock.adjust',
  // Point of sale and orders (APP-007 phase 3).
  'pos.sell',
  'pos.discount',
  'pos.cancel',
  'order.read',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  OWNER: PERMISSIONS,
  BRANCH_MANAGER: [
    'staff.manage',
    'member.read',
    'member.finance.read',
    'member.write',
    'lead.manage',
    'subscription.sell',
    'subscription.freeze',
    'subscription.cancel',
    'discount.apply',
    'payment.collect',
    'payment.refund',
    'invoice.read',
    'invoice.issue',
    'credit_note.issue',
    'payment.allocate',
    'cash.session',
    'checkin.record',
    'report.view',
    'import.run',
    'audit.read',
    'product.read',
    'product.create',
    'product.update',
    'product.delete',
    'category.manage',
    'stock.read',
    'stock.adjust',
    'pos.sell',
    'pos.discount',
    'pos.cancel',
    'order.read',
  ],
  RECEPTIONIST: [
    'member.read',
    'member.write',
    'lead.manage',
    'subscription.sell',
    'subscription.freeze',
    'payment.collect',
    'member.finance.read',
    'invoice.read',
    'cash.session',
    'checkin.record',
    'product.read',
    'stock.read',
    'pos.sell',
    'order.read',
  ],
  ACCOUNTANT: ['member.read', 'member.finance.read', 'payment.collect', 'payment.refund', 'invoice.read', 'invoice.issue', 'credit_note.issue', 'payment.allocate', 'cash.session', 'report.view', 'audit.read', 'product.read', 'stock.read', 'order.read'],
  TRAINER: ['member.read'],
  KIOSK: ['checkin.record'],
};

// Roles only an OWNER may grant. A branch manager may grant the others,
// and only for branches in their own scope.
export const OWNER_ONLY_ROLES: readonly StaffRole[] = ['OWNER', 'BRANCH_MANAGER', 'ACCOUNTANT'];

export function permissionsFor(roles: readonly StaffRole[]): Set<Permission> {
  const set = new Set<Permission>();
  for (const role of roles) for (const permission of ROLE_PERMISSIONS[role]) set.add(permission);
  return set;
}
