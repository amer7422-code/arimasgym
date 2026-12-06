import { PATH_METADATA } from '@nestjs/common/constants';
import { AttendanceController } from '../src/attendance/attendance.controller';
import { AuthController } from '../src/auth/auth.controller';
import { IS_MEMBER_ROUTE, IS_PUBLIC, REQUIRED_PERMISSIONS } from '../src/auth/decorators';
import { HealthController } from '../src/health/health.controller';
import { PERMISSIONS, ROLE_PERMISSIONS, permissionsFor } from '../src/common/permissions';
import { CashSessionsController, PaymentsController } from '../src/finance/finance.controller';
import { InvoicesController, PaymentAllocationsController } from '../src/finance/invoices.controller';
import { ImportsController } from '../src/imports/imports.controller';
import { MemberAppController } from '../src/member-app/member-app.controller';
import { LeadsController, MembersController } from '../src/members/members.controller';
import { BranchesController, StaffController } from '../src/org/org.controller';
import { AuditLogsController, ReportsController } from '../src/reports/reports.controller';
import { PlansController, SubscriptionsController } from '../src/subscriptions/subscriptions.controller';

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

function routesFor(controller: Function) {
  const prototype = controller.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(prototype)
    .filter((name) => name !== 'constructor' && typeof prototype[name] === 'function')
    .map((name) => ({ name, handler: prototype[name] as Function }))
    .filter(({ handler }) => Reflect.getMetadata(PATH_METADATA, handler) !== undefined);
}

describe('RBAC policy metadata', () => {
  it('keeps the permission catalogue and role assignments internally consistent', () => {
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

  it('requires lead conversion to carry both CRM and member-write permissions', () => {
    const permissions = Reflect.getMetadata(REQUIRED_PERMISSIONS, LeadsController.prototype.convert);
    expect(permissions).toEqual(['lead.manage', 'member.write']);
  });
});
