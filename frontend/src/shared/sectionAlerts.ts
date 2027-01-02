import type {
  KnownNotificationKind,
  NotificationItem,
} from "./NotificationBell";

// APPLE-08: the red count on a page's icon says how many unread alerts wait on that page. It reads the bell's own cards
// (notificationStore.ts), so it asks the server for nothing, follows the reader's role, and drops when a card is read.

/** The page where each alert is dealt with. A new kind of alert has to be placed here, or the type check fails. */
export const ALERT_SECTIONS: Readonly<Record<KnownNotificationKind, string>> = {
  "subscriptions.expiring": "expiring",
  "subscriptions.ended": "expiring",
  "subscriptions.freeze_used_up": "members",
  "subscriptions.instalment_due": "members",
  "subscriptions.instalment_overdue": "members",
  "subscriptions.transfer_first_pending": "approvals",
  "subscriptions.transfer_pending": "approvals",
  "subscriptions.cancel_first_pending": "approvals",
  "subscriptions.cancel_pending": "approvals",
  "leads.follow_up_due": "leads",
  "cash.session_left_open": "cash",
  "expenses.approval_pending": "expenses",
  "accounting.journal_waiting": "accounting",
  "accounting.depreciation_due": "assets",
  "accounting.maintenance_due": "assets",
  "accounting.budget_reached": "budgets",
  "whatsapp.account_disconnected": "whatsappAccounts",
  "whatsapp.messages_failed": "whatsappMessages",
  "inbox.waiting": "whatsappInbox",
  "attendance.late_today": "staffAttendance",
  "attendance.correction_pending": "staffAttendance",
  "members.follow_up_due": "followUps",
  "stock.low": "products",
  "stock.transfer_incoming": "inventory",
  "leaves.request_pending": "staffLeaves",
  "people.new_applicants": "people",
  "people.documents_expiring": "people",
  "people.training_overdue": "people",
  "people.training_reported": "people",
  "payroll.review_pending": "payroll",
  "payroll.approval_pending": "payroll",
  "payroll.payment_pending": "payroll",
  "contracts.approval_pending": "approvals",
  "bookings.waiting_confirmation": "serviceBookings",
  "bookings.not_marked": "serviceBookings",
  "feedback.new": "feedback",
  "feedback.overdue": "feedback",
  "feedback.assigned": "feedback",
  "tasks.assigned": "tasks",
  "tasks.due": "tasks",
  "tasks.overdue": "tasks",
  "shifts.asked": "shiftRequests",
  "shifts.answered": "shiftRequests",
  "shifts.swap_waiting": "shiftRequests",
  "shifts.permit_waiting": "shiftRequests",
  "targets.reached": "targets",
  "targets.behind": "targets",
  "targets.branch_reached": "targets",
  "targets.branch_behind": "targets",
  "targets.not_set": "targets",
  "targets.trainer_reached": "trainerTargets",
  "targets.trainer_behind": "trainerTargets",
  "targets.trainers_behind": "trainerTargets",
  "targets.trainers_not_set": "trainerTargets",
  "reviews.shared": "reviews",
  "reviews.missing": "reviews",
  "reviews.replied": "reviews",
  "points.given": "staffPoints",
  "points.month": "staffPoints",
  "advances.approved": "advances",
  "advances.rejected": "advances",
  "advances.paid": "advances",
  "advances.waiting": "advances",
  "advances.to_pay": "advances",
  "overtime.decided": "payExtras",
  "overtime.waiting": "payExtras",
  "allowances.waiting": "payExtras",
};

/** Unread alerts for each page. A page with none is left out, so no icon ever shows a zero. */
export function countSectionAlerts(
  items: readonly Pick<NotificationItem, "kind" | "read">[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) {
    if (item.read) continue;
    const section = (
      ALERT_SECTIONS as Readonly<Record<string, string | undefined>>
    )[item.kind];
    if (section) counts[section] = (counts[section] ?? 0) + 1;
  }
  return counts;
}

/** What the red circle shows: the bell's own rule, no more than two digits. */
export function alertCountText(count: number): string {
  return count > 99 ? "99+" : String(count);
}
