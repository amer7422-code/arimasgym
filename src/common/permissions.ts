import type { StaffRole } from '@prisma/client';

// Permission codes (SEC-RBAC-01). ROLE_PERMISSIONS below are the code defaults for the six system roles.
// The owner can switch a permission on or off per role, and per branch for BRANCH permissions
// (role_permission_settings); with no settings rows, access is exactly these defaults.
// Every code is mirrored in the permission_catalog table, which the server checks at start-up.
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
  // MEM-ADD-001. OWNER only by default.
  'discount.unlimited',
  'member.identity.override',
  'member.identity.read',
  'member.contact.read',
  'subscription.settings.manage',
  // MEM-ADD-002. Follow-ups go to managers and reception by default; health data stays with the owner
  // until the owner grants it to a role.
  'member.followup.manage',
  'member.health.read',
  'member.health.write',
  // SUB-POINTS-01: swap a member's points for free days, and add or take away points by hand. Owner only by default.
  'member.points.redeem',
  'member.points.adjust',
  // MEM-ADD-003: subscription actions. Backdated freezes stay with the owner by default.
  'subscription.edit',
  'subscription.seller.update',
  'subscription.activation',
  'subscription.freeze.backdate',
  // SUB-FREEZE-01: freeze past the count, last-days and minimum rules with a written reason. Owner only by default.
  'subscription.freeze.override',
  // SUB-TRANSFER-01: move a subscription to another member, and do it past the transfer rules with a written reason.
  // Owner only by default.
  'subscription.transfer',
  'subscription.transfer.override',
  // SUB-TRANSFER-02: approve transfers when the subscription settings require approval (first step, final step).
  'subscription.transfer.approve_first',
  'subscription.transfer.approve',
  // SUB-CHANGE-01: upgrade or downgrade a subscription to another package, and do it past the change rules with a
  // written reason. Owner only by default.
  'subscription.change',
  'subscription.change.override',
  // SUB-CANCEL-01: cancel past the time-window and after-visit rules of the subscription settings, with a reason.
  'subscription.cancel.override',
  // SUB-CANCEL-02: approve cancellations when the subscription settings require approval (first step, final step).
  'subscription.cancel.approve_first',
  'subscription.cancel.approve',
  'subscription.start.override',
  'lead.invite.override',
  // LEADS-02: give a lead to another staff member.
  'lead.assign',
  // SUB-INST-01: sell a package on instalments, and change the dates and amounts of the unpaid instalments.
  'subscription.instalment.sell',
  'subscription.instalment.reschedule',
  'subscription.instalment.override',
  'subscription.expiring.manage',
  'payment.collect',
  'payment.refund',
  'invoice.read',
  'invoice.issue',
  'credit_note.issue',
  'payment.allocate',
  'cash.session',
  'checkin.record',
  'checkin.history.read',
  // Organization-level permission: allows reading the existing attendance history across all branches.
  'checkin.history.all_branches',
  'attendance.analytics.read',
  'attendance.analytics.all_branches',
  'attendance.report.export',
  'report.view',
  // FIN-REPORT-01: subscription sales visibility is independent from general report access.
  'report.sales.own',
  'report.sales.all',
  'report.reasons.view',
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
  // Roles and permissions (SEC-RBAC-01). Organization-level; OWNER only by default.
  'role.manage',
  'staff.assign.manager',
  'staff.assign.accountant',
  // Editing only the authenticated account's name, phone (the login) and email through PATCH /staff/me. OWNER only by default.
  'staff.self.update',
  // HR-RBAC-01 (owner approval 2026-12-17): staff.manage split by action. staff.read lists staff on its own; the
  // other four are switches on top of staff.manage, which keeps assignments and the right to give a base role.
  // Defaults follow staff.manage (OWNER, BRANCH_MANAGER), so nobody gains or loses access until the owner changes a switch.
  'staff.read',
  'staff.create',
  'staff.update',
  'staff.password.reset',
  'staff.status',
  // WhatsApp (WA-001). Organization-level; OWNER only by default. Phase 1 sends no message.
  'whatsapp.template.manage',
  'whatsapp.settings.manage',
  'whatsapp.account.manage',
  'whatsapp.consent.manage',
  'whatsapp.message.manage',
  // Settings screen (owner decision 2026-12-16). settings.view opens it (frontend only); branding.manage guards
  // PUT /settings/branding, which changes the club name, logo, colours and the colour style everyone sees.
  'settings.view',
  'branding.manage',
  // HR-02D. Employee and placement access is constrained to the assigned branch scope.
  'hr.employee.read',
  'hr.employee.manage',
  'hr.employment.manage',
  // HR-STAFF-02. Teams inside one branch; defaults follow staff.manage (OWNER, BRANCH_MANAGER).
  'hr.teams.read',
  'hr.teams.manage',
  // HR-SHIFTS-03. Staff shifts and attendance; defaults OWNER and BRANCH_MANAGER. hr.attendance.scan records a
  // staff member's attendance from their code, so reception and the kiosk hold it too (owner's choice).
  'hr.shifts.read',
  'hr.shifts.manage',
  'hr.attendance.read',
  'hr.attendance.record',
  'hr.attendance.correct',
  'hr.attendance.scan',
  // HR-LEAVES-04. Staff leave. hr.leaves.read and hr.leaves.approve are branch level (OWNER, BRANCH_MANAGER);
  // hr.leaves.manage sets the organization's leave types and each employee's yearly days, so it is the owner's.
  // Every staff member asks for their own leave without a permission; nobody decides their own.
  'hr.leaves.read',
  'hr.leaves.approve',
  'hr.leaves.manage',
  // HR-PAYROLL-05 (owner approval 2026-12-17). Monthly payroll: money and personal data, so no defaults outside the
  // owner. Calculate, review and disburse are branch level; approve (freezes the month and posts it to the ledger)
  // and manage (the payroll settings) are the organization's. Nobody reviews their own calculation or approves a
  // month they calculated, nobody approves or pays their own payslip.
  'hr.payroll.read',
  'hr.payroll.calculate',
  'hr.payroll.review',
  'hr.payroll.disburse',
  'hr.payroll.approve',
  'hr.payroll.manage',
  // HR-SCREENS-06: the switches that show or hide each employee-file tab, staff report and the trainer workspace.
  // Organization level, owner only by default.
  'hr.screens.manage',
  // HR-02C. Organization-wide sensitive contract records; no non-owner defaults.
  'hr.contracts.read',
  'hr.contracts.create',
  'hr.contracts.update',
  'hr.contracts.submit',
  'hr.contracts.approve',
  'hr.contracts.terminate',
  'hr.compensation.read',
  'hr.compensation.manage',
  // NOTIF-RBAC-01 (owner request 2026-12-17): which alerts reach the bell. Receiving only; each alert also needs the
  // permission of the screen it opens, and none grants using a feature or approving a request. Defaults follow
  // that screen permission so nobody's bell changes until the owner turns a switch.
  'notify.subscriptions',
  'notify.leads',
  'notify.cash',
  'notify.whatsapp',
  // HR-SHIFTS-03: late or absent staff today, and attendance corrections waiting; defaults follow hr.attendance.read.
  'notify.attendance',
  // NOTIF-HUB-01 (owner request 2026-12-17): every feature with alerts gets its receive switch.
  'notify.followups',
  'notify.stock',
  // HR-LEAVES-04: leave requests waiting for a decision; defaults follow hr.leaves.approve.
  'notify.leaves',
  // HR-PAYROLL-05: months waiting for review, approval or payment; no defaults outside the owner.
  'notify.payroll',
  // HR-SCREENS-06: contract versions waiting for approval; organization level like contracts, owner only by default.
  'notify.contracts',
  // SRV-03: service bookings that need the desk (app bookings to confirm, today's bookings not marked); defaults
  // follow service.booking.read.
  'notify.bookings',
  // SRV-01 (owner approval 2026-12-17): services and services included in packages. service.manage follows plan.manage:
  // organization-wide services are the owner's, a branch manager manages their own branch's services (PKG-02 D7).
  // Reception and managers record a use of an included service; managers reverse one (D9). The on/off switch and
  // the service form layout are the owner's.
  'service.read',
  'service.manage',
  'service.redeem',
  'service.reverse',
  'service.settings.manage',
  // SRV-02 (owner decision 6, 2026-12-17): bookings. Owner and branch manager do everything; reception sees,
  // makes, confirms and cancels bookings and completes them; a specialist sees and completes only their own
  // (service.booking.own). Cancelling a paid booking (credit note, refund) is the manager's (decision 3).
  'service.booking.read',
  'service.booking.own',
  'service.booking.manage',
  'service.booking.complete',
  'service.booking.refund',
  // SRV-03 (owner decision 4): sell a paid service on its own, such as extra freeze days. Reception and managers.
  'service.sell',
  // EXP-01 (owner approval 2026-12-25): expenses. The manager and the accountant see and record them; approving one
  // above the branch's limit, returning an approved one, and the settings stay with the owner by default.
  'expense.read',
  'expense.record',
  'expense.approve',
  'expense.reverse',
  'expense.settings.manage',
  // INV-01 (owner approval 2026-12-25): what stock cost and earned, goods sent between branches, purchases and the
  // supplier list. Paying a supplier is an expense, so it asks for expense.record.
  'stock.cost.read',
  'stock.transfer',
  'purchase.read',
  'purchase.record',
  'purchase.cancel',
  'supplier.manage',
  // EXP-01: expenses waiting for approval; defaults follow expense.approve.
  'notify.expenses',
  // HR-PEOPLE-09: hiring, staff documents, warnings, training and announcements. Documents are the owner's until
  // granted, like employee files; the rest defaults to OWNER and BRANCH_MANAGER.
  'hr.hiring.read',
  'hr.hiring.manage',
  'hr.documents.read',
  'hr.documents.manage',
  'hr.warnings.read',
  'hr.warnings.manage',
  'hr.training.read',
  'hr.training.manage',
  'hr.announcements.manage',
  'notify.people',
  // FIT-PLANS-01 (owner asked for the section on 2026-12-25): one library of exercises, meals and ready templates for
  // the club, and the members' workout and meal plans. Owner and branch manager do everything; a trainer writes plans
  // for their own members only (fitness.plan.own).
  'fitness.library.manage',
  'fitness.plan.read',
  'fitness.plan.manage',
  'fitness.plan.own',
  // CARE-01 (owner asked for the section on 2026-12-25): complaints and suggestions. Everybody who meets members records
  // one and follows what they recorded or were given; the branch's list and its answers belong to the manager. Nobody
  // sees a case that is about themselves, whatever they hold.
  'feedback.create',
  'feedback.read',
  'feedback.manage',
  'notify.feedback',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

// SEC-RBAC-01 §5.1. BRANCH: every route acts inside the branch scope the guard narrows to.
// ORG: the route acts organization-wide; held only through an all-branch assignment, from the
// organization setting or the code default, never from a branch override. MIXED: the request names
// either a branch or the whole organization; the service checks organization-level holding for the latter.
// A new code without a level does not compile.
export type PermissionLevel = 'BRANCH' | 'ORG' | 'MIXED';
export const PERMISSION_LEVELS: Record<Permission, PermissionLevel> = {
  'branch.manage': 'ORG',
  'staff.manage': 'BRANCH',
  'member.read': 'BRANCH',
  'member.finance.read': 'BRANCH',
  'member.write': 'BRANCH',
  'lead.manage': 'BRANCH',
  'plan.manage': 'MIXED',
  'membership.policy.manage': 'MIXED',
  'subscription.sell': 'BRANCH',
  'subscription.freeze': 'BRANCH',
  'subscription.cancel': 'BRANCH',
  'discount.apply': 'BRANCH',
  'discount.unlimited': 'BRANCH',
  'member.identity.override': 'BRANCH',
  'member.identity.read': 'BRANCH',
  'member.contact.read': 'BRANCH',
  'subscription.settings.manage': 'ORG',
  'member.followup.manage': 'BRANCH',
  'member.health.read': 'BRANCH',
  'member.health.write': 'BRANCH',
  'member.points.redeem': 'BRANCH',
  'member.points.adjust': 'BRANCH',
  'subscription.edit': 'BRANCH',
  'subscription.seller.update': 'BRANCH',
  'subscription.activation': 'BRANCH',
  'subscription.freeze.backdate': 'BRANCH',
  'subscription.freeze.override': 'BRANCH',
  'subscription.transfer': 'BRANCH',
  'subscription.transfer.override': 'BRANCH',
  'subscription.transfer.approve_first': 'BRANCH',
  'subscription.transfer.approve': 'BRANCH',
  'subscription.change': 'BRANCH',
  'subscription.change.override': 'BRANCH',
  'subscription.cancel.override': 'BRANCH',
  'subscription.cancel.approve_first': 'BRANCH',
  'subscription.cancel.approve': 'BRANCH',
  'subscription.start.override': 'BRANCH',
  'lead.invite.override': 'BRANCH',
  'lead.assign': 'BRANCH',
  'subscription.instalment.sell': 'BRANCH',
  'subscription.instalment.reschedule': 'BRANCH',
  'subscription.instalment.override': 'BRANCH',
  'subscription.expiring.manage': 'BRANCH',
  'payment.collect': 'BRANCH',
  'payment.refund': 'BRANCH',
  'invoice.read': 'BRANCH',
  'invoice.issue': 'BRANCH',
  'credit_note.issue': 'BRANCH',
  'payment.allocate': 'BRANCH',
  'cash.session': 'BRANCH',
  'checkin.record': 'BRANCH',
  'checkin.history.read': 'BRANCH',
  'checkin.history.all_branches': 'ORG',
  'attendance.analytics.read': 'BRANCH',
  'attendance.analytics.all_branches': 'ORG',
  'attendance.report.export': 'BRANCH',
  'report.view': 'BRANCH',
  'report.sales.own': 'BRANCH',
  'report.sales.all': 'BRANCH',
  'report.reasons.view': 'BRANCH',
  'import.run': 'BRANCH',
  'audit.read': 'BRANCH',
  'product.read': 'BRANCH',
  'product.create': 'BRANCH',
  'product.update': 'BRANCH',
  'product.delete': 'BRANCH',
  'category.manage': 'BRANCH',
  'unit.manage': 'ORG',
  'stock.read': 'BRANCH',
  'stock.adjust': 'BRANCH',
  'pos.sell': 'BRANCH',
  'pos.discount': 'BRANCH',
  'pos.cancel': 'BRANCH',
  'order.read': 'BRANCH',
  'role.manage': 'ORG',
  'staff.assign.manager': 'ORG',
  'staff.assign.accountant': 'ORG',
  'staff.self.update': 'BRANCH',
  'staff.read': 'BRANCH',
  'staff.create': 'BRANCH',
  'staff.update': 'BRANCH',
  'staff.password.reset': 'BRANCH',
  'staff.status': 'BRANCH',
  'whatsapp.template.manage': 'ORG',
  'whatsapp.settings.manage': 'ORG',
  'whatsapp.account.manage': 'ORG',
  'whatsapp.consent.manage': 'ORG',
  'whatsapp.message.manage': 'ORG',
  'settings.view': 'BRANCH',
  'branding.manage': 'ORG',
  'hr.employee.read': 'BRANCH',
  'hr.employee.manage': 'BRANCH',
  'hr.employment.manage': 'BRANCH',
  'hr.teams.read': 'BRANCH',
  'hr.teams.manage': 'BRANCH',
  'hr.shifts.read': 'BRANCH',
  'hr.shifts.manage': 'BRANCH',
  'hr.attendance.read': 'BRANCH',
  'hr.attendance.record': 'BRANCH',
  'hr.attendance.correct': 'BRANCH',
  'hr.attendance.scan': 'BRANCH',
  'hr.leaves.read': 'BRANCH',
  'hr.leaves.approve': 'BRANCH',
  'hr.leaves.manage': 'ORG',
  'hr.payroll.read': 'BRANCH',
  'hr.payroll.calculate': 'BRANCH',
  'hr.payroll.review': 'BRANCH',
  'hr.payroll.disburse': 'BRANCH',
  'hr.payroll.approve': 'ORG',
  'hr.payroll.manage': 'ORG',
  'hr.screens.manage': 'ORG',
  'hr.contracts.read': 'ORG',
  'hr.contracts.create': 'ORG',
  'hr.contracts.update': 'ORG',
  'hr.contracts.submit': 'ORG',
  'hr.contracts.approve': 'ORG',
  'hr.contracts.terminate': 'ORG',
  'hr.compensation.read': 'ORG',
  'hr.compensation.manage': 'ORG',
  'notify.subscriptions': 'BRANCH',
  'notify.leads': 'BRANCH',
  'notify.cash': 'BRANCH',
  'notify.whatsapp': 'ORG',
  'notify.attendance': 'BRANCH',
  'notify.followups': 'BRANCH',
  'notify.stock': 'BRANCH',
  'notify.leaves': 'BRANCH',
  'notify.payroll': 'BRANCH',
  'notify.contracts': 'ORG',
  'notify.bookings': 'BRANCH',
  'service.read': 'BRANCH',
  'service.manage': 'MIXED',
  'service.redeem': 'BRANCH',
  'service.reverse': 'BRANCH',
  'service.settings.manage': 'ORG',
  'service.booking.read': 'BRANCH',
  'service.booking.own': 'BRANCH',
  'service.booking.manage': 'BRANCH',
  'service.booking.complete': 'BRANCH',
  'service.booking.refund': 'BRANCH',
  'service.sell': 'BRANCH',
  'expense.read': 'BRANCH',
  'expense.record': 'BRANCH',
  'expense.approve': 'BRANCH',
  'expense.reverse': 'BRANCH',
  'expense.settings.manage': 'ORG',
  'stock.cost.read': 'BRANCH',
  'stock.transfer': 'BRANCH',
  'purchase.read': 'BRANCH',
  'purchase.record': 'BRANCH',
  'purchase.cancel': 'BRANCH',
  'supplier.manage': 'BRANCH',
  'notify.expenses': 'BRANCH',
  'hr.hiring.read': 'BRANCH',
  'hr.hiring.manage': 'BRANCH',
  'hr.documents.read': 'BRANCH',
  'hr.documents.manage': 'BRANCH',
  'hr.warnings.read': 'BRANCH',
  'hr.warnings.manage': 'BRANCH',
  'hr.training.read': 'BRANCH',
  'hr.training.manage': 'BRANCH',
  'hr.announcements.manage': 'BRANCH',
  'notify.people': 'BRANCH',
  'fitness.library.manage': 'BRANCH',
  'fitness.plan.read': 'BRANCH',
  'fitness.plan.manage': 'BRANCH',
  'fitness.plan.own': 'BRANCH',
  'feedback.create': 'BRANCH',
  'feedback.read': 'BRANCH',
  'feedback.manage': 'BRANCH',
  'notify.feedback': 'BRANCH',
};

// K1: the kiosk is a device open to the public. It can hold only these permissions, whatever the
// settings say; the database rejects any other kiosk row. Adding one needs the owner's approval
// (hr.attendance.scan: owner's yes on 2026-12-17, the kiosk scans a staff code to record attendance only).
export const KIOSK_ALLOWED: readonly Permission[] = ['checkin.record', 'hr.attendance.scan'];

// R5: a custom role is built on one of these. Never OWNER (S1, P1) and never KIOSK (K1).
export const CUSTOM_ROLE_BASES: readonly StaffRole[] = ['BRANCH_MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'TRAINER'];

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}

export const ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  OWNER: PERMISSIONS,
  BRANCH_MANAGER: [
    'staff.manage',
    'staff.read',
    'staff.create',
    'staff.update',
    'staff.password.reset',
    'staff.status',
    'hr.teams.read',
    'hr.teams.manage',
    'hr.shifts.read',
    'hr.shifts.manage',
    'hr.attendance.read',
    'hr.attendance.record',
    'hr.attendance.correct',
    'hr.attendance.scan',
    'hr.leaves.read',
    'hr.leaves.approve',
    'hr.hiring.read',
    'hr.hiring.manage',
    'hr.warnings.read',
    'hr.warnings.manage',
    'hr.training.read',
    'hr.training.manage',
    'hr.announcements.manage',
    'fitness.library.manage',
    'fitness.plan.read',
    'fitness.plan.manage',
    'feedback.create',
    'feedback.read',
    'feedback.manage',
    'notify.feedback',
    'lead.assign',
    'member.read',
    'member.contact.read',
    'member.finance.read',
    'member.write',
    'lead.manage',
    'member.followup.manage',
    'subscription.sell',
    'subscription.freeze',
    'subscription.cancel',
    'subscription.edit',
    'subscription.seller.update',
    'subscription.activation',
    'subscription.expiring.manage',
    'discount.apply',
    'payment.collect',
    'payment.refund',
    'invoice.read',
    'invoice.issue',
    'credit_note.issue',
    'payment.allocate',
    'cash.session',
    'checkin.record',
    'checkin.history.read',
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
    'settings.view',
    'notify.subscriptions',
    'notify.leads',
    'notify.cash',
    'notify.attendance',
    'notify.followups',
    'notify.stock',
    'notify.leaves',
    'notify.people',
    'notify.bookings',
    'service.read',
    'service.manage',
    'service.redeem',
    'service.reverse',
    'service.booking.read',
    'service.booking.manage',
    'service.booking.complete',
    'service.booking.refund',
    'service.sell',
    'expense.read',
    'expense.record',
    'stock.cost.read',
    'stock.transfer',
    'purchase.read',
    'purchase.record',
    'purchase.cancel',
    'supplier.manage',
  ],
  RECEPTIONIST: [
    'member.read',
    'member.contact.read',
    'member.write',
    'lead.manage',
    'member.followup.manage',
    'subscription.expiring.manage',
    'subscription.sell',
    'subscription.freeze',
    'payment.collect',
    'member.finance.read',
    'invoice.read',
    'cash.session',
    'checkin.record',
    'checkin.history.read',
    'hr.attendance.scan',
    'product.read',
    'stock.read',
    'pos.sell',
    'order.read',
    'notify.subscriptions',
    'notify.leads',
    'notify.cash',
    'notify.followups',
    'notify.stock',
    'notify.bookings',
    'service.read',
    'service.redeem',
    'service.booking.read',
    'service.booking.manage',
    'service.booking.complete',
    'service.sell',
    'feedback.create',
    'notify.feedback',
  ],
  ACCOUNTANT: ['member.read', 'member.finance.read', 'payment.collect', 'payment.refund', 'invoice.read', 'invoice.issue', 'credit_note.issue', 'payment.allocate', 'cash.session', 'report.view', 'audit.read', 'product.read', 'stock.read', 'order.read', 'notify.cash', 'notify.stock', 'expense.read', 'expense.record', 'stock.cost.read', 'purchase.read', 'purchase.record', 'supplier.manage'],
  TRAINER: ['member.read', 'service.booking.own', 'fitness.plan.own', 'feedback.create', 'notify.feedback'],
  KIOSK: ['checkin.record', 'hr.attendance.scan'],
};

// The permission an assigner needs to give each base role (SEC-RBAC-01 §6.3). OWNER is never grantable
// through a permission: only an owner assigns it (P1).
export const ASSIGN_PERMISSION: Record<Exclude<StaffRole, 'OWNER'>, Permission> = {
  BRANCH_MANAGER: 'staff.assign.manager',
  ACCOUNTANT: 'staff.assign.accountant',
  RECEPTIONIST: 'staff.manage',
  TRAINER: 'staff.manage',
  KIOSK: 'staff.manage',
};

// Code defaults only, without settings. Kept for tests and for the empty-settings case.
export function permissionsFor(roles: readonly StaffRole[]): Set<Permission> {
  const set = new Set<Permission>();
  for (const role of roles) for (const permission of ROLE_PERMISSIONS[role]) set.add(permission);
  return set;
}
