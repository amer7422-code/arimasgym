import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { assertOrganizationLevel, type StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import type { NotificationsResponse, UpdateNotificationSettingsDto } from './notifications.dto';
import { loadNotificationSettings, toSettingsResponse, type NotificationSettingsResponse } from './notification-settings';
import { NOTIFICATION_SCREEN_PERMISSIONS, isEmptyScope, isReceiveKind, notificationKeyPattern, receivingKinds, receivingScopes, type ReceiveKind, type NotificationOverrides } from './notification-kinds';
import { NOTIFICATION_SOURCES } from './sources';
import type { BranchRow, NotificationCard } from './sources/types';

// Notification centre (owner choice and example screens, 2026-12-17; linked to the whole app by NOTIF-HUB-01). Every
// alert is computed from live data each time the bell loads, by the source of the feature it belongs to
// (sources/index.ts), for the branches where the reader holds the permission of the screen the alert opens and
// receives that kind of alert (NOTIF-RBAC-01: the role's receive permission, or the reader's own exception).
// Nothing is stored except which alerts the reader has read and those exceptions. An alert shows only what that
// screen already shows the same reader (a member's name and plan; never a phone number).
// The permissions that can produce an alert.
export const NOTIFICATION_PERMISSIONS = NOTIFICATION_SCREEN_PERMISSIONS;
export { ENDED_LOOKBACK_DAYS, MEMBER_ALERT_LIMIT } from './sources/subscriptions';

const READ_RETENTION_DAYS = 45;
const KEY_RE = notificationKeyPattern();
type Item = NotificationCard;

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  // SET-NOTIFY-05: the club-wide settings, read and changed by the holder of role.manage at organization level (the
  // same people who decide in Roles who receives each kind).
  async settings(actor: StaffContext): Promise<NotificationSettingsResponse> {
    assertOrganizationLevel(actor, 'role.manage');
    return toSettingsResponse(await loadNotificationSettings(this.prisma));
  }

  async updateSettings(actor: StaffContext, dto: UpdateNotificationSettingsDto): Promise<NotificationSettingsResponse> {
    assertOrganizationLevel(actor, 'role.manage');
    return this.prisma.$transaction(async (tx) => {
      const before = toSettingsResponse(await loadNotificationSettings(tx));
      const data: { disabledKinds?: string[]; endedLookbackDays?: number; whatsappFailedHours?: number } = {};
      if (dto.disabledKinds !== undefined) data.disabledKinds = [...dto.disabledKinds];
      if (dto.endedLookbackDays !== undefined) data.endedLookbackDays = dto.endedLookbackDays;
      if (dto.whatsappFailedHours !== undefined) data.whatsappFailedHours = dto.whatsappFailedHours;
      await tx.notificationSettings.upsert({
        where: { id: 1 },
        create: { id: 1, ...data, updatedById: actor.userId },
        update: { ...data, updatedById: actor.userId },
      });
      const after = toSettingsResponse(await loadNotificationSettings(tx));
      const off = (s: NotificationSettingsResponse) => s.kinds.filter((k) => !k.enabled).map((k) => k.kind);
      await this.audit.record({
        action: 'NOTIFICATION_SETTINGS_UPDATED', entity: 'notification_settings', entityId: '1',
        data: {
          before: { disabledKinds: off(before), endedLookbackDays: before.endedLookbackDays, whatsappFailedHours: before.whatsappFailedHours },
          after: { disabledKinds: off(after), endedLookbackDays: after.endedLookbackDays, whatsappFailedHours: after.whatsappFailedHours },
        },
      }, tx);
      return after;
    });
  }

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
    // SET-NOTIFY-05: a kind the club turned off is left out for everyone, and its limits come from the settings.
    const settings = await loadNotificationSettings(this.prisma);
    const sources = NOTIFICATION_SOURCES.filter((s) => !settings.disabled.has(s.receiveKind));
    const limits = { endedLookbackDays: settings.endedLookbackDays, whatsappFailedHours: settings.whatsappFailedHours };
    const scopes = receivingScopes(staff, await this.overridesFor(staff.userId), sources);
    const receiving = receivingKinds(scopes, sources);
    const live = [...scopes.values()].filter((s) => !isEmptyScope(s));
    if (live.length === 0) return { items: [], truncated: false, receiving };
    const anyAll = live.some((s) => s.kind === 'all');
    const ids = new Set(live.flatMap((s) => (s.kind === 'some' ? s.branchIds : [])));
    const branches: BranchRow[] = await this.prisma.branch.findMany({
      where: { isActive: true, ...(anyAll ? {} : { id: { in: [...ids] } }) },
      select: { id: true, name: true, timezone: true },
      orderBy: { name: 'asc' },
    });
    const truncation = { value: false };
    const items: Item[] = [];
    for (const source of sources) {
      const scope = scopes.get(source.id);
      if (!scope || isEmptyScope(scope)) continue;
      const inScope = scope.kind === 'all' ? branches : branches.filter((b) => scope.branchIds.includes(b.id));
      if (!source.organizationWide && inScope.length === 0) continue;
      items.push(...(await source.collect({ prisma: this.prisma, now, readerId: staff.userId, branches: inScope, truncation, limits })));
    }
    return { items, truncated: truncation.value, receiving };
  }
}
