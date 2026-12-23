import { MS_PATTERN, UUID_PATTERN, type NotificationSource } from './types';

// WhatsApp numbers and messages are managed for the whole club, so only organization-wide holders see these.

// A number that was connected and has dropped.
export const whatsappDisconnectedSource: NotificationSource = {
  id: 'whatsapp.account_disconnected',
  receiveKind: 'whatsapp',
  screen: 'whatsapp.account.manage',
  organizationWide: true,
  keyPattern: `whatsapp\\.account_disconnected:${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma }) {
    const rows = await prisma.whatsappAccount.findMany({
      where: { archivedAt: null, status: { in: ['DISCONNECTED', 'LOGGED_OUT'] }, lastConnectedAt: { not: null } },
      select: { id: true, label: true, updatedAt: true, branch: { select: { id: true, name: true } } },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((row) => ({
      key: `whatsapp.account_disconnected:${row.id}:${row.updatedAt.getTime()}`, kind: 'whatsapp.account_disconnected', category: 'messages',
      branchId: row.branch?.id ?? null, branchName: row.branch?.name ?? null, at: row.updatedAt.toISOString(), accountLabel: row.label,
    }));
  },
};

// NOTIF-HUB-01: messages that failed to send in the last day; one card, keyed by the newest failure, so a new
// failure makes it unread again. The count only: the messages screen shows who and why.
// SET-NOTIFY-05: the default; the club sets its own in notification_settings.
export const FAILED_MESSAGES_LOOKBACK_HOURS = 24;
export const whatsappFailedSource: NotificationSource = {
  id: 'whatsapp.messages_failed',
  receiveKind: 'whatsapp',
  screen: 'whatsapp.message.manage',
  organizationWide: true,
  keyPattern: `whatsapp\\.messages_failed:${MS_PATTERN}`,
  async collect({ prisma, now, limits }) {
    const where = { status: 'FAILED' as const, updatedAt: { gte: new Date(now.getTime() - limits.whatsappFailedHours * 3_600_000) } };
    const [count, newest] = await Promise.all([
      prisma.whatsappMessage.count({ where }),
      prisma.whatsappMessage.findFirst({ where, orderBy: { updatedAt: 'desc' }, select: { updatedAt: true } }),
    ]);
    if (count === 0 || !newest) return [];
    return [{
      key: `whatsapp.messages_failed:${newest.updatedAt.getTime()}`, kind: 'whatsapp.messages_failed', category: 'messages',
      branchId: null, branchName: null, at: newest.updatedAt.toISOString(), count,
    }];
  },
};
