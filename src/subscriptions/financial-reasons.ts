import type { Prisma } from '@prisma/client';

// SUB-REASONS-01: Subscription settings → 10. Reasons for financial changes (owner said «نعم» to the proposal on
// 2026-12-24). One place for the ready-made reasons staff pick from when money changes. A list only suggests: staff
// may still write another reason. Refunds, credit notes, cancelled point-of-sale sales and seller changes always need
// a reason (their forms already require one); the discount and the instalment reschedule follow their mode.

export type ReasonMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
export const REASON_MODES: ReasonMode[] = ['HIDDEN', 'OPTIONAL', 'REQUIRED'];

export interface FinancialReasons {
  discountReasonMode: ReasonMode;
  discountReasons: string[];
  refundReasons: string[];
  creditNoteReasons: string[];
  saleCancelReasons: string[];
  sellerChangeReasons: string[];
  rescheduleReasonMode: ReasonMode;
  rescheduleReasons: string[];
}

export const DEFAULT_FINANCIAL_REASONS: FinancialReasons = {
  discountReasonMode: 'HIDDEN',
  discountReasons: [],
  refundReasons: [],
  creditNoteReasons: [],
  saleCancelReasons: [],
  sellerChangeReasons: [],
  rescheduleReasonMode: 'OPTIONAL',
  rescheduleReasons: [],
};

const mode = (value: string, fallback: ReasonMode): ReasonMode => (REASON_MODES.includes(value as ReasonMode) ? (value as ReasonMode) : fallback);

type Db = Pick<Prisma.TransactionClient, 'subscriptionSettings'>;

export async function readFinancialReasons(db: Db): Promise<FinancialReasons> {
  const s = await db.subscriptionSettings.findUnique({
    where: { id: 1 },
    select: {
      discountReasonMode: true, discountReasons: true, refundReasons: true, creditNoteReasons: true, saleCancelReasons: true,
      sellerChangeReasons: true, rescheduleReasonMode: true, rescheduleReasons: true,
    },
  });
  if (!s) return DEFAULT_FINANCIAL_REASONS;
  return {
    ...s,
    discountReasonMode: mode(s.discountReasonMode, 'HIDDEN'),
    rescheduleReasonMode: mode(s.rescheduleReasonMode, 'OPTIONAL'),
  };
}

// The reason to keep for a step with a mode: none while the mode hides it, and a problem when it is required and
// missing.
export function reasonFor(reasonMode: ReasonMode, given: string | undefined): { reason: string | null; problem: string | null } {
  const text = given?.trim() ?? '';
  if (reasonMode === 'HIDDEN') return { reason: null, problem: null };
  if (reasonMode === 'REQUIRED' && text.length < 2) return { reason: null, problem: 'A reason is required' };
  return { reason: text || null, problem: null };
}
