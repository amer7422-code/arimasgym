import { ArrayMaxSize, ArrayMinSize, IsArray, IsString, MaxLength } from 'class-validator';

export type NotificationKind =
  | 'subscriptions.expiring'
  | 'subscriptions.ended'
  | 'leads.follow_up_due'
  | 'cash.session_left_open'
  | 'whatsapp.account_disconnected';

// The filter chips of the bell (owner's example screens, 2026-12-17).
export type NotificationCategory = 'subscriptions' | 'team' | 'messages';

export interface NotificationItem {
  // Stable for as long as the alert means the same thing, so a read stays read; a new situation gets a new key.
  key: string;
  kind: NotificationKind;
  category: NotificationCategory;
  branchId: string | null;
  branchName: string | null;
  // The moment the alert is about: a subscription's end, the oldest overdue follow-up, when a drawer was
  // opened, when a WhatsApp number changed state. ISO date-time.
  at: string;
  // For grouped alerts (lead follow-ups): how many records.
  count?: number;
  // Who or what the alert is about. Only what the screen it opens already shows to the same reader.
  memberId?: string;
  memberName?: string;
  planName?: string;
  staffName?: string;
  accountLabel?: string;
  read: boolean;
}

export interface NotificationsResponse {
  items: NotificationItem[];
  unreadCount: number;
  // True when a list was cut at its limit, so the bell can say there are more.
  truncated: boolean;
}

export class MarkNotificationsReadDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  keys!: string[];
}
