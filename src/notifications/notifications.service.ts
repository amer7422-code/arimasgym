import { BadRequestException, Injectable } from '@nestjs/common';
import type { StaffContext } from '../auth/staff-scope';
import { addDays, fromDbDate, localMidnightUtc, todayIn, toDbDate } from '../common/dates';
import { PrismaService } from '../prisma/prisma.service';
import type { NotificationItem, NotificationsResponse } from './notifications.dto';
import { NOTIFICATION_SCREEN_PERMISSIONS, isReceiveKind, receivingKinds, receivingScopes, type ReceiveKind, type NotificationOverrides } from './notification-kinds';

// Notification centre (owner choice and example screens, 2026-12-17). Every alert is computed from live data
// each time the bell loads, for the branches where the reader holds the permission of the screen the alert
// opens and receives that kind of alert (NOTIF-RBAC-01: the role's receive permission, or the reader's own
// exception). Nothing is stored except which alerts the reader has read and those exceptions. An alert shows only what that screen
// already shows the same reader (a member's name and plan; never a phone number).
// The permissions that can produce an alert. Staff holding none of them have no bell.
export const NOTIFICATION_PERMISSIONS = NOTIFICATION_SCREEN_PERMISSIONS;

// Subscriptions that ended this many days ago or fewer, and were not renewed, are listed.
export const ENDED_LOOKBACK_DAYS = 3;
// Per-member alerts listed at most, per kind; the expiring list holds the rest.
export const MEMBER_ALERT_LIMIT = 200;
const SCAN_LIMIT = 2000;
const READ_RETENTION_DAYS = 45;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const KEY_RE = new RegExp(
  `^(?:subscriptions\\.(?:expiring|ended):${UUID}:\\d{4}-\\d{2}-\\d{2}`
  + `|leads\\.follow_up_due:${UUID}:\\d{4}-\\d{2}-\\d{2}`
  + `|cash\\.session_left_open:${UUID}`
  + `|whatsapp\\.account_disconnected:${UUID}:\\d{1,15}`
  + `|attendance\\.late_today:${UUID}:\\d{4}-\\d{2}-\\d{2}`
  + `|attendance\\.correction_pending:${UUID}:\\d{1,15}`
  + `|leaves\\.request_pending:${UUID}:\\d{1,15})$`,
);

interface BranchRow { id: string; name: string; timezone: string }
type Item = Omit<NotificationItem, 'read'>;

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(staff: StaffContext, now: Date = new Date()): Promise<NotificationsResponse> {
    const { items, truncated, receiving } = await this.compute(staff, now);
    const read = items.length === 0 ? [] : await this.prisma.staffNotificationRead.findMany({
      where: { userId: staff.userId, itemKey: { in: items.map((i) => i.key) } },
      select: { itemKey: true },
    });
    const readKeys = new Set(read.map((r) => r.itemKey));
    const withRead = items.map((i) => ({ ...i, read: readKeys.has(i.key) }));
    return { items: withRead, unreadCount: withRead.filter((i) => !i.read).length, truncated, receiving };
  }

  // Marks alerts read. Only keys of alerts the reader can see right now are kept, so a key cannot be used
  // to learn about, or pre-mark, an alert outside the reader's permissions.
  async markRead(staff: StaffContext, keys: string[] | 'all', now: Date = new Date()): Promise<NotificationsResponse> {
    if (keys !== 'all' && keys.some((k) => !KEY_RE.test(k))) throw new BadRequestException('Unknown notification key');
    const current = (await this.compute(staff, now)).items.map((i) => i.key);
    const wanted = keys === 'all' ? current : current.filter((k) => keys.includes(k));
    await this.prisma.$transaction([
      this.prisma.staffNotificationRead.deleteMany({
        where: { userId: staff.userId, readAt: { lt: new Date(now.getTime() - READ_RETENTION_DAYS * 86_400_000) } },
      }),
      this.prisma.staffNotificationRead.createMany({
        data: wanted.map((itemKey) => ({ userId: staff.userId, itemKey })),
        skipDuplicates: true,
      }),
    ]);
    return this.list(staff, now);
  }

  // The reader's own exceptions, from the staff edit page.
  async overridesFor(userId: string): Promise<NotificationOverrides> {
    const rows = await this.prisma.staffNotificationPreference.findMany({ where: { userId }, select: { kind: true, enabled: true } });
    const map = new Map<ReceiveKind, boolean>();
    for (const row of rows) if (isReceiveKind(row.kind)) map.set(row.kind, row.enabled);
    return map;
  }

  private async compute(staff: StaffContext, now: Date): Promise<{ items: Item[]; truncated: boolean; receiving: ReceiveKind[] }> {
    const scopes = receivingScopes(staff, await this.overridesFor(staff.userId));
    const receiving = receivingKinds(scopes);
    const anyAll = [...scopes.values()].some((s) => s.kind === 'all');
    const ids = new Set([...scopes.values()].flatMap((s) => (s.kind === 'some' ? s.branchIds : [])));
    if (!anyAll && ids.size === 0) return { items: [], truncated: false, receiving };
    const branches: BranchRow[] = await this.prisma.branch.findMany({
      where: { isActive: true, ...(anyAll ? {} : { id: { in: [...ids] } }) },
      select: { id: true, name: true, timezone: true },
      orderBy: { name: 'asc' },
    });
    const inScope = (kind: ReceiveKind) => {
      const scope = scopes.get(kind);
      if (!scope) return [];
      return scope.kind === 'all' ? branches : branches.filter((b) => scope.branchIds.includes(b.id));
    };

    const truncation = { value: false };
    const items: Item[] = [
      ...(await this.cashLeftOpen(inScope('cash'), now)),
      ...(scopes.get('whatsapp')?.kind === 'all' ? await this.whatsappDisconnected() : []),
      ...(await this.leadFollowUps(inScope('leads'), now)),
      ...(await this.subscriptions(inScope('subscriptions'), now, truncation)),
      ...(await this.staffAttendance(inScope('attendance'), now)),
      ...(await this.leaveRequests(inScope('leaves'))),
    ];
    return { items, truncated: truncation.value, receiving };
  }

  private async cashLeftOpen(branches: BranchRow[], now: Date): Promise<Item[]> {
    const items: Item[] = [];
    for (const branch of branches) {
      const rows = await this.prisma.cashSession.findMany({
        where: { branchId: branch.id, closedAt: null, openedAt: { lt: localMidnightUtc(todayIn(branch.timezone, now), branch.timezone) } },
        select: { id: true, openedAt: true, openedById: true },
        orderBy: { openedAt: 'asc' },
      });
      if (rows.length === 0) continue;
      const openers = await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.openedById) } }, select: { id: true, fullName: true } });
      for (const row of rows) {
        const staffName = openers.find((u) => u.id === row.openedById)?.fullName;
        items.push({
          key: `cash.session_left_open:${row.id}`, kind: 'cash.session_left_open', category: 'team',
          branchId: branch.id, branchName: branch.name, at: row.openedAt.toISOString(), ...(staffName ? { staffName } : {}),
        });
      }
    }
    return items;
  }

  // WhatsApp numbers are managed for the whole club, so only organization-wide holders see these.
  private async whatsappDisconnected(): Promise<Item[]> {
    const rows = await this.prisma.whatsappAccount.findMany({
      where: { archivedAt: null, status: { in: ['DISCONNECTED', 'LOGGED_OUT'] }, lastConnectedAt: { not: null } },
      select: { id: true, label: true, updatedAt: true, branch: { select: { id: true, name: true } } },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((row) => ({
      key: `whatsapp.account_disconnected:${row.id}:${row.updatedAt.getTime()}`, kind: 'whatsapp.account_disconnected', category: 'messages',
      branchId: row.branch?.id ?? null, branchName: row.branch?.name ?? null, at: row.updatedAt.toISOString(), accountLabel: row.label,
    }));
  }

  // One alert per branch and day, like the owner's "overdue follow-ups" example: the count, and how old the oldest is.
  // HR-SHIFTS-03: per branch and day, staff whose strict shift started past the grace minutes without a clock-in, or
  // who clocked in late; and per branch, attendance corrections waiting for a decision (keyed by the newest one).
  private async staffAttendance(branches: BranchRow[], now: Date): Promise<Item[]> {
    const items: Item[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const grace = (await this.prisma.attendanceSettings.findUnique({ where: { branchId: branch.id }, select: { lateGraceMinutes: true } }))?.lateGraceMinutes ?? 10;
      const shifts = await this.prisma.employeeShift.findMany({
        where: { branchId: branch.id, workDate: toDbDate(today), kind: 'STRICT', startsAt: { lt: new Date(now.getTime() - grace * 60_000) } },
        select: { employeeProfileId: true, startsAt: true, endsAt: true },
        orderBy: { startsAt: 'asc' },
      });
      if (shifts.length > 0) {
        const events = await this.prisma.employeeAttendanceEvent.findMany({
          where: {
            branchId: branch.id, type: 'IN', voidedAt: null, employeeProfileId: { in: [...new Set(shifts.map((s) => s.employeeProfileId))] },
            occurredAt: { gte: new Date(Math.min(...shifts.map((s) => s.startsAt.getTime())) - 4 * 3_600_000), lte: now },
          },
          select: { employeeProfileId: true, occurredAt: true },
        });
        const late = shifts.filter((s) => {
          const firstIn = events
            .filter((e) => e.employeeProfileId === s.employeeProfileId && e.occurredAt.getTime() >= s.startsAt.getTime() - 4 * 3_600_000 && e.occurredAt <= s.endsAt)
            .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())[0];
          return !firstIn || firstIn.occurredAt.getTime() > s.startsAt.getTime() + grace * 60_000;
        });
        const people = new Set(late.map((s) => s.employeeProfileId));
        if (people.size > 0) {
          items.push({
            key: `attendance.late_today:${branch.id}:${today}`, kind: 'attendance.late_today', category: 'team',
            branchId: branch.id, branchName: branch.name, at: (late[0]?.startsAt ?? now).toISOString(), count: people.size,
          });
        }
      }
      const [count, newest] = await Promise.all([
        this.prisma.employeeAttendanceCorrection.count({ where: { branchId: branch.id, status: 'PENDING' } }),
        this.prisma.employeeAttendanceCorrection.findFirst({ where: { branchId: branch.id, status: 'PENDING' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
      ]);
      if (count > 0 && newest) {
        items.push({
          key: `attendance.correction_pending:${branch.id}:${newest.createdAt.getTime()}`, kind: 'attendance.correction_pending', category: 'team',
          branchId: branch.id, branchName: branch.name, at: newest.createdAt.toISOString(), count,
        });
      }
    }
    return items;
  }

  // HR-LEAVES-04: per branch, leave requests waiting for a decision, keyed by the newest one so a new request makes
  // the alert unread again.
  private async leaveRequests(branches: BranchRow[]): Promise<Item[]> {
    const items: Item[] = [];
    for (const branch of branches) {
      const [count, newest] = await Promise.all([
        this.prisma.leaveRequest.count({ where: { branchId: branch.id, status: 'PENDING' } }),
        this.prisma.leaveRequest.findFirst({ where: { branchId: branch.id, status: 'PENDING' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
      ]);
      if (count > 0 && newest) {
        items.push({
          key: `leaves.request_pending:${branch.id}:${newest.createdAt.getTime()}`, kind: 'leaves.request_pending', category: 'team',
          branchId: branch.id, branchName: branch.name, at: newest.createdAt.toISOString(), count,
        });
      }
    }
    return items;
  }

  private async leadFollowUps(branches: BranchRow[], now: Date): Promise<Item[]> {
    const items: Item[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const where = { branchId: branch.id, status: { in: ['NEW', 'CONTACTED', 'TRIAL'] as ('NEW' | 'CONTACTED' | 'TRIAL')[] }, nextFollowUpAt: { lt: localMidnightUtc(addDays(today, 1), branch.timezone) } };
      const [count, oldest] = await Promise.all([
        this.prisma.lead.count({ where }),
        this.prisma.lead.findFirst({ where, orderBy: { nextFollowUpAt: 'asc' }, select: { nextFollowUpAt: true } }),
      ]);
      if (count > 0 && oldest?.nextFollowUpAt) {
        items.push({
          key: `leads.follow_up_due:${branch.id}:${today}`, kind: 'leads.follow_up_due', category: 'messages',
          branchId: branch.id, branchName: branch.name, at: oldest.nextFollowUpAt.toISOString(), count,
        });
      }
    }
    return items;
  }

  // One alert per member, like the owner's "subscription about to end" example: subscriptions ending within the
  // expiring window, then those ended in the last days, that no later subscription replaces (MEM-ADD-003 rule).
  private async subscriptions(branches: BranchRow[], now: Date, truncation: { value: boolean }): Promise<Item[]> {
    if (branches.length === 0) return [];
    const window = await this.expiringWindowDays();
    const ended: Item[] = [];
    const expiring: Item[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const rows = await this.prisma.subscription.findMany({
        where: {
          member: { homeBranchId: branch.id },
          status: { in: ['ACTIVE', 'FROZEN'] },
          endDate: { gte: toDbDate(addDays(today, -ENDED_LOOKBACK_DAYS)), lte: toDbDate(addDays(today, window)) },
        },
        select: { id: true, memberId: true, endDate: true, member: { select: { fullName: true } }, plan: { select: { name: true } } },
        orderBy: [{ endDate: 'asc' }, { id: 'asc' }],
        take: SCAN_LIMIT,
      });
      if (rows.length === SCAN_LIMIT) truncation.value = true;
      if (rows.length === 0) continue;
      const later = await this.prisma.subscription.findMany({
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
    if (ended.length > MEMBER_ALERT_LIMIT || expiring.length > MEMBER_ALERT_LIMIT) truncation.value = true;
    return [...ended.slice(0, MEMBER_ALERT_LIMIT), ...expiring.slice(0, MEMBER_ALERT_LIMIT)];
  }

  private async expiringWindowDays(): Promise<number> {
    const s = await this.prisma.subscriptionSettings.findUnique({ where: { id: 1 }, select: { expiringWindowDays: true } });
    return s?.expiringWindowDays ?? 7;
  }
}
