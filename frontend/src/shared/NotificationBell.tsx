import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckCheck, ChevronLeft, ChevronRight, RefreshCw, type LucideIcon } from 'lucide-react';
import { Banknote, CalendarCheck, CalendarDays, Package, UserRound, Users, Wallet, Bell, CalendarClock, Clock3, LayoutGrid, MessageSquareText, ClipboardList, Store, UserRoundCheck, Crown, PhoneCall, ScrollText, MessageSquareWarning, Inbox, Timer, TimerOff, WifiOff, Search, Snowflake, Handshake, Receipt, Boxes, Briefcase, IdCard, Award, Lightbulb, Hourglass, CheckCircle2, Target, MessageStar, Medal, Scale, BanknoteUp, ClockPlus, Treadmill, PieChart } from './ui/solidGlyphs';
import { apiRequest } from '../api/client';
import { formatDate } from './formatters';
import { runOptimistic } from './liveSync/optimistic';
import { registerRefresher } from './liveSync/syncStore';
import { publishNotifications } from './notificationStore';
import { APP_ICONS } from './ui/AppIcon';
import IconFrame from './ui/IconFrame';

// The kinds this screen has words for. NOTIF-HUB-01: the server may send a kind added after this screen was built;
// the bell then shows a plain card for it instead of breaking, until its words are added here.
export type KnownNotificationKind =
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
  | 'accounting.journal_waiting'
  | 'accounting.depreciation_due'
  | 'accounting.maintenance_due'
  | 'accounting.budget_reached'
  | 'whatsapp.account_disconnected'
  | 'attendance.late_today'
  | 'attendance.correction_pending'
  | 'whatsapp.messages_failed'
  | 'inbox.waiting'
  | 'members.follow_up_due'
  | 'stock.low'
  | 'stock.transfer_incoming'
  | 'people.new_applicants'
  | 'people.documents_expiring'
  | 'people.training_overdue'
  | 'people.training_reported'
  | 'leaves.request_pending'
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
  | 'shifts.asked'
  | 'shifts.answered'
  | 'shifts.swap_waiting'
  | 'shifts.permit_waiting'
  | 'targets.reached'
  | 'targets.behind'
  | 'targets.branch_reached'
  | 'targets.branch_behind'
  | 'targets.not_set'
  | 'targets.trainer_reached'
  | 'targets.trainer_behind'
  | 'targets.trainers_behind'
  | 'targets.trainers_not_set'
  | 'reviews.shared'
  | 'reviews.missing'
  | 'reviews.replied'
  | 'points.given'
  | 'points.month'
  | 'advances.approved'
  | 'advances.rejected'
  | 'advances.paid'
  | 'advances.waiting'
  | 'advances.to_pay'
  | 'overtime.decided'
  | 'overtime.waiting'
  | 'allowances.waiting';

export type NotificationKind = KnownNotificationKind | (string & {});

export type NotificationCategory = 'subscriptions' | 'team' | 'messages' | 'store';

export type NotificationItem = {
  key: string;
  kind: NotificationKind;
  category: NotificationCategory;
  branchId: string | null;
  branchName: string | null;
  at: string;
  count?: number;
  outCount?: number;
  mineCount?: number;
  // feedback.*, tasks.assigned and tasks.overdue: how many of count are urgent (CARE-01, TASKS-01).
  urgentCount?: number;
  // tasks.due: how many of count passed their day (TASKS-01).
  lateCount?: number;
  // targets.*: how much of the target is sold, in whole percent, and the days left with today (TARGETS-01).
  percent?: number;
  daysLeft?: number;
  // reviews.shared and reviews.missing: the month that was reviewed, as 2026-12 (REVIEWS-01). advances.approved,
  // rejected and paid: the month whose salary the advance is taken from (ADV-01). accounting.depreciation_due: the
  // first month that waits; accounting.budget_reached: the running month, where outCount is how many passed (FIN-PAGES-01).
  month?: string;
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
};

// receiving (NOTIF-RBAC-01): the alert kinds this reader receives; empty means the role and the reader's own
// exceptions switch every alert off, so the bell is hidden.
type NotificationsResponse = { items: NotificationItem[]; unreadCount: number; truncated: boolean; receiving?: string[] };

/** NOTIF-HUB-01: the bell asks the server for every signed-in staff member and shows itself only when the server says
 * the reader receives at least one kind of alert, so a new feature's alerts need no change here to reach the right people. */

/** How often the bell looks again while the page is open. */
export const NOTIFICATION_REFRESH_MS = 5 * 60_000;

/** Cards shown in the dropdown before "show all". */
export const NOTIFICATION_PREVIEW_COUNT = 8;

type Filter = 'all' | 'subscriptions' | 'members' | 'finance' | 'hr' | 'messages' | 'services' | 'store';
type ReadFilter = 'all' | 'unread' | 'read';

const READ_FILTERS: { id: ReadFilter; ar: string; en: string }[] = [
  { id: 'all', ar: 'الكل', en: 'All' },
  { id: 'unread', ar: 'غير المقروء', en: 'Unread' },
  { id: 'read', ar: 'المقروء', en: 'Read' },
];

const FILTERS: { id: Filter; ar: string; en: string; icon: LucideIcon }[] = [
  { id: 'all', ar: 'الكل', en: 'All', icon: LayoutGrid },
  { id: 'subscriptions', ar: 'الاشتراكات والتجديد', en: 'Subscriptions and renewals', icon: Crown },
  { id: 'members', ar: 'الأعضاء والمتابعات', en: 'Members and follow-ups', icon: Users },
  { id: 'finance', ar: 'المالية والصندوق', en: 'Finance and cash', icon: Wallet },
  { id: 'hr', ar: 'الموظفون والموارد البشرية', en: 'Staff and HR', icon: CalendarDays },
  { id: 'messages', ar: 'الرسائل والاتصال', en: 'Messages and communication', icon: MessageSquareText },
  { id: 'services', ar: 'الخدمات والحجوزات', en: 'Services and bookings', icon: CalendarCheck },
  { id: 'store', ar: 'المتجر والمخزون', en: 'Store and stock', icon: Store },
];

function matchesNotificationFilter(item: NotificationItem, filter: Filter): boolean {
  if (filter === 'all') return true;
  switch (filter) {
    case 'subscriptions': return item.kind.startsWith('subscriptions.');
    case 'members': return item.kind.startsWith('members.') || item.kind.startsWith('leads.') || item.kind.startsWith('feedback.');
    case 'finance': return item.kind.startsWith('cash.') || item.kind.startsWith('expenses.') || item.kind.startsWith('accounting.') || item.kind.startsWith('payroll.') || (item.kind.startsWith('targets.') && !item.kind.startsWith('targets.trainer'));
    case 'hr': return item.kind.startsWith('attendance.') || item.kind.startsWith('leaves.') || item.kind.startsWith('contracts.') || item.kind.startsWith('tasks.') || item.kind.startsWith('shifts.') || item.kind.startsWith('reviews.') || item.kind.startsWith('points.') || item.kind.startsWith('advances.') || item.kind.startsWith('overtime.') || item.kind.startsWith('allowances.') || item.kind.startsWith('targets.trainer');
    case 'messages': return item.kind.startsWith('whatsapp.') || item.kind.startsWith('inbox.');
    case 'services': return item.kind.startsWith('bookings.');
    case 'store': return item.kind.startsWith('stock.');
  }
}

const ICONS: Record<KnownNotificationKind, LucideIcon> = {
  'subscriptions.expiring': Timer,
  'subscriptions.ended': TimerOff,
  'subscriptions.freeze_used_up': Snowflake,
  'subscriptions.instalment_due': Banknote,
  'subscriptions.instalment_overdue': Banknote,
  'subscriptions.transfer_first_pending': Handshake,
  'subscriptions.transfer_pending': Handshake,
  'subscriptions.cancel_first_pending': ScrollText,
  'subscriptions.cancel_pending': ScrollText,
  'leads.follow_up_due': Bell,
  'cash.session_left_open': Wallet,
  'expenses.approval_pending': Receipt,
  'accounting.journal_waiting': Scale,
  'accounting.depreciation_due': Treadmill,
  'accounting.maintenance_due': Treadmill,
  'accounting.budget_reached': PieChart,
  'whatsapp.account_disconnected': WifiOff,
  'attendance.late_today': Clock3,
  'attendance.correction_pending': ClipboardList,
  'leaves.request_pending': CalendarDays,
  'payroll.review_pending': Banknote,
  'payroll.approval_pending': Banknote,
  'payroll.payment_pending': Banknote,
  'contracts.approval_pending': ScrollText,
  'whatsapp.messages_failed': MessageSquareWarning,
  'inbox.waiting': Inbox,
  'members.follow_up_due': PhoneCall,
  'stock.low': Package,
  'stock.transfer_incoming': Boxes,
  'people.new_applicants': Briefcase,
  'people.documents_expiring': IdCard,
  'people.training_overdue': Award,
  'people.training_reported': Award,
  'bookings.waiting_confirmation': CalendarCheck,
  'bookings.not_marked': CalendarClock,
  'feedback.new': Lightbulb,
  'feedback.overdue': Hourglass,
  'feedback.assigned': Lightbulb,
  'tasks.assigned': CheckCircle2,
  'tasks.due': CheckCircle2,
  'tasks.overdue': Hourglass,
  'shifts.asked': Handshake,
  'shifts.answered': Handshake,
  'shifts.swap_waiting': Handshake,
  'shifts.permit_waiting': Clock3,
  'targets.reached': Target,
  'targets.behind': Target,
  'targets.branch_reached': Target,
  'targets.branch_behind': Target,
  'targets.not_set': Target,
  'targets.trainer_reached': Target,
  'targets.trainer_behind': Target,
  'targets.trainers_behind': Target,
  'targets.trainers_not_set': Target,
  'reviews.shared': MessageStar,
  'reviews.missing': MessageStar,
  'reviews.replied': MessageStar,
  'points.given': Medal,
  'points.month': Medal,
  'advances.approved': BanknoteUp,
  'advances.rejected': BanknoteUp,
  'advances.paid': BanknoteUp,
  'advances.waiting': BanknoteUp,
  'advances.to_pay': BanknoteUp,
  'overtime.decided': ClockPlus,
  'overtime.waiting': ClockPlus,
  'allowances.waiting': ClockPlus,
};

export function notificationIcon(item: NotificationItem): LucideIcon {
  return ICONS[item.kind as KnownNotificationKind] ?? Bell;
}

export type NotificationAction = { id: string; label: string; route: string; icon: LucideIcon };

/** The buttons under a card. Each opens the screen where the work is done; none changes anything by itself. */
export function notificationActions(item: NotificationItem, isArabic: boolean): NotificationAction[] {
  switch (item.kind) {
    case 'subscriptions.expiring':
    case 'subscriptions.ended':
      return [
        ...(item.memberId ? [{ id: 'member', label: isArabic ? 'عرض ملف العميل' : 'Open member', route: `#/members/${encodeURIComponent(item.memberId)}`, icon: UserRound }] : []),
        { id: 'renewals', label: isArabic ? 'قائمة التجديد' : 'Renewals list', route: '#/club/expiring', icon: Crown },
      ];
    case 'subscriptions.freeze_used_up':
    case 'subscriptions.instalment_due':
    case 'subscriptions.instalment_overdue':
    case 'subscriptions.transfer_first_pending':
    case 'subscriptions.transfer_pending':
      return item.memberId
        ? [{ id: 'member', label: isArabic ? 'عرض ملف العميل' : 'Open member', route: `#/members/${encodeURIComponent(item.memberId)}`, icon: UserRound }]
        : [];
    // SUB-CANCEL-02: a cancel request is decided from the member's profile or the approvals center.
    case 'subscriptions.cancel_first_pending':
    case 'subscriptions.cancel_pending':
      return [
        ...(item.memberId ? [{ id: 'member', label: isArabic ? 'عرض ملف العميل' : 'Open member', route: `#/members/${encodeURIComponent(item.memberId)}`, icon: UserRound }] : []),
        { id: 'approvals', label: isArabic ? 'مركز الموافقات' : 'Approvals center', route: '#/system/approvals', icon: ClipboardList },
      ];
    case 'leads.follow_up_due':
      return [{ id: 'leads', label: isArabic ? 'فتح العملاء المحتملين' : 'Open leads', route: '#/leads', icon: UserRoundCheck }];
    case 'cash.session_left_open':
      return [{ id: 'cash', label: isArabic ? 'فتح الصندوق' : 'Open cash', route: '#/finance/cash', icon: Wallet }];
    // EXP-01: an expense is decided on the expenses page or in the approvals center.
    case 'expenses.approval_pending':
      return [
        { id: 'expenses', label: isArabic ? 'فتح المصروفات' : 'Open expenses', route: '#/finance/expenses', icon: Receipt },
        { id: 'approvals', label: isArabic ? 'مركز الموافقات' : 'Approvals center', route: '#/system/approvals', icon: ClipboardList },
      ];
    // ACC-02: a journal is decided on the accounting page or in the approvals center.
    case 'accounting.journal_waiting':
      return [
        { id: 'accounting', label: isArabic ? 'فتح المحاسبة' : 'Open accounting', route: '#/finance/accounting', icon: Scale },
        { id: 'approvals', label: isArabic ? 'مركز الموافقات' : 'Approvals center', route: '#/system/approvals', icon: ClipboardList },
      ];
    // FIN-PAGES-01.
    case 'accounting.depreciation_due':
    case 'accounting.maintenance_due':
      return [{ id: 'assets', label: isArabic ? 'فتح الأصول' : 'Open assets', route: '#/finance/assets', icon: Treadmill }];
    case 'accounting.budget_reached':
      return [{ id: 'budgets', label: isArabic ? 'فتح الميزانيات' : 'Open budgets', route: '#/finance/budgets', icon: PieChart }];
    case 'whatsapp.account_disconnected':
      return [{ id: 'whatsapp', label: isArabic ? 'فتح حسابات واتساب' : 'Open WhatsApp numbers', route: '#/marketing/whatsapp/accounts', icon: MessageSquareText }];
    case 'attendance.late_today':
    case 'attendance.correction_pending':
      return [{ id: 'attendance', label: isArabic ? 'فتح سجلات الحضور' : 'Open attendance', route: '#/hr/attendance', icon: Users }];
    case 'leaves.request_pending':
      return [{ id: 'leaves', label: isArabic ? 'فتح الإجازات' : 'Open leave', route: '#/hr/leaves', icon: CalendarDays }];
    case 'payroll.review_pending':
    case 'payroll.approval_pending':
    case 'payroll.payment_pending':
      return [{ id: 'payroll', label: isArabic ? 'فتح الرواتب' : 'Open payroll', route: '#/hr/payroll', icon: Banknote }];
    case 'contracts.approval_pending':
      return item.employeeProfileId
        ? [{ id: 'employee-file', label: isArabic ? 'فتح ملف الموظف' : 'Open the employee file', route: `#/hr/employees/${encodeURIComponent(item.employeeProfileId)}`, icon: ScrollText }]
        : [];
    case 'whatsapp.messages_failed':
      return [{ id: 'messages', label: isArabic ? 'فتح رسائل واتساب' : 'Open WhatsApp messages', route: '#/marketing/whatsapp/messages', icon: MessageSquareText }];
    // WA-010.
    case 'inbox.waiting':
      return [{ id: 'inbox', label: isArabic ? 'فتح صندوق الرسائل' : 'Open the inbox', route: '#/marketing/whatsapp/inbox', icon: Inbox }];
    case 'members.follow_up_due':
      return [{ id: 'followUps', label: isArabic ? 'فتح متابعات الأعضاء' : 'Open member follow-ups', route: '#/club/follow-ups', icon: PhoneCall }];
    case 'bookings.waiting_confirmation':
    case 'bookings.not_marked':
      return [{ id: 'bookings', label: isArabic ? 'فتح الحجوزات' : 'Open bookings', route: '#/services/bookings', icon: CalendarCheck }];
    case 'stock.low':
      return [{ id: 'products', label: isArabic ? 'فتح المنتجات' : 'Open products', route: '#/store/products', icon: Package }];
    // CARE-01.
    case 'feedback.new':
    case 'feedback.overdue':
    case 'feedback.assigned':
      return [{ id: 'feedback', label: isArabic ? 'فتح الشكاوى والمقترحات' : 'Open complaints and suggestions', route: '#/feedback', icon: Lightbulb }];
    // TASKS-01.
    case 'tasks.assigned':
    case 'tasks.due':
    case 'tasks.overdue':
      return [{ id: 'tasks', label: isArabic ? 'فتح مهام الفريق' : 'Open team tasks', route: '#/hr/tasks', icon: CheckCircle2 }];
    // SHIFT-SWAP-01.
    case 'shifts.asked':
    case 'shifts.answered':
    case 'shifts.swap_waiting':
    case 'shifts.permit_waiting':
      return [{ id: 'shiftRequests', label: isArabic ? 'فتح طلبات الورديات' : 'Open shift requests', route: '#/hr/requests', icon: Timer }];
    // TARGETS-01.
    case 'targets.reached':
    case 'targets.behind':
    case 'targets.branch_reached':
    case 'targets.branch_behind':
    case 'targets.not_set':
      return [{ id: 'targets', label: isArabic ? 'فتح أهداف المبيعات' : 'Open sales targets', route: '#/targets', icon: Target }];
    // TRN-TARGETS-01.
    case 'targets.trainer_reached':
    case 'targets.trainer_behind':
    case 'targets.trainers_behind':
    case 'targets.trainers_not_set':
      return [{ id: 'trainerTargets', label: isArabic ? 'فتح أهداف المدربين' : "Open trainers' targets", route: '#/hr/trainer-targets', icon: Target }];
    // REVIEWS-01.
    case 'reviews.shared':
    case 'reviews.missing':
    case 'reviews.replied':
      return [{ id: 'reviews', label: isArabic ? 'فتح تقييمات الفريق' : 'Open team reviews', route: '#/hr/reviews', icon: MessageStar }];
    case 'points.given':
    case 'points.month':
      return [{ id: 'points', label: isArabic ? 'فتح النقاط والشارات' : 'Open points and badges', route: '#/hr/points', icon: Medal }];
    // ADV-01: a request is decided on the page or in the approvals center; paying is on the page.
    case 'advances.approved':
    case 'advances.rejected':
    case 'advances.paid':
    case 'advances.to_pay':
      return [{ id: 'advances', label: isArabic ? 'فتح السلف' : 'Open salary advances', route: '#/advances', icon: BanknoteUp }];
    case 'advances.waiting':
      return [
        { id: 'advances', label: isArabic ? 'فتح السلف' : 'Open salary advances', route: '#/advances', icon: BanknoteUp },
        { id: 'approvals', label: isArabic ? 'مركز الموافقات' : 'Approvals center', route: '#/system/approvals', icon: ClipboardList },
      ];
    // PAY-EXTRAS-01: both are decided on their part of the page or in the approvals center.
    case 'overtime.decided':
      return [{ id: 'overtime', label: isArabic ? 'فتح البدلات والإضافي' : 'Open allowances and overtime', route: '#/hr/pay-extras', icon: ClockPlus }];
    case 'overtime.waiting':
    case 'allowances.waiting':
      return [
        item.kind === 'overtime.waiting'
          ? { id: 'overtime', label: isArabic ? 'فتح العمل الإضافي' : 'Open overtime', route: '#/hr/pay-extras', icon: ClockPlus }
          : { id: 'allowances', label: isArabic ? 'فتح البدلات' : 'Open the allowances', route: '#/hr/pay-extras/allowances', icon: ClockPlus },
        { id: 'approvals', label: isArabic ? 'مركز الموافقات' : 'Approvals center', route: '#/system/approvals', icon: ClipboardList },
      ];
    // HR-PEOPLE-09.
    case 'people.new_applicants':
    case 'people.documents_expiring':
    case 'people.training_overdue':
    case 'people.training_reported':
      return [{ id: 'people', label: isArabic ? 'فتح شؤون الموظفين' : 'Open staff affairs', route: '#/hr/people', icon: Briefcase }];
    // INV-01: the receiving branch takes the goods into its stock on the inventory page.
    case 'stock.transfer_incoming':
      return [{ id: 'inventory', label: isArabic ? 'فتح المخزون' : 'Open inventory', route: '#/store/inventory', icon: Boxes }];
    default:
      return [];
  }
}

function localDay(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

function dayDiff(fromDay: string, toDay: string): number {
  return Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / 86_400_000);
}

/** One relative time in the app's language with Latin digits; Arabic past times read "منذ …" as in the owner's examples. */
function formatRelative(value: number, unit: Intl.RelativeTimeFormatUnit, isArabic: boolean): string {
  if (!Number.isFinite(value)) return isArabic ? 'وقت غير متاح' : 'Time unavailable';
  const text = new Intl.RelativeTimeFormat(isArabic ? 'ar-u-nu-latn' : 'en', { numeric: 'auto' }).format(value, unit);
  return isArabic ? text.replace(/^قبل /, 'منذ ') : text;
}

/** "2 hours ago", "in 3 days", "yesterday". */
export function relativeTime(at: string, now: Date, isArabic: boolean): string {
  const timestamp = Date.parse(at);
  if (!Number.isFinite(timestamp) || !Number.isFinite(now.getTime())) {
    return isArabic ? 'وقت غير متاح' : 'Time unavailable';
  }
  const minutes = Math.round((timestamp - now.getTime()) / 60_000);
  if (Math.abs(minutes) < 60) return formatRelative(minutes, 'minute', isArabic);
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return formatRelative(hours, 'hour', isArabic);
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 7) return formatRelative(days, 'day', isArabic);
  return formatRelative(Math.round(days / 7), 'week', isArabic);
}

export type NotificationCopy = { title: string; body: string; time: string };

/** The words of a card. The server sends facts only, so the sentences live here in both languages. */
/** "December 2026" for 2026-12. */
function monthName(month: string | undefined, isArabic: boolean): string {
  return month ? formatDate(`${month}-01T00:00:00Z`, isArabic ? 'ar-EG' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
}

export function notificationCopy(item: NotificationItem, isArabic: boolean, now: Date = new Date()): NotificationCopy {
  // The Arabic sentences say "فرع" themselves, and many branches have the word in their name.
  const branch = isArabic ? (item.branchName ?? '').replace(/^فرع\s+/, '') : (item.branchName ?? '');
  switch (item.kind) {
    case 'subscriptions.expiring':
    case 'subscriptions.ended': {
      const endDay = item.key.slice(-10);
      const when = formatRelative(dayDiff(localDay(now), endDay), 'day', isArabic);
      const name = item.memberName ?? (isArabic ? 'عميل' : 'A member');
      const plan = item.planName ?? '';
      if (item.kind === 'subscriptions.expiring') {
        return isArabic
          ? { title: `${name}: الاشتراك على وشك الانتهاء`, body: `ينتهي اشتراك «${plan}» في ${endDay} ولم يُجدَّد بعد. يرجى التواصل لتجديد الاشتراك.`, time: `ينتهي ${when}` }
          : { title: `${name}: subscription about to end`, body: `The «${plan}» subscription ends on ${endDay} and is not renewed yet. Please get in touch to renew it.`, time: `Ends ${when}` };
      }
      return isArabic
        ? { title: `${name}: انتهى الاشتراك ولم يُجدَّد`, body: `انتهى اشتراك «${plan}» في ${endDay}. يرجى التواصل لتجديد الاشتراك.`, time: `انتهى ${when}` }
        : { title: `${name}: subscription ended, not renewed`, body: `The «${plan}» subscription ended on ${endDay}. Please get in touch to renew it.`, time: `Ended ${when}` };
    }
    case 'subscriptions.transfer_first_pending':
    case 'subscriptions.transfer_pending': {
      const name = item.memberName ?? (isArabic ? 'عميل' : 'A member');
      const to = item.toMemberName ?? (isArabic ? 'عضو آخر' : 'another member');
      const plan = item.planName ?? '';
      const first = item.kind === 'subscriptions.transfer_first_pending';
      const when = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: `${name}: طلب تحويل اشتراك بانتظار ${first ? 'الموافقة الأولى' : 'الموافقة النهائية'}`, body: `طُلب تحويل اشتراك «${plan}» إلى ${to}. يرجى الموافقة عليه أو رفضه من ملف العميل.`, time: when }
        : { title: `${name}: transfer request waiting for ${first ? 'the first approval' : 'the final approval'}`, body: `Moving the «${plan}» subscription to ${to} was requested. Please approve or reject it from the member's profile.`, time: when };
    }
    case 'subscriptions.cancel_first_pending':
    case 'subscriptions.cancel_pending': {
      const name = item.memberName ?? (isArabic ? 'عميل' : 'A member');
      const plan = item.planName ?? '';
      const first = item.kind === 'subscriptions.cancel_first_pending';
      const when = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: `${name}: طلب إلغاء اشتراك بانتظار ${first ? 'الموافقة الأولى' : 'الموافقة النهائية'}`, body: `طُلب إلغاء اشتراك «${plan}». يبقى الاشتراك قائماً حتى الموافقة، ويمكن الموافقة عليه أو رفضه من ملف العميل أو مركز الموافقات.`, time: when }
        : { title: `${name}: cancel request waiting for ${first ? 'the first approval' : 'the final approval'}`, body: `Cancelling the «${plan}» subscription was requested. The subscription stays until it is approved; approve or reject it from the member's profile or the approvals center.`, time: when };
    }
    // SUB-INST-01: an instalment due within the reminder days of the subscription settings, or past its due day.
    case 'subscriptions.instalment_due':
    case 'subscriptions.instalment_overdue': {
      const day = item.key.slice(-10);
      const late = item.kind === 'subscriptions.instalment_overdue';
      const when = formatRelative(dayDiff(localDay(now), day), 'day', isArabic);
      const name = item.memberName ?? (isArabic ? 'عميل' : 'A member');
      const plan = item.planName ?? '';
      return isArabic
        ? { title: `${name}: ${late ? 'قسط متأخر' : 'قسط قادم'}`, body: late ? `قسط اشتراك «${plan}» استحق في ${day} ولم يُسدد بالكامل. يمكن تحصيله من ملف العميل.` : `قسط اشتراك «${plan}» يستحق في ${day}. يمكن تذكير العميل أو تحصيله من ملفه.`, time: late ? `استحق ${when}` : `يستحق ${when}` }
        : { title: `${name}: ${late ? 'instalment overdue' : 'instalment coming up'}`, body: late ? `An instalment of the «${plan}» subscription fell due on ${day} and is not fully paid. It can be collected from the member's profile.` : `An instalment of the «${plan}» subscription falls due on ${day}. Remind the member or collect it from their profile.`, time: late ? `Due ${when}` : `Due ${when}` };
    }
    case 'subscriptions.freeze_used_up': {
      const day = item.key.slice(-10);
      const when = formatRelative(dayDiff(localDay(now), day), 'day', isArabic);
      const name = item.memberName ?? (isArabic ? 'عميل' : 'A member');
      const plan = item.planName ?? '';
      return isArabic
        ? { title: `${name}: انتهى رصيد التجميد`, body: `اشتراك «${plan}» ما زال مجمّداً، ونفدت أيام التجميد المتاحة له في ${day}. يرجى فك التجميد أو بيع أيام تجميد إضافية.`, time: `نفد ${when}` }
        : { title: `${name}: freeze days used up`, body: `The «${plan}» subscription is still frozen and ran out of freeze days on ${day}. Please unfreeze it or sell extra freeze days.`, time: `Ran out ${when}` };
    }
    case 'leads.follow_up_due': {
      const n = item.count ?? 0;
      // LEADS-02: how many of them are the reader's own.
      const mine = item.mineCount ?? 0;
      const oldest = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'متابعات متأخرة', body: `يوجد ${n} ${n === 1 ? 'متابعة لعميل محتمل' : 'متابعات لعملاء محتملين'} موعدها اليوم أو فات في فرع ${branch}${mine > 0 ? `، منها ${mine} لك` : ''}.`, time: `أقدمها ${oldest}` }
        : { title: 'Overdue follow-ups', body: `${n} lead ${n === 1 ? 'follow-up is' : 'follow-ups are'} due today or overdue at ${branch}${mine > 0 ? `, ${mine} of them yours` : ''}.`, time: `Oldest ${oldest}` };
    }
    case 'cash.session_left_open': {
      const opened = relativeTime(item.at, now, isArabic);
      const who = item.staffName;
      return isArabic
        ? { title: 'صندوق لم يُغلق', body: `صندوق فرع ${branch}${who ? ` فتحه ${who}` : ''} في يوم سابق ولم يُغلق بعد.`, time: `فُتح ${opened}` }
        : { title: 'Cash drawer left open', body: `The ${branch} drawer${who ? ` opened by ${who}` : ''} on an earlier day is still open.`, time: `Opened ${opened}` };
    }
    case 'whatsapp.account_disconnected': {
      const label = item.accountLabel ?? '';
      return isArabic
        ? { title: 'تغيرت حالة حساب واتساب', body: `انقطع اتصال رقم «${label}»${branch ? ` الخاص بفرع ${branch}` : ''}. افتح حسابات واتساب لمراجعته.`, time: relativeTime(item.at, now, isArabic) }
        : { title: 'A WhatsApp number changed state', body: `The «${label}» number${branch ? ` of ${branch}` : ''} is disconnected. Open WhatsApp numbers to review it.`, time: relativeTime(item.at, now, isArabic) };
    }
    case 'attendance.late_today': {
      const n = item.count ?? 0;
      const first = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'تأخر في الحضور اليوم', body: `${n === 1 ? 'موظف واحد لم يحضر في موعد ورديته' : `${n} موظفين لم يحضروا في موعد ورديتهم`} اليوم في فرع ${branch}.`, time: `أول وردية بدأت ${first}` }
        : { title: 'Late clock-ins today', body: `${n === 1 ? 'One person has' : `${n} people have`} not clocked in on time for today's shift at ${branch}.`, time: `First shift started ${first}` };
    }
    case 'attendance.correction_pending': {
      const n = item.count ?? 0;
      const newest = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'تصحيحات حضور تنتظر القرار', body: `يوجد ${n} ${n === 1 ? 'طلب تصحيح حضور' : 'طلبات تصحيح حضور'} في فرع ${branch} تنتظر الاعتماد أو الرفض.`, time: `أحدثها ${newest}` }
        : { title: 'Attendance corrections waiting', body: `${n} attendance ${n === 1 ? 'correction is' : 'corrections are'} waiting for a decision at ${branch}.`, time: `Newest ${newest}` };
    }
    case 'leaves.request_pending': {
      const n = item.count ?? 0;
      const newest = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'طلبات إجازة تنتظر القرار', body: `يوجد ${n} ${n === 1 ? 'طلب إجازة' : 'طلبات إجازة'} في فرع ${branch} تنتظر الاعتماد أو الرفض.`, time: `أحدثها ${newest}` }
        : { title: 'Leave requests waiting', body: `${n} leave ${n === 1 ? 'request is' : 'requests are'} waiting for a decision at ${branch}.`, time: `Newest ${newest}` };
    }
    case 'expenses.approval_pending': {
      const n = item.count ?? 0;
      const newest = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'مصروفات تنتظر الموافقة', body: `يوجد ${n} ${n === 1 ? 'مصروف' : 'مصروفات'} في فرع ${branch} فوق حد الفرع. لا تُسجَّل في الحسابات حتى الموافقة.`, time: `أحدثها ${newest}` }
        : { title: 'Expenses waiting for approval', body: `${n} ${n === 1 ? 'expense is' : 'expenses are'} above the limit at ${branch}. Nothing is posted until they are approved.`, time: `Newest ${newest}` };
    }
    case 'accounting.journal_waiting': {
      const n = item.count ?? 0;
      const newest = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'قيود تنتظر الموافقة', body: `القيود اليدوية التي تنتظر الموافقة في فرع ${branch}: ${n}. لا تدخل الحسابات قبلها.`, time: `أحدثها ${newest}` }
        : { title: 'Journals waiting for approval', body: `${n} manual ${n === 1 ? 'journal is' : 'journals are'} waiting at ${branch}. Nothing enters the accounts until then.`, time: `Newest ${newest}` };
    }
    // FIN-PAGES-01: which month and how many, never an amount.
    case 'accounting.depreciation_due': {
      const month = monthName(item.month, isArabic);
      return isArabic
        ? { title: 'إهلاك الأصول ينتظر التسجيل', body: `انتهى ${month} في فرع ${branch} ولم يُسجَّل إهلاكه. الأشهر المنتظرة: ${item.count ?? 1}.`, time: 'عن شهر انتهى' }
        : { title: 'Depreciation waits to be posted', body: `${month} is over at ${branch} and its depreciation is not posted. Months waiting: ${item.count ?? 1}.`, time: 'For a month that ended' };
    }
    case 'accounting.maintenance_due': {
      const n = item.count ?? 0;
      return isArabic
        ? { title: 'أصول حان موعد صيانتها', body: `عددها في فرع ${branch}: ${n}.`, time: 'اليوم أو قبله' }
        : { title: 'Assets due for maintenance', body: `${n} ${n === 1 ? 'asset is' : 'assets are'} due at ${branch}.`, time: 'Today or before' };
    }
    case 'accounting.budget_reached': {
      const n = item.count ?? 0;
      const passed = item.outCount ?? 0;
      return isArabic
        ? { title: passed > 0 ? 'ميزانيات تجاوزها الصرف' : 'ميزانيات قاربت الانتهاء', body: `الفئات في فرع ${branch} هذا الشهر: ${n}${passed > 0 ? `، منها ${passed} تجاوزت ميزانيتها` : ''}.`, time: 'هذا الشهر' }
        : { title: passed > 0 ? 'Budgets that were passed' : 'Budgets nearly spent', body: `Categories at ${branch} this month: ${n}${passed > 0 ? `, ${passed} over budget` : ''}.`, time: 'This month' };
    }
    case 'payroll.review_pending': {
      const when = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'رواتب تنتظر المراجعة', body: `حُسبت رواتب شهر في فرع ${branch} وتنتظر مراجعة شخص غير الذي حسبها.`, time: when }
        : { title: 'Payroll waiting for review', body: `A payroll month at ${branch} was calculated and waits for someone else to review it.`, time: when };
    }
    case 'payroll.approval_pending': {
      const when = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'رواتب تنتظر الاعتماد', body: `رُوجعت رواتب شهر في فرع ${branch} وتنتظر الاعتماد.`, time: when }
        : { title: 'Payroll waiting for approval', body: `A payroll month at ${branch} was reviewed and waits for approval.`, time: when };
    }
    case 'payroll.payment_pending': {
      const n = item.count ?? 0;
      const when = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'رواتب معتمدة لم تُصرف', body: `${n} ${n === 1 ? 'قسيمة معتمدة' : 'قسائم معتمدة'} في فرع ${branch} لم تُصرف بعد.`, time: when }
        : { title: 'Approved payroll not paid', body: `${n} approved ${n === 1 ? 'payslip is' : 'payslips are'} not paid yet at ${branch}.`, time: when };
    }
    case 'contracts.approval_pending': {
      const when = relativeTime(item.at, now, isArabic);
      const who = item.staffName ?? (isArabic ? 'موظف' : 'an employee');
      return isArabic
        ? { title: 'عقد ينتظر الاعتماد', body: `أُرسل إصدار من عقد ${who} للاعتماد. لا يعتمد أحد عقده بنفسه.`, time: when }
        : { title: 'Contract waiting for approval', body: `A version of ${who}'s contract was sent for approval. Nobody approves their own contract.`, time: when };
    }
    case 'whatsapp.messages_failed': {
      const n = item.count ?? 0;
      const newest = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'رسائل واتساب لم تُرسل', body: `${n === 1 ? 'رسالة واتساب واحدة فشل' : `${n} رسائل واتساب فشل`} إرسالها خلال آخر يوم. افتح رسائل واتساب لمعرفة السبب وإعادة الإرسال.`, time: `أحدثها ${newest}` }
        : { title: 'WhatsApp messages not sent', body: `${n === 1 ? 'One WhatsApp message' : `${n} WhatsApp messages`} failed to send in the last day. Open WhatsApp messages to see why and send again.`, time: `Newest ${newest}` };
    }
    // WA-010: how many wait, never who they are or what they wrote.
    case 'inbox.waiting': {
      const n = item.count ?? 0;
      const mine = item.mineCount ?? 0;
      const when = relativeTime(item.at, now, isArabic);
      const where = item.branchName
        ? (isArabic ? ` في فرع ${branch}` : ` at ${branch}`)
        : (isArabic ? ' من أرقام لا يُعرف فرعها بعد' : ' from contacts whose branch is not known yet');
      return isArabic
        ? { title: 'رسائل واتساب تنتظر الرد', body: `عدد المحادثات التي طال انتظارها${where}: ${n}${mine > 0 ? `، منها ${mine} مسندة إليك` : ''}.`, time: `أحدثها ${when}` }
        : { title: 'WhatsApp messages waiting for an answer', body: `Conversations waiting too long${where}: ${n}${mine > 0 ? `, ${mine} of them given to you` : ''}.`, time: `Latest ${when}` };
    }
    case 'members.follow_up_due': {
      const n = item.count ?? 0;
      const oldest = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'متابعات أعضاء مستحقة', body: `يوجد ${n} ${n === 1 ? 'متابعة لعضو' : 'متابعات لأعضاء'} موعدها اليوم أو فات في فرع ${branch}.`, time: `أقدمها ${oldest}` }
        : { title: 'Member follow-ups due', body: `${n} member ${n === 1 ? 'follow-up is' : 'follow-ups are'} due today or overdue at ${branch}.`, time: `Oldest ${oldest}` };
    }
    case 'bookings.waiting_confirmation': {
      const n = item.count ?? 0;
      const newest = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'حجوزات تنتظر التأكيد', body: `يوجد ${n} ${n === 1 ? 'حجز من تطبيق العضو' : 'حجوزات من تطبيق العضو'} في فرع ${branch} تنتظر تأكيد الاستقبال.`, time: `أحدثها ${newest}` }
        : { title: 'Bookings waiting to be confirmed', body: `${n} member-app ${n === 1 ? 'booking waits' : 'bookings wait'} for reception to confirm at ${branch}.`, time: `Newest ${newest}` };
    }
    case 'bookings.not_marked': {
      const n = item.count ?? 0;
      return isArabic
        ? { title: 'حجوزات اليوم لم يُسجَّل حضورها', body: `انتهى وقت ${n === 1 ? 'حجز واحد' : `${n} حجوزات`} اليوم في فرع ${branch} دون تسجيل «حضر» أو «لم يحضر».`, time: relativeTime(item.at, now, isArabic) }
        : { title: "Today's bookings not marked", body: `${n === 1 ? 'One booking' : `${n} bookings`} at ${branch} ended today without being marked done or no-show.`, time: relativeTime(item.at, now, isArabic) };
    }
    // CARE-01: complaints and suggestions. The case itself opens on its page, so no words of the member's stand here.
    case 'feedback.new':
    case 'feedback.overdue':
    case 'feedback.assigned': {
      const n = item.count ?? 0;
      const urgent = item.urgentCount ?? 0;
      const more = urgent > 0 ? (isArabic ? `، منها ${urgent} عاجلة` : `, ${urgent} of them urgent`) : '';
      const when = relativeTime(item.at, now, isArabic);
      if (item.kind === 'feedback.new') {
        return isArabic
          ? { title: 'شكاوى ومقترحات جديدة', body: `يوجد ${n} لم تبدأ متابعتها في فرع ${branch}${more}.`, time: `أحدثها ${when}` }
          : { title: 'New complaints and suggestions', body: `${n} waiting to be started at ${branch}${more}.`, time: `Newest ${when}` };
      }
      if (item.kind === 'feedback.overdue') {
        return isArabic
          ? { title: 'شكاوى ومقترحات تأخر الرد عليها', body: `يوجد ${n} مضى موعد الرد عليها في فرع ${branch}${more}.`, time: when }
          : { title: 'Complaints and suggestions overdue', body: `${n} at ${branch} passed the day to answer by${more}.`, time: when };
      }
      return isArabic
        ? { title: 'شكاوى ومقترحات مسندة إليك', body: `يوجد ${n} في فرع ${branch} تنتظر ردك${more}.`, time: `آخرها ${when}` }
        : { title: 'Complaints and suggestions given to you', body: `${n} at ${branch} waiting for your answer${more}.`, time: `Latest ${when}` };
    }
    // SHIFT-SWAP-01: how many, never who is away or why.
    case 'shifts.asked':
    case 'shifts.answered':
    case 'shifts.swap_waiting':
    case 'shifts.permit_waiting': {
      const n = item.count ?? 0;
      const when = relativeTime(item.at, now, isArabic);
      if (item.kind === 'shifts.asked') {
        return isArabic
          ? { title: 'زملاء ينتظرون ردك', body: `عدد طلبات تبديل الورديات الموجهة إليك في فرع ${branch}: ${n}.`, time: `آخرها ${when}` }
          : { title: 'Colleagues waiting for your answer', body: `Shift swap requests for you at ${branch}: ${n}.`, time: `Latest ${when}` };
      }
      if (item.kind === 'shifts.answered') {
        return isArabic
          ? { title: 'وصل رد على طلبات ورديتك', body: `عدد الردود في آخر 3 أيام في فرع ${branch}: ${n}.`, time: `آخرها ${when}` }
          : { title: 'Your shift requests were answered', body: `Answers in the last 3 days at ${branch}: ${n}.`, time: `Latest ${when}` };
      }
      if (item.kind === 'shifts.swap_waiting') {
        return isArabic
          ? { title: 'تبديل ورديات بانتظار موافقتك', body: `اتفق عليها الموظفون في فرع ${branch}، وعددها ${n}.`, time: `آخرها ${when}` }
          : { title: 'Shift swaps waiting for you', body: `Agreed between staff at ${branch}: ${n}.`, time: `Latest ${when}` };
      }
      return isArabic
        ? { title: 'أذونات بانتظار موافقتك', body: `عدد طلبات الإذن في فرع ${branch}: ${n}.`, time: `آخرها ${when}` }
        : { title: 'Permits waiting for you', body: `Permit requests at ${branch}: ${n}.`, time: `Latest ${when}` };
    }
    // TARGETS-01: a percentage and the days left. The amounts stay on the page, for whoever may see them.
    case 'targets.reached':
    case 'targets.branch_reached': {
      const percent = `${item.percent ?? 100}%`;
      const own = item.kind === 'targets.reached';
      return isArabic
        ? { title: own ? 'تحقق هدفك لهذا الشهر' : 'تحقق هدف الفرع لهذا الشهر', body: `${own ? 'بلغت مبيعاتك' : 'بلغت المبيعات'} ${percent} من الهدف في فرع ${branch}.`, time: 'هذا الشهر' }
        : { title: own ? 'You reached your target' : 'The branch reached its target', body: `${own ? 'Your sales are' : 'Sales are'} ${percent} of this month's target at ${branch}.`, time: 'This month' };
    }
    case 'targets.behind':
    case 'targets.branch_behind': {
      const percent = `${item.percent ?? 0}%`;
      const own = item.kind === 'targets.behind';
      const days = item.daysLeft ?? 0;
      const left = days <= 1
        ? (isArabic ? 'اليوم آخر يوم' : 'Today is the last day')
        : (isArabic ? `بقي ${days === 2 ? 'يومان' : days <= 10 ? `${days} أيام` : `${days} يوماً`}` : `${days} days left`);
      return isArabic
        ? { title: own ? 'مبيعاتك أقل من المتوقع لهدف الشهر' : 'مبيعات الفرع أقل من المتوقع لهدف الشهر', body: `تحقق ${percent} من ${own ? 'هدفك' : 'الهدف'} في فرع ${branch}.`, time: left }
        : { title: own ? 'Your sales are behind the target' : 'The branch is behind its target', body: `${percent} of ${own ? 'your target' : 'the target'} is sold at ${branch}.`, time: left };
    }
    case 'targets.not_set':
      return isArabic
        ? { title: 'أهداف هذا الشهر لم تُكتب', body: `كان لفرع ${branch} أهداف في الشهر السابق، وليس له أهداف هذا الشهر بعد.`, time: 'هذا الشهر' }
        : { title: "This month's targets are not written", body: `${branch} had targets last month and has none for this month yet.`, time: 'This month' };
    // TRN-TARGETS-01: a percentage or a number of trainers, and the days left. Never a bonus.
    case 'targets.trainer_reached': {
      const percent = `${item.percent ?? 100}%`;
      return isArabic
        ? { title: 'بلغت هدفك كمدرب لهذا الشهر', body: `إنجازك ${percent} من الهدف في فرع ${branch}.`, time: 'هذا الشهر' }
        : { title: 'You reached your trainer target', body: `You are at ${percent} of this month's target at ${branch}.`, time: 'This month' };
    }
    case 'targets.trainer_behind':
    case 'targets.trainers_behind': {
      const days = item.daysLeft ?? 0;
      const left = days <= 1
        ? (isArabic ? 'اليوم آخر يوم' : 'Today is the last day')
        : (isArabic ? `بقي ${days === 2 ? 'يومان' : days <= 10 ? `${days} أيام` : `${days} يوماً`}` : `${days} days left`);
      if (item.kind === 'targets.trainer_behind') {
        const percent = `${item.percent ?? 0}%`;
        return isArabic
          ? { title: 'إنجازك أقل من المتوقع لهدف الشهر', body: `بلغت ${percent} من هدفك كمدرب في فرع ${branch}.`, time: left }
          : { title: 'You are behind your trainer target', body: `You are at ${percent} of your target at ${branch}.`, time: left };
      }
      return isArabic
        ? { title: 'مدربون أقل من المتوقع لهدف الشهر', body: `عددهم في فرع ${branch}: ${item.count ?? 0}.`, time: left }
        : { title: 'Trainers behind their target', body: `At ${branch}: ${item.count ?? 0}.`, time: left };
    }
    case 'targets.trainers_not_set':
      return isArabic
        ? { title: 'أهداف المدربين لهذا الشهر لم تُكتب', body: `كان لمدربي فرع ${branch} أهداف في الشهر السابق، وليس لهم أهداف هذا الشهر بعد.`, time: 'هذا الشهر' }
        : { title: "This month's trainer targets are not written", body: `The trainers at ${branch} had targets last month and have none for this month yet.`, time: 'This month' };
    // REVIEWS-01: that there is a review, never its score or its words.
    case 'reviews.shared': {
      const month = monthName(item.month, isArabic);
      const when = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'تقييمك الشهري جاهز للقراءة', body: `شاركت الإدارة معك تقييم ${month} في فرع ${branch}.`, time: `وصل ${when}` }
        : { title: 'Your monthly review is ready to read', body: `The management shared your review for ${month} at ${branch}.`, time: `Shared ${when}` };
    }
    case 'reviews.missing': {
      const month = monthName(item.month, isArabic);
      return isArabic
        ? { title: 'تقييمات لم تكتمل', body: `عدد من لم تتم مشاركة تقييم ${month} معهم في فرع ${branch}: ${item.count ?? 0}.`, time: 'عن الشهر السابق' }
        : { title: 'Reviews not finished', body: `Employees at ${branch} without a shared review for ${month}: ${item.count ?? 0}.`, time: 'For last month' };
    }
    case 'reviews.replied': {
      const when = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'ردود على التقييمات', body: `عدد من كتبوا رداً على تقييمهم في فرع ${branch}: ${item.count ?? 0}.`, time: `آخرها ${when}` }
        : { title: 'Replies to reviews', body: `Employees at ${branch} who replied to their review: ${item.count ?? 0}.`, time: `Latest ${when}` };
    }
    // POINTS-01: which badge and why are on the page.
    case 'points.given': {
      const when = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'مُنحت شارة جديدة', body: `الشارة وسببها في صفحة نقاطك لشهر ${monthName(item.month, true)} في فرع ${branch}.`, time: `وصلت ${when}` }
        : { title: 'You were given a badge', body: `See which one and why on your points page for ${monthName(item.month, false)} at ${branch}.`, time: `Given ${when}` };
    }
    case 'points.month': {
      const month = monthName(item.month, isArabic);
      return isArabic
        ? { title: 'اكتملت نقاط الشهر', body: `نقاطك وشاراتك لشهر ${month} في فرع ${branch} جاهزة.`, time: 'عن الشهر السابق' }
        : { title: 'The points of the month are complete', body: `Your points and badges for ${month} at ${branch} are ready.`, time: 'For last month' };
    }
    // ADV-01: the amount stays on the page.
    case 'advances.approved':
    case 'advances.rejected':
    case 'advances.paid': {
      const month = monthName(item.month, isArabic);
      const when = relativeTime(item.at, now, isArabic);
      if (item.kind === 'advances.approved') {
        return isArabic
          ? { title: 'تمت الموافقة على سلفتك', body: `تنتظر سلفتك من راتب ${month} الصرف في فرع ${branch}.`, time: `وافقت الإدارة ${when}` }
          : { title: 'Your advance was approved', body: `Your advance from the salary of ${month} waits to be paid at ${branch}.`, time: `Approved ${when}` };
      }
      if (item.kind === 'advances.paid') {
        return isArabic
          ? { title: 'صُرفت سلفتك', body: `تُخصم من راتب ${month} في فرع ${branch}.`, time: `صُرفت ${when}` }
          : { title: 'Your advance was paid', body: `It is taken from the salary of ${month} at ${branch}.`, time: `Paid ${when}` };
      }
      return isArabic
        ? { title: 'لم تتم الموافقة على سلفتك', body: `السبب في صفحة السلف. الطلب من راتب ${month} في فرع ${branch}.`, time: `قررت الإدارة ${when}` }
        : { title: 'Your advance was not approved', body: `The reason is on the advances page. It was for the salary of ${month} at ${branch}.`, time: `Decided ${when}` };
    }
    case 'advances.waiting':
    case 'advances.to_pay': {
      const when = relativeTime(item.at, now, isArabic);
      const waiting = item.kind === 'advances.waiting';
      return isArabic
        ? { title: waiting ? 'سلف بانتظار الموافقة' : 'سلف بانتظار الصرف', body: `عددها في فرع ${branch}: ${item.count ?? 0}.`, time: `آخرها ${when}` }
        : { title: waiting ? 'Advances waiting for approval' : 'Advances waiting to be paid', body: `At ${branch}: ${item.count ?? 0}.`, time: `Latest ${when}` };
    }
    // PAY-EXTRAS-01: how many days or allowances, never how much they are worth.
    case 'overtime.decided': {
      const when = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'صدر الرد على عملك الإضافي', body: `أيام صدر فيها قرار في فرع ${branch}: ${item.count ?? 0}. المدة والسبب في صفحة البدلات والإضافي.`, time: `آخر قرار ${when}` }
        : { title: 'Your overtime was decided', body: `Days decided at ${branch}: ${item.count ?? 0}. The time and the reason are on the allowances and overtime page.`, time: `Latest ${when}` };
    }
    case 'overtime.waiting': {
      const when = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'عمل إضافي ينتظر الموافقة', body: `الأيام المنتظرة في فرع ${branch}: ${item.count ?? 0}. لا تدخل الراتب قبل الموافقة.`, time: `آخرها ${when}` }
        : { title: 'Overtime waiting for approval', body: `Days waiting at ${branch}: ${item.count ?? 0}. They are not paid before an approval.`, time: `Latest ${when}` };
    }
    case 'allowances.waiting': {
      const when = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'بدلات تنتظر الموافقة', body: `عددها في فرع ${branch}: ${item.count ?? 0}.`, time: `آخرها ${when}` }
        : { title: 'Allowances waiting for approval', body: `At ${branch}: ${item.count ?? 0}.`, time: `Latest ${when}` };
    }
    // TASKS-01: team tasks. The words of a task stay on its page.
    case 'tasks.assigned':
    case 'tasks.due':
    case 'tasks.overdue': {
      const n = item.count ?? 0;
      const urgent = item.urgentCount ?? 0;
      const late = item.lateCount ?? 0;
      const more = urgent > 0 ? (isArabic ? `، منها ${urgent} عاجلة` : `, ${urgent} of them urgent`) : '';
      const passed = late > 0 ? (isArabic ? `، منها ${late} تأخرت` : `, ${late} of them overdue`) : '';
      const when = relativeTime(item.at, now, isArabic);
      if (item.kind === 'tasks.due') {
        return isArabic
          ? { title: 'مهامك لليوم', body: `لديك ${n} من المهام موعدها اليوم أو قبله في فرع ${branch}${passed}.`, time: 'اليوم' }
          : { title: 'Your tasks for today', body: `${n} at ${branch} due today or before${passed}.`, time: 'Today' };
      }
      if (item.kind === 'tasks.overdue') {
        return isArabic
          ? { title: 'مهام الفريق المتأخرة', body: `يوجد ${n} مضى موعدها في فرع ${branch}${more}.`, time: when }
          : { title: 'Team tasks overdue', body: `${n} at ${branch} passed their day${more}.`, time: when };
      }
      return isArabic
        ? { title: 'مهام مسندة إليك', body: `يوجد ${n} في فرع ${branch} لم تُنجز بعد${more}.`, time: `آخرها ${when}` }
        : { title: 'Tasks given to you', body: `${n} at ${branch} not done yet${more}.`, time: `Latest ${when}` };
    }
    case 'people.new_applicants': {
      const n = item.count ?? 0;
      return isArabic
        ? { title: 'متقدمون جدد', body: `${n === 1 ? 'متقدم واحد لوظيفة' : `${n} متقدمين لوظائف`} في فرع ${branch} لم يُنظر في ${n === 1 ? 'طلبه' : 'طلباتهم'} بعد.`, time: `أحدثهم ${relativeTime(item.at, now, isArabic)}` }
        : { title: 'New applicants', body: `${n === 1 ? 'One applicant' : `${n} applicants`} for a job at ${branch} ${n === 1 ? 'has' : 'have'} not been looked at yet.`, time: `Newest ${relativeTime(item.at, now, isArabic)}` };
    }
    case 'people.documents_expiring': {
      const n = item.count ?? 0;
      const out = item.outCount ?? 0;
      return isArabic
        ? { title: 'مستندات موظفين تنتهي', body: `${n === 1 ? 'مستند واحد' : `${n} مستندات`} لموظفي فرع ${branch} انتهى أو ينتهي خلال 30 يوماً${out > 0 ? `، منها ${out} انتهى` : ''}.`, time: relativeTime(item.at, now, isArabic) }
        : { title: 'Staff documents ending', body: `${n === 1 ? 'One staff document' : `${n} staff documents`} at ${branch} ended or ${n === 1 ? 'ends' : 'end'} within 30 days${out > 0 ? `, ${out} already ended` : ''}.`, time: relativeTime(item.at, now, isArabic) };
    }
    case 'people.training_overdue': {
      const n = item.count ?? 0;
      return isArabic
        ? { title: 'تدريب متأخر', body: `${n === 1 ? 'تدريب واحد مضى موعد إنهائه' : `${n} تدريبات مضى موعد إنهائها`} في فرع ${branch}.`, time: relativeTime(item.at, now, isArabic) }
        : { title: 'Late training', body: `${n === 1 ? 'One course' : `${n} courses`} at ${branch} ${n === 1 ? 'is' : 'are'} past the date to finish.`, time: relativeTime(item.at, now, isArabic) };
    }
    case 'people.training_reported': {
      const n = item.count ?? 0;
      return isArabic
        ? { title: 'تدريب ينتظر التأكيد', body: `${n === 1 ? 'موظف واحد أبلغ أنه أنهى تدريبه' : `${n} موظفين أبلغوا أنهم أنهوا تدريبهم`} في فرع ${branch}.`, time: relativeTime(item.at, now, isArabic) }
        : { title: 'Training to confirm', body: `${n === 1 ? 'One employee' : `${n} employees`} at ${branch} said they finished their training.`, time: relativeTime(item.at, now, isArabic) };
    }
    case 'stock.transfer_incoming': {
      const n = item.count ?? 0;
      const newest = relativeTime(item.at, now, isArabic);
      return isArabic
        ? { title: 'بضاعة في الطريق', body: `${n === 1 ? 'نقل واحد' : `${n} عمليات نقل`} إلى فرع ${branch} من فرع آخر ${n === 1 ? 'ينتظر' : 'تنتظر'} الاستلام.`, time: `أحدثها ${newest}` }
        : { title: 'Goods on their way', body: `${n === 1 ? 'One transfer' : `${n} transfers`} from another branch ${n === 1 ? 'waits' : 'wait'} to be received at ${branch}.`, time: `Newest ${newest}` };
    }
    case 'stock.low': {
      const n = item.count ?? 0;
      const out = item.outCount ?? 0;
      return isArabic
        ? { title: 'مخزون منخفض', body: `${n === 1 ? 'منتج واحد' : `${n} منتجات`} في فرع ${branch} نفد أو وصل إلى حد إعادة الطلب${out > 0 ? `، منها ${out} نفد تماماً` : ''}.`, time: relativeTime(item.at, now, isArabic) }
        : { title: 'Low stock', body: `${n === 1 ? 'One product' : `${n} products`} at ${branch} ${n === 1 ? 'is' : 'are'} out of stock or at the reorder level${out > 0 ? `, ${out} fully out` : ''}.`, time: relativeTime(item.at, now, isArabic) };
    }
    default:
      return isArabic
        ? { title: 'تنبيه جديد', body: branch ? `تنبيه جديد في فرع ${branch}.` : 'تنبيه جديد في النظام.', time: relativeTime(item.at, now, isArabic) }
        : { title: 'New alert', body: branch ? `A new alert at ${branch}.` : 'A new alert in the system.', time: relativeTime(item.at, now, isArabic) };
  }
}

type BellProps = { isArabic: boolean; onOpen: (route: string) => void };

/** Below this width the panel is a sheet across the screen under the top bar, not a dropdown. */
export const PHONE_MAX_WIDTH = 640;
const PANEL_EDGE = 8;
const DROPDOWN_WIDTH = 416;

type Placement = { phone: boolean; top: number; left?: number; right?: number };

/** Where the panel sits: a dropdown under the bell, a sheet on a phone, or the whole screen for "show all". */
export function panelStyle(placement: Placement, expanded: boolean): CSSProperties {
  if (expanded) {
    const inset = placement.phone ? PANEL_EDGE : 24;
    return { top: inset, bottom: inset, left: inset, right: inset };
  }
  if (placement.phone) {
    return { top: placement.top, left: PANEL_EDGE, right: PANEL_EDGE, maxHeight: `calc(100dvh - ${placement.top + PANEL_EDGE}px)` };
  }
  return {
    top: placement.top,
    width: `min(${DROPDOWN_WIDTH}px, calc(100vw - ${2 * PANEL_EDGE}px))`,
    maxHeight: `calc(100dvh - ${placement.top + PANEL_EDGE * 2}px)`,
    ...(placement.left !== undefined ? { left: placement.left } : {}),
    ...(placement.right !== undefined ? { right: placement.right } : {}),
  };
}

export default function NotificationBell({ isArabic, onOpen }: BellProps) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [readFilter, setReadFilter] = useState<ReadFilter>('all');
  const [branchFilter, setBranchFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [data, setData] = useState<NotificationsResponse | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [busy, setBusy] = useState(false);
  const [placement, setPlacement] = useState<Placement>({ phone: false, top: 0 });
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await apiRequest<NotificationsResponse>('/notifications');
      if (request !== requestRef.current) return;
      setData(result);
      setStatus('ready');
    } catch {
      if (request !== requestRef.current) return;
      setStatus('failed');
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = globalThis.setInterval(() => { void load(); }, NOTIFICATION_REFRESH_MS);
    function onFocus() { void load(); }
    window.addEventListener('focus', onFocus);
    // LIVE-SYNC-01: also catch up as soon as the connection comes back.
    const unregister = registerRefresher(load);
    return () => {
      globalThis.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      unregister();
    };
  }, [load]);

  // DASH-LOOK-01: the dashboard's notifications panel shows the same alerts, read once.
  useEffect(() => { publishNotifications(data); }, [data]);
  useEffect(() => () => publishNotifications(null), []);

  // The panel lives on the page body, not inside the top bar: the bar's blurred background makes it the box that
  // "fixed" children are placed in, which squeezed the full view into the bar and let the dropdown run off a phone.
  const place = useCallback(() => {
    const bell = rootRef.current?.getBoundingClientRect();
    if (!bell) return;
    const phone = window.innerWidth < PHONE_MAX_WIDTH;
    const top = Math.round(bell.bottom + 8);
    if (phone) {
      setPlacement({ phone: true, top });
      return;
    }
    const rtl = getComputedStyle(rootRef.current as HTMLElement).direction === 'rtl';
    // The panel's far edge lines up with the bell, but never past the screen.
    const furthest = Math.max(PANEL_EDGE, window.innerWidth - DROPDOWN_WIDTH - PANEL_EDGE);
    setPlacement(rtl
      ? { phone: false, top, left: Math.min(furthest, Math.max(PANEL_EDGE, Math.round(bell.left))) }
      : { phone: false, top, right: Math.min(furthest, Math.max(PANEL_EDGE, Math.round(window.innerWidth - bell.right))) });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, place]);

  // On a phone, and in the full view, the panel covers the page: keep the page behind it from scrolling.
  const covering = open && (expanded || placement.phone);
  useEffect(() => {
    if (!covering) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [covering]);

  useEffect(() => {
    if (!open) return;
    function closeOnOutside(event: PointerEvent) {
      const target = event.target as Node | null;
      if (!rootRef.current?.contains(target) && !panelRef.current?.contains(target)) close();
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') close();
    }
    window.addEventListener('pointerdown', closeOnOutside);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutside);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  function close() {
    setOpen(false);
    setExpanded(false);
  }

  // LIVE-SYNC-01: a card shows read at once and turns back to unread if the server refuses.
  async function mark(path: string, keys?: string[]) {
    setBusy(true);
    const request = ++requestRef.current;
    const flipped = (data?.items ?? []).filter((item) => !item.read && (keys ? keys.includes(item.key) : true)).map((item) => item.key);
    const setRead = (read: boolean) => (current: NotificationsResponse | null): NotificationsResponse | null => current && {
      ...current,
      items: current.items.map((item) => (flipped.includes(item.key) ? { ...item, read } : item)),
      unreadCount: Math.max(0, current.unreadCount + (read ? -flipped.length : flipped.length)),
    };
    try {
      await runOptimistic(setData, setRead(true), setRead(false), async () => {
        const result = await apiRequest<NotificationsResponse>(path, { method: 'POST', body: keys ? { keys } : undefined });
        if (request === requestRef.current) {
          setData(result);
          setStatus('ready');
        }
      });
    } catch {
      // The card is back to unread; the next look shows the server's state.
    } finally {
      setBusy(false);
    }
  }

  function act(item: NotificationItem, route: string) {
    close();
    if (!item.read) void mark('/notifications/read', [item.key]);
    onOpen(route);
  }

  const now = new Date();
  const unread = data?.unreadCount ?? 0;
  const items = data?.items ?? [];
  const sortedItems = items
    .map((item, sourceIndex) => ({ item, sourceIndex, timestamp: Date.parse(item.at) }))
    .sort((a, b) => {
      const aValid = Number.isFinite(a.timestamp);
      const bValid = Number.isFinite(b.timestamp);
      if (aValid !== bValid) return aValid ? -1 : 1;
      if (aValid && bValid && a.timestamp !== b.timestamp) return b.timestamp - a.timestamp;
      // Invalid/equal timestamps retain the server's source order deterministically.
      return a.sourceIndex - b.sourceIndex;
    })
    .map(({ item }) => item);
  const branches = [...new Map(items.filter((item) => item.branchId && item.branchName)
    .map((item) => [item.branchId as string, item.branchName as string])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], isArabic ? 'ar' : 'en'));
  const query = search.trim().toLocaleLowerCase(isArabic ? 'ar' : 'en');
  const shown = sortedItems.filter((item) => {
    if (!matchesNotificationFilter(item, filter)) return false;
    if (readFilter === 'unread' && item.read) return false;
    if (readFilter === 'read' && !item.read) return false;
    if (branchFilter !== 'all' && item.branchId !== branchFilter) return false;
    if (query) {
      const copy = notificationCopy(item, isArabic, now);
      const haystack = [copy.title, copy.body, item.branchName ?? ''].join(' ').toLocaleLowerCase(isArabic ? 'ar' : 'en');
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
  const visible = expanded ? shown : shown.slice(0, NOTIFICATION_PREVIEW_COUNT);
  const countOf = (id: Filter) => items.filter((item) => matchesNotificationFilter(item, id)).length;
  const visibleUnreadKeys = visible.filter((item) => !item.read).map((item) => item.key);
  const badge = unread > 99 ? '99+' : String(unread);
  const label = isArabic
    ? (unread > 0 ? `الإشعارات: ${unread} غير مقروء` : 'الإشعارات')
    : (unread > 0 ? `Notifications: ${unread} unread` : 'Notifications');
  // UI-ICONS-03: the solid bell from the icon registry; the counter beside it already says whether anything is unread.
  const BellIcon = APP_ICONS.notifications.icon;
  const More = isArabic ? ChevronLeft : ChevronRight;

  // Nothing to show until the server says this reader receives some kind of alert.
  if (!open && (!data || (data.receiving !== undefined && data.receiving.length === 0))) return null;

  return (
    <div className="relative" ref={rootRef}>
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={label}
        className="icon-button relative"
        onClick={() => {
          if (open) close();
          else {
            setOpen(true);
            void load();
          }
        }}
        type="button"
      >
        <BellIcon className="h-5 w-5" aria-hidden="true" />
        {unread > 0 && <span aria-hidden="true" className="notification-badge tabular-nums">{badge}</span>}
      </button>

      {open && createPortal(
        <div
          aria-label={isArabic ? 'مركز الإشعارات' : 'Notification centre'}
          className={`notification-panel fixed z-50 flex flex-col overflow-hidden rounded-3xl border shadow-2xl ${expanded ? 'notification-panel-full' : ''} ${placement.phone ? 'notification-panel-phone' : ''}`}
          data-layout={expanded ? 'full' : placement.phone ? 'phone' : 'dropdown'}
          dir={isArabic ? 'rtl' : 'ltr'}
          ref={panelRef}
          role="dialog"
          style={panelStyle(placement, expanded)}
        >
          <div className="notification-head flex items-center gap-3 px-4 py-3">
            <IconFrame name="notifications" size="md" />
            <div className="min-w-0 flex-1">
              <p className="text-lg font-extrabold">{isArabic ? 'الإشعارات' : 'Notifications'}</p>
              <p className="text-sm text-slate-500"><span className="notification-unread-count font-extrabold">{unread}</span> {isArabic ? 'غير مقروء' : 'unread'}</p>
            </div>
            <button
              aria-label={isArabic ? 'تحديث الإشعارات' : 'Refresh notifications'}
              className="notification-square-button"
              disabled={status === 'loading' || busy}
              onClick={() => { setStatus('loading'); void load(); }}
              title={isArabic ? 'تحديث الإشعارات' : 'Refresh notifications'}
              type="button"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              aria-label={isArabic ? 'تعليم الكل كمقروء' : 'Mark all read'} 
              className="notification-square-button"
              disabled={busy || unread === 0}
              onClick={() => void mark('/notifications/read-all')}
              title={isArabic ? 'تعليم الكل كمقروء' : 'Mark all read'}
              type="button"
            >
              <CheckCheck className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div aria-label={isArabic ? 'تصنيف الإشعارات' : 'Notification categories'}  className="flex flex-wrap gap-2 border-y border-slate-100 bg-white px-4 py-3" role="group">
            {FILTERS.filter((option) => option.id === 'all' || filter === option.id || countOf(option.id) > 0).map((option) => {
              const Icon = option.icon;
              const active = filter === option.id;
              return (
                <button aria-pressed={active} className="notification-chip" data-active={active ? 'true' : 'false'} key={option.id} onClick={() => setFilter(option.id)} type="button">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{isArabic ? option.ar : option.en}</span>
                  <span className="notification-chip-count">{countOf(option.id)}</span>
                </button>
              );
            })}
          </div>

          <div className="grid gap-2 border-b border-slate-100 bg-white px-4 py-3">
            <label className="relative block">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                aria-label={isArabic ? 'البحث في الإشعارات' : 'Search notifications'}
                enterKeyHint="search"
                className="form-control w-full ps-9!"
                onChange={(event) => setSearch(event.target.value)}
                placeholder={isArabic ? 'ابحث في العنوان أو التفاصيل أو الفرع…' : 'Search title, details or branch…'}
                type="search"
                value={search}
              />
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto] sm:items-center">
              <div aria-label={isArabic ? 'حالة القراءة' : 'Read status'} className="flex flex-wrap gap-2" role="group">
                {READ_FILTERS.map((option) => (
                  <button aria-pressed={readFilter === option.id} className="notification-chip" data-active={readFilter === option.id ? 'true' : 'false'} key={option.id} onClick={() => setReadFilter(option.id)} type="button">
                    {isArabic ? option.ar : option.en}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                <span>{isArabic ? 'الفرع' : 'Branch'}</span>
                <select aria-label={isArabic ? 'تصفية حسب الفرع' : 'Filter by branch'} className="form-control min-w-32" onChange={(event) => setBranchFilter(event.target.value)} value={branchFilter}>
                  <option value="all">{isArabic ? 'كل الفروع' : 'All branches'}</option>
                  {branches.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            </div>
            {visibleUnreadKeys.length > 0 && (
              <div className="flex justify-end">
                <button className="text-xs font-bold text-slate-600 underline-offset-4 hover:underline disabled:opacity-50" disabled={busy} onClick={() => void mark('/notifications/read', visibleUnreadKeys)} type="button">
                  {isArabic ? 'تعليم الظاهر كمقروء' : 'Mark visible as read'}
                </button>
              </div>
            )}
          </div>

          <div className="notification-list min-h-0 flex-1 overflow-y-auto px-3 pb-3">
            <p className="px-2 py-3 text-sm font-bold text-slate-600">{isArabic ? 'يحتاج انتباهك' : 'Needs your attention'}</p>
            {status === 'loading' && !data && <p className="px-3 py-6 text-center text-sm text-slate-500" role="status">{isArabic ? 'جارٍ تحميل الإشعارات…' : 'Loading notifications…'}</p>}
            {status === 'failed' && (
              <div className="px-3 py-4 text-center text-sm text-rose-700" role="alert">
                <p>{isArabic ? 'تعذر تحميل الإشعارات.' : 'Notifications could not be loaded.'}</p>
                <button className="mt-3 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold hover:bg-slate-50" onClick={() => { setStatus('loading'); void load(); }} type="button">
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  {isArabic ? 'إعادة المحاولة' : 'Try again'}
                </button>
              </div>
            )}
            {status === 'ready' && items.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-slate-500">{isArabic ? 'لا توجد إشعارات هنا الآن.' : 'Nothing here right now.'}</p>
            )}
            {status === 'ready' && items.length > 0 && shown.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-slate-500">{isArabic ? 'لا توجد نتائج تطابق عوامل التصفية.' : 'No notifications match these filters.'}</p>
            )}
            {data && visible.length > 0 && (
              <ul className="space-y-2">
                {visible.map((item) => {
                  const Icon = notificationIcon(item);
                  const copy = notificationCopy(item, isArabic, now);
                  const actions = notificationActions(item, isArabic);
                  return (
                    <li className="notification-card rounded-2xl border p-3" data-category={item.category} data-kind={item.kind} data-read={item.read ? 'true' : 'false'} key={item.key}>
                      <div className="flex items-start gap-3">
                        <span className="notification-icon grid h-11 w-11 shrink-0 place-items-center rounded-xl"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                        <div className="min-w-0 flex-1">
                          <p className={`text-[15px] leading-6 ${item.read ? 'font-bold text-slate-600' : 'font-extrabold text-slate-900'}`} dir="auto">{copy.title}</p>
                          <p className="mt-1 text-sm leading-6 text-slate-700" dir="auto">{copy.body}</p>
                          <p className="mt-1.5 flex items-center gap-1 text-xs text-slate-500"><Clock3 className="h-3.5 w-3.5" aria-hidden="true" />{copy.time}</p>
                        </div>
                        <div className="flex shrink-0 flex-col items-center gap-2">
                          {!item.read && <span className="notification-dot"><span className="sr-only">{isArabic ? 'غير مقروء' : 'Unread'}</span></span>}
                          <button
                            aria-label={isArabic ? `تعليم كمقروء: ${copy.title}` : `Mark read: ${copy.title}`}
                            className="notification-square-button"
                            disabled={busy || item.read}
                            onClick={() => void mark('/notifications/read', [item.key])}
                            type="button"
                          >
                            <Check className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      {actions.length > 0 && (
                        <div className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))` }}>
                          {actions.map((action) => {
                            const ActionIcon = action.icon;
                            return (
                              <button className="notification-action" key={action.id} onClick={() => act(item, action.route)} type="button">
                                <ActionIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>{action.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {data?.truncated && expanded && (
              <p className="px-2 pt-3 text-xs text-slate-500">{isArabic ? 'القائمة طويلة؛ قائمة التجديد تعرض باقي الاشتراكات.' : 'The list is long; the renewals list shows the rest.'}</p>
            )}
          </div>

          {(expanded || shown.length > NOTIFICATION_PREVIEW_COUNT) && (
            <button className="notification-footer flex items-center justify-between gap-3 border-t border-slate-100 bg-white px-4 py-3 text-start font-bold" onClick={() => setExpanded((value) => !value)} type="button">
              <span>{expanded ? (isArabic ? 'عرض أقل' : 'Show less') : (isArabic ? `عرض جميع الإشعارات (${shown.length})` : `Show all notifications (${shown.length})`)}</span>
              <span className="notification-footer-arrow grid h-9 w-9 place-items-center rounded-xl"><More className="h-5 w-5" aria-hidden="true" /></span>
            </button>
          )}
        </div>,
        // The app's root keeps the club colours and direction; the top bar's blur stays out of the way.
        rootRef.current?.closest<HTMLElement>('[data-accent-mode]') ?? document.body,
      )}
    </div>
  );
}
