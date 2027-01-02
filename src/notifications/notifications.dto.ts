import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { RECEIVE_KIND_KEYS, type ReceiveKind } from './notification-kinds';

export type NotificationKind =
  | 'subscriptions.expiring'
  | 'subscriptions.ended'
  | 'subscriptions.freeze_used_up'
  | 'subscriptions.instalment_due'
  | 'subscriptions.instalment_overdue'
  | 'subscriptions.transfer_first_pending'
  | 'subscriptions.transfer_pending'
  | 'subscriptions.cancel_first_pending'
  | 'subscriptions.cancel_pending'
  | 'leads.follow_up_due'
  | 'cash.session_left_open'
  | 'expenses.approval_pending'
  | 'whatsapp.account_disconnected'
  | 'attendance.late_today'
  | 'attendance.correction_pending'
  | 'whatsapp.messages_failed'
  // WA-010: WhatsApp messages that waited too long for an answer. Without a branch: the contact's is not known yet.
  | 'inbox.waiting'
  | 'members.follow_up_due'
  | 'stock.low'
  | 'stock.transfer_incoming'
  | 'leaves.request_pending'
  | 'people.new_applicants'
  | 'people.documents_expiring'
  | 'people.training_overdue'
  | 'people.training_reported'
  | 'payroll.review_pending'
  | 'payroll.approval_pending'
  | 'payroll.payment_pending'
  | 'contracts.approval_pending'
  | 'bookings.waiting_confirmation'
  | 'bookings.not_marked'
  | 'feedback.new'
  | 'feedback.overdue'
  | 'feedback.assigned'
  | 'tasks.assigned'
  | 'tasks.due'
  | 'tasks.overdue'
  // SHIFT-SWAP-01: shift swaps and time permits.
  | 'shifts.asked'
  | 'shifts.answered'
  | 'shifts.swap_waiting'
  | 'shifts.permit_waiting'
  // TARGETS-01: sales targets.
  | 'targets.reached'
  | 'targets.behind'
  | 'targets.branch_reached'
  | 'targets.branch_behind'
  | 'targets.not_set'
  // TRN-TARGETS-01: trainers' targets.
  | 'targets.trainer_reached'
  | 'targets.trainer_behind'
  | 'targets.trainers_behind'
  | 'targets.trainers_not_set'
  // REVIEWS-01: monthly reviews of the team.
  | 'reviews.shared'
  | 'reviews.missing'
  | 'reviews.replied'
  // POINTS-01: a badge the reader was given (count: its points), and the month before is complete.
  | 'points.given'
  | 'points.month'
  // ACC-02: manual journals that wait for approval.
  | 'accounting.journal_waiting'
  // FIN-PAGES-01: a month without its depreciation, maintenance that is due, budgets that are nearly or fully spent.
  | 'accounting.depreciation_due'
  | 'accounting.maintenance_due'
  | 'accounting.budget_reached'
  // ADV-01: salary advances, one's own and the branch's.
  | 'advances.approved'
  | 'advances.rejected'
  | 'advances.paid'
  | 'advances.waiting'
  | 'advances.to_pay'
  // PAY-EXTRAS-01: the answer to one's own overtime, and what waits for an approval.
  | 'overtime.decided'
  | 'overtime.waiting'
  | 'allowances.waiting';

// The filter chips of the bell (owner's example screens, 2026-12-17).
// NOTIF-HUB-01 adds the store's chip.
export type NotificationCategory = 'subscriptions' | 'team' | 'messages' | 'store';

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
  // stock.low: how many of count are out of stock (the rest are at or under their low-stock level).
  // people.documents_expiring: how many of count already ran out (the rest have 30 days or less).
  // accounting.budget_reached: how many of count are passed (the rest are nearly spent).
  outCount?: number;
  // leads.follow_up_due and inbox.waiting: how many of count are the reader's own (LEADS-02, WA-010); absent when none is.
  mineCount?: number;
  // feedback.*, tasks.assigned and tasks.overdue: how many of count are urgent (CARE-01, TASKS-01); absent when none is.
  urgentCount?: number;
  // tasks.due: how many of count passed their day (TASKS-01); absent when none did.
  lateCount?: number;
  // targets.*: how much of the target is sold, in whole percent, and the days left with today (TARGETS-01).
  // targets.trainer_*: the same for a trainer's target; targets.trainers_behind: count trainers (TRN-TARGETS-01).
  percent?: number;
  daysLeft?: number;
  // reviews.shared and reviews.missing: the month reviewed, as YYYY-MM (REVIEWS-01). advances.*: the month of the salary.
  // accounting.depreciation_due: the month to post, of count that wait. accounting.budget_reached: the month.
  month?: string;
  // Who or what the alert is about. Only what the screen it opens already shows to the same reader.
  memberId?: string;
  memberName?: string;
  planName?: string;
  // subscriptions.transfer_*: the member who would receive the subscription.
  toMemberName?: string;
  staffName?: string;
  // contracts.approval_pending: the employee whose file the card opens.
  employeeProfileId?: string;
  accountLabel?: string;
  read: boolean;
}

export interface NotificationsResponse {
  items: NotificationItem[];
  unreadCount: number;
  // True when a list was cut at its limit, so the bell can say there are more.
  truncated: boolean;
  // NOTIF-RBAC-01: the alert kinds this reader receives somewhere. Empty means the bell has nothing to show.
  receiving: ReceiveKind[];
}

export class MarkNotificationsReadDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  keys!: string[];
}

// NOTIF-RBAC-01: the staff edit page's exceptions. ROLE follows the role; ON and OFF override it for this employee.
export const NOTIFICATION_PREFERENCE_MODES = ['ROLE', 'ON', 'OFF'] as const;
export type NotificationPreferenceMode = (typeof NOTIFICATION_PREFERENCE_MODES)[number];

export class NotificationPreferenceDto {
  @IsIn(RECEIVE_KIND_KEYS as unknown as string[])
  kind!: ReceiveKind;

  @IsIn(NOTIFICATION_PREFERENCE_MODES as unknown as string[])
  mode!: NotificationPreferenceMode;
}

export class SetNotificationPreferencesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(RECEIVE_KIND_KEYS.length)
  @ValidateNested({ each: true })
  @Type(() => NotificationPreferenceDto)
  preferences!: NotificationPreferenceDto[];
}

export interface NotificationPreferenceItem {
  kind: ReceiveKind;
  // The switch's Arabic name in Roles.
  label: string;
  mode: NotificationPreferenceMode;
  // The employee can open the screen this alert leads to, in at least one branch.
  hasScreen: boolean;
  // The employee's role would send them this alert without an exception.
  fromRole: boolean;
  // SET-NOTIFY-05: the club turned this kind off for everyone in Settings.
  clubOff: boolean;
  // The employee receives this alert now.
  receives: boolean;
}

export interface NotificationPreferencesResponse {
  items: NotificationPreferenceItem[];
}

// SET-NOTIFY-05: the club-wide settings of the notification centre. Every field is optional, so a client can change
// one at a time. disabledKinds replaces the whole list of kinds the club turns off.
export class UpdateNotificationSettingsDto {
  @IsOptional() @IsArray() @ArrayMaxSize(RECEIVE_KIND_KEYS.length) @ArrayUnique() @IsIn(RECEIVE_KIND_KEYS, { each: true })
  disabledKinds?: ReceiveKind[];

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(30) endedLookbackDays?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(168) whatsappFailedHours?: number;
}
