import { scopeForPermissions, type BranchScope, type StaffContext } from '../auth/staff-scope';
import { PERMISSION_INFO } from '../common/permission-info';
import type { Permission } from '../common/permissions';
import { NOTIFICATION_SOURCES } from './sources';
import { RECEIVE_KINDS, type NotificationSource, type ReceiveKind } from './sources/types';

// NOTIF-RBAC-01 and NOTIF-HUB-01. Each alert source needs two permissions in a branch: the screen permission (its
// cards open that screen and show what it shows) and the receive permission of its kind, from the Roles group
// "الإشعارات والتنبيهات". An employee's own exception, set from the staff edit page, replaces the receive permission
// for that employee in every branch, on or off. It never replaces the screen permission, so an exception cannot show
// what the screen hides.
export { RECEIVE_KINDS, type ReceiveKind };
export const NOTIFICATION_KINDS = RECEIVE_KINDS;
export const RECEIVE_KIND_KEYS: readonly ReceiveKind[] = RECEIVE_KINDS.map((k) => k.kind);

export function isReceiveKind(value: string): value is ReceiveKind {
  return (RECEIVE_KIND_KEYS as readonly string[]).includes(value);
}

// The screen permissions. A staff member holding none of them can never receive an alert.
export const NOTIFICATION_SCREEN_PERMISSIONS: readonly Permission[] = [...new Set(NOTIFICATION_SOURCES.map((s) => s.screen))];

export type NotificationOverrides = ReadonlyMap<ReceiveKind, boolean>;

const NONE: BranchScope = { kind: 'some', branchIds: [] };

export function isEmptyScope(scope: BranchScope): boolean {
  return scope.kind === 'some' && scope.branchIds.length === 0;
}

function receiveOf(kind: ReceiveKind): Permission {
  return RECEIVE_KINDS.find((k) => k.kind === kind)!.receive;
}

// Where the staff member receives one source's alerts. An organization-wide source needs both permissions at
// organization level (scope 'all'); anything narrower receives nothing.
export function sourceScope(staff: StaffContext, source: NotificationSource, overrides: NotificationOverrides): BranchScope {
  const override = overrides.get(source.receiveKind);
  let scope: BranchScope;
  if (override === false) scope = NONE;
  else if (override === true) scope = scopeForPermissions(staff, [source.screen]);
  else scope = scopeForPermissions(staff, [source.screen, receiveOf(source.receiveKind)]);
  if (source.organizationWide && scope.kind !== 'all') scope = NONE;
  return scope;
}

export function receivingScopes(staff: StaffContext, overrides: NotificationOverrides, sources: readonly NotificationSource[] = NOTIFICATION_SOURCES): Map<string, BranchScope> {
  return new Map(sources.map((source) => [source.id, sourceScope(staff, source, overrides)]));
}

// The kinds the reader receives somewhere. Empty means the bell has nothing to show.
export function receivingKinds(scopes: ReadonlyMap<string, BranchScope>, sources: readonly NotificationSource[] = NOTIFICATION_SOURCES): ReceiveKind[] {
  return RECEIVE_KIND_KEYS.filter((kind) => sources.some((s) => s.receiveKind === kind && !isEmptyScope(scopes.get(s.id) ?? NONE)));
}

// One row of the staff edit page: what the role gives, whether any screen of that kind is open to them, and the result.
export interface NotificationPreferenceState {
  kind: ReceiveKind;
  // The switch's Arabic name in Roles, so the staff page names a kind it was not built with.
  label: string;
  mode: 'ROLE' | 'ON' | 'OFF';
  hasScreen: boolean;
  fromRole: boolean;
  // SET-NOTIFY-05: the club turned this kind off for everyone, so nobody receives it whatever the role or exception.
  clubOff: boolean;
  receives: boolean;
}

export function preferenceStates(staff: StaffContext, overrides: NotificationOverrides, sources: readonly NotificationSource[] = NOTIFICATION_SOURCES, clubOff: ReadonlySet<string> = new Set()): NotificationPreferenceState[] {
  const fromRole = receivingKinds(receivingScopes(staff, new Map(), sources), sources);
  const effective = receivingKinds(receivingScopes(staff, overrides, sources), sources);
  return RECEIVE_KINDS.map(({ kind, receive }) => {
    const override = overrides.get(kind);
    const hasScreen = sources.some((s) => s.receiveKind === kind && !isEmptyScope(sourceScope(staff, s, new Map([[kind, true]]))));
    return {
      kind,
      label: PERMISSION_INFO[receive].label,
      mode: override === undefined ? 'ROLE' : override ? 'ON' : 'OFF',
      hasScreen,
      fromRole: fromRole.includes(kind),
      clubOff: clubOff.has(kind),
      receives: !clubOff.has(kind) && effective.includes(kind),
    };
  });
}

// The read endpoint accepts only keys some source can make.
export function notificationKeyPattern(sources: readonly NotificationSource[] = NOTIFICATION_SOURCES): RegExp {
  return new RegExp(`^(?:${sources.map((s) => s.keyPattern).join('|')})$`);
}
