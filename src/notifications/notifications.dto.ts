import { ArrayMaxSize, ArrayMinSize, IsArray, IsString, MaxLength } from 'class-validator';

export type NotificationKind =
  | 'subscriptions.expiring'
  | 'subscriptions.ended'
  | 'leads.follow_up_due'
  | 'cash.session_left_open';

export interface NotificationItem {
  // kind:branchId:day. The same alert keeps its key for the whole local day of its branch.
  key: string;
  kind: NotificationKind;
  branchId: string;
  branchName: string;
  // How many records the alert is about. Never a name or a phone number.
  count: number;
  // The branch's local day the alert is for (YYYY-MM-DD).
  day: string;
  // For subscription alerts: the window in days the count covers.
  withinDays?: number;
  read: boolean;
}

export interface NotificationsResponse {
  items: NotificationItem[];
  unreadCount: number;
}

export class MarkNotificationsReadDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  keys!: string[];
}
