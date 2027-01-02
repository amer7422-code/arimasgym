import { PERMISSION_INFO } from '../common/permission-info';
import { PERMISSION_LEVELS, PERMISSIONS, ROLE_PERMISSIONS, type Permission } from '../common/permissions';
import { NOTIFICATION_SOURCES } from './sources';
import { RECEIVE_KINDS } from './sources/types';
import { notificationKeyPattern } from './notification-kinds';

// NOTIF-HUB-01 (owner request 2026-12-17): every feature with alerts shows up in Roles > "الإشعارات والتنبيهات" by
// itself. These checks make a new alert source without its switch, or a switch without alerts, fail the build.
describe('notification sources and the Roles alert switches', () => {
  const receives = new Set<string>(RECEIVE_KINDS.map((k) => k.receive));

  it('gives every kind of alert one switch in the alerts group, and every switch in that group a kind', () => {
    for (const { receive } of RECEIVE_KINDS) {
      expect(PERMISSIONS).toContain(receive);
      expect(PERMISSION_INFO[receive as Permission].group).toBe('NOTIFICATIONS');
    }
    const grouped = PERMISSIONS.filter((p) => PERMISSION_INFO[p].group === 'NOTIFICATIONS');
    expect([...grouped].sort()).toEqual([...receives].sort());
    expect(PERMISSIONS.filter((p) => p.startsWith('notify.')).sort()).toEqual([...receives].sort());
    expect(new Set(RECEIVE_KINDS.map((k) => k.kind)).size).toBe(RECEIVE_KINDS.length);
  });

  it('feeds every switch from at least one source, and every source from a known switch', () => {
    const kinds = new Set<string>(RECEIVE_KINDS.map((k) => k.kind));
    for (const source of NOTIFICATION_SOURCES) expect(kinds.has(source.receiveKind)).toBe(true);
    for (const { kind } of RECEIVE_KINDS) expect(NOTIFICATION_SOURCES.some((s) => s.receiveKind === kind)).toBe(true);
    expect(new Set(NOTIFICATION_SOURCES.map((s) => s.id)).size).toBe(NOTIFICATION_SOURCES.length);
  });

  it('opens a real screen from every source, never through a receive switch, and keeps club-wide sources club-wide', () => {
    for (const source of NOTIFICATION_SOURCES) {
      expect(PERMISSIONS).toContain(source.screen);
      expect(receives.has(source.screen)).toBe(false);
      if (PERMISSION_LEVELS[source.screen] === 'ORG') expect(source.organizationWide).toBe(true);
    }
  });

  it('gives a system role a switch by default exactly when it can open a screen of that kind, so no bell changes by itself', () => {
    for (const role of ['BRANCH_MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'TRAINER', 'KIOSK'] as const) {
      const held = new Set<Permission>(ROLE_PERMISSIONS[role]);
      for (const { kind, receive } of RECEIVE_KINDS) {
        const screens = NOTIFICATION_SOURCES.filter((s) => s.receiveKind === kind && !s.organizationWide).map((s) => s.screen);
        expect({ role, receive, held: held.has(receive) }).toEqual({ role, receive, held: screens.some((p) => held.has(p)) });
      }
    }
  });

  it('accepts each source\'s own keys and nothing else', () => {
    const re = notificationKeyPattern();
    const uuid = '0e5b4c1a-7a8e-4a33-9a51-2d9f6b1c0a11';
    for (const key of [
      `subscriptions.expiring:${uuid}:2026-12-20`, `leads.follow_up_due:${uuid}:2026-12-17`, `members.follow_up_due:${uuid}:2026-12-17`,
      `cash.session_left_open:${uuid}`, `whatsapp.account_disconnected:${uuid}:1765980000000`, `whatsapp.messages_failed:1765980000000`,
      `attendance.late_today:${uuid}:2026-12-17`, `attendance.correction_pending:${uuid}:1765980000000`, `stock.low:${uuid}:2026-12-17`,
      `stock.transfer_incoming:${uuid}:1765980000000`,
      `people.new_applicants:${uuid}:1765980000000`, `people.documents_expiring:${uuid}:2026-12-20`,
      `people.training_overdue:${uuid}:2026-12-17`, `people.training_reported:${uuid}:1765980000000`,
      `feedback.new:${uuid}:1765980000000`, `feedback.overdue:${uuid}:2026-12-17`, `feedback.assigned:${uuid}:1765980000000`,
      `shifts.asked:${uuid}:1765980000000`, `shifts.answered:${uuid}:1765980000000`, `shifts.swap_waiting:${uuid}:1765980000000`, `shifts.permit_waiting:${uuid}:1765980000000`,
      `targets.reached:${uuid}`, `targets.behind:${uuid}`, `targets.branch_reached:${uuid}`, `targets.branch_behind:${uuid}`, `targets.not_set:${uuid}:2026-12`,
      `targets.trainer_reached:${uuid}`, `targets.trainer_behind:${uuid}`, `targets.trainers_behind:${uuid}:2026-12:3`, `targets.trainers_not_set:${uuid}:2026-12`,
      `reviews.shared:${uuid}:1765980000000`, `reviews.missing:${uuid}:2026-12`, `reviews.replied:${uuid}:1765980000000`, `points.given:${uuid}`, `points.month:${uuid}:2026-12`,
      `accounting.journal_waiting:${uuid}:1765980000000`,
      `accounting.depreciation_due:${uuid}:2026-12`, `accounting.maintenance_due:${uuid}:2026-12-17`, `accounting.budget_reached:${uuid}:2026-12:3:1`,
      `advances.approved:${uuid}:1765980000000`, `advances.rejected:${uuid}:1765980000000`, `advances.paid:${uuid}:1765980000000`,
      `advances.waiting:${uuid}:1765980000000`, `advances.to_pay:${uuid}:1765980000000`,
      `overtime.decided:${uuid}:1765980000000`, `overtime.waiting:${uuid}:1765980000000`, `allowances.waiting:${uuid}:1765980000000`,
      `inbox.waiting:${uuid}:1765980000000`, 'inbox.waiting:none:1765980000000',
      `tasks.assigned:${uuid}:1765980000000`, `tasks.due:${uuid}:2026-12-17`, `tasks.overdue:${uuid}:2026-12-17`,
    ]) expect(re.test(key)).toBe(true);
    for (const key of ['stock.low', `stock.low:${uuid}`, `members.follow_up_due:${uuid}:2026-12-17' OR 1=1`, 'whatsapp.messages_failed:abc', 'inbox.waiting:some:1765980000000']) {
      expect(re.test(key)).toBe(false);
    }
  });
});
