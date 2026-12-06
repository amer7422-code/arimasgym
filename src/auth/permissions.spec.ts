import 'reflect-metadata';
import { PATH_METADATA } from '@nestjs/common/constants';
import { AttendanceController } from '../attendance/attendance.controller';
import { AuthController } from './auth.controller';
import { IS_MEMBER_ROUTE, IS_PUBLIC, REQUIRED_PERMISSIONS } from './decorators';
import { assertBranch, branchFilter, canAccessBranch, resolveStaffContext, scopedBranchIds } from './staff-scope';
import { HealthController } from '../health/health.controller';
import { PERMISSIONS, ROLE_PERMISSIONS, permissionsFor } from '../common/permissions';
import { CashSessionsController, PaymentsController } from '../finance/finance.controller';
import { InvoicesController, PaymentAllocationsController } from '../finance/invoices.controller';
import { ImportsController } from '../imports/imports.controller';
import { MemberAppController } from '../member-app/member-app.controller';
import { LeadsController, MembersController } from '../members/members.controller';
import { BranchesController, StaffController } from '../org/org.controller';
import { AuditLogsController, ReportsController } from '../reports/reports.controller';
import { PlansController, SubscriptionsController } from '../subscriptions/subscriptions.controller';

const CONTROLLERS = [
  HealthController, AuthController, MemberAppController, BranchesController, StaffController,
  PlansController, SubscriptionsController, MembersController, LeadsController,
  CashSessionsController, PaymentsController, InvoicesController, PaymentAllocationsController,
  AttendanceController, ReportsController, AuditLogsController, ImportsController,
];

const STAFF_AUTH_ONLY = new Set([
  'AuthController.changePassword',
  'AuthController.me',
  'BranchesController.list',
  'PlansController.list',
]);

type ControllerClass = { name: string; prototype: object };
type RouteHandler = (...args: never[]) => unknown;

function routesFor(controller: ControllerClass) {
  const prototype = controller.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(prototype)
    .filter((name) => name !== 'constructor' && typeof prototype[name] === 'function')
    .map((name) => ({ name, handler: prototype[name] as RouteHandler }))
    .filter(({ handler }) => Reflect.getMetadata(PATH_METADATA, handler) !== undefined);
}

const EXPECTED_ROLE_PERMISSIONS: Record<keyof typeof ROLE_PERMISSIONS, readonly string[]> = {
  OWNER: [...PERMISSIONS],
  BRANCH_MANAGER: [
    'staff.manage', 'member.read', 'member.write', 'lead.manage', 'subscription.sell',
    'subscription.freeze', 'subscription.cancel', 'discount.apply', 'payment.collect',
    'payment.refund', 'invoice.read', 'invoice.issue', 'credit_note.issue',
    'payment.allocate', 'cash.session', 'checkin.record', 'report.view', 'import.run', 'audit.read',
  ],
  RECEPTIONIST: [
    'member.read', 'member.write', 'lead.manage', 'subscription.sell', 'subscription.freeze',
    'payment.collect', 'invoice.read', 'cash.session', 'checkin.record',
  ],
  ACCOUNTANT: [
    'member.read', 'payment.collect', 'payment.refund', 'invoice.read', 'invoice.issue',
    'credit_note.issue', 'payment.allocate', 'cash.session', 'report.view', 'audit.read',
  ],
  TRAINER: ['member.read'],
  KIOSK: ['checkin.record'],
};

describe('RBAC policy metadata', () => {
  it('keeps the permission catalogue and role assignments internally consistent', () => {
    for (const role of Object.keys(EXPECTED_ROLE_PERMISSIONS) as (keyof typeof ROLE_PERMISSIONS)[]) {
      expect([...ROLE_PERMISSIONS[role]].sort()).toEqual([...EXPECTED_ROLE_PERMISSIONS[role]].sort());
    }
    const known = new Set<string>(PERMISSIONS);
    for (const [role, permissions] of Object.entries(ROLE_PERMISSIONS)) {
      expect(new Set(permissions).size).toBe(permissions.length);
      for (const permission of permissions) expect(known.has(permission)).toBe(true);
      expect([...permissionsFor([role as keyof typeof ROLE_PERMISSIONS])]).toEqual(expect.arrayContaining(permissions));
    }
    expect([...permissionsFor(['OWNER'])].sort()).toEqual([...PERMISSIONS].sort());
    expect([...permissionsFor(['KIOSK'])]).toEqual(['checkin.record']);
    expect([...permissionsFor(['TRAINER'])]).toEqual(['member.read']);
  });

  it('classifies every registered controller route as public, member, staff-auth-only or permission-protected', () => {
    let routeCount = 0;
    const unclassified: string[] = [];
    for (const controller of CONTROLLERS) {
      for (const { name, handler } of routesFor(controller)) {
        routeCount += 1;
        const key = controller.name + '.' + name;
        const isPublic = Reflect.getMetadata(IS_PUBLIC, handler) === true
          || Reflect.getMetadata(IS_PUBLIC, controller) === true;
        const isMember = Reflect.getMetadata(IS_MEMBER_ROUTE, handler) === true
          || Reflect.getMetadata(IS_MEMBER_ROUTE, controller) === true;
        const required = Reflect.getMetadata(REQUIRED_PERMISSIONS, handler)
          ?? Reflect.getMetadata(REQUIRED_PERMISSIONS, controller);
        const staffAuthOnly = STAFF_AUTH_ONLY.has(key);
        const classifications = Number(isPublic) + Number(isMember) + Number(staffAuthOnly) + Number(Array.isArray(required) && required.length > 0);
        if (classifications !== 1) unclassified.push(key);
        if (Array.isArray(required)) {
          for (const permission of required) expect(PERMISSIONS).toContain(permission);
        }
      }
    }
    expect(routeCount).toBeGreaterThan(50);
    expect(unclassified).toEqual([]);
  });

  it('keeps branch scope separate from role permissions and unions assigned branches', () => {
    const manager = resolveStaffContext('manager-1', [
      { role: 'BRANCH_MANAGER', branchId: 'branch-a' },
      { role: 'ACCOUNTANT', branchId: 'branch-b' },
    ]);
    expect(manager.branchScope).toEqual({ kind: 'some', branchIds: ['branch-a', 'branch-b'] });
    expect(canAccessBranch(manager, 'branch-a')).toBe(true);
    expect(canAccessBranch(manager, 'branch-c')).toBe(false);
    expect(branchFilter(manager)).toEqual({ branchId: { in: ['branch-a', 'branch-b'] } });
    expect(scopedBranchIds(manager)).toEqual(['branch-a', 'branch-b']);
    expect(() => assertBranch(manager, 'branch-c')).toThrow('Branch is outside your scope');

    const owner = resolveStaffContext('owner-1', [{ role: 'OWNER', branchId: null }]);
    expect(owner.branchScope).toEqual({ kind: 'all' });
    expect(canAccessBranch(owner, 'branch-c')).toBe(true);
    expect(branchFilter(owner)).toEqual({});
    expect(scopedBranchIds(owner)).toBe('all');

    const globalAssignment = resolveStaffContext('global-1', [{ role: 'TRAINER', branchId: null }]);
    expect(globalAssignment.branchScope).toEqual({ kind: 'all' });
  });

  it('requires lead conversion to carry both CRM and member-write permissions', () => {
    const permissions = Reflect.getMetadata(REQUIRED_PERMISSIONS, LeadsController.prototype.convert);
    expect(permissions).toEqual(['lead.manage', 'member.write']);
  });
});
