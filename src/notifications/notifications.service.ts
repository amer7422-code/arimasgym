import { BadRequestException, Injectable } from '@nestjs/common';
import { scopeForPermissions, type BranchScope, type StaffContext } from '../auth/staff-scope';
import type { Permission } from '../common/permissions';
import { addDays, localMidnightUtc, todayIn, toDbDate } from '../common/dates';
import { PrismaService } from '../prisma/prisma.service';
import type { NotificationItem, NotificationKind, NotificationsResponse } from './notifications.dto';

// Notification centre (owner choice 2026-12-17). Every alert is computed from live data each time the bell
// is opened, for the branches where the reader holds the permission the alert needs. Nothing is stored
// except which alerts the reader has read. An alert counts records; it never names a member or a lead, so
// the bell shows no personal details: the linked screen does that, under its own permission.
const KINDS: readonly { kind: NotificationKind; permission: Permission }[] = [
  { kind: 'subscriptions.expiring', permission: 'subscription.expiring.manage' },
  { kind: 'subscriptions.ended', permission: 'subscription.expiring.manage' },
  { kind: 'leads.follow_up_due', permission: 'lead.manage' },
  { kind: 'cash.session_left_open', permission: 'cash.session' },
];

// The permissions that can produce an alert. Staff holding none of them have no bell.
export const NOTIFICATION_PERMISSIONS: readonly Permission[] = [...new Set(KINDS.map((k) => k.permission))];

// Subscriptions that ended this many days ago or fewer, and were not renewed, are reported.
export const ENDED_LOOKBACK_DAYS = 3;
const SCAN_LIMIT = 2000;
const READ_RETENTION_DAYS = 14;
const KEY_RE = /^(subscriptions\.expiring|subscriptions\.ended|leads\.follow_up_due|cash\.session_left_open):[0-9a-f-]{36}:\d{4}-\d{2}-\d{2}$/;

interface BranchRow { id: string; name: string; timezone: string }

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(staff: StaffContext, now: Date = new Date()): Promise<NotificationsResponse> {
    const items = await this.compute(staff, now);
    const read = items.length === 0 ? [] : await this.prisma.staffNotificationRead.findMany({
      where: { userId: staff.userId, itemKey: { in: items.map((i) => i.key) } },
      select: { itemKey: true },
    });
    const readKeys = new Set(read.map((r) => r.itemKey));
    const withRead = items.map((i) => ({ ...i, read: readKeys.has(i.key) }));
    return { items: withRead, unreadCount: withRead.filter((i) => !i.read).length };
  }

  // Marks alerts read. Only keys of alerts the reader can see right now are kept, so a key cannot be used
  // to learn about, or pre-mark, an alert of a branch outside the reader's permissions.
  async markRead(staff: StaffContext, keys: string[] | 'all', now: Date = new Date()): Promise<NotificationsResponse> {
    if (keys !== 'all' && keys.some((k) => !KEY_RE.test(k))) throw new BadRequestException('Unknown notification key');
    const current = await this.compute(staff, now);
    const wanted = keys === 'all' ? current.map((i) => i.key) : current.map((i) => i.key).filter((k) => keys.includes(k));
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

  private async compute(staff: StaffContext, now: Date): Promise<Omit<NotificationItem, 'read'>[]> {
    const scopes = new Map<Permission, BranchScope>(
      NOTIFICATION_PERMISSIONS.map((p) => [p, scopeForPermissions(staff, [p])]),
    );
    const anyAll = [...scopes.values()].some((s) => s.kind === 'all');
    const ids = new Set([...scopes.values()].flatMap((s) => (s.kind === 'some' ? s.branchIds : [])));
    if (!anyAll && ids.size === 0) return [];
    const branches: BranchRow[] = await this.prisma.branch.findMany({
      where: { isActive: true, ...(anyAll ? {} : { id: { in: [...ids] } }) },
      select: { id: true, name: true, timezone: true },
      orderBy: { name: 'asc' },
    });
    const inScope = (permission: Permission) => {
      const scope = scopes.get(permission);
      if (!scope) return [];
      return scope.kind === 'all' ? branches : branches.filter((b) => scope.branchIds.includes(b.id));
    };

    const items: Omit<NotificationItem, 'read'>[] = [];
    const window = await this.expiringWindowDays();
    for (const { kind, permission } of KINDS) {
      for (const branch of inScope(permission)) {
        const today = todayIn(branch.timezone, now);
        const count = await this.count(kind, branch, today, window);
        if (count > 0) {
          items.push({
            key: `${kind}:${branch.id}:${today}`,
            kind,
            branchId: branch.id,
            branchName: branch.name,
            count,
            day: today,
            ...(kind === 'subscriptions.expiring' ? { withinDays: window } : {}),
            ...(kind === 'subscriptions.ended' ? { withinDays: ENDED_LOOKBACK_DAYS } : {}),
          });
        }
      }
    }
    return items;
  }

  private async count(kind: NotificationKind, branch: BranchRow, today: string, window: number): Promise<number> {
    switch (kind) {
      case 'subscriptions.expiring':
        return this.unrenewed(branch.id, today, today, addDays(today, window));
      case 'subscriptions.ended':
        return this.unrenewed(branch.id, today, addDays(today, -ENDED_LOOKBACK_DAYS), addDays(today, -1));
      case 'leads.follow_up_due':
        return this.prisma.lead.count({
          where: {
            branchId: branch.id,
            status: { in: ['NEW', 'CONTACTED', 'TRIAL'] },
            nextFollowUpAt: { lt: localMidnightUtc(addDays(today, 1), branch.timezone) },
          },
        });
      case 'cash.session_left_open':
        return this.prisma.cashSession.count({
          where: { branchId: branch.id, closedAt: null, openedAt: { lt: localMidnightUtc(today, branch.timezone) } },
        });
    }
  }

  // Subscriptions of the branch's members ending between `from` and `to` that no later subscription replaces,
  // the same rule as the expiring list (MEM-ADD-003).
  private async unrenewed(branchId: string, today: string, from: string, to: string): Promise<number> {
    const rows = await this.prisma.subscription.findMany({
      where: {
        member: { homeBranchId: branchId },
        status: { in: ['ACTIVE', 'FROZEN'] },
        endDate: { gte: toDbDate(from), lte: toDbDate(to) },
      },
      select: { id: true, memberId: true, endDate: true },
      take: SCAN_LIMIT,
    });
    if (rows.length === 0) return 0;
    const later = await this.prisma.subscription.findMany({
      where: { memberId: { in: [...new Set(rows.map((r) => r.memberId))] }, status: { not: 'CANCELLED' }, endDate: { gt: toDbDate(today) } },
      select: { id: true, memberId: true, startDate: true },
    });
    return rows.filter((r) => !later.some((l) => l.memberId === r.memberId && l.id !== r.id && l.startDate.getTime() > r.endDate.getTime())).length;
  }

  private async expiringWindowDays(): Promise<number> {
    const s = await this.prisma.subscriptionSettings.findUnique({ where: { id: 1 }, select: { expiringWindowDays: true } });
    return s?.expiringWindowDays ?? 7;
  }
}
