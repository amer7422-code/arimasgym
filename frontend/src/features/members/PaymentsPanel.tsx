import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Banknote, LoaderCircle, ReceiptText, RefreshCw, RotateCcw } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { formatCurrency, formatDate } from '../../shared/formatters';

type SubscriptionOption = { id: string; planName: string; state: string; currency: string };
type Payment = {
  id: string; kind: 'PAYMENT' | 'REFUND'; receiptNo: string; memberId: string;
  subscriptionId: string | null; branchId: string; amount: string; currency: string;
  method: 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'MOBILE_WALLET';
  reference: string | null; note: string | null; paidAt: string;
};
type PaymentDetail = Payment & {
  unallocatedAmount: string; unallocatedCurrency: string;
  refunds: Payment[]; allocations: { id: string; invoiceId: string; invoiceNo: string; amount: string; currency: string }[];
};
type Page<T> = { total: number; page: number; pageSize: number; items: T[] };
type Props = {
  memberId: string; branchId: string | null; currency: string;
  subscriptions: SubscriptionOption[];
  canCollect: boolean; canRefund: boolean; isArabic: boolean;
  onChanged: () => Promise<void>;
};

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError || error instanceof Error ? error.message : fallback;
}
const methodLabels: Record<Payment['method'], [string, string]> = {
  CASH: ['نقدي', 'Cash'], CARD: ['بطاقة', 'Card'],
  BANK_TRANSFER: ['تحويل بنكي', 'Bank transfer'], MOBILE_WALLET: ['محفظة إلكترونية', 'Mobile wallet'],
};

export default function PaymentsPanel(props: Props) {
  const { memberId, branchId, currency, subscriptions, canCollect, canRefund, isArabic, onChanged } = props;
  const locale = isArabic ? 'ar-EG-u-nu-latn' : 'en-GB';
  const [rows, setRows] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<Payment['method']>('CASH');
  const [subscriptionId, setSubscriptionId] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [selectedPayment, setSelectedPayment] = useState<PaymentDetail | null>(null);
  const [refundTarget, setRefundTarget] = useState<PaymentDetail | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const collectKey = useRef<{ signature: string; key: string } | null>(null);
  const refundKey = useRef<{ signature: string; key: string } | null>(null);

  const words = {
    title: isArabic ? 'المدفوعات والإيصالات' : 'Payments & receipts',
    collect: isArabic ? 'تسجيل دفعة' : 'Collect payment',
    amount: isArabic ? 'المبلغ' : 'Amount',
    method: isArabic ? 'طريقة الدفع' : 'Payment method',
    subscription: isArabic ? 'ربط باشتراك (اختياري)' : 'Link to subscription (optional)',
    noSubscription: isArabic ? 'دفعة عامة للعضو' : 'General member payment',
    reference: isArabic ? 'رقم مرجعي (اختياري)' : 'Reference (optional)',
    note: isArabic ? 'ملاحظة (اختياري)' : 'Note (optional)',
    submit: isArabic ? 'تأكيد استلام الدفعة' : 'Confirm payment',
    empty: isArabic ? 'لا توجد مدفوعات مسجلة لهذا العضو.' : 'No payments recorded for this member.',
    loading: isArabic ? 'جارٍ التحميل…' : 'Loading…',
    retry: isArabic ? 'إعادة المحاولة' : 'Retry',
    receipt: isArabic ? 'الإيصال' : 'Receipt',
    date: isArabic ? 'التاريخ' : 'Date',
    statusPayment: isArabic ? 'تحصيل' : 'Payment',
    statusRefund: isArabic ? 'استرداد' : 'Refund',
    details: isArabic ? 'تفاصيل' : 'Details',
    refund: isArabic ? 'استرداد دفعة' : 'Refund payment',
    refundAmount: isArabic ? 'مبلغ الاسترداد (اتركه فارغًا للاسترداد الكامل المتاح)' : 'Refund amount (blank = full refundable remainder)',
    refundReason: isArabic ? 'سبب الاسترداد (مطلوب)' : 'Refund reason (required)',
    confirmRefund: isArabic ? 'تأكيد الاسترداد' : 'Confirm refund',
    cancel: isArabic ? 'إلغاء' : 'Cancel',
    unallocated: isArabic ? 'رصيد غير موزع' : 'Unallocated balance',
    allocations: isArabic ? 'توزيعات الفواتير' : 'Invoice allocations',
    refunds: isArabic ? 'عمليات الاسترداد' : 'Refunds',
    branchRequired: isArabic ? 'اختر فرع العمل أولًا لتسجيل الدفعة.' : 'Select a working branch before collecting payment.',
    cashNote: isArabic ? 'الدفع النقدي يتطلب جلسة صندوق مفتوحة في الفرع.' : 'Cash payments require an open cash session at this branch.',
    successCollect: isArabic ? 'تم تسجيل الدفعة بنجاح.' : 'Payment collected successfully.',
    successRefund: isArabic ? 'تم تسجيل الاسترداد بنجاح.' : 'Refund recorded successfully.',
  };

  const loadPayments = useCallback(async () => {
    if (!branchId) { setRows([]); return; }
    setLoading(true);
    setListError(null);
    try {
      const result = await apiRequest<Page<Payment>>(`/payments?branchId=${encodeURIComponent(branchId)}&memberId=${encodeURIComponent(memberId)}&page=1&pageSize=20`);
      setRows(result.items);
    } catch (loadError) {
      setListError(errorText(loadError, isArabic ? 'تعذر تحميل المدفوعات.' : 'Could not load payments.'));
    } finally { setLoading(false); }
  }, [branchId, memberId, isArabic]);

  useEffect(() => {
    setSelectedPayment(null);
    setRefundTarget(null);
    collectKey.current = null;
    refundKey.current = null;
    void loadPayments();
  }, [loadPayments]);

  async function collect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!branchId || !canCollect) return;
    const body = {
      memberId, branchId, amount: amount.trim(), method,
      ...(subscriptionId ? { subscriptionId } : {}),
      ...(reference.trim() ? { reference: reference.trim() } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    const signature = JSON.stringify(body);
    const previous = collectKey.current;
    const key = previous?.signature === signature ? previous.key : crypto.randomUUID();
    collectKey.current = { signature, key };
    setBusy(true); setError(null); setNotice(null);
    try {
      const result = await apiRequest<Payment>( '/payments', {
        method: 'POST', body, headers: { 'Idempotency-Key': key },
      });
      collectKey.current = null;
      setAmount(''); setSubscriptionId(''); setReference(''); setNote('');
      setNotice(`${words.successCollect} ${words.receipt}: ${result.receiptNo}`);
      await loadPayments();
      await onChanged();
    } catch (actionError) {
      setError(errorText(actionError, isArabic ? 'تعذر تسجيل الدفعة.' : 'Could not collect payment.'));
    } finally { setBusy(false); }
  }

  async function openDetails(payment: Payment) {
    setError(null);
    setBusy(true);
    try {
      const detail = await apiRequest<PaymentDetail>(`/payments/${payment.id}`);
      setSelectedPayment(detail);
    } catch (detailError) {
      setError(errorText(detailError, isArabic ? 'تعذر تحميل تفاصيل الإيصال.' : 'Could not load receipt details.'));
    } finally { setBusy(false); }
  }

  async function refund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!refundTarget || refundReason.trim().length < 2 || refundReason.trim().length > 500) return;
    const body = { ...(refundAmount.trim() ? { amount: refundAmount.trim() } : {}), reason: refundReason.trim() };
    const signature = JSON.stringify({ id: refundTarget.id, ...body });
    const previous = refundKey.current;
    const key = previous?.signature === signature ? previous.key : crypto.randomUUID();
    refundKey.current = { signature, key };
    setBusy(true); setError(null);
    try {
      await apiRequest(`/payments/${refundTarget.id}/refund`, {
        method: 'POST', body, headers: { 'Idempotency-Key': key },
      });
      refundKey.current = null;
      setRefundTarget(null); setRefundAmount(''); setRefundReason('');
      setSelectedPayment(null);
      setNotice(words.successRefund);
      await loadPayments();
      await onChanged();
    } catch (refundError) {
      setError(errorText(refundError, isArabic ? 'تعذر تسجيل الاسترداد.' : 'Could not refund payment.'));
    } finally { setBusy(false); }
  }

  return (
    <section className="space-y-3" aria-labelledby="member-payments-heading">
      <h3 id="member-payments-heading" className="font-extrabold">{words.title}</h3>
      {canCollect && (
        <form className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4" onSubmit={collect}>
          <div className="flex items-center gap-2 text-sm font-bold"><Banknote className="h-4 w-4" />{words.collect}</div>
          {!branchId ? <p className="text-sm text-amber-700">{words.branchRequired}</p> : <>
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{words.amount} ({currency})</span><input className="form-control" inputMode="decimal" maxLength={15} pattern="[0-9]+(\.[0-9]{1,2})?" required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{words.method}</span><select className="form-control" value={method} onChange={(event) => setMethod(event.target.value as Payment['method'])}><option value="CASH">{methodLabels.CASH[isArabic ? 0 : 1]}</option><option value="CARD">{methodLabels.CARD[isArabic ? 0 : 1]}</option><option value="BANK_TRANSFER">{methodLabels.BANK_TRANSFER[isArabic ? 0 : 1]}</option><option value="MOBILE_WALLET">{methodLabels.MOBILE_WALLET[isArabic ? 0 : 1]}</option></select></label>
            {method === 'CASH' && <p className="text-xs text-slate-500">{words.cashNote}</p>}
            {subscriptions.length > 0 && <label className="block space-y-1.5"><span className="text-sm font-semibold">{words.subscription}</span><select className="form-control" value={subscriptionId} onChange={(event) => setSubscriptionId(event.target.value)}><option value="">{words.noSubscription}</option>{subscriptions.filter((s) => s.state !== 'CANCELLED' && s.currency === currency).map((s) => <option key={s.id} value={s.id}>{s.planName} · {s.state}</option>)}</select></label>}
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{words.reference}</span><input className="form-control" maxLength={100} value={reference} onChange={(event) => setReference(event.target.value)} /></label>
            <label className="block space-y-1.5"><span className="text-sm font-semibold">{words.note}</span><textarea className="form-control min-h-16" maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} /></label>
            <button className="primary-button" disabled={busy || !amount.trim()} type="submit">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ReceiptText className="h-4 w-4" />}{words.submit}</button>
          </>}
        </form>
      )}

      {loading ? <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{words.loading}</p>
        : listError ? <p className="text-sm text-rose-700" role="alert">{listError}<button className="ms-2 underline" type="button" onClick={() => void loadPayments()}>{words.retry}</button></p>
        : rows.length === 0 ? <p className="text-sm text-slate-500">{words.empty}</p>
        : <div className="overflow-x-auto rounded-2xl border border-slate-200"><table className="w-full min-w-[34rem] text-start text-xs"><thead className="bg-slate-50 text-slate-500"><tr><th className="p-3">{words.receipt}</th><th className="p-3">{words.date}</th><th className="p-3">{words.method}</th><th className="p-3">{words.amount}</th><th className="p-3">{words.details}</th></tr></thead><tbody className="divide-y divide-slate-100">{rows.map((payment) => <tr key={payment.id}><td className="p-3 font-bold">{payment.receiptNo}<span className="ms-2 text-[10px] text-slate-500">{payment.kind === 'REFUND' ? words.statusRefund : words.statusPayment}</span></td><td className="p-3 whitespace-nowrap">{formatDate(payment.paidAt, locale, { dateStyle: 'short' })}</td><td className="p-3">{methodLabels[payment.method][isArabic ? 0 : 1]}</td><td className="p-3 tabular-nums">{formatCurrency(payment.amount, payment.currency, locale)}</td><td className="p-3"><button className="font-bold underline" type="button" onClick={() => void openDetails(payment)}>{words.details}</button></td></tr>)}</tbody></table></div>}

      {selectedPayment && <div className="space-y-3 rounded-2xl border border-slate-200 p-4" data-testid="payment-detail-panel">
        <div className="flex flex-wrap items-center justify-between gap-2"><strong>{words.receipt}: {selectedPayment.receiptNo}</strong><button className="text-sm underline" type="button" onClick={() => setSelectedPayment(null)}>{words.cancel}</button></div>
        <p className="text-sm">{formatCurrency(selectedPayment.amount, selectedPayment.currency, locale)} · {methodLabels[selectedPayment.method][isArabic ? 0 : 1]}</p>
        {selectedPayment.kind === 'PAYMENT' && <p className="text-sm">{words.unallocated}: <strong>{formatCurrency(selectedPayment.unallocatedAmount, selectedPayment.unallocatedCurrency, locale)}</strong></p>}
        {selectedPayment.allocations.length > 0 && <div><p className="text-xs font-bold">{words.allocations}</p>{selectedPayment.allocations.map((a) => <p className="text-xs" key={a.id}>{a.invoiceNo}: {formatCurrency(a.amount, a.currency, locale)}</p>)}</div>}
        {selectedPayment.refunds.length > 0 && <div><p className="text-xs font-bold">{words.refunds}</p>{selectedPayment.refunds.map((r) => <p className="text-xs" key={r.id}>{r.receiptNo}: {formatCurrency(r.amount, r.currency, locale)}</p>)}</div>}
        {canRefund && selectedPayment.kind === 'PAYMENT' && <button className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700" disabled={busy} type="button" onClick={() => { setRefundTarget(selectedPayment); setRefundAmount(''); setRefundReason(''); }}><RotateCcw className="me-1 inline h-4 w-4" />{words.refund}</button>}
      </div>}

      {refundTarget && <form className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-4" onSubmit={refund}>
        <strong className="text-sm">{words.refund}: {refundTarget.receiptNo}</strong>
        <label className="block space-y-1.5"><span className="text-xs font-bold">{words.refundAmount}</span><input className="form-control" inputMode="decimal" maxLength={15} pattern="[0-9]+(\.[0-9]{1,2})?" value={refundAmount} onChange={(event) => setRefundAmount(event.target.value)} /></label>
        <label className="block space-y-1.5"><span className="text-xs font-bold">{words.refundReason}</span><textarea className="form-control min-h-20" minLength={2} maxLength={500} required value={refundReason} onChange={(event) => setRefundReason(event.target.value)} /></label>
        <div className="flex gap-2"><button className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white" disabled={busy || refundReason.trim().length < 2} type="submit">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}{words.confirmRefund}</button><button className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold" type="button" onClick={() => setRefundTarget(null)}>{words.cancel}</button></div>
      </form>}

      {error && <p className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}
      {notice && <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status"><RefreshCw className="mt-0.5 h-4 w-4 shrink-0" />{notice}</p>}
    </section>
  );
}
