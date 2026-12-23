import { useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Handshake } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { newIdempotencyKey } from '../hr/hrShared';

// SUB-TRANSFER-02: a transfer request waiting for approval, on the giver's subscription card. The buttons follow the
// same rules as the server (which checks them all again): nobody approves or rejects their own request, the first
// and final approvals come from two people, and the requester or a final approver can withdraw it.

export type PendingTransfer = {
  id: string;
  status: 'PENDING_FIRST' | 'PENDING_FINAL';
  toMember: { id: string; memberNo: number; fullName: string };
  reason: string | null;
  requestedById: string;
  requestedAt: string;
  firstApprovedById: string | null;
};

type Props = {
  request: PendingTransfer;
  currentUserId: string | null;
  canApproveFirst: boolean;
  canApproveFinal: boolean;
  disabled: boolean;
  isArabic: boolean;
  onDone: (message: string) => Promise<void>;
};

// What the signed-in staff member may do at this step.
export function allowedActions(request: Pick<PendingTransfer, 'status' | 'requestedById' | 'firstApprovedById'>, me: string | null, canApproveFirst: boolean, canApproveFinal: boolean) {
  const own = me !== null && me === request.requestedById;
  if (request.status === 'PENDING_FIRST') {
    return { approve: !own && canApproveFirst, reject: !own && (canApproveFirst || canApproveFinal), cancel: own || canApproveFinal };
  }
  return { approve: !own && canApproveFinal && me !== request.firstApprovedById, reject: !own && canApproveFinal, cancel: own || canApproveFinal };
}

export default function TransferRequestBox({ request, currentUserId, canApproveFirst, canApproveFinal, disabled, isArabic, onDone }: Props) {
  const w = words(isArabic);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const may = allowedActions(request, currentUserId, canApproveFirst, canApproveFinal);

  async function act(action: 'approve' | 'reject' | 'cancel') {
    setBusy(true);
    setError(null);
    try {
      const path = `/subscriptions/transfer-requests/${request.id}/${action}`;
      if (action === 'approve') await apiRequest(path, { method: 'POST', body: {}, headers: { 'Idempotency-Key': key } });
      else await apiRequest(path, { method: 'POST', body: action === 'reject' ? { note: note.trim() } : {} });
      const done = action === 'approve'
        ? (request.status === 'PENDING_FIRST' ? w.firstApproved : w.approved(request.toMember.fullName))
        : action === 'reject' ? w.rejected : w.cancelled;
      await onDone(done);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status >= 400 && reason.status < 500) setKey(newIdempotencyKey());
      setError(reason instanceof ApiError ? reason.message : w.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3" data-testid="transfer-request">
      <p className="text-sm font-bold">
        <Handshake className="me-1 inline h-4 w-4" aria-hidden="true" />
        {w.waiting(request.toMember.fullName, request.toMember.memberNo)}
      </p>
      <p className="text-xs text-slate-600">{request.status === 'PENDING_FIRST' ? w.stepFirst : w.stepFinal}{request.reason ? ` · ${request.reason}` : ''}</p>
      {currentUserId !== null && currentUserId === request.requestedById && <p className="text-xs text-slate-500">{w.yours}</p>}
      {rejecting ? (
        <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void act('reject'); }}>
          <label className="block space-y-1">
            <span className="text-xs font-bold">{w.rejectNote}</span>
            <input className="form-control" maxLength={500} minLength={3} onChange={(event) => setNote(event.target.value)} required value={note} />
          </label>
          <div className="flex gap-2">
            <button className="rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700" disabled={busy || disabled || note.trim().length < 3} type="submit">{w.confirmReject}</button>
            <button className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold" disabled={busy} onClick={() => setRejecting(false)} type="button">{w.back}</button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {may.approve && (
            <button className="primary-button" disabled={busy || disabled} onClick={() => void act('approve')} type="button">
              {busy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {request.status === 'PENDING_FIRST' ? w.approveFirst : w.approveFinal}
            </button>
          )}
          {may.reject && <button className="rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700" disabled={busy || disabled} onClick={() => { setRejecting(true); setNote(''); }} type="button">{w.reject}</button>}
          {may.cancel && <button className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold" disabled={busy || disabled} onClick={() => void act('cancel')} type="button">{w.cancel}</button>}
        </div>
      )}
      {error && <p className="rounded-xl bg-rose-50 p-2 text-xs text-rose-700" role="alert">{error}</p>}
    </div>
  );
}

function words(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    waiting: (name: string, no: number) => (ar ? `طلب تحويل إلى ${name} (${no}) بانتظار الموافقة` : `Transfer to ${name} (${no}) is waiting for approval`),
    stepFirst: p('بانتظار الموافقة الأولى', 'Waiting for the first approval'),
    stepFinal: p('بانتظار الموافقة النهائية', 'Waiting for the final approval'),
    yours: p('أنت أرسلت هذا الطلب، ويوافق عليه شخص آخر.', 'You sent this request; someone else approves it.'),
    approveFirst: p('موافقة أولى', 'First approval'),
    approveFinal: p('موافقة وتحويل', 'Approve and transfer'),
    reject: p('رفض', 'Reject'),
    cancel: p('سحب الطلب', 'Withdraw request'),
    rejectNote: p('سبب الرفض', 'Why it is rejected'),
    confirmReject: p('تأكيد الرفض', 'Confirm rejection'),
    back: p('رجوع', 'Back'),
    firstApproved: p('تمت الموافقة الأولى، والطلب بانتظار الموافقة النهائية.', 'First approval given; the request waits for the final approval.'),
    approved: (name: string) => (ar ? `تمت الموافقة وحُوِّل الاشتراك إلى ${name}.` : `Approved; the subscription moved to ${name}.`),
    rejected: p('رُفض طلب التحويل.', 'Transfer request rejected.'),
    cancelled: p('سُحب طلب التحويل.', 'Transfer request withdrawn.'),
    failed: p('تعذر تنفيذ الإجراء.', 'Could not complete the action.'),
  };
}
