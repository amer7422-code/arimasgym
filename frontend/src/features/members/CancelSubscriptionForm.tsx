import { useEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { formatCurrency } from '../../shared/formatters';
import { newIdempotencyKey } from '../hr/hrShared';

// SUB-CANCEL-01: cancel a subscription from the member profile by Subscription settings → 5. Refunds and cancellations.
// The form first asks the server what the cancel would credit back and charge, and which rules it breaks; the server
// checks it all again on confirm. When the settings offer the refund right away, a second step returns the credit to
// the payments it came from through each payment's own refund (payment.refund), each with its own Idempotency-Key;
// otherwise the money stays as member credit.

export type CancelQuote = {
  creditMode: 'FULL' | 'UNUSED' | 'NONE';
  credit: string;
  fee: string;
  currency: string;
  remainingDays: number;
  reasonMode: 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
  reasons: string[];
  refundNow: boolean;
  breaks: { rule: 'window' | 'visit'; message: string }[];
  canOverride: boolean;
  // SUB-CANCEL-02: the settings require approval and this staff member lacks the final approval.
  needsApproval?: boolean;
};

export type CancelRefund = { amount: string; currency: string; payments: { paymentId: string; method: string; amount: string }[] };

type CancelResult = { credit: string; fee: string; currency?: string; refund: CancelRefund | null };

type Props = {
  subscriptionId: string;
  canRefund: boolean;
  disabled: boolean;
  isArabic: boolean;
  onCancelled: (message: string) => Promise<void>;
  onDismiss: () => void;
};

function messageOf(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

export default function CancelSubscriptionForm({ subscriptionId, canRefund, disabled, isArabic, onCancelled, onDismiss }: Props) {
  const w = words(isArabic);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [quote, setQuote] = useState<CancelQuote | null>(null);
  const [loading, setLoading] = useState(true);
  const [reason, setReason] = useState('');
  const [override, setOverride] = useState('');
  const [refund, setRefund] = useState<CancelRefund | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keys = useRef(new Map<string, string>());
  const requestKey = useRef(newIdempotencyKey());

  useEffect(() => {
    let active = true;
    apiRequest<CancelQuote>(`/subscriptions/${subscriptionId}/cancel-quote`)
      .then((result) => { if (active) setQuote(result); })
      .catch((loadError: unknown) => { if (active) setError(messageOf(loadError, w.failed)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [subscriptionId, w.failed]);

  const money = (value: string, currency = quote?.currency ?? '') => (currency ? formatCurrency(value, currency, locale) : value);

  async function cancel() {
    if (!quote) return;
    setBusy(true);
    setError(null);
    try {
      const body = {
        ...(reason.trim() ? { reason: reason.trim() } : {}),
        ...(quote.breaks.length > 0 && override.trim() ? { overrideReason: override.trim() } : {}),
      };
      // SUB-CANCEL-02: while cancellations need approval, the form sends a request and the subscription stays.
      if (quote.needsApproval) {
        try {
          await apiRequest(`/subscriptions/${subscriptionId}/cancel-requests`, { method: 'POST', body, headers: { 'Idempotency-Key': requestKey.current } });
        } catch (requestError) {
          if (requestError instanceof ApiError && requestError.status >= 400 && requestError.status < 500) requestKey.current = newIdempotencyKey();
          throw requestError;
        }
        await onCancelled(w.requested);
        setBusy(false);
        return;
      }
      const result = await apiRequest<CancelResult>(`/subscriptions/${subscriptionId}/cancel`, { method: 'POST', body });
      const offer = result.refund && canRefund && result.refund.payments.length > 0 ? result.refund : null;
      if (offer) {
        setRefund(offer);
        setBusy(false);
        return;
      }
      await onCancelled(w.done(money(result.credit ?? '0.00'), money(result.fee ?? '0.00')));
    } catch (cancelError) {
      setError(messageOf(cancelError, w.failed));
    }
    setBusy(false);
  }

  async function refundNow() {
    if (!refund) return;
    setBusy(true);
    setError(null);
    const why = reason.trim().length >= 2 ? reason.trim() : w.refundReason;
    try {
      for (const payment of refund.payments) {
        const key = keys.current.get(payment.paymentId) ?? newIdempotencyKey();
        keys.current.set(payment.paymentId, key);
        await apiRequest(`/payments/${payment.paymentId}/refund`, { method: 'POST', body: { amount: payment.amount, reason: why }, headers: { 'Idempotency-Key': key } });
      }
      await onCancelled(w.refunded(money(refund.amount, refund.currency)));
    } catch (refundError) {
      // The keys stay, so a second press returns the refunds already made instead of paying twice.
      setError(messageOf(refundError, w.refundFailed));
    }
    setBusy(false);
  }

  async function keepCredit() {
    if (!refund) return;
    setBusy(true);
    await onCancelled(w.kept(money(refund.amount, refund.currency)));
    setBusy(false);
  }

  if (refund) {
    return (
      <div className="mt-3 space-y-2 rounded-xl bg-emerald-50 p-3" data-testid="cancel-refund">
        <p className="text-sm font-black text-emerald-900">{w.refundTitle(money(refund.amount, refund.currency))}</p>
        <ul className="space-y-1 text-xs">
          {refund.payments.map((payment) => (
            <li className="flex justify-between gap-3 rounded-lg bg-white px-3 py-2" key={payment.paymentId}>
              <span>{w.method(payment.method)}</span>
              <span className="font-bold tabular-nums">{money(payment.amount, refund.currency)}</span>
            </li>
          ))}
        </ul>
        {error && <p className="rounded-xl bg-rose-50 p-2 text-xs text-rose-700" role="alert">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="primary-button" disabled={busy} onClick={() => void refundNow()} type="button">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}{w.refundButton}</button>
          <button className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold" disabled={busy} onClick={() => void keepCredit()} type="button">{w.keep}</button>
        </div>
      </div>
    );
  }

  const reasonRequired = quote?.reasonMode === 'REQUIRED';
  const blocked = !quote
    || (quote.breaks.length > 0 && (!quote.canOverride || override.trim().length < 3))
    || (reasonRequired && reason.trim().length < 2);

  return (
    <form className="mt-3 space-y-2 rounded-xl bg-rose-50 p-3" onSubmit={(event) => { event.preventDefault(); void cancel(); }}>
      {loading && <p className="flex items-center gap-2 text-xs text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{w.loading}</p>}
      {quote && (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl border border-rose-100 bg-white p-3 text-xs" data-testid="cancel-quote">
          <dt className="text-slate-500">{quote.creditMode === 'UNUSED' ? w.creditUnused(quote.remainingDays) : w.credit}</dt><dd className="tabular-nums">{money(quote.credit)}</dd>
          {Number(quote.fee) > 0 && <><dt className="text-slate-500">{w.fee}</dt><dd className="tabular-nums">− {money(quote.fee)}</dd></>}
          {quote.refundNow && canRefund && !quote.needsApproval && <dd className="col-span-2 text-emerald-800">{w.refundOffer}</dd>}
          {quote.needsApproval && <dd className="col-span-2 text-amber-800" data-testid="cancel-needs-approval">{w.needsApproval}</dd>}
        </dl>
      )}
      {quote && quote.breaks.length > 0 && (
        <div className="space-y-1 rounded-xl bg-amber-50 p-2 text-xs text-amber-900" role="status">
          {quote.breaks.map((item) => <p key={item.rule}>{w.rule(item.rule)}</p>)}
          {!quote.canOverride && <p className="font-bold">{w.cannotOverride}</p>}
        </div>
      )}
      {quote && quote.breaks.length > 0 && quote.canOverride && (
        <label className="block space-y-1">
          <span className="text-xs font-bold">{w.override}</span>
          <input className="form-control" maxLength={500} minLength={3} onChange={(event) => setOverride(event.target.value)} required value={override} />
        </label>
      )}
      {quote && quote.reasonMode !== 'HIDDEN' && (
        <label className="block space-y-1">
          <span className="text-xs font-bold">{reasonRequired ? w.reasonRequired : w.reasonOptional}</span>
          <input className="form-control" list={`cancel-reasons-${subscriptionId}`} maxLength={500} minLength={reasonRequired ? 2 : undefined} onChange={(event) => setReason(event.target.value)} required={reasonRequired} value={reason} />
          <datalist id={`cancel-reasons-${subscriptionId}`}>{quote.reasons.map((item) => <option key={item} value={item} />)}</datalist>
        </label>
      )}
      {error && <p className="rounded-xl bg-rose-100 p-2 text-xs text-rose-700" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white" disabled={busy || disabled || blocked} type="submit">{busy ? <LoaderCircle className="me-1 inline h-4 w-4 animate-spin" aria-hidden="true" /> : null}{quote?.needsApproval ? w.sendRequest : w.confirm}</button>
        <button className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold" disabled={busy} onClick={onDismiss} type="button">{w.dismiss}</button>
      </div>
    </form>
  );
}

function words(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  const methods: Record<string, [string, string]> = {
    CASH: ['نقداً', 'Cash'], CARD: ['بطاقة', 'Card'], BANK_TRANSFER: ['تحويل بنكي', 'Bank transfer'], MOBILE_WALLET: ['محفظة إلكترونية', 'Mobile wallet'],
  };
  return {
    loading: p('جارٍ حساب الإلغاء…', 'Working out the cancel…'),
    credit: p('يُرد للعضو', 'Credited back'),
    creditUnused: (days: number) => (ar ? `يُرد للعضو عن ${days} يوماً غير مستخدمة` : `Credited back for ${days} unused days`),
    fee: p('رسوم الإلغاء', 'Cancellation fee'),
    refundOffer: p('بعد التأكيد يمكنك رد المبلغ لطريقة الدفع الأصلية.', 'After confirming, you can return the money to the original payment method.'),
    rule: (rule: 'window' | 'visit') => (rule === 'window'
      ? p('انتهت مهلة الإلغاء من تاريخ الدفع.', 'The cancel window from the payment date has passed.')
      : p('دخل العضو بهذا الاشتراك، والإلغاء بعد أول زيارة ممنوع.', 'The member has entered on this subscription, and cancelling after the first visit is not allowed.')),
    cannotOverride: p('تحتاج صلاحية «تجاوز قواعد الإلغاء» للمتابعة.', 'You need "Pass the cancel rules" to go on.'),
    override: p('سبب تجاوز قواعد الإلغاء', 'Reason to pass the cancel rules'),
    reasonRequired: p('سبب الإلغاء (مطلوب)', 'Cancellation reason (required)'),
    reasonOptional: p('سبب الإلغاء (اختياري)', 'Cancellation reason (optional)'),
    confirm: p('تأكيد الإلغاء', 'Confirm cancellation'),
    // SUB-CANCEL-02
    sendRequest: p('إرسال طلب الإلغاء', 'Send cancel request'),
    needsApproval: p('الإلغاء يحتاج موافقة حسب إعدادات الاشتراكات. يبقى الاشتراك قائماً حتى الموافقة، ويُحسب المبلغ يوم الموافقة.', 'Cancelling needs approval in the subscription settings. The subscription stays until it is approved, and the amounts are worked out on that day.'),
    requested: p('أُرسل طلب الإلغاء وهو بانتظار الموافقة.', 'Cancel request sent; it is waiting for approval.'),
    dismiss: p('رجوع', 'Back'),
    failed: p('تعذر إلغاء الاشتراك.', 'Could not cancel the subscription.'),
    done: (credit: string, fee: string) => (ar ? `أُلغي الاشتراك. رُد ${credit} ورسوم الإلغاء ${fee}.` : `Subscription cancelled. ${credit} credited back, cancellation fee ${fee}.`),
    refundTitle: (amount: string) => (ar ? `أُلغي الاشتراك. هل ترد ${amount} الآن؟` : `Subscription cancelled. Return ${amount} now?`),
    method: (method: string) => (methods[method] ? methods[method][ar ? 0 : 1] : method),
    refundButton: p('رد المبلغ لطريقة الدفع', 'Return to the payment method'),
    keep: p('إبقاؤه رصيداً للعضو', 'Keep it as member credit'),
    refundReason: p('إلغاء الاشتراك', 'Subscription cancelled'),
    refunded: (amount: string) => (ar ? `أُلغي الاشتراك ورُد ${amount} لطريقة الدفع.` : `Subscription cancelled and ${amount} returned to the payment method.`),
    kept: (amount: string) => (ar ? `أُلغي الاشتراك وبقي ${amount} رصيداً للعضو.` : `Subscription cancelled; ${amount} stays as member credit.`),
    refundFailed: p('تعذر رد المبلغ. الاشتراك أُلغي، ويمكنك المحاولة مرة أخرى أو الرد من الخزينة.', 'Could not return the money. The subscription is cancelled; try again or refund from the cash page.'),
  };
}
