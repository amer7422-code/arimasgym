import { ApiError, apiRequest } from '../../api/client';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { newIdempotencyKey } from '../hr/hrShared';

// TRN-SESS-01: what the member's file and the trainer workspace share: the words of a refusal, and the one way to
// record a completed session, with its question first.

export type TrainerSessionEntry = {
  id: string;
  subscriptionId: string;
  planName: string;
  branchName: string;
  at: string;
  source: string;
  trainerName: string | null;
  recordedByName: string | null;
  reversedAt: string | null;
  reversedByName: string | null;
  reversalReason: string | null;
};

export type MemberTrainerSessions = {
  memberId: string;
  branchId: string;
  canReverse: boolean;
  subscriptions: {
    subscriptionId: string;
    planName: string;
    state: string;
    startDate: string;
    endDate: string;
    trainerId: string | null;
    trainerName: string | null;
    mode: 'ON_EACH_CHECK_IN' | 'ON_TRAINING_COMPLETION' | 'ONCE_PER_DAY';
    remaining: number;
    completedToday: number;
    canComplete: boolean;
    blockedReason: string | null;
  }[];
  entries: TrainerSessionEntry[];
};

export type TrainerSessionResult = {
  id: string;
  subscriptionId: string;
  remaining: number;
};

export const TRAINER_SESSION_WORDS: Record<string, { ar: string; en: string }> =
  {
    DEDUCTED_AT_CHECK_IN: {
      ar: 'جلسات هذه الباقة تُخصم مع تسجيل الحضور.',
      en: 'This package deducts its sessions at check-in.',
    },
    SUBSCRIPTION_FROZEN: {
      ar: 'الاشتراك مجمّد.',
      en: 'The subscription is frozen.',
    },
    NO_VALID_SUBSCRIPTION: {
      ar: 'الاشتراك غير ساري اليوم.',
      en: 'The subscription is not valid today.',
    },
    WAITING_FIRST_VISIT: {
      ar: 'سجّل حضور العضو أولاً، فاشتراكه يبدأ بأول حضور.',
      en: 'Check the member in first: the subscription starts on the first attendance.',
    },
    BRANCH_NOT_ALLOWED: {
      ar: 'الاشتراك لا يشمل هذا الفرع.',
      en: 'The subscription does not cover this branch.',
    },
    NO_TRAINER_SESSIONS: {
      ar: 'انتهى رصيد جلسات المدرب.',
      en: 'No trainer sessions are left.',
    },
    ALREADY_TODAY: {
      ar: 'سُجّلت جلسة لهذا الاشتراك اليوم.',
      en: 'A session was already recorded today.',
    },
    ALREADY_REVERSED: {
      ar: 'أُلغيت هذه الجلسة من قبل.',
      en: 'This session was already taken back.',
    },
    SUBSCRIPTION_CLOSED: {
      ar: 'الاشتراك مغلق، فلا يتغير رصيده.',
      en: 'The subscription is closed, so its balance cannot change.',
    },
  };

/** The server starts a refusal with its code: "NO_TRAINER_SESSIONS: …". */
function codeOf(error: unknown): string | null {
  return error instanceof ApiError
    ? (/^([A-Z_]+):/.exec(error.message)?.[1] ?? null)
    : null;
}

export function trainerSessionError(
  error: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  const words = TRAINER_SESSION_WORDS[codeOf(error) ?? ''];
  if (words) return isArabic ? words.ar : words.en;
  return error instanceof Error ? error.message : fallback;
}

type CompleteInput = {
  subscriptionId: string;
  branchId: string;
  memberName: string;
  remaining: number;
  isArabic: boolean;
};

/**
 * Asks, then records the session. Gives null when the person says no. The desk and the trainer may both record the
 * same session, so the server refuses a second one on the same day until the person says it is another session.
 */
export async function completeTrainerSession({
  subscriptionId,
  branchId,
  memberName,
  remaining,
  isArabic,
}: CompleteInput): Promise<TrainerSessionResult | null> {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const send = (again: boolean) =>
    apiRequest<TrainerSessionResult>(
      `/subscriptions/${encodeURIComponent(subscriptionId)}/trainer-sessions`,
      {
        method: 'POST',
        body: { branchId, ...(again ? { again: true } : {}) },
        headers: { 'Idempotency-Key': newIdempotencyKey() },
      },
    );
  const sure = await askConfirm({
    title: pick(
      `هل اكتملت جلسة ${memberName}؟`,
      `Did ${memberName} complete the session?`,
    ),
    message: pick(
      `تُخصم جلسة واحدة من رصيد المدرب. المتبقي الآن ${remaining}، وبعدها ${remaining - 1}.`,
      `One trainer session is deducted. ${remaining} left now, ${remaining - 1} after this.`,
    ),
    confirmLabel: pick('اكتملت الجلسة', 'Session completed'),
    cancelLabel: pick('رجوع', 'Back'),
  });
  if (!sure) return null;
  try {
    return await send(false);
  } catch (error) {
    if (codeOf(error) !== 'ALREADY_TODAY') throw error;
  }
  const another = await askConfirm({
    title: pick(
      'سُجّلت جلسة لهذا العضو اليوم',
      'A session was already recorded today',
    ),
    message: pick(
      'إن كانت هذه جلسة ثانية فسجّلها، وإلا فارجع حتى لا تُخصم الجلسة مرتين.',
      'Record this one only if it is a second session, so the same session is not deducted twice.',
    ),
    confirmLabel: pick('تسجيل جلسة ثانية', 'Record a second session'),
    cancelLabel: pick('رجوع', 'Back'),
  });
  return another ? send(true) : null;
}
