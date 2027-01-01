import { ReasonChips } from '../../shared/financialReasons';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { LoaderCircle, Plus, RefreshCw } from 'lucide-react';
import { AlertCircle, Banknote, CheckCircle2, CreditCard, Receipt, Wallet } from '../../shared/ui/solidGlyphs';
import { PaymentMethodMark } from '../../shared/ui/Shapes';
import { ApiError, apiRequest } from '../../api/client';
import { formatCurrency, formatDate } from '../../shared/formatters';
import { referenceLabel, usePaymentWays, type PaymentWay } from '../../shared/paymentWays';

type SubscriptionOption = {
  id: string;
  planName: string;
  state: string;
  currency?: string;
};

type InvoiceOption = {
  id: string;
  invoiceNo: string;
  status: string;
  currency: string;
  outstanding: string;
  isSettled: boolean;
};

type PaymentItem = {
  id: string;
  kind: 'PAYMENT' | 'REFUND';
  receiptNo: string;
  amount: string;
  currency: string;
  method: string;
  paidAt: string;
  memberId: string;
  subscriptionId: string | null;
  branchId: string;
  reference: string | null;
  note: string | null;
};

type PaymentDetail = PaymentItem & {
  unallocatedAmount: string;
  unallocatedCurrency: string;
  refunds: PaymentItem[];
  allocations: { id: string; invoiceId: string; invoiceNo: string; amount: string; currency: string }[];
};

type PaymentPage = { total: number; page: number; pageSize: number; items: PaymentItem[] };
type InvoicePage = { total: number; page: number; pageSize: number; items: InvoiceOption[] };
type CashSessionPage = { total: number; page: number; pageSize: number; items: { id: string; isOpen: boolean }[] };
type PaymentResult = {
  id: string;
  receiptNo: string;
  amount: string;
  currency: string;
  method: string;
  allocations: { id: string; invoiceId: string; amount: string }[];
  unallocatedAmount: string;
  memberBalance: string;
  memberBalanceCurrency: string;
};

type Props = {
  memberId: string;
  branchId: string | null;
  branchCurrency: string;
  subscriptions: SubscriptionOption[];
  canCollect: boolean;
  canReadInvoices: boolean;
  canManageCash: boolean;
  canRefund: boolean;
  isArabic: boolean;
  onChanged: () => Promise<void>;
};

function messageOf(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

type Method = PaymentWay;

function methodName(method: string, isArabic: boolean): string {
  const labels: Record<string, [string, string]> = {
    CASH: ['نقدي', 'Cash'],
    CARD: ['بطاقة', 'Card'],
    BANK_TRANSFER: ['تحويل بنكي', 'Bank transfer'],
    MOBILE_WALLET: ['محفظة إلكترونية', 'Mobile wallet'],
  };
  const pair = labels[method] ?? [method, method];
  return pair[isArabic ? 0 : 1];
}

export default function PaymentsPanel(props: Props) {
  const {
    memberId, branchId, branchCurrency, subscriptions, canCollect,
    canReadInvoices, canManageCash, canRefund, isArabic, onChanged,
  } = props;
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<Method>('CASH');
  // SMALL-01: only the ways this branch takes, and its reference number where it asks for one.
  const ways = usePaymentWays(branchId);
  useEffect(() => { if (!ways.isOn(method)) setMethod(ways.first); }, [ways, method]);
  const [subscriptionId, setSubscriptionId] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [invoices, setInvoices] = useState<InvoiceOption[]>([]);
  const [paymentsError, setPaymentsError] = useState<string | null>(null);
  const [invoicesError, setInvoicesError] = useState<string | null>(null);
  const [cashSessionOpen, setCashSessionOpen] = useState<boolean | null>(null);
  const [cashSessionError, setCashSessionError] = useState<string | null>(null);
  const [openingFloat, setOpeningFloat] = useState('0.00');
  const [openingSession, setOpeningSession] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<PaymentResult | null>(null);
  const [paymentNeedsRefresh, setPaymentNeedsRefresh] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<PaymentDetail | null>(null);
  const [refundTarget, setRefundTarget] = useState<PaymentDetail | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [pendingRefundId, setPendingRefundId] = useState<string | null>(null);
  const refundKey = useRef<{ signature: string; key: string } | null>(null);
  const paymentKey = useRef<{ signature: string; key: string } | null>(null);

  const words = {
    title: isArabic ? 'المدفوعات والتحصيل' : 'Payments & collection',
    collect: isArabic ? 'استلام دفعة' : 'Collect payment',
    amount: isArabic ? 'المبلغ' : 'Amount',
    method: isArabic ? 'طريقة الدفع' : 'Payment method',
    subscription: isArabic ? 'ربط باشتراك (اختياري)' : 'Link to subscription (optional)',
    noSubscription: isArabic ? 'بدون ربط باشتراك' : 'No subscription link',
    invoice: isArabic ? 'الفاتورة المستحقة (اختياري)' : 'Outstanding invoice (optional)',
    noInvoice: isArabic ? 'توزيع تلقائي على الفواتير المستحقة' : 'Automatically allocate to outstanding invoices',
    note: isArabic ? 'ملاحظة (اختياري)' : 'Note (optional)',
    submit: isArabic ? 'تأكيد استلام الدفعة' : 'Confirm payment',
    history: isArabic ? 'آخر المدفوعات' : 'Recent payments',
    noPayments: isArabic ? 'لا توجد مدفوعات مسجلة لهذا العضو.' : 'No payments recorded for this member.',
    noInvoices: isArabic ? 'لا توجد فواتير مستحقة بعملة هذا الفرع.' : 'No outstanding invoices in this branch currency.',
    loading: isArabic ? 'جارٍ التحميل…' : 'Loading…',
    cashRequired: isArabic ? 'يلزم فتح وردية نقدية في هذا الفرع قبل استلام النقد.' : 'An open cash session is required before accepting cash at this branch.',
    openCash: isArabic ? 'فتح وردية نقدية' : 'Open cash session',
    openingFloat: isArabic ? 'رصيد بداية الوردية' : 'Opening float',
    confirmOpen: isArabic ? 'تأكيد فتح الوردية' : 'Open session',
    sessionOpen: isArabic ? 'الوردية النقدية مفتوحة.' : 'Cash session is open.',
    saleDone: isArabic ? 'تم تسجيل الدفعة بنجاح.' : 'Payment recorded successfully.',
    refreshFailed: isArabic ? 'تم تسجيل الدفعة، لكن تعذر تحديث بيانات العضو والمدفوعات. أعد المحاولة دون تسجيل دفعة جديدة.' : 'The payment was recorded, but member/payment data could not be refreshed. Retry the refresh without creating another payment.',
    retryRefresh: isArabic ? 'إعادة تحديث البيانات' : 'Retry data refresh',
    receipt: isArabic ? 'رقم الإيصال' : 'Receipt',
    unallocated: isArabic ? 'المبلغ غير المخصص' : 'Unallocated amount',
    balance: isArabic ? 'الرصيد المستحق بعد الدفع' : 'Outstanding balance after payment',
    details: isArabic ? 'تفاصيل' : 'Details',
    refund: isArabic ? 'استرداد دفعة' : 'Refund payment',
    refundAmount: isArabic ? 'مبلغ الاسترداد (اتركه فارغًا للاسترداد الكامل المتاح)' : 'Refund amount (blank = full refundable remainder)',
    refundReason: isArabic ? 'سبب الاسترداد (مطلوب)' : 'Refund reason (required)',
    confirmRefund: isArabic ? 'تأكيد الاسترداد' : 'Confirm refund',
    cancel: isArabic ? 'إلغاء' : 'Cancel',
    allocated: isArabic ? 'توزيعات الفواتير' : 'Invoice allocations',
    refunds: isArabic ? 'عمليات الاسترداد' : 'Refunds',
    refundDone: isArabic ? 'تم تسجيل الاسترداد بنجاح.' : 'Refund recorded successfully.',
    currencyMismatch: isArabic ? 'عملة الاشتراك لا تطابق عملة الفرع الحالي؛ اختر فرعًا بعملة مطابقة.' : 'The subscription currency does not match this branch. Select a branch with the matching currency.',
    historyError: isArabic ? 'تعذر تحميل سجل المدفوعات.' : 'Could not load payment history.',
    invoiceError: isArabic ? 'تعذر تحميل الفواتير.' : 'Could not load invoices.',
  };

  const loadPayments = useCallback(async () => {
    if (!branchId) return;
    const page = await apiRequest<PaymentPage>(`/payments?branchId=${encodeURIComponent(branchId)}&memberId=${encodeURIComponent(memberId)}&page=1&pageSize=10`);
    setPayments(page.items);
    setPaymentsError(null);
  }, [branchId, memberId]);

  const loadInvoices = useCallback(async () => {
    if (!branchId || !canReadInvoices) return;
    const page = await apiRequest<InvoicePage>(`/invoices?branchId=${encodeURIComponent(branchId)}&memberId=${encodeURIComponent(memberId)}&page=1&pageSize=50`);
    setInvoices(page.items.filter((invoice) => invoice.status === 'ISSUED' && !invoice.isSettled && invoice.currency === branchCurrency));
    setInvoicesError(null);
  }, [branchId, branchCurrency, canReadInvoices, memberId]);

  const loadCashSession = useCallback(async () => {
    if (!branchId || !canManageCash) return;
    const page = await apiRequest<CashSessionPage>(`/cash-sessions?branchId=${encodeURIComponent(branchId)}&open=true&page=1&pageSize=5`);
    setCashSessionOpen(page.items.some((session) => session.isOpen));
    setCashSessionError(null);
  }, [branchId, canManageCash]);

  useEffect(() => {
    setPayments([]);
    setInvoices([]);
    setPaymentsError(null);
    setInvoicesError(null);
    setCashSessionOpen(null);
    setCashSessionError(null);
    setSelectedPayment(null);
    setRefundTarget(null);
    setRefundAmount('');
    setRefundReason('');
    setPendingRefundId(null);
    setPaymentNeedsRefresh(false);
    setResult(null);
    setNotice(null);
    setError(null);
    setAmount('');
    setSubscriptionId('');
    setInvoiceId('');
    setReference('');
    setNote('');
    paymentKey.current = null;
    refundKey.current = null;
    if (!canCollect) return;
    void loadPayments().catch((loadError: unknown) => setPaymentsError(messageOf(loadError, isArabic ? 'تعذر تحميل سجل المدفوعات.' : 'Could not load payment history.')));
    if (canReadInvoices) void loadInvoices().catch((loadError: unknown) => setInvoicesError(messageOf(loadError, isArabic ? 'تعذر تحميل الفواتير.' : 'Could not load invoices.')));
    if (canManageCash) void loadCashSession().catch((loadError: unknown) => setCashSessionError(messageOf(loadError, isArabic ? 'تعذر التحقق من الوردية النقدية.' : 'Could not check the cash session.')));
  }, [canCollect, canReadInvoices, canManageCash, loadPayments, loadInvoices, loadCashSession, isArabic]);

  async function openSession() {
    if (!branchId) return;
    if (!/^[0-9]+([.][0-9]{1,2})?$/.test(openingFloat)) {
      setError(isArabic ? 'أدخل رصيد بداية صحيحًا.' : 'Enter a valid opening float.');
      return;
    }
    setOpeningSession(true);
    setError(null);
    try {
      const session = await apiRequest<{ isOpen: boolean }>('/cash-sessions/open', {
        method: 'POST',
        body: { branchId, openingFloat },
      });
      // The successful POST is authoritative; a failed follow-up read must not invite a duplicate open.
      setCashSessionOpen(session.isOpen);
      try {
        await loadCashSession();
      } catch (refreshError) {
        setCashSessionError(messageOf(refreshError, isArabic ? 'تعذر تحديث حالة الوردية.' : 'Could not refresh cash session status.'));
      }
    } catch (openError) {
      setError(messageOf(openError, words.cashRequired));
    } finally {
      setOpeningSession(false);
    }
  }

  async function loadPaymentDetail(paymentId: string) {
    const detail = await apiRequest<PaymentDetail>(`/payments/${paymentId}`);
    setSelectedPayment(detail);
    return detail;
  }

  async function openDetails(payment: PaymentItem) {
    setBusy(true);
    setError(null);
    try {
      await loadPaymentDetail(payment.id);
      setRefundTarget(null);
    } catch (detailError) {
      setError(messageOf(detailError, isArabic ? 'تعذر تحميل تفاصيل الإيصال.' : 'Could not load receipt details.'));
    } finally {
      setBusy(false);
    }
  }

  async function collect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!branchId || !amount.trim() || paymentNeedsRefresh) return;
    if (method === 'CASH' && canManageCash && (cashSessionOpen === false || (cashSessionOpen === null && !cashSessionError))) return;
    const payload = {
      memberId,
      branchId,
      amount: amount.trim(),
      method,
      ...(subscriptionId ? { subscriptionId } : {}),
      ...(!subscriptionId && invoiceId ? { invoiceId } : {}),
      ...(reference.trim() ? { reference: reference.trim() } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    // Keep one idempotency key per exact branch/member/allocation payload across uncertain retries.
    const signature = JSON.stringify(payload);
    const previous = paymentKey.current;
    const key = previous?.signature === signature ? previous.key : crypto.randomUUID();
    paymentKey.current = { signature, key };
    setBusy(true);
    setError(null);
    setNotice(null);
    setResult(null);
    let paymentCommitted = false;
    try {
      const payment = await apiRequest<PaymentResult>('/payments', {
        method: 'POST',
        body: payload,
        headers: { 'Idempotency-Key': key },
      });
      paymentCommitted = true;
      setResult(payment);
      setPaymentNeedsRefresh(true);
      setNotice(`${words.saleDone} ${words.receipt}: ${payment.receiptNo}`);
      await onChanged();
      await loadPayments();
      paymentKey.current = null;
      setPaymentNeedsRefresh(false);
      setAmount('');
      setReference('');
      setNote('');
      setSubscriptionId('');
      setInvoiceId('');
      if (canReadInvoices) void loadInvoices().catch((loadError: unknown) => setInvoicesError(messageOf(loadError, isArabic ? 'تعذر تحميل الفواتير.' : 'Could not load invoices.')));
    } catch (collectError) {
      setError(paymentCommitted ? words.refreshFailed : messageOf(collectError, isArabic ? 'تعذر تسجيل الدفعة.' : 'Could not collect payment.'));
    } finally {
      setBusy(false);
    }
  }

  async function retryRefresh() {
    const refreshingRefund = pendingRefundId !== null;
    setBusy(true);
    setError(null);
    try {
      await onChanged();
      await loadPayments();
      if (pendingRefundId) await loadPaymentDetail(pendingRefundId);
      paymentKey.current = null;
      refundKey.current = null;
      setPendingRefundId(null);
      setRefundTarget(null);
      setRefundAmount('');
      setRefundReason('');
      setPaymentNeedsRefresh(false);
      setAmount('');
      setReference('');
      setNote('');
      setSubscriptionId('');
      setInvoiceId('');
      setNotice(refreshingRefund ? words.refundDone : (result ? `${words.saleDone} ${words.receipt}: ${result.receiptNo}` : words.saleDone));
    } catch {
      setError(words.refreshFailed);
    } finally {
      setBusy(false);
    }
  }

  async function refundPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!refundTarget || !canRefund || refundReason.trim().length < 2 || refundReason.trim().length > 500 || paymentNeedsRefresh) return;
    const body = { ...(refundAmount.trim() ? { amount: refundAmount.trim() } : {}), reason: refundReason.trim() };
    const signature = JSON.stringify({ paymentId: refundTarget.id, ...body });
    const previous = refundKey.current;
    const key = previous?.signature === signature ? previous.key : crypto.randomUUID();
    refundKey.current = { signature, key };
    setBusy(true);
    setError(null);
    setNotice(null);
    let refundCommitted = false;
    try {
      await apiRequest(`/payments/${refundTarget.id}/refund`, {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': key },
      });
      refundCommitted = true;
      setPaymentNeedsRefresh(true);
      setPendingRefundId(refundTarget.id);
      setResult(null);
      setNotice(words.refundDone);
      await onChanged();
      await loadPayments();
      await loadPaymentDetail(refundTarget.id);
      refundKey.current = null;
      setPendingRefundId(null);
      setPaymentNeedsRefresh(false);
      setRefundTarget(null);
      setRefundAmount('');
      setRefundReason('');
    } catch (refundError) {
      setError(refundCommitted ? words.refreshFailed : messageOf(refundError, isArabic ? 'تعذر تسجيل الاسترداد.' : 'Could not refund payment.'));
    } finally {
      setBusy(false);
    }
  }

  const matchingSubscriptions = subscriptions.filter((subscription) => subscription.currency === branchCurrency);
  const mismatchedSubscriptions = subscriptions.some((subscription) => subscription.currency !== branchCurrency);

  if (!canCollect) return null;

  return (
    <section className="space-y-4" aria-labelledby="member-payments-heading">
      <h3 id="member-payments-heading" className="font-extrabold">{words.title}</h3>
      {canCollect && (
        <form className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4" onSubmit={collect}>
          <div className="flex items-center gap-2 text-sm font-bold"><Wallet className="h-4 w-4" />{words.collect}</div>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">{words.amount} ({branchCurrency})</span>
            <input className="form-control" disabled={busy || paymentNeedsRefresh} inputMode="decimal" maxLength={15} onChange={(event) => setAmount(event.target.value)} pattern="[0-9]+([.][0-9]{1,2})?" required value={amount} />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">{words.method}</span>
            <select className="form-control" disabled={busy || paymentNeedsRefresh} onChange={(event) => setMethod(event.target.value as Method)} value={method}>
              {ways.on.map((value) => <option disabled={value === 'CASH' && canManageCash && cashSessionOpen === false} key={value} value={value}>{methodName(value, isArabic)}{value === 'CASH' && canManageCash && cashSessionOpen === false ? (isArabic ? ' — الوردية مغلقة' : ' — session closed') : ''}</option>)}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">{words.subscription}</span>
            <select className="form-control" disabled={busy || paymentNeedsRefresh} onChange={(event) => { setSubscriptionId(event.target.value); setInvoiceId(''); }} value={subscriptionId}>
              <option value="">{words.noSubscription}</option>
              {matchingSubscriptions.map((subscription) => <option key={subscription.id} value={subscription.id}>{subscription.planName} — {subscription.state}</option>)}
            </select>
          </label>
          {mismatchedSubscriptions && <p className="text-xs text-amber-700">{words.currencyMismatch}</p>}
          {invoicesError && <p className="text-xs text-rose-700" role="alert">{invoicesError}</p>}
          {canReadInvoices && !subscriptionId && (
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold">{words.invoice}</span>
              <select className="form-control" disabled={busy || paymentNeedsRefresh} onChange={(event) => setInvoiceId(event.target.value)} value={invoiceId}>
                <option value="">{words.noInvoice}</option>
                {invoices.map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.invoiceNo} — {formatCurrency(invoice.outstanding, invoice.currency, locale)}</option>)}
              </select>
              {invoices.length === 0 && <span className="text-xs text-slate-500">{words.noInvoices}</span>}
            </label>
          )}
          {subscriptionId && <p className="text-xs text-slate-500">{isArabic ? 'سيخصص النظام الدفعة لفاتورة هذا الاشتراك فقط، دون تحويلها لفاتورة اشتراك آخر.' : 'The server allocates this payment to this subscription invoice only.'}</p>}
          <label className="block space-y-1.5"><span className="text-sm font-semibold">{referenceLabel(ways.needsReference(method), isArabic)}</span><input className="form-control" disabled={busy || paymentNeedsRefresh} maxLength={100} onChange={(event) => setReference(event.target.value)} required={ways.needsReference(method)} value={reference} /></label>
          <label className="block space-y-1.5"><span className="text-sm font-semibold">{words.note}</span><textarea className="form-control min-h-16" disabled={busy || paymentNeedsRefresh} maxLength={500} onChange={(event) => setNote(event.target.value)} value={note} /></label>

          {canManageCash && cashSessionOpen === false && (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
              <p className="flex items-center gap-2 text-sm font-bold text-amber-900"><Banknote className="h-4 w-4" />{words.cashRequired}</p>
              <div className="space-y-2">
                <label className="block space-y-1"><span className="text-xs font-semibold">{words.openingFloat} ({branchCurrency})</span><input className="form-control" inputMode="decimal" maxLength={15} onChange={(event) => setOpeningFloat(event.target.value)} pattern="[0-9]+([.][0-9]{1,2})?" required value={openingFloat} /></label>
                <button className="rounded-xl bg-amber-700 px-3 py-2 text-xs font-bold text-white" disabled={openingSession || busy || paymentNeedsRefresh} onClick={() => void openSession()} type="button">{openingSession ? <LoaderCircle className="me-1 inline h-4 w-4 animate-spin" /> : <Plus className="me-1 inline h-4 w-4" />}{words.confirmOpen}</button>
              </div>
            </div>
          )}
          {canManageCash && cashSessionOpen === true && <p className="text-xs text-emerald-700" role="status">{words.sessionOpen}</p>}
          {cashSessionError && <p className="text-xs text-amber-700" role="alert">{cashSessionError}</p>}
          {paymentNeedsRefresh && <button className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900" disabled={busy} onClick={() => void retryRefresh()} type="button">{words.retryRefresh}</button>}
          <button className="primary-button" disabled={busy || paymentNeedsRefresh || !amount.trim() || (method === 'CASH' && canManageCash && (cashSessionOpen === false || (cashSessionOpen === null && !cashSessionError)))} type="submit">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}{words.submit}</button>
        </form>
      )}

      {selectedPayment && (
        <div className="space-y-3 rounded-2xl border border-slate-200 p-4" data-testid="payment-detail-panel">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong>{words.receipt}: {selectedPayment.receiptNo}</strong><button className="text-sm underline" type="button" onClick={() => { setSelectedPayment(null); setRefundTarget(null); }}>{words.cancel}</button></div>
          <p className="text-sm">{formatCurrency(selectedPayment.amount, selectedPayment.currency, locale)} · {methodName(selectedPayment.method, isArabic)}</p>
          {selectedPayment.kind === 'PAYMENT' && <p className="text-sm">{words.unallocated}: <strong>{formatCurrency(selectedPayment.unallocatedAmount, selectedPayment.unallocatedCurrency, locale)}</strong></p>}
          {selectedPayment.allocations.length > 0 && <div><p className="text-xs font-bold">{words.allocated}</p>{selectedPayment.allocations.map((allocation) => <p className="text-xs" key={allocation.id}>{allocation.invoiceNo}: {formatCurrency(allocation.amount, allocation.currency, locale)}</p>)}</div>}
          {selectedPayment.refunds.length > 0 && <div><p className="text-xs font-bold">{words.refunds}</p>{selectedPayment.refunds.map((refund) => <p className="text-xs" key={refund.id}>{refund.receiptNo}: {formatCurrency(refund.amount, refund.currency, locale)}</p>)}</div>}
          {canRefund && selectedPayment.kind === 'PAYMENT' && <button className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700" disabled={busy || paymentNeedsRefresh} onClick={() => { setRefundTarget(selectedPayment); setRefundAmount(''); setRefundReason(''); }} type="button"><RefreshCw className="me-1 inline h-4 w-4" />{words.refund}</button>}
        </div>
      )}
      {refundTarget && (
        <form className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-4" onSubmit={refundPayment}>
          <strong className="text-sm">{words.refund}: {refundTarget.receiptNo}</strong>
          <label className="block space-y-1.5"><span className="text-xs font-bold">{words.refundAmount}</span><input className="form-control" disabled={busy || paymentNeedsRefresh} inputMode="decimal" maxLength={15} pattern="[0-9]+([.][0-9]{1,2})?" value={refundAmount} onChange={(event) => setRefundAmount(event.target.value)} /></label>
          <label className="block space-y-1.5"><span className="text-xs font-bold">{words.refundReason}</span><textarea className="form-control min-h-20" disabled={busy || paymentNeedsRefresh} minLength={2} maxLength={500} required value={refundReason} onChange={(event) => setRefundReason(event.target.value)} /></label>
          <ReasonChips disabled={busy || paymentNeedsRefresh} isArabic={isArabic} list="refundReasons" onPick={setRefundReason} />
          <div className="flex gap-2"><button className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white" disabled={busy || paymentNeedsRefresh || refundReason.trim().length < 2} type="submit">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}{words.confirmRefund}</button><button className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold" disabled={busy || paymentNeedsRefresh} onClick={() => setRefundTarget(null)} type="button">{words.cancel}</button></div>
        </form>
      )}
      {result && (
        <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4" role="status">
          <p className="flex items-center gap-2 font-bold text-emerald-900"><CheckCircle2 className="h-4 w-4" />{words.saleDone}</p>
          <p className="text-sm">{words.receipt}: <strong>{result.receiptNo}</strong> · {formatCurrency(result.amount, result.currency, locale)} · {methodName(result.method, isArabic)}</p>
          {result.allocations.length > 0 && <p className="text-xs text-emerald-900">{words.allocated}: {result.allocations.map((allocation) => formatCurrency(allocation.amount, result.currency, locale)).join('، ')}</p>}
          <p className="text-xs text-emerald-900">{words.unallocated}: {formatCurrency(result.unallocatedAmount, result.currency, locale)}</p>
          <p className="text-xs text-emerald-900">{words.balance}: {formatCurrency(result.memberBalance, result.memberBalanceCurrency, locale)}</p>
        </div>
      )}

      {error && <p className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}
      {notice && !result && <p className="text-sm text-emerald-700" role="status">{notice}</p>}

      {canCollect && (
        <div className="space-y-2">
          <h4 className="flex items-center gap-2 text-sm font-bold"><Receipt className="h-4 w-4" />{words.history}</h4>
          {paymentsError ? <p className="text-sm text-rose-700" role="alert">{paymentsError}</p> : payments.length ? (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[30rem] text-start text-xs">
                <thead className="bg-slate-50 text-slate-500"><tr><th className="p-3">{words.receipt}</th><th className="p-3">{isArabic ? 'التاريخ' : 'Date'}</th><th className="p-3">{words.method}</th><th className="p-3">{words.amount}</th><th className="p-3">{words.details}</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((payment) => <tr key={payment.id}><td className="p-3 font-semibold">{payment.receiptNo}</td><td className="whitespace-nowrap p-3">{formatDate(payment.paidAt, locale, { dateStyle: 'short' })}</td><td className="p-3"><PaymentMethodMark isArabic={isArabic} method={payment.method} /></td><td className="p-3 tabular-nums">{formatCurrency(payment.amount, payment.currency, locale)}</td><td className="p-3"><button className="font-bold underline" disabled={busy || paymentNeedsRefresh} onClick={() => void openDetails(payment)} type="button">{words.details}</button></td></tr>)}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-slate-500">{words.noPayments}</p>}
        </div>
      )}
    </section>
  );
}
