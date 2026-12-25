import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Handshake } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { formatCurrency } from '../../shared/formatters';
import { newIdempotencyKey } from '../hr/hrShared';

// SUB-TRANSFER-01: move what is left of one subscription to another member, from the member profile. The rules come
// from Subscription settings → 3. Transfers between members (GET /subscriptions/transfer-rules); the server checks
// them all again. One Idempotency-Key is kept while the form stays open, so a retry after a lost answer is not a
// second transfer.

export type TransferRules = {
  enabled: boolean;
  otherBranch: boolean;
  minRemainingDays: number;
  blockDebt: boolean;
  noRetransfer: boolean;
  queueAfterActive: boolean;
  reasonMode: 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
  reasons: string[];
  feeType: 'FIXED' | 'PERCENT';
  feeValue: string;
  feeLocked: boolean;
  feePayer: 'RECEIVER' | 'GIVER';
  // SUB-TRANSFER-02: staff without the final approval send a request instead of transferring.
  approvalRequired: boolean;
  approvalFirstStep: boolean;
};

type MemberHit = { id: string; memberNo: number; fullName: string };

type TransferResult = {
  toMember: MemberHit;
  startDate: string;
  endDate: string;
  remainingDays: number;
  fee: string;
  currency: string;
};

type Props = {
  subscriptionId: string;
  memberId: string;
  branchId: string | null;
  // What the subscription was sold for, when the staff member may see it; the percent fee is worked out from it.
  price?: string;
  currency?: string;
  rules: TransferRules;
  canOverride: boolean;
  // Holds subscription.transfer.approve, so transfers directly even when approval is required.
  canApprove?: boolean;
  disabled: boolean;
  isArabic: boolean;
  onDone: (message: string) => Promise<void>;
};

function messageOf(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

// The fee the form starts with: the fixed amount, or the percent of the price when the price is known.
export function startingFee(rules: Pick<TransferRules, 'feeType' | 'feeValue'>, price?: string): string {
  if (rules.feeType === 'FIXED') return rules.feeValue;
  if (price === undefined) return '';
  return ((Number(price) * Number(rules.feeValue)) / 100).toFixed(2);
}

export default function TransferSubscriptionForm({ subscriptionId, memberId, branchId, price, currency, rules, canOverride, canApprove = false, disabled, isArabic, onDone }: Props) {
  const w = words(isArabic);
  const asRequest = rules.approvalRequired && !canApprove;
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [hits, setHits] = useState<MemberHit[]>([]);
  const [receiver, setReceiver] = useState<MemberHit | null>(null);
  const [reason, setReason] = useState('');
  const [fee, setFee] = useState('');
  const [override, setOverride] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Member search, as on the other desk screens. Another branch's members are searched only when the settings allow it.
  useEffect(() => {
    if (!open || receiver || search.trim().length < 2) { setHits([]); return; }
    let cancelled = false;
    const handle = window.setTimeout(() => {
      const params = new URLSearchParams({ page: '1', pageSize: '8', q: search.trim() });
      if (!rules.otherBranch && branchId) params.set('branchId', branchId);
      apiRequest<{ items: MemberHit[] }>(`/members?${params.toString()}`)
        .then((page) => { if (!cancelled) setHits(page.items.filter((m) => m.id !== memberId)); })
        .catch(() => { if (!cancelled) setHits([]); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(handle); };
  }, [open, search, receiver, branchId, memberId, rules.otherBranch]);

  function start() {
    setOpen(true);
    setSearch('');
    setReceiver(null);
    setReason('');
    setFee(startingFee(rules, price));
    setOverride('');
    setKey(newIdempotencyKey());
    setError(null);
  }

  async function submit() {
    if (!receiver) return;
    setBusy(true);
    setError(null);
    try {
      const body = {
        toMemberId: receiver.id,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
        ...(!rules.feeLocked && fee.trim() !== '' ? { fee: Math.max(0, Number(fee) || 0).toFixed(2) } : {}),
        ...(canOverride && override.trim() ? { overrideReason: override.trim() } : {}),
      };
      if (asRequest) {
        await apiRequest(`/subscriptions/${subscriptionId}/transfer-requests`, { method: 'POST', body, headers: { 'Idempotency-Key': key } });
        setOpen(false);
        await onDone(w.requested(receiver.fullName, rules.approvalFirstStep));
        return;
      }
      const result = await apiRequest<TransferResult>(`/subscriptions/${subscriptionId}/transfer`, { method: 'POST', body, headers: { 'Idempotency-Key': key } });
      setOpen(false);
      await onDone(w.done(result.toMember.fullName, result.startDate, result.endDate, result.remainingDays, Number(result.fee) > 0 ? formatCurrency(result.fee, result.currency) : null));
    } catch (reasonError) {
      // A refusal is final for this key; a new attempt gets a new one.
      if (reasonError instanceof ApiError && reasonError.status >= 400 && reasonError.status < 500) setKey(newIdempotencyKey());
      setError(messageOf(reasonError, w.failed));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold" disabled={disabled} onClick={start} type="button">
        <Handshake className="me-1 inline h-4 w-4" aria-hidden="true" />{w.open}
      </button>
    );
  }

  const reasonRequired = rules.reasonMode === 'REQUIRED';
  const ruleLines = [
    ...(rules.minRemainingDays > 0 ? [w.ruleMin(rules.minRemainingDays)] : []),
    ...(rules.blockDebt ? [w.ruleDebt] : []),
    ...(rules.noRetransfer ? [w.ruleRetransfer] : []),
    ...(!rules.otherBranch ? [w.ruleBranch] : []),
  ];

  return (
    <form className="mt-3 w-full space-y-2 rounded-xl bg-slate-50 p-3" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <p className="text-sm font-black">{w.title}</p>
      {ruleLines.length > 0 && <p className="text-xs text-slate-500">{ruleLines.join(' · ')}</p>}
      {asRequest && <p className="rounded-xl bg-amber-50 p-2 text-xs text-amber-800">{rules.approvalFirstStep ? w.needsTwoApprovals : w.needsApproval}</p>}
      {receiver ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
          <span>{w.receiver}: <strong>{receiver.fullName}</strong> ({receiver.memberNo})</span>
          <button className="text-xs font-bold text-slate-600 underline" onClick={() => { setReceiver(null); setSearch(''); }} type="button">{w.change}</button>
        </div>
      ) : (
        <label className="block space-y-1">
          <span className="text-xs font-bold">{w.search}</span>
          <input autoComplete="off" className="form-control" maxLength={100} onChange={(event) => setSearch(event.target.value)} placeholder={w.searchHint} value={search} />
          {hits.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white" role="listbox">
              {hits.map((hit) => (
                <li key={hit.id}>
                  <button aria-selected={false} className="w-full px-3 py-2 text-start text-sm hover:bg-slate-50" onClick={() => { setReceiver(hit); setHits([]); }} role="option" type="button">
                    {hit.fullName} <span className="text-xs text-slate-500">({hit.memberNo})</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </label>
      )}
      {rules.reasonMode !== 'HIDDEN' && (
        <label className="block space-y-1">
          <span className="text-xs font-bold">{reasonRequired ? w.reasonRequired : w.reasonOptional}</span>
          <input className="form-control" list={`transfer-reasons-${subscriptionId}`} maxLength={500} minLength={reasonRequired ? 2 : undefined} onChange={(event) => setReason(event.target.value)} required={reasonRequired} value={reason} />
          <datalist id={`transfer-reasons-${subscriptionId}`}>{rules.reasons.map((item) => <option key={item} value={item} />)}</datalist>
        </label>
      )}
      <label className="block space-y-1">
        <span className="text-xs font-bold">{w.fee}{currency ? ` (${currency})` : ''}</span>
        <input className="form-control" disabled={rules.feeLocked} inputMode="decimal" min={0} onChange={(event) => setFee(event.target.value)} placeholder={rules.feeType === 'PERCENT' ? w.feePercentHint(rules.feeValue) : undefined} step="0.01" type="number" value={fee} />
        <span className="block text-xs text-slate-500">{rules.feePayer === 'GIVER' ? w.payerGiver : w.payerReceiver}{rules.feeLocked ? ` ${w.feeLocked}` : ''}</span>
      </label>
      {canOverride && (
        <label className="block space-y-1">
          <span className="text-xs font-bold">{w.override}</span>
          <input className="form-control" maxLength={500} onChange={(event) => setOverride(event.target.value)} value={override} />
        </label>
      )}
      {error && <p className="rounded-xl bg-rose-50 p-2 text-xs text-rose-700" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button className="primary-button" disabled={busy || disabled || !receiver} type="submit">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}{asRequest ? w.sendRequest : w.confirm}</button>
        <button className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold" disabled={busy} onClick={() => setOpen(false)} type="button">{w.dismiss}</button>
      </div>
    </form>
  );
}

function words(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    open: p('تحويل لعضو آخر', 'Transfer to another member'),
    title: p('تحويل ما بقي من الاشتراك إلى عضو آخر', 'Move what is left of this subscription to another member'),
    search: p('العضو المستلم', 'Receiving member'),
    searchHint: p('ابحث بالاسم أو الهاتف أو رقم العضوية', 'Search by name, phone or member number'),
    receiver: p('المستلم', 'Receiver'),
    change: p('تغيير', 'Change'),
    reasonOptional: p('سبب التحويل (اختياري)', 'Transfer reason (optional)'),
    reasonRequired: p('سبب التحويل (مطلوب)', 'Transfer reason (required)'),
    fee: p('رسوم التحويل', 'Transfer fee'),
    feePercentHint: (value: string) => (ar ? `${value}% من سعر الاشتراك` : `${value}% of the subscription price`),
    payerReceiver: p('تُسجَّل ديناً على العضو المستلم.', 'Added to the receiving member\'s account.'),
    payerGiver: p('تُسجَّل ديناً على صاحب الاشتراك.', 'Added to the giving member\'s account.'),
    feeLocked: p('الرسوم ثابتة من الإعدادات.', 'The fee is fixed in the settings.'),
    override: p('سبب تجاوز قواعد التحويل (عند الحاجة)', 'Reason to pass the transfer rules (if needed)'),
    ruleMin: (days: number) => (ar ? `يجب أن يبقى ${days} يوماً على الأقل` : `At least ${days} days must be left`),
    ruleDebt: p('لا تحويل مع وجود دين', 'No transfer while money is owed'),
    ruleRetransfer: p('لا يُعاد تحويل اشتراك محوَّل', 'A transferred subscription is not transferred again'),
    ruleBranch: p('المستلم من الفرع نفسه', 'The receiver is from the same branch'),
    confirm: p('تأكيد التحويل', 'Confirm transfer'),
    sendRequest: p('إرسال طلب التحويل', 'Send transfer request'),
    needsApproval: p('التحويل يحتاج موافقة، فيُرسل طلباً ويتم التحويل عند الموافقة.', 'Transfers need approval: this sends a request, and the transfer happens on approval.'),
    needsTwoApprovals: p('التحويل يحتاج موافقتين، فيُرسل طلباً ويتم التحويل عند الموافقة النهائية.', 'Transfers need two approvals: this sends a request, and the transfer happens on the final approval.'),
    requested: (name: string, two: boolean) => (ar
      ? `أُرسل طلب تحويل الاشتراك إلى ${name}، وهو بانتظار ${two ? 'الموافقة الأولى' : 'الموافقة'}.`
      : `The request to transfer to ${name} was sent and waits for ${two ? 'the first approval' : 'approval'}.`),
    dismiss: p('إلغاء', 'Close'),
    failed: p('تعذر تحويل الاشتراك.', 'Could not transfer the subscription.'),
    done: (name: string, start: string, end: string, days: number, fee: string | null) => (ar
      ? `تم تحويل ${days} يوماً إلى ${name}، من ${start} إلى ${end}.${fee ? ` رسوم التحويل ${fee}.` : ''}`
      : `${days} days moved to ${name}, from ${start} to ${end}.${fee ? ` Transfer fee ${fee}.` : ''}`),
  };
}
