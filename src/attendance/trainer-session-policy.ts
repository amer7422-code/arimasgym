import type { BranchAccess, SubscriptionStatus, TrainerSessionDeductionMode } from '@prisma/client';
import { allowsBranch, subscriptionState } from '../subscriptions/state';

// Entry attendance and PT completion are separate events. Only the two explicitly
// attendance-triggered policies may consume a trainer session from a check-in.
export function shouldConsumeTrainerSessionOnCheckIn(
  mode: TrainerSessionDeductionMode,
  alreadyUsedToday: boolean,
): boolean {
  if (mode === 'ON_EACH_CHECK_IN') return true;
  if (mode === 'ONCE_PER_DAY') return !alreadyUsedToday;
  return false;
}

export type TrainerSessionDenial =
  | 'DEDUCTED_AT_CHECK_IN'
  | 'SUBSCRIPTION_FROZEN'
  | 'NO_VALID_SUBSCRIPTION'
  | 'WAITING_FIRST_VISIT'
  | 'BRANCH_NOT_ALLOWED'
  | 'NO_TRAINER_SESSIONS';

export interface TrainerSessionTerms {
  status: SubscriptionStatus;
  startDate: Date;
  endDate: Date;
  access: BranchAccess;
  allowedBranchIds: string[];
  awaitingFirstVisit: boolean;
  trainerSessionDeductionMode: TrainerSessionDeductionMode;
  remainingTrainerSessions: number | null;
}

// TRN-SESS-01: may a completed session be recorded on this subscription here today? Null means yes. Entry sessions
// left are not asked about: the check-in that brought the member to this session may have used the last one.
export function evaluateTrainerSessionCompletion(
  sub: TrainerSessionTerms,
  context: { today: string; branchId: string },
): TrainerSessionDenial | null {
  if (sub.trainerSessionDeductionMode !== 'ON_TRAINING_COMPLETION')
    return 'DEDUCTED_AT_CHECK_IN';
  const state = subscriptionState(sub, context.today);
  if (state === 'FROZEN') return 'SUBSCRIPTION_FROZEN';
  if (state !== 'ACTIVE') return 'NO_VALID_SUBSCRIPTION';
  if (sub.awaitingFirstVisit) return 'WAITING_FIRST_VISIT';
  if (!allowsBranch(sub, context.branchId)) return 'BRANCH_NOT_ALLOWED';
  if (!sub.remainingTrainerSessions || sub.remainingTrainerSessions <= 0)
    return 'NO_TRAINER_SESSIONS';
  return null;
}
