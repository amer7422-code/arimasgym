import { useState } from 'react';
import { ScrollText } from '../../shared/ui/solidGlyphs';
import { Button } from '../../shared/ui/Controls';
import { ApiError, apiRequest } from '../../api/client';
import { formatCurrency } from '../../shared/formatters';
import { newIdempotencyKey } from '../hr/hrShared';
import { allowedActions } from './TransferRequestBox';
import type { CancelRefund } from './CancelSubscriptionForm';

// SUB-CANCEL-02: a cancel request waiting for approval, on the subscription's card. The subscription stays as it is
// until the final approval cancels it with the settings of that day. The buttons follow the same rules as the server
// (which checks them all again): nobody approves or rejects their own request, the first and final approvals come
// from two people, and the requester or a final approver can withdraw it.

export type PendingCancel = {
  id: string;
  status: 'PENDING_FIRST' | 'PENDING_FINAL';
  reason: string | null;
  estimatedCredit: string;
  estimatedFee: string;
  currency: string;
  requestedById: string;
  requestedAt: string;
  firstApprovedById: string | null;
};

type ApproveResult = { result: { credit: string; fee: string; refund: CancelRefund | null } | null };

type Props = {
  request: PendingCancel;
  currentUserId: string | null;
  canApproveFirst: boolean;
  canApproveFinal: boolean;
  disabled: boolean;
  isArabic: boolean;
  onDone: (message: string) => Promise<void>;
};

export default function CancelRequestBox({ request, currentUserId, canApproveFirst, canApproveFinal, disabled, isArabic, onDone }: Props) {
  const w = words(isArabic);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const money = (value: string) => formatCurrency(value, request.currency, locale);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const may = allowedActions(request, currentUserId, canApproveFirst, canApproveFinal);

  async function act(action: 'approve' | 'reject' | 'withdraw') {
    setBusy(true);
    setError(null);
    try {
      const path = `/subscriptions/cancel-requests/${request.id}/${action}`;
      let message: string;
      if (action === 'approve') {
        const done = await apiRequest<ApproveResult>(path, { method: 'POST', body: {}, headers: { 'Idempotency-Key': key } });
        message = request.status === 'PENDING_FIRST' || !done.result
          ? w.firstApproved
          : w.approved(money(done.result.credit), money(done.result.fee), done.result.refund ? money(done.result.refund.amount) : null);
      } else {
        await apiRequest(path, { method: 'POST', body: action === 'reject' ? { note: note.trim() } : {} });
        message = action === 'reject' ? w.rejected : w.withdrawn;
      }
      await onDone(message);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status >= 400 && reason.status < 500) setKey(newIdempotencyKey());
      setError(reason instanceof ApiError ? reason.message : w.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3" data-testid="cancel-request">
      <p className="text-sm font-bold">
        <ScrollText className="me-1 inline h-4 w-4" aria-hidden="true" />
        {w.waiting}
      </p>
      <p className="text-xs text-slate-600">
        {request.status === 'PENDING_FIRST' ? w.stepFirst : w.stepFinal}
        {request.reason ? ` · ${request.reason}` : ''}
      </p>
      <p className="text-xs tabular-nums text-slate-600">{w.estimate(money(request.estimatedCredit), money(request.estimatedFee))}</p>
      {currentUserId !== null && currentUserId === request.requestedById && <p className="text-xs text-slate-500">{w.yours}</p>}
      {rejecting ? (
        <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void act('reject'); }}>
          <label className="block space-y-1">
            <span className="text-xs font-bold">{w.rejectNote}</span>
            <input className="form-control" maxLength={500} minLength={3} onChange={(event) => setNote(event.target.value)} required value={note} />
          </label>
          <div className="flex gap-2">
            <Button disabled={disabled || note.trim().length < 3} loading={busy} size="sm" type="submit" variant="danger">{w.confirmReject}</Button>
            <Button disabled={busy} onClick={() => setRejecting(false)} size="sm" variant="secondary">{w.back}</Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {may.approve && (
            <Button disabled={disabled} loading={busy} onClick={() => void act('approve')} size="sm">
              {request.status === 'PENDING_FIRST' ? w.approveFirst : w.approveFinal}
            </Button>
          )}
          {may.reject && <Button disabled={busy || disabled} onClick={() => { setRejecting(true); setNote(''); }} size="sm" variant="secondary">{w.reject}</Button>}
          {may.cancel && <Button disabled={busy || disabled} onClick={() => void act('withdraw')} size="sm" variant="tertiary">{w.withdraw}</Button>}
        </div>
      )}
      {error && <p className="rounded-xl bg-rose-50 p-2 text-xs text-rose-700" role="alert">{error}</p>}
    </div>
  );
}

function words(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    waiting: p('طلب إلغاء هذا الاشتراك بانتظار الموافقة', 'A cancel request for this subscription is waiting for approval'),
    stepFirst: p('بانتظار الموافقة الأولى', 'Waiting for the first approval'),
    stepFinal: p('بانتظار الموافقة النهائية', 'Waiting for the final approval'),
    estimate: (credit: string, fee: string) => (ar
      ? `التقدير يوم الطلب: يُعاد ${credit} ورسوم ${fee}. يُحسب المبلغ الفعلي يوم الموافقة.`
      : `Estimate on the day asked: ${credit} back and a ${fee} fee. The amounts are worked out again on approval.`),
    yours: p('أنت أرسلت هذا الطلب، ويوافق عليه شخص آخر.', 'You sent this request; someone else approves it.'),
    approveFirst: p('موافقة أولى', 'First approval'),
    approveFinal: p('موافقة وإلغاء', 'Approve and cancel'),
    reject: p('رفض', 'Reject'),
    withdraw: p('سحب الطلب', 'Withdraw request'),
    rejectNote: p('سبب الرفض', 'Why it is rejected'),
    confirmReject: p('تأكيد الرفض', 'Confirm rejection'),
    back: p('رجوع', 'Back'),
    firstApproved: p('تمت الموافقة الأولى، والطلب بانتظار الموافقة النهائية.', 'First approval given; the request waits for the final approval.'),
    approved: (credit: string, fee: string, refund: string | null) => (ar
      ? `أُلغي الاشتراك: أُعيد ${credit} رصيداً للعضو ورسوم ${fee}.${refund ? ` يمكن استرداد ${refund} من مدفوعات العضو.` : ''}`
      : `Subscription cancelled: ${credit} back as member credit and a ${fee} fee.${refund ? ` ${refund} can be refunded from the member's payments.` : ''}`),
    rejected: p('رُفض طلب الإلغاء.', 'Cancel request rejected.'),
    withdrawn: p('سُحب طلب الإلغاء.', 'Cancel request withdrawn.'),
    failed: p('تعذر تنفيذ الإجراء.', 'Could not complete the action.'),
  };
}
