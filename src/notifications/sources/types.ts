import type { Permission } from '../../common/permissions';
import type { PrismaService } from '../../prisma/prisma.service';
import type { NotificationItem } from '../notifications.dto';

// NOTIF-HUB-01. The switches in Roles > "الإشعارات والتنبيهات": one receive permission per kind of alert. A new
// feature that raises alerts adds its kind here (with its notify.* permission in common/permissions.ts and a
// catalog row in its migration) and one source file next to this one.
export const RECEIVE_KINDS = [
  { kind: 'subscriptions', receive: 'notify.subscriptions' },
  { kind: 'leads', receive: 'notify.leads' },
  { kind: 'cash', receive: 'notify.cash' },
  { kind: 'whatsapp', receive: 'notify.whatsapp' },
  { kind: 'attendance', receive: 'notify.attendance' },
  { kind: 'leaves', receive: 'notify.leaves' },
  { kind: 'followups', receive: 'notify.followups' },
  { kind: 'stock', receive: 'notify.stock' },
  { kind: 'payroll', receive: 'notify.payroll' },
  { kind: 'contracts', receive: 'notify.contracts' },
  { kind: 'bookings', receive: 'notify.bookings' },
  { kind: 'expenses', receive: 'notify.expenses' },
  { kind: 'people', receive: 'notify.people' },
  { kind: 'feedback', receive: 'notify.feedback' },
  { kind: 'tasks', receive: 'notify.tasks' },
  { kind: 'shifts', receive: 'notify.shifts' },
  { kind: 'targets', receive: 'notify.targets' },
  { kind: 'reviews', receive: 'notify.reviews' },
  { kind: 'accounting', receive: 'notify.accounting' },
  { kind: 'advances', receive: 'notify.advances' },
  { kind: 'overtime', receive: 'notify.overtime' },
  { kind: 'inbox', receive: 'notify.inbox' },
] as const satisfies readonly { kind: string; receive: Permission }[];

export type ReceiveKind = (typeof RECEIVE_KINDS)[number]['kind'];

export interface BranchRow { id: string; name: string; timezone: string }
export type NotificationCard = Omit<NotificationItem, 'read'>;

export interface SourceContext {
  prisma: PrismaService;
  now: Date;
  // LEADS-02: the reader, for a card that says how much of it is theirs.
  readerId: string;
  // Active branches where the reader receives this source's alerts. For an organization-wide source, every
  // active branch; such a source does not have to look at it.
  branches: BranchRow[];
  // Set when a list was cut at its limit, so the bell can say there are more.
  truncation: { value: boolean };
  // SET-NOTIFY-05: the club's limits from Settings > notification centre.
  limits: { endedLookbackDays: number; whatsappFailedHours: number };
}

// One feature's alerts. The bell shows a source's cards only in the branches where the reader holds its screen
// permission (the screen its cards open, which already shows the same facts) and receives its kind. An
// organization-wide source needs both at organization level. Cards carry facts only; the words live in the app.
export interface NotificationSource {
  id: string;
  receiveKind: ReceiveKind;
  screen: Permission;
  organizationWide?: boolean;
  // A regular expression (source text, no anchors) that every key this source makes matches. The read endpoint
  // accepts only keys that match one of these.
  keyPattern: string;
  collect(ctx: SourceContext): Promise<NotificationCard[]>;
}

export const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const DAY_PATTERN = '\\d{4}-\\d{2}-\\d{2}';
export const MS_PATTERN = '\\d{1,15}';
