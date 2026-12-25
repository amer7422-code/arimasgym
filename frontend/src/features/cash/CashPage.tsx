import { ReasonChips } from '../../shared/financialReasons';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { BackChevron, ForwardChevron } from '../../shared/ui/DirectionIcons';
import { Wallet, Banknote } from '../../shared/ui/solidGlyphs';
import { PaymentMethodMark } from '../../shared/ui/Shapes';
import { clearLoadError } from '../../shared/liveSync/loadError';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { EmptyState, InlineAlert, LoadingState, PageHeader } from '../../shared/ui/Primitives';
import { ApiError, apiRequest } from '../../api/client';
import { formatAmount, formatCurrency, formatDate } from '../../shared/formatters';
import { NoPermission } from '../../shared/PermissionNotice';
import { useAuth } from '../../auth/AuthProvider';

type Page<T> = { items: T[]; total: number; page: number; pageSize: number };
type CashSession = {
  id: string; openedAt: string; closedAt: string | null; isOpen: boolean;
  openingFloat: string; expectedCash: string | null; countedCash: string | null; difference: string | null;
};
type Payment = {
  id: string; receiptNo: string; paidAt: string; kind: 'PAYMENT' | 'REFUND';
  amount: string; currency: string; method: string;
  member?: { memberNo: number; fullName: string } | null;
};
type Invoice = { id: string; invoiceNo: string; outstanding: string; currency: string };
type Allocation = { id: string; invoiceNo: string; amount: string; currency: string };
type PaymentDetail = {
  id: string; receiptNo: string; kind: 'PAYMENT' | 'REFUND'; memberId: string | null; posSaleId?: string | null;
  amount: string; currency: string; method: string; unallocatedAmount: string;
  unallocatedCurrency: string; member?: { memberNo: number; fullName: string } | null;
  branch?: { name: string } | null; allocations: Allocation[];
  refunds: { receiptNo: string; amount: string; currency: string }[];
};

type Props = { isArabic: boolean };
const today = () => new Date().toLocaleDateString('en-CA');
const errorText = (error: unknown, fallback: string) => error instanceof ApiError || error instanceof Error ? error.message : fallback;
const money = (value: string | null, currency?: string) => value === null ? '—' : formatCurrency(value, currency ?? '');
const time = (value: string) => formatDate(value, 'ar-EG', { dateStyle: 'short', timeStyle: 'short' });
const key = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export default function CashPage({ isArabic }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;
  const requestVersion = useRef(0);
  const detailRequestVersion = useRef(0);
  const loadError = useRef<string | null>(null);
  const branch = auth.branches.find((item) => item.id === branchId);
  const canSession = auth.hasPermission('cash.session');
  const canCollect = auth.hasPermission('payment.collect');
  const canRefund = auth.hasPermission('payment.refund');
  const canAllocate = auth.hasPermission('payment.allocate') && auth.hasPermission('invoice.read');
  const [session, setSession] = useState<CashSession | null>(null);
  const [sessions, setSessions] = useState<Page<CashSession> | null>(null);
  const [sessionPage, setSessionPage] = useState(1);
  const [payments, setPayments] = useState<Page<Payment> | null>(null);
  const [paymentPage, setPaymentPage] = useState(1);
  const [detail, setDetail] = useState<PaymentDetail | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [selectedInvoice, setSelectedInvoice] = useState('');
  const [openingFloat, setOpeningFloat] = useState('0.00');
  const [countedCash, setCountedCash] = useState('');
  const [closeNote, setCloseNote] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const idempotencyKeys = useRef(new Map<string, { fingerprint: string; key: string }>());
  const stableKey = (scope: string, fingerprint: string) => {
    const existing = idempotencyKeys.current.get(scope);
    if (existing?.fingerprint === fingerprint) return existing.key;
    const next = key();
    idempotencyKeys.current.set(scope, { fingerprint, key: next });
    return next;
  };

  const t = {
    title: isArabic ? 'الصندوق والمدفوعات' : 'Cash & payments',
    session: isArabic ? 'جلسة الصندوق' : 'Cash session',
    open: isArabic ? 'فتح الصندوق' : 'Open cash session',
    close: isArabic ? 'إغلاق وجرد الصندوق' : 'Close and reconcile',
    float: isArabic ? 'رصيد البداية' : 'Opening float',
    counted: isArabic ? 'النقد المعدود' : 'Counted cash',
    note: isArabic ? 'ملاحظة الإغلاق' : 'Closing note',
    history: isArabic ? 'سجل جلسات الصندوق' : 'Cash session history',
    payments: isArabic ? 'مدفوعات اليوم' : "Today's payments",
    detail: isArabic ? 'تفاصيل الإيصال' : 'Receipt details',
    previous: isArabic ? 'السابق' : 'Previous',
    next: isArabic ? 'التالي' : 'Next',
    empty: isArabic ? 'لا توجد سجلات.' : 'No records found.',
    retry: isArabic ? 'إعادة المحاولة' : 'Retry',
  };

  // A quiet reload (LIVE-SYNC-01) keeps the drawer and today's payments on screen, never cancels a reload
  // the staff member started, and touches no typed amount.
  const load = useCallback(async (p = 1, sp = 1, quiet = false) => {
    if (!branchId) return;
    const version = quiet ? requestVersion.current : ++requestVersion.current;
    if (!quiet) { setLoading(true); setError(null); }
    try {
      const jobs: Promise<unknown>[] = [];
      if (canSession) {
        jobs.push(apiRequest<Page<CashSession>>(`/cash-sessions?branchId=${encodeURIComponent(branchId)}&open=true&page=1&pageSize=1`));
        jobs.push(apiRequest<Page<CashSession>>(`/cash-sessions?branchId=${encodeURIComponent(branchId)}&page=${sp}&pageSize=20`));
      }
      if (canCollect) jobs.push(apiRequest<Page<Payment>>(`/payments?branchId=${encodeURIComponent(branchId)}&from=${today()}&to=${today()}&page=${p}&pageSize=20`));
      const results = await Promise.all(jobs);
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      let index = 0;
      if (canSession) {
        const openPage = results[index++] as Page<CashSession>;
        const historyPage = results[index++] as Page<CashSession>;
        setSession(openPage.items[0] ?? null);
        setSessions(historyPage);
      }
      if (canCollect) setPayments(results[index] as Page<Payment>);
      setPaymentPage(p); setSessionPage(sp);
      if (quiet) clearLoadError(setError, loadError);
    } catch (e) {
      if (quiet) throw e;
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setError(loadError.current = errorText(e, isArabic ? 'تعذر تحميل بيانات الصندوق.' : 'Could not load cash data.'));
    } finally { if (!quiet && version === requestVersion.current && activeBranch.current === branchId) setLoading(false); }
  }, [branchId, canSession, canCollect, isArabic]);

  useAutoRefresh(() => load(paymentPage, sessionPage, true), { enabled: !loading && !busy });

  useEffect(() => {
    activeBranch.current = branchId;
    requestVersion.current += 1;
    detailRequestVersion.current += 1;
    setSession(null); setSessions(null); setPayments(null); setDetail(null); setInvoices([]); setSelectedInvoice('');
    void load(1, 1);
  }, [branchId, load]);

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(null); setNotice(null);
    try { await action(); }
    catch (e) { setError(errorText(e, isArabic ? 'تعذر تنفيذ العملية.' : 'The operation failed.')); }
    finally { setBusy(false); }
  }

  async function openSession() {
    await run(async () => {
      await apiRequest('/cash-sessions/open', { method: 'POST', body: { branchId, openingFloat } });
      setNotice(isArabic ? 'تم فتح جلسة الصندوق.' : 'Cash session opened.');
      await load(1, 1);
    });
  }

  async function closeSession() {
    if (!session || !countedCash.trim()) return;
    await run(async () => {
      const result = await apiRequest<{ expectedCash: string; countedCash: string; difference: string }>(`/cash-sessions/${session.id}/close`, {
        method: 'POST', body: { countedCash, ...(closeNote.trim() ? { note: closeNote.trim() } : {}) },
      });
      setNotice(isArabic ? `أُغلقت الجلسة. المتوقع ${formatAmount(result.expectedCash)}، المعدود ${formatAmount(result.countedCash)}، الفرق ${formatAmount(result.difference)}.`
        : `Session closed. Expected ${formatAmount(result.expectedCash)}, counted ${formatAmount(result.countedCash)}, difference ${formatAmount(result.difference)}.`);
      setCountedCash(''); setCloseNote('');
      await load(paymentPage, 1);
    });
  }

  async function openDetail(id: string) {
    await run(() => loadDetail(id));
  }

  // Refreshes the open payment without run(): run() clears the notice and busy state, which
  // would hide the success message of the action that just committed.
  async function loadDetail(id: string) {
    const version = ++detailRequestVersion.current;
    const requestedBranch = branchId;
    const result = await apiRequest<PaymentDetail>(`/payments/${id}`);
    if (version !== detailRequestVersion.current || activeBranch.current !== requestedBranch) return;
    setDetail(result); setInvoices([]); setSelectedInvoice('');
    // Point-of-sale payments (and walk-in ones, which have no member) settle only their own sale invoice.
    if (result.kind === 'PAYMENT' && result.memberId && !result.posSaleId && result.unallocatedAmount !== '0.00' && canAllocate) {
      const invoicePage = await apiRequest<Page<Invoice>>(`/invoices?memberId=${encodeURIComponent(result.memberId)}&page=1&pageSize=100`);
      if (version !== detailRequestVersion.current || activeBranch.current !== requestedBranch) return;
      const eligible = invoicePage.items.filter((invoice) => invoice.currency === result.currency && invoice.outstanding !== '0.00');
      setInvoices(eligible); setSelectedInvoice(eligible[0]?.id ?? '');
    }
  }

  async function allocate() {
    if (!detail || !selectedInvoice) return;
    await run(async () => {
      await apiRequest(`/payments/${detail.id}/allocations`, { method: 'POST', body: { invoiceId: selectedInvoice }, headers: { 'Idempotency-Key': stableKey('allocate:' + detail.id, selectedInvoice) } });
      idempotencyKeys.current.delete('allocate:' + detail.id);
      setNotice(isArabic ? 'تم تخصيص الدفعة.' : 'Payment allocated.');
      await loadDetail(detail.id); await load(paymentPage, sessionPage);
    });
  }

  async function reverseAllocation(allocation: Allocation) {
    if (!detail || !(await askConfirm({ title: isArabic ? `فك تخصيص ${money(allocation.amount, allocation.currency)} من ${allocation.invoiceNo}؟` : `Reverse ${money(allocation.amount, allocation.currency)} from ${allocation.invoiceNo}?`, tone: 'danger', confirmLabel: isArabic ? 'فك التخصيص' : 'Reverse' }))) return;
    await run(async () => {
      await apiRequest(`/payment-allocations/${allocation.id}/reverse`, { method: 'POST', body: {}, headers: { 'Idempotency-Key': stableKey('reverse:' + allocation.id, allocation.id) } });
      idempotencyKeys.current.delete('reverse:' + allocation.id);
      setNotice(isArabic ? 'تم فك التخصيص.' : 'Allocation reversed.');
      await loadDetail(detail.id); await load(paymentPage, sessionPage);
    });
  }

  async function refund() {
    if (!detail || !refundAmount.trim() || refundReason.trim().length < 2) return;
    await run(async () => {
      await apiRequest(`/payments/${detail.id}/refund`, { method: 'POST', body: { amount: refundAmount, reason: refundReason.trim() }, headers: { 'Idempotency-Key': stableKey('refund:' + detail.id, JSON.stringify({ amount: refundAmount, reason: refundReason.trim() })) } });
      idempotencyKeys.current.delete('refund:' + detail.id);
      setNotice(isArabic ? 'تم تسجيل الاسترداد.' : 'Refund recorded.');
      setRefundAmount(''); setRefundReason('');
      await loadDetail(detail.id); await load(paymentPage, sessionPage);
    });
  }

  const pager = (page: Page<unknown> | null, onPage: (value: number) => void) => page && (
    <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
      <span>{isArabic ? `صفحة ${page.page} · ${page.total} سجل` : `Page ${page.page} · ${page.total} records`}</span>
      <div className="flex gap-2">
        <button className="secondary-button" disabled={page.page <= 1 || busy} onClick={() => onPage(page.page - 1)} type="button"><BackChevron />{t.previous}</button>
        <button className="secondary-button" disabled={page.page * page.pageSize >= page.total || busy} onClick={() => onPage(page.page + 1)} type="button">{t.next}<ForwardChevron /></button>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader icon="cash"
        eyebrow={isArabic ? 'المالية' : 'FINANCE'}
        title={t.title}
        description={(branch?.name ?? '') + ' · ' + (branch?.currency ?? '')}
      />
      {error && <InlineAlert message={error} action={<button className="font-bold underline" onClick={() => void load(paymentPage, sessionPage)} type="button">{t.retry}</button>} />}
      {notice && <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800" role="status">{notice}</p>}
      {loading && <LoadingState label={isArabic ? 'جارٍ التحميل…' : 'Loading…'} />}

      {canSession && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2"><Wallet className="h-5 w-5 text-slate-500" /><h2 className="font-extrabold">{t.session}</h2></div>
        {!session ? <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); void openSession(); }}>
          <label className="min-w-48 flex-1 space-y-1 text-sm"><span>{t.float} ({branch?.currency})</span><input className="form-control" inputMode="decimal" min="0" required step="0.01" value={openingFloat} onChange={(event) => setOpeningFloat(event.target.value)} /></label>
          <button className="primary-button" disabled={busy || loading} type="submit">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}{t.open}</button>
        </form> : <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void closeSession(); }}>
          <div className="rounded-xl bg-slate-50 p-4 text-sm"><p className="font-bold">{isArabic ? 'الصندوق مفتوح' : 'Session open'}</p><p className="mt-1 text-slate-500">{time(session.openedAt)} · {t.float}: {money(session.openingFloat, branch?.currency)}</p></div>
          <label className="space-y-1 text-sm"><span>{t.counted} ({branch?.currency})</span><input className="form-control" inputMode="decimal" min="0" required step="0.01" value={countedCash} onChange={(event) => setCountedCash(event.target.value)} /></label>
          <label className="space-y-1 text-sm sm:col-span-2"><span>{t.note}</span><input className="form-control" value={closeNote} onChange={(event) => setCloseNote(event.target.value)} /></label>
          <div className="sm:col-span-2"><button className="primary-button" disabled={busy || loading} type="submit">{t.close}</button></div>
        </form>}
      </section>}

      {canSession && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-extrabold">{t.history}</h2>
        <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-start text-sm"><thead className="text-xs text-slate-500"><tr><th className="p-2">{isArabic ? 'وقت الفتح' : 'Opened'}</th><th className="p-2">{isArabic ? 'الحالة' : 'Status'}</th><th className="p-2">{t.float}</th><th className="p-2">{isArabic ? 'المتوقع' : 'Expected'}</th><th className="p-2">{isArabic ? 'المعدود' : 'Counted'}</th><th className="p-2">{isArabic ? 'الفرق' : 'Difference'}</th></tr></thead>
        <tbody>{sessions?.items.map((item) => <tr className="border-t border-slate-100" key={item.id}><td className="p-2">{time(item.openedAt)}</td><td className="p-2">{item.isOpen ? (isArabic ? 'مفتوح' : 'Open') : (isArabic ? 'مغلق' : 'Closed')}</td><td className="p-2" dir="ltr">{money(item.openingFloat, branch?.currency)}</td><td className="p-2" dir="ltr">{money(item.expectedCash, branch?.currency)}</td><td className="p-2" dir="ltr">{money(item.countedCash, branch?.currency)}</td><td className="p-2" dir="ltr">{money(item.difference, branch?.currency)}</td></tr>)}</tbody></table></div>
        {!sessions?.items.length && !loading && <EmptyState icon={<Wallet className="h-6 w-6" />}>{t.empty}</EmptyState>}
        {pager(sessions, (value) => void load(paymentPage, value))}
      </section>}

      {canCollect && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-extrabold">{t.payments}</h2>
        <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-start text-sm"><thead className="text-xs text-slate-500"><tr><th className="p-2">{isArabic ? 'الإيصال' : 'Receipt'}</th><th className="p-2">{isArabic ? 'الوقت' : 'Time'}</th><th className="p-2">{isArabic ? 'العضو' : 'Member'}</th><th className="p-2">{isArabic ? 'النوع' : 'Type'}</th><th className="p-2">{isArabic ? 'الطريقة' : 'Method'}</th><th className="p-2">{isArabic ? 'المبلغ' : 'Amount'}</th><th className="p-2"></th></tr></thead>
        <tbody>{payments?.items.map((item) => <tr className="border-t border-slate-100" key={item.id}><td className="p-2" dir="ltr">{item.receiptNo}</td><td className="p-2">{time(item.paidAt)}</td><td className="p-2">{item.member ? `${item.member.memberNo} — ${item.member.fullName}` : (isArabic ? 'زبون عابر' : 'Walk-in customer')}</td><td className="p-2">{item.kind === 'REFUND' ? (isArabic ? 'استرداد' : 'Refund') : (isArabic ? 'دفعة' : 'Payment')}</td><td className="p-2"><PaymentMethodMark isArabic={isArabic} method={item.method} /></td><td className="p-2" dir="ltr">{money(item.amount, item.currency)}</td><td className="p-2"><button className="secondary-button" disabled={busy} onClick={() => void openDetail(item.id)} type="button">{isArabic ? 'تفاصيل' : 'Details'}</button></td></tr>)}</tbody></table></div>
        {!payments?.items.length && !loading && <EmptyState icon={<Banknote className="h-6 w-6" />}>{t.empty}</EmptyState>}
        {pager(payments, (value) => void load(value, sessionPage))}
      </section>}

      {detail && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-extrabold">{t.detail} {detail.receiptNo}</h2><button className="secondary-button" onClick={() => setDetail(null)} type="button">{isArabic ? 'إغلاق' : 'Close'}</button></div>
        <p className="text-sm text-slate-600">{detail.member ? `${detail.member.memberNo} — ${detail.member.fullName}` : (isArabic ? 'زبون عابر' : 'Walk-in customer')} · {detail.branch?.name}</p>
        <div className="grid gap-3 text-sm sm:grid-cols-3"><p>{isArabic ? 'المبلغ' : 'Amount'}: <b dir="ltr">{money(detail.amount, detail.currency)}</b></p><p>{isArabic ? 'طريقة الدفع' : 'Method'}: <b><PaymentMethodMark isArabic={isArabic} method={detail.method} /></b></p><p>{isArabic ? 'غير مخصص' : 'Unallocated'}: <b dir="ltr">{money(detail.unallocatedAmount, detail.unallocatedCurrency)}</b></p></div>
        <h3 className="font-bold">{isArabic ? 'التخصيصات' : 'Allocations'}</h3>
        {detail.allocations.length ? <div className="space-y-2">{detail.allocations.map((allocation) => <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-sm" key={allocation.id}><span>{allocation.invoiceNo} · {money(allocation.amount, allocation.currency)}</span>{canAllocate && <button className="secondary-button" disabled={busy} onClick={() => void reverseAllocation(allocation)} type="button">{isArabic ? 'فك التخصيص' : 'Reverse allocation'}</button>}</div>)}</div> : <p className="text-sm text-slate-500">{t.empty}</p>}
        {canAllocate && invoices.length > 0 && <div className="flex flex-wrap items-end gap-2"><label className="min-w-64 flex-1 space-y-1 text-sm"><span>{isArabic ? 'فاتورة مفتوحة بنفس العضو والعملة' : 'Open invoice for same member and currency'}</span><select className="form-control" value={selectedInvoice} onChange={(event) => setSelectedInvoice(event.target.value)}>{invoices.map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.invoiceNo} · {money(invoice.outstanding, invoice.currency)}</option>)}</select></label><button className="primary-button" disabled={busy || !selectedInvoice} onClick={() => void allocate()} type="button">{isArabic ? 'تخصيص الدفعة' : 'Allocate payment'}</button></div>}
        {detail.posSaleId && <p className="border-t border-slate-100 pt-4 text-sm text-slate-600">{isArabic ? 'دفعة بيع من نقطة البيع: تُسترد بإلغاء البيع من صفحة الطلبات.' : 'A point-of-sale payment: refund it by cancelling the sale from Orders.'}</p>}
        {canRefund && detail.kind === 'PAYMENT' && !detail.posSaleId && <div className="grid gap-2 border-t border-slate-100 pt-4 sm:grid-cols-2"><label className="space-y-1 text-sm"><span>{isArabic ? 'مبلغ الاسترداد' : 'Refund amount'}</span><input className="form-control" inputMode="decimal" min="0.01" required step="0.01" value={refundAmount} onChange={(event) => setRefundAmount(event.target.value)} /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'سبب الاسترداد' : 'Refund reason'}</span><input className="form-control" minLength={2} required value={refundReason} onChange={(event) => setRefundReason(event.target.value)} /></label><div className="sm:col-span-2"><ReasonChips disabled={busy} isArabic={isArabic} list="refundReasons" onPick={setRefundReason} /></div><div className="sm:col-span-2"><button className="secondary-button" disabled={busy || !refundAmount || refundReason.trim().length < 2} onClick={() => void refund()} type="button">{isArabic ? 'تسجيل الاسترداد' : 'Issue refund'}</button></div></div>}
        <h3 className="font-bold">{isArabic ? 'سجل الاستردادات' : 'Refund history'}</h3>
        {detail.refunds.length ? <ul className="list-inside list-disc text-sm">{detail.refunds.map((item) => <li key={item.receiptNo}>{item.receiptNo} — {money(item.amount, item.currency)}</li>)}</ul> : <p className="text-sm text-slate-500">{t.empty}</p>}
      </section>}
      {!canSession && !canCollect && <NoPermission isArabic={isArabic} />}
    </div>
  );
}
