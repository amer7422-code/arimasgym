import { addDays, fromDbDate, localMidnightUtc, todayIn, toDbDate } from '../../common/dates';
import { openInstalments, readInstalmentSettings } from '../../subscriptions/instalment-rules';
import { DAY_PATTERN, UUID_PATTERN, type NotificationCard, type NotificationSource } from './types';

// Subscriptions that ended this many days ago or fewer, and were not renewed, are listed.
// SET-NOTIFY-05: the default; the club sets its own in notification_settings.
export const ENDED_LOOKBACK_DAYS = 3;
// Per-member alerts listed at most, per kind; the expiring list holds the rest.
export const MEMBER_ALERT_LIMIT = 200;
const SCAN_LIMIT = 2000;

// One card per member, like the owner's "subscription about to end" example: subscriptions ending within the
// expiring window, then those ended in the last days, that no later subscription replaces (MEM-ADD-003 rule).
export const subscriptionsSource: NotificationSource = {
  id: 'subscriptions',
  receiveKind: 'subscriptions',
  screen: 'subscription.expiring.manage',
  keyPattern: `subscriptions\\.(?:expiring|ended|freeze_used_up|instalment_due|instalment_overdue):${UUID_PATTERN}:${DAY_PATTERN}`,
  async collect({ prisma, now, branches, truncation, limits }) {
    if (branches.length === 0) return [];
    const settings = await prisma.subscriptionSettings.findUnique({ where: { id: 1 }, select: { expiringWindowDays: true, freezeExhaustedAlert: true } });
    const window = settings?.expiringWindowDays ?? 7;
    const ended: NotificationCard[] = [];
    const expiring: NotificationCard[] = [];
    const usedUp: NotificationCard[] = [];
    // SUB-INST-01: instalments due within the reminder days, and overdue ones, while the settings' bell switch is on.
    const instalmentSettings = await readInstalmentSettings(prisma);
    const instalmentsOn = instalmentSettings.enabled && instalmentSettings.bell;
    const dueSoon: NotificationCard[] = [];
    const overdue: NotificationCard[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      if (instalmentsOn) {
        const open = await openInstalments(prisma, { branchIds: [branch.id], dueTo: addDays(today, instalmentSettings.remindDays), today: () => today });
        if (open.truncated) truncation.value = true;
        for (const row of open.rows) {
          const kind = row.state === 'OVERDUE' ? 'subscriptions.instalment_overdue' : 'subscriptions.instalment_due';
          (kind === 'subscriptions.instalment_overdue' ? overdue : dueSoon).push({
            key: `${kind}:${row.subscriptionId}:${row.dueDate}`, kind, category: 'subscriptions',
            branchId: branch.id, branchName: branch.name, at: localMidnightUtc(row.dueDate, branch.timezone).toISOString(),
            memberId: row.memberId, memberName: row.memberName, planName: row.planName,
          });
        }
      }
      // SUB-FREEZE-01: frozen subscriptions whose freeze days ran out, while the owner's switch is on. The card is
      // dated the day the allowance ran out.
      if (settings?.freezeExhaustedAlert) {
        const frozen = await prisma.subscription.findMany({
          where: { member: { homeBranchId: branch.id }, status: 'FROZEN' },
          select: {
            id: true, memberId: true, maxFreezeDays: true, frozenDaysUsed: true, member: { select: { fullName: true } }, plan: { select: { name: true } },
            freezes: { where: { endDate: null }, select: { startDate: true }, orderBy: { createdAt: 'desc' }, take: 1 },
          },
          orderBy: { id: 'asc' },
          take: SCAN_LIMIT,
        });
        if (frozen.length === SCAN_LIMIT) truncation.value = true;
        for (const r of frozen) {
          const open = r.freezes[0];
          if (!open) continue;
          const day = addDays(fromDbDate(open.startDate), Math.max(0, r.maxFreezeDays - r.frozenDaysUsed));
          if (day > today) continue;
          usedUp.push({
            key: `subscriptions.freeze_used_up:${r.id}:${day}`, kind: 'subscriptions.freeze_used_up', category: 'subscriptions',
            branchId: branch.id, branchName: branch.name, at: localMidnightUtc(day, branch.timezone).toISOString(),
            memberId: r.memberId, memberName: r.member.fullName, planName: r.plan.name,
          });
        }
      }
      const rows = await prisma.subscription.findMany({
        where: {
          member: { homeBranchId: branch.id },
          status: { in: ['ACTIVE', 'FROZEN'] },
          endDate: { gte: toDbDate(addDays(today, -limits.endedLookbackDays)), lte: toDbDate(addDays(today, window)) },
        },
        select: { id: true, memberId: true, endDate: true, member: { select: { fullName: true } }, plan: { select: { name: true } } },
        orderBy: [{ endDate: 'asc' }, { id: 'asc' }],
        take: SCAN_LIMIT,
      });
      if (rows.length === SCAN_LIMIT) truncation.value = true;
      if (rows.length === 0) continue;
      const later = await prisma.subscription.findMany({
        where: { memberId: { in: [...new Set(rows.map((r) => r.memberId))] }, status: { not: 'CANCELLED' }, endDate: { gt: toDbDate(today) } },
        select: { id: true, memberId: true, startDate: true },
      });
      for (const r of rows) {
        if (later.some((l) => l.memberId === r.memberId && l.id !== r.id && l.startDate.getTime() > r.endDate.getTime())) continue;
        const endDate = fromDbDate(r.endDate);
        const kind = endDate < today ? 'subscriptions.ended' : 'subscriptions.expiring';
        (kind === 'subscriptions.ended' ? ended : expiring).push({
          key: `${kind}:${r.id}:${endDate}`, kind, category: 'subscriptions',
          branchId: branch.id, branchName: branch.name, at: localMidnightUtc(endDate, branch.timezone).toISOString(),
          memberId: r.memberId, memberName: r.member.fullName, planName: r.plan.name,
        });
      }
    }
    // Most recently ended first; then the soonest to end.
    ended.sort((a, b) => b.at.localeCompare(a.at));
    expiring.sort((a, b) => a.at.localeCompare(b.at));
    usedUp.sort((a, b) => a.at.localeCompare(b.at));
    // The longest overdue first; then the soonest due.
    overdue.sort((a, b) => a.at.localeCompare(b.at));
    dueSoon.sort((a, b) => a.at.localeCompare(b.at));
    if ([ended, expiring, usedUp, overdue, dueSoon].some((list) => list.length > MEMBER_ALERT_LIMIT)) truncation.value = true;
    return [
      ...overdue.slice(0, MEMBER_ALERT_LIMIT), ...dueSoon.slice(0, MEMBER_ALERT_LIMIT),
      ...usedUp.slice(0, MEMBER_ALERT_LIMIT), ...ended.slice(0, MEMBER_ALERT_LIMIT), ...expiring.slice(0, MEMBER_ALERT_LIMIT),
    ];
  },
};
