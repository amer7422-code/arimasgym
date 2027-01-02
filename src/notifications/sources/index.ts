import { journalsWaitingSource } from './accounting';
import { budgetReachedSource, depreciationDueSource, maintenanceDueSource } from './finance-pages';
import { advancesToPaySource, advancesWaitingSource, ownAdvancesSource } from './advances';
import { staffAttendanceSource } from './attendance';
import { bookingsSource } from './bookings';
import { cashLeftOpenSource } from './cash';
import { contractsSource } from './contracts';
import { expensesPendingSource } from './expenses';
import { assignedFeedbackSource, branchFeedbackSource } from './feedback';
import { inboxWaitingSource } from './inbox';
import { leaveRequestsSource } from './leaves';
import { leadFollowUpsSource, memberFollowUpsSource } from './leads';
import { allowancesWaitingSource, overtimeDecidedSource, overtimeWaitingSource } from './pay-extras';
import { payrollSource } from './payroll';
import { ownPointsSource } from './points';
import { newApplicantsSource, staffDocumentsSource, staffTrainingSource } from './people';
import { ownShiftRequestsSource, permitsWaitingSource, swapsWaitingSource } from './shift-requests';
import { lowStockSource } from './stock';
import { incomingTransfersSource } from './stock-transfers';
import { subscriptionsSource } from './subscriptions';
import { transferFirstPendingSource, transferPendingSource } from './transfers';
import { cancelFirstPendingSource, cancelPendingSource } from './cancels';
import { branchReviewsSource, ownReviewSource } from './reviews';
import { branchTargetSource, ownTargetSource, targetsNotSetSource } from './targets';
import { branchTasksSource, ownTasksSource } from './tasks';
import { ownTrainerTargetSource, trainerTargetsNotSetSource, trainersBehindSource } from './trainer-targets';
import type { NotificationSource } from './types';
import { whatsappDisconnectedSource, whatsappFailedSource } from './whatsapp';

// NOTIF-HUB-01. Every feature that raises alerts in the bell, in the order its cards appear. To add one:
//   1. a receive kind in RECEIVE_KINDS (types.ts) with its notify.* permission in common/permissions.ts, its
//      Arabic label in the NOTIFICATIONS group of common/permission-info.ts and a catalog row in a migration;
//   2. a source file here, with the screen permission of the page its cards open;
//   3. its words and buttons in frontend/src/shared/NotificationBell.tsx (until then the bell shows a plain card).
// notification-sources.spec.ts refuses a kind without a switch, a switch without a source, and a key pattern
// that clashes with another source's.
export const NOTIFICATION_SOURCES: readonly NotificationSource[] = [
  cashLeftOpenSource,
  expensesPendingSource,
  journalsWaitingSource,
  depreciationDueSource,
  maintenanceDueSource,
  budgetReachedSource,
  whatsappDisconnectedSource,
  whatsappFailedSource,
  inboxWaitingSource,
  leadFollowUpsSource,
  memberFollowUpsSource,
  assignedFeedbackSource,
  branchFeedbackSource,
  ownTasksSource,
  branchTasksSource,
  ownTargetSource,
  branchTargetSource,
  targetsNotSetSource,
  ownTrainerTargetSource,
  trainersBehindSource,
  trainerTargetsNotSetSource,
  ownReviewSource,
  branchReviewsSource,
  ownPointsSource,
  subscriptionsSource,
  transferFirstPendingSource,
  transferPendingSource,
  cancelFirstPendingSource,
  cancelPendingSource,
  bookingsSource,
  staffAttendanceSource,
  leaveRequestsSource,
  ownShiftRequestsSource,
  swapsWaitingSource,
  permitsWaitingSource,
  newApplicantsSource,
  staffDocumentsSource,
  staffTrainingSource,
  ownAdvancesSource,
  advancesWaitingSource,
  advancesToPaySource,
  overtimeDecidedSource,
  overtimeWaitingSource,
  allowancesWaitingSource,
  payrollSource,
  contractsSource,
  lowStockSource,
  incomingTransfersSource,
];
