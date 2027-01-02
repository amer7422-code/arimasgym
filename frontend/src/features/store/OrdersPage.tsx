import { ReasonChips } from '../../shared/financialReasons';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { type BadgeTone } from '../../shared/ui/StatusBadge';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Ban, ShoppingCart, Eye, Building2, ReceiptText } from '../../shared/ui/solidGlyphs';
import { PaymentMethodMark } from '../../shared/ui/Shapes';
import { AppIcon } from '../../shared/ui/AppIcon';
import { SearchField } from '../../shared/ui/SearchField';
import { clearLoadError } from '../../shared/liveSync/loadError';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { ApiError } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { formatAmount, formatCurrency, formatDate } from '../../shared/formatters';
import { useScreenLayout } from '../../shared/screenLayout/screenLayouts';
import Modal from '../../shared/ui/Modal';
import { EmptyState, InlineAlert, LoadingState } from '../../shared/ui/Primitives';
import PrintInvoice from '../invoices/PrintInvoice';
import { SECONDARY_BUTTON } from './ProductEditor';
import { newIdempotencyKey, posApi, type SaleDetail, type SalePage, type SaleStatus } from './posApi';

type Props = { isArabic: boolean; onOpenPos?: () => void };

const STATUS_BADGE: Record<SaleStatus, BadgeTone> = {
  COMPLETED: 'success',
  CANCELLED: 'danger',
};
const messageOf = (error: unknown, fallback: string) => (error instanceof ApiError || error instanceof Error ? error.message : fallback);

export default function OrdersPage({ isArabic, onOpenPos }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const branch = auth.branches.find((item) => item.id === branchId);
  const canCancel = auth.hasPermission('pos.cancel');
  // FIN-PAGES-01: the print button follows the one switch of the invoices screen.
  const invoicesLayout = useScreenLayout('invoices');
  const requestVersion = useRef(0);
  const loadError = useRef<string | null>(null);
  const cancelKey = useRef<{ saleId: string; fingerprint: string; key: string } | null>(null);

  const [data, setData] = useState<SalePage | null>(null);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<SaleStatus | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [applied, setApplied] = useState<{ q: string; status: SaleStatus | ''; from: string; to: string }>({ q: '', status: '', from: '', to: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<SaleDetail | null>(null);
  const [detailBusy, setDetailBusy] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [refundConfirmed, setRefundConfirmed] = useState(false);
  const [refundReference, setRefundReference] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const timeZone = branch?.timezone || undefined;
  const when = (value: string) => {
    try {
      return formatDate(value, locale, { dateStyle: 'medium', timeStyle: 'short', ...(timeZone ? { timeZone } : {}) });
    } catch {
      return formatDate(value, locale, { dateStyle: 'medium', timeStyle: 'short' });
    }
  };

  const t = {
    eyebrow: isArabic ? 'المتجر' : 'Store',
    title: isArabic ? 'إدارة الطلبات' : 'Orders',
    description: isArabic
      ? 'كل مبيعات نقطة البيع في الفرع: الفاتورة والإيصال وطريقة الدفع والأصناف. يمكن إلغاء البيع كاملًا مع استرداد المبلغ وإرجاع الكميات للمخزون.'
      : 'Every point-of-sale sale in the branch: invoice, receipt, payment method and items. A whole sale can be cancelled, refunding the money and returning the stock.',
    pos: isArabic ? 'نقطة البيع' : 'Point of sale',
    count: (n: number) => (isArabic ? `${n} طلب` : `${n} orders`),
    search: isArabic ? 'رقم الفاتورة أو الإيصال أو اسم العضو أو رقمه' : 'Invoice or receipt number, or member name or number',
    searchButton: isArabic ? 'بحث' : 'Search',
    allStatuses: isArabic ? 'كل الحالات' : 'All statuses',
    from: isArabic ? 'من تاريخ' : 'From',
    to: isArabic ? 'إلى تاريخ' : 'To',
    loading: isArabic ? 'جارٍ تحميل الطلبات…' : 'Loading orders…',
    empty: isArabic ? 'لا توجد طلبات بعد.' : 'No orders yet.',
    emptySearch: isArabic ? 'لا توجد طلبات مطابقة.' : 'No matching orders.',
    noBranch: isArabic ? 'اختر فرعًا لعرض طلباته.' : 'Select a branch to see its orders.',
    invoice: isArabic ? 'الفاتورة' : 'Invoice',
    date: isArabic ? 'التاريخ' : 'Date',
    customer: isArabic ? 'العميل' : 'Customer',
    walkIn: isArabic ? 'زبون عابر' : 'Walk-in customer',
    items: (n: number) => (isArabic ? `${n} صنف` : `${n} items`),
    method: isArabic ? 'الدفع' : 'Payment',
    total: isArabic ? 'الإجمالي' : 'Total',
    status: isArabic ? 'الحالة' : 'Status',
    statusLabel: (value: SaleStatus) => (value === 'COMPLETED' ? (isArabic ? 'مكتمل' : 'Completed') : (isArabic ? 'ملغى' : 'Cancelled')),
    view: isArabic ? 'عرض' : 'View',
    close: isArabic ? 'إغلاق' : 'Close',
    previous: isArabic ? 'السابق' : 'Previous',
    next: isArabic ? 'التالي' : 'Next',
    pageOf: (current: number, pages: number) => (isArabic ? `صفحة ${current} من ${pages}` : `Page ${current} of ${pages}`),
    receipt: isArabic ? 'الإيصال' : 'Receipt',
    cashier: isArabic ? 'الكاشير' : 'Cashier',
    reference: isArabic ? 'المرجع' : 'Reference',
    product: isArabic ? 'الصنف' : 'Item',
    quantity: isArabic ? 'الكمية' : 'Qty',
    price: isArabic ? 'السعر' : 'Price',
    lineDiscount: isArabic ? 'الخصم' : 'Discount',
    subtotal: isArabic ? 'المجموع' : 'Subtotal',
    discount: isArabic ? 'الخصم' : 'Discount',
    cancelledOn: isArabic ? 'أُلغي البيع' : 'Cancelled',
    by: isArabic ? 'بواسطة' : 'by',
    creditNote: isArabic ? 'الإشعار الدائن' : 'Credit note',
    refund: isArabic ? 'إيصال الاسترداد' : 'Refund receipt',
    cancel: isArabic ? 'إلغاء البيع' : 'Cancel sale',
    cancelHelp: isArabic
      ? 'يُصدر إشعار دائن، ويُسترد المبلغ كاملًا بنفس طريقة الدفع، وتعود الكميات إلى المخزون. الاسترداد النقدي يحتاج صندوقًا مفتوحًا.'
      : 'Issues a credit note, refunds the full amount by the same method and returns the stock. A cash refund needs an open cash session.',
    reason: isArabic ? 'سبب الإلغاء' : 'Reason',
    refundConfirm: isArabic ? 'أؤكد أن المبلغ أُعيد للعميل فعليًا' : 'I confirm the money was actually returned to the customer',
    refundReference: isArabic ? 'مرجع الاسترداد (اختياري)' : 'Refund reference (optional)',
    refundReferenceHelp: isArabic ? 'رقم عملية الاسترداد على البطاقة أو التحويل.' : 'The card or transfer refund transaction number.',
    confirmCancel: isArabic ? 'تأكيد الإلغاء' : 'Confirm cancellation',
    back: isArabic ? 'رجوع' : 'Back',
    failed: isArabic ? 'تعذر تنفيذ العملية.' : 'The operation failed.',
  };

  // A quiet reload (LIVE-SYNC-01) keeps the orders on screen and never cancels a reload the staff member started.
  const load = useCallback(async (quiet = false) => {
    if (!branchId) {
      setLoading(false);
      return;
    }
    const version = quiet ? requestVersion.current : ++requestVersion.current;
    if (!quiet) {
      setLoading(true);
      setError(null);
    }
    try {
      const result = await posApi.sales(branchId, {
        page, q: applied.q || undefined, status: applied.status || undefined, from: applied.from || undefined, to: applied.to || undefined,
      });
      if (version === requestVersion.current) {
        setData(result);
        if (quiet) clearLoadError(setError, loadError);
      }
    } catch (cause) {
      if (quiet) throw cause;
      if (version === requestVersion.current) setError(loadError.current = messageOf(cause, isArabic ? 'تعذر تحميل الطلبات.' : 'Could not load orders.'));
    } finally {
      if (!quiet && version === requestVersion.current) setLoading(false);
    }
  }, [applied, branchId, isArabic, page]);

  useEffect(() => {
    void load();
    return () => { requestVersion.current += 1; };
  }, [load]);

  // Refreshes itself, but not while an order is open or being cancelled. Cancelling a sale is never shown
  // done before the server agrees, because it moves money.
  useAutoRefresh(() => load(true), { enabled: !loading && !busy && !cancelling && detail === null && detailBusy === null });

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setApplied({ q: query.trim(), status, from, to });
  }

  async function open(id: string) {
    setDetailBusy(id);
    setError(null);
    try {
      setDetail(await posApi.sale(id));
      setCancelling(false);
      setReason('');
      setRefundConfirmed(false);
      setRefundReference('');
      setCancelError(null);
    } catch (cause) {
      setError(messageOf(cause, t.failed));
    } finally {
      setDetailBusy(null);
    }
  }

  async function confirmCancel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    if (!refundConfirmed) return;
    const text = reason.trim();
    const reference = detail.method === 'CASH' ? '' : refundReference.trim();
    const fingerprint = JSON.stringify([text, reference]);
    // A retry of the same cancellation reuses its key, so it can never refund twice.
    if (cancelKey.current?.saleId !== detail.id || cancelKey.current.fingerprint !== fingerprint) {
      cancelKey.current = { saleId: detail.id, fingerprint, key: newIdempotencyKey() };
    }
    setBusy(true);
    setCancelError(null);
    try {
      const updated = await posApi.cancel(
        detail.id,
        { reason: text, refundConfirmed: true, ...(reference ? { refundReference: reference } : {}) },
        cancelKey.current.key,
      );
      cancelKey.current = null;
      setDetail(updated);
      setCancelling(false);
      void load();
    } catch (cause) {
      setCancelError(messageOf(cause, t.failed));
    } finally {
      setBusy(false);
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const filtered = Boolean(applied.q || applied.status || applied.from || applied.to);
  const clearFilters = () => {
    setQuery(''); setStatus(''); setFrom(''); setTo('');
    setPage(1);
    setApplied({ q: '', status: '', from: '', to: '' });
  };

  return (
    <div className="flex flex-col gap-6">
      <section aria-label={t.title} className="relative overflow-hidden rounded-3xl border border-slate-800 bg-linear-to-br from-slate-950 via-slate-900 to-slate-800 px-5 py-6 text-white sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="flex min-w-0 flex-[1_1_320px] items-start gap-4">
            <AppIcon className="grid size-14 shrink-0 place-items-center rounded-2xl border border-slate-700 bg-slate-900" iconClassName="h-7 w-7" name="orders" variant="badge" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-400">{t.eyebrow}{branch ? ` · ${branch.name}` : ''}</p>
              <h1 className="mt-1 text-2xl font-black sm:text-3xl">{t.title}</h1>
              <p className="mt-2 max-w-[60ch] text-sm leading-7 text-slate-400">{t.description}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {data && <span className="inline-flex min-h-8 items-center rounded-full border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-200">{t.count(data.total)}</span>}
            {onOpenPos && (
              <button className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border border-white bg-white px-4 text-sm font-extrabold text-slate-900 hover:bg-slate-100" onClick={onOpenPos} type="button">
                <ShoppingCart aria-hidden="true" className="h-[18px] w-[18px]" />{t.pos}
              </button>
            )}
          </div>
        </div>
      </section>

      {!branchId ? <EmptyState icon={<Building2 className="h-6 w-6" />}>{t.noBranch}</EmptyState> : (
        <>
          <form className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 md:grid-cols-[1fr_10rem_10rem_10rem_auto]" onSubmit={applyFilters} role="search">
            <SearchField clearLabel={isArabic ? 'مسح البحث' : 'Clear search'} label={t.search} onChange={setQuery} value={query} />
            <label>
              <span className="sr-only">{t.status}</span>
              <select className="form-control" onChange={(event) => setStatus(event.target.value as SaleStatus | '')} value={status}>
                <option value="">{t.allStatuses}</option>
                <option value="COMPLETED">{t.statusLabel('COMPLETED')}</option>
                <option value="CANCELLED">{t.statusLabel('CANCELLED')}</option>
              </select>
            </label>
            <label><span className="sr-only">{t.from}</span><input aria-label={t.from} className="form-control" onChange={(event) => setFrom(event.target.value)} type="date" value={from} /></label>
            <label><span className="sr-only">{t.to}</span><input aria-label={t.to} className="form-control" onChange={(event) => setTo(event.target.value)} type="date" value={to} /></label>
            <div className="flex gap-2">
              <button className="primary-button" type="submit">{t.searchButton}</button>
            </div>
          </form>

          {error && <InlineAlert message={error} />}

          {loading && !data ? <LoadingState label={t.loading} /> : !data || data.items.length === 0 ? (
            <EmptyState icon={<ReceiptText className="h-6 w-6" />} action={filtered && <button className="secondary-button" onClick={clearFilters} type="button">{isArabic ? 'عرض كل الطلبات' : 'Show all orders'}</button>}>{filtered ? t.emptySearch : t.empty}</EmptyState>
          ) : (
            <section aria-label={t.title} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="hidden grid-cols-[1.2fr_1.2fr_1.4fr_0.8fr_0.9fr_auto] gap-4 border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-extrabold text-slate-500 lg:grid">
                <span>{t.invoice}</span><span>{t.date}</span><span>{t.customer}</span><span>{t.method}</span><span>{t.total}</span><span className="w-[7rem]">{t.status}</span>
              </div>
              <ul className="divide-y divide-slate-100">
                {data.items.map((sale) => (
                  <li className="grid items-center gap-2 px-4 py-3 lg:grid-cols-[1.2fr_1.2fr_1.4fr_0.8fr_0.9fr_auto] lg:gap-4" key={sale.id}>
                    <span className="font-mono text-sm font-bold text-slate-900" dir="ltr">{sale.invoiceNo}</span>
                    <span className="text-sm text-slate-600">{when(sale.createdAt)}</span>
                    <span className="text-sm text-slate-700">
                      {sale.member ? <bdi>{sale.member.memberNo} — {sale.member.fullName}</bdi> : t.walkIn}
                      <span className="block text-xs text-slate-500">{t.items(sale.itemCount)}{sale.cashier.name ? ` · ${sale.cashier.name}` : ''}</span>
                    </span>
                    <span className="text-sm text-slate-600"><PaymentMethodMark isArabic={isArabic} method={sale.method} /></span>
                    <span className="text-sm font-bold text-slate-900" dir="ltr">{formatCurrency(sale.total, sale.currency)}</span>
                    <span className="flex w-[7rem] items-center gap-2">
                      <StatusBadge status={sale.status} tone={STATUS_BADGE[sale.status]}>{t.statusLabel(sale.status)}</StatusBadge>
                      <button aria-label={`${t.view}: ${sale.invoiceNo}`} className="icon-button" disabled={detailBusy !== null} onClick={() => void open(sale.id)} title={t.view} type="button">
                        {detailBusy === sale.id ? <LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin" /> : <Eye aria-hidden="true" className="h-5 w-5" />}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
              {pages > 1 && (
                <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-sm">
                  <button className={SECONDARY_BUTTON} disabled={page <= 1 || loading} onClick={() => setPage(page - 1)} type="button">{t.previous}</button>
                  <span className="text-slate-500">{t.pageOf(page, pages)}</span>
                  <button className={SECONDARY_BUTTON} disabled={page >= pages || loading} onClick={() => setPage(page + 1)} type="button">{t.next}</button>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {detail && (
        <Modal closeLabel={t.close} onClose={() => setDetail(null)} title={`${t.invoice} ${detail.invoiceNo}`} wide>
          <div className="grid gap-5">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <StatusBadge status={detail.status} tone={STATUS_BADGE[detail.status]}>{t.statusLabel(detail.status)}</StatusBadge>
              <span className="text-slate-600">{when(detail.createdAt)}</span>
              {branchId && auth.hasPermission('invoice.read') && invoicesLayout.buttons.print !== 'HIDDEN' && <PrintInvoice branchId={branchId} invoiceId={detail.invoiceId} isArabic={isArabic} />}
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="font-bold text-slate-500">{t.customer}</dt><dd>{detail.member ? <bdi>{detail.member.memberNo} — {detail.member.fullName}</bdi> : t.walkIn}</dd></div>
              <div><dt className="font-bold text-slate-500">{t.cashier}</dt><dd>{detail.cashier.name ?? '—'}</dd></div>
              <div><dt className="font-bold text-slate-500">{t.method}</dt><dd><PaymentMethodMark isArabic={isArabic} method={detail.method} />{detail.reference ? <span className="block text-xs text-slate-500">{t.reference}: <bdi dir="ltr">{detail.reference}</bdi></span> : null}</dd></div>
              <div><dt className="font-bold text-slate-500">{t.receipt}</dt><dd className="font-mono" dir="ltr">{detail.receiptNo}</dd></div>
            </dl>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-start text-sm">
                <thead className="text-xs text-slate-500"><tr><th className="p-2 text-start">{t.product}</th><th className="p-2 text-start">{t.quantity}</th><th className="p-2 text-start">{t.price}</th><th className="p-2 text-start">{t.lineDiscount}</th><th className="p-2 text-start">{t.total}</th></tr></thead>
                <tbody>
                  {detail.lines.map((line, index) => (
                    <tr className="border-t border-slate-100" key={`${line.productId ?? 'line'}-${index}`}>
                      <td className="p-2 font-bold text-slate-900">{line.name}</td>
                      <td className="p-2" dir="ltr">{line.quantity}</td>
                      <td className="p-2" dir="ltr">{formatAmount(line.unitPrice)}</td>
                      <td className="p-2" dir="ltr">{formatAmount(line.discount)}</td>
                      <td className="p-2 font-bold" dir="ltr">{formatAmount(line.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="grid gap-1 justify-self-end text-sm sm:min-w-64">
              <div className="flex justify-between gap-6"><dt className="text-slate-500">{t.subtotal}</dt><dd dir="ltr">{formatCurrency(detail.subtotal, detail.currency)}</dd></div>
              {detail.discount && <div className="flex justify-between gap-6"><dt className="text-slate-500">{t.discount}{detail.discount.type === 'PERCENT' ? ` (${detail.discount.value}%)` : ''}</dt><dd dir="ltr">-{formatCurrency(detail.discountTotal, detail.currency)}</dd></div>}
              <div className="flex justify-between gap-6 text-lg font-black text-slate-950"><dt>{t.total}</dt><dd dir="ltr">{formatCurrency(detail.total, detail.currency)}</dd></div>
            </dl>

            {detail.cancellation && (
              <div className="grid gap-1 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
                <p className="font-extrabold">{t.cancelledOn} — {when(detail.cancellation.at)}{detail.cancellation.by.name ? ` · ${t.by} ${detail.cancellation.by.name}` : ''}</p>
                <p>{detail.cancellation.reason}</p>
                <p>{t.creditNote}: <b dir="ltr">{detail.cancellation.creditNoteNo ?? '—'}</b> · {t.refund}: <b dir="ltr">{detail.cancellation.refundReceiptNo ?? '—'}</b></p>
              </div>
            )}

            {canCancel && detail.status === 'COMPLETED' && !cancelling && (
              <button className={`${SECONDARY_BUTTON} justify-self-start`} onClick={() => setCancelling(true)} type="button"><Ban aria-hidden="true" className="h-4 w-4" />{t.cancel}</button>
            )}
            {cancelling && (
              <form className="grid gap-3 rounded-xl border border-slate-200 p-3" onSubmit={(event) => void confirmCancel(event)}>
                <p className="text-sm text-slate-600">{t.cancelHelp}</p>
                <label className="grid gap-1 text-sm font-bold text-slate-700">{t.reason}
                  <textarea className="form-control min-h-20" maxLength={300} minLength={2} onChange={(event) => setReason(event.target.value)} required value={reason} />
                </label>
                <ReasonChips isArabic={isArabic} list="saleCancelReasons" onPick={setReason} />
                {detail.method !== 'CASH' && (
                  <label className="grid gap-1 text-sm font-bold text-slate-700">{t.refundReference}
                    <input className="form-control" dir="ltr" maxLength={100} onChange={(event) => setRefundReference(event.target.value)} value={refundReference} />
                    <span className="text-xs font-normal text-slate-500">{t.refundReferenceHelp}</span>
                  </label>
                )}
                <label className="flex items-start gap-2 text-sm font-bold text-slate-800">
                  <input checked={refundConfirmed} className="mt-0.5 h-4 w-4" onChange={(event) => setRefundConfirmed(event.target.checked)} required type="checkbox" />
                  <span>{t.refundConfirm}</span>
                </label>
                {cancelError && <InlineAlert message={cancelError} />}
                <div className="flex gap-2">
                  <button className="primary-button" disabled={busy || reason.trim().length < 2 || !refundConfirmed} type="submit">{busy && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}{t.confirmCancel}</button>
                  <button className={SECONDARY_BUTTON} disabled={busy} onClick={() => setCancelling(false)} type="button">{t.back}</button>
                </div>
              </form>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
