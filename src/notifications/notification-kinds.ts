import { scopeForPermissions, type BranchScope, type StaffContext } from '../auth/staff-scope';
import type { Permission } from '../common/permissions';

// NOTIF-RBAC-01. Each alert kind needs two permissions in a branch: the screen permission (the alert opens that
// screen and shows what it shows) and the receive permission from the Roles group "الإشعارات والتنبيهات". An
// employee's own exception, set from the staff edit page, replaces the receive permission for that employee in every
// branch, on or off. It never replaces the screen permission, so an exception cannot show what the screen hides.
export const NOTIFICATION_KINDS = [
  { kind: 'subscriptions', screen: 'subscription.expiring.manage', receive: 'notify.subscriptions' },
  { kind: 'leads', screen: 'lead.manage', receive: 'notify.leads' },
  { kind: 'cash', screen: 'cash.session', receive: 'notify.cash' },
  { kind: 'whatsapp', screen: 'whatsapp.account.manage', receive: 'notify.whatsapp' },
  { kind: 'attendance', screen: 'hr.attendance.read', receive: 'notify.attendance' },
  { kind: 'leaves', screen: 'hr.leaves.read', receive: 'notify.leaves' },
] as const satisfies readonly { kind: string; screen: Permission; receive: Permission }[];

export type ReceiveKind = (typeof NOTIFICATION_KINDS)[number]['kind'];
export const RECEIVE_KIND_KEYS: readonly ReceiveKind[] = NOTIFICATION_KINDS.map((k) => k.kind);

export function isReceiveKind(value: string): value is ReceiveKind {
  return (RECEIVE_KIND_KEYS as readonly string[]).includes(value);
}

// The screen permissions. A staff member holding none of them can never receive an alert and has no bell.
export const NOTIFICATION_SCREEN_PERMISSIONS: readonly Permission[] = NOTIFICATION_KINDS.map((k) => k.screen);

export type NotificationOverrides = ReadonlyMap<ReceiveKind, boolean>;

const NONE: BranchScope = { kind: 'some', branchIds: [] };

function isEmpty(scope: BranchScope): boolean {
  return scope.kind === 'some' && scope.branchIds.length === 0;
}

// Where the staff member receives each kind of alert. The WhatsApp alert is organization-wide, so it needs both
// permissions at organization level (scope 'all'); anything narrower receives nothing.
export function receivingScopes(staff: StaffContext, overrides: NotificationOverrides): Map<ReceiveKind, BranchScope> {
  const scopes = new Map<ReceiveKind, BranchScope>();
  for (const { kind, screen, receive } of NOTIFICATION_KINDS) {
    const override = overrides.get(kind);
    let scope: BranchScope;
    if (override === false) scope = NONE;
    else if (override === true) scope = scopeForPermissions(staff, [screen]);
    else scope = scopeForPermissions(staff, [screen, receive]);
    if (kind === 'whatsapp' && scope.kind !== 'all') scope = NONE;
    scopes.set(kind, scope);
  }
  return scopes;
}

export function receivingKinds(scopes: ReadonlyMap<ReceiveKind, BranchScope>): ReceiveKind[] {
  return RECEIVE_KIND_KEYS.filter((kind) => {
    const scope = scopes.get(kind);
    return scope !== undefined && !isEmpty(scope);
  });
}

// One row of the staff edit page: what the role gives, whether the screen is open to them at all, and the result.
export interface NotificationPreferenceState {
  kind: ReceiveKind;
  mode: 'ROLE' | 'ON' | 'OFF';
  hasScreen: boolean;
  fromRole: boolean;
  receives: boolean;
}

export function preferenceStates(staff: StaffContext, overrides: NotificationOverrides): NotificationPreferenceState[] {
  const fromRole = receivingScopes(staff, new Map());
  const effective = receivingScopes(staff, overrides);
  return NOTIFICATION_KINDS.map(({ kind, screen }) => {
    const override = overrides.get(kind);
    const screenScope = scopeForPermissions(staff, [screen]);
    const hasScreen = kind === 'whatsapp' ? screenScope.kind === 'all' : !isEmpty(screenScope);
    return {
      kind,
      mode: override === undefined ? 'ROLE' : override ? 'ON' : 'OFF',
      hasScreen,
      fromRole: !isEmpty(fromRole.get(kind) ?? NONE),
      receives: !isEmpty(effective.get(kind) ?? NONE),
    };
  });
}
