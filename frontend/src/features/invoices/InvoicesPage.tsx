import { useCallback, useEffect, useRef, useState } from 'react';
import { BackArrow, BackChevron, ForwardChevron } from '../../shared/ui/DirectionIcons';
import { Printer, ReceiptText } from '../../shared/ui/solidGlyphs';
import { PaymentMethodMark } from '../../shared/ui/Shapes';
import { clearLoadError } from '../../shared/liveSync/loadError';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { EmptyState, InlineAlert, LoadingState, PageHeader, Panel } from '../../shared/ui/Primitives';
import { ApiError, apiRequest } from '../../api/client';
import { formatCurrency, formatDate } from '../../shared/formatters';
import { useAuth } from '../../auth/AuthProvider';
import { isShown, useScreenLayout } from '../../shared/screenLayout/screenLayouts';

type Page<T> = { items: T[]; total: number; page: number; pageSize: number };
type InvoiceListItem = {
  id: string; invoiceNo: string; issueDate: string; total: string; outstanding: string; currency: string;
  // Null for a walk-in point-of-sale sale.
  member: { memberNo: number; fullName: string } | null;
};
type InvoiceLine = { lineNo: number; description: string; quantity: string | number; unitPrice: string; discount: string; lineTotal: string };
type InvoiceDetail = {
  id: string; invoiceNo: string; issueDate: string; status: string; currency: string;
  subtotal: string; discountTotal: string; taxTotal: string; total: string; allocated: string; credited: string; outstanding: string;
  member: { memberNo: number; fullName: string; phone: string } | null;
  branch: { name: string; code: string };
  lines: InvoiceLine[];
  allocations: { receiptNo: string; method: string; paidAt: string; amount: string }[];
  creditNotes: { creditNoteNo: string; reason: string; total: string }[];
};
type Props = { isArabic: boolean };
const amount = (value: string, currency: string) => formatCurrency(value, currency);
const dateText = (value: string) => value;
const timeText = (value: string, isArabic: boolean) => formatDate(value, isArabic ? 'ar-EG' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' });
const errorText = (error: unknown, fallback: string) => error instanceof ApiError || error instanceof Error ? error.message : fallback;

export default function InvoicesPage({ isArabic }: Props) {
  // SET-LAYOUT-04: the club may hide list columns and the print button. The printed invoice itself never changes.
  const layout = useScreenLayout('invoices');
  const show = (key: string) => isShown(layout, 'columns', key);
  const auth = useAuth();
  const branchId = auth.branchId;
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;
  const listRequestVersion = useRef(0);
  const detailRequestVersion = useRef(0);
  const loadError = useRef<string | null>(null);
  const branch = auth.branches.find((item) => item.id === branchId);
  const [data, setData] = useState<Page<InvoiceListItem> | null>(null);
  const [page, setPage] = useState(1);
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const t = {
    title: isArabic ? 'الفواتير' : 'Invoices',
    description: isArabic ? 'عرض الفواتير الصادرة وتفاصيلها وطباعتها دون تعديل السجل الأصلي.' : 'Review issued invoices, details and print immutable copies.',
    invoiceNo: isArabic ? 'رقم الفاتورة' : 'Invoice',
    member: isArabic ? 'العضو' : 'Member',
    date: isArabic ? 'التاريخ' : 'Date',
    total: isArabic ? 'الإجمالي' : 'Total',
    outstanding: isArabic ? 'المتبقي' : 'Outstanding',
    currency: isArabic ? 'العملة' : 'Currency',
    status: isArabic ? 'الحالة' : 'Status',
    actions: isArabic ? 'الإجراء' : 'Action',
    detail: isArabic ? 'عرض التفاصيل' : 'View details',
    print: isArabic ? 'طباعة الفاتورة' : 'Print invoice',
    back: isArabic ? 'العودة للفواتير' : 'Back to invoices',
    previous: isArabic ? 'السابق' : 'Previous',
    next: isArabic ? 'التالي' : 'Next',
    empty: isArabic ? 'لا توجد فواتير لهذا الفرع.' : 'No invoices for this branch.',
    retry: isArabic ? 'إعادة المحاولة' : 'Retry',
    subtotal: isArabic ? 'الإجمالي قبل الخصم' : 'Subtotal',
    discount: isArabic ? 'الخصم' : 'Discount',
    tax: isArabic ? 'الضريبة' : 'Tax',
    allocated: isArabic ? 'المخصص' : 'Allocated',
    credited: isArabic ? 'الإشعارات الدائنة' : 'Credit notes',
    lines: isArabic ? 'بنود الفاتورة' : 'Invoice lines',
    payments: isArabic ? 'الدفعات المخصصة' : 'Allocated payments',
    notes: isArabic ? 'الإشعارات الدائنة' : 'Credit notes',
    customer: isArabic ? 'بيانات العميل' : 'Customer details',
    walkIn: isArabic ? 'زبون عابر' : 'Walk-in customer',
    issued: isArabic ? 'تاريخ الإصدار' : 'Issue date',
    quantity: isArabic ? 'الكمية' : 'Quantity',
    unitPrice: isArabic ? 'سعر الوحدة' : 'Unit price',
    lineDiscount: isArabic ? 'الخصم' : 'Discount',
    lineTotal: isArabic ? 'الإجمالي' : 'Line total',
  };

  // A quiet reload (LIVE-SYNC-01) keeps the list on screen, shows no spinner and never cancels a reload
  // the staff member started; its failure leaves the list as it is.
  const load = useCallback(async (nextPage = 1, quiet = false) => {
    if (!branchId) return;
    const version = quiet ? listRequestVersion.current : ++listRequestVersion.current;
    if (!quiet) { setLoading(true); setError(null); }
    try {
      const result = await apiRequest<Page<InvoiceListItem>>(`/invoices?branchId=${encodeURIComponent(branchId)}&page=${nextPage}&pageSize=50`);
      if (version !== listRequestVersion.current || activeBranch.current !== branchId) return;
      setData(result); setPage(result.page);
      if (quiet) clearLoadError(setError, loadError);
    } catch (e) {
      if (quiet) throw e;
      if (version !== listRequestVersion.current || activeBranch.current !== branchId) return;
      setError(loadError.current = errorText(e, isArabic ? 'تعذر تحميل الفواتير.' : 'Could not load invoices.'));
    } finally { if (!quiet && version === listRequestVersion.current && activeBranch.current === branchId) setLoading(false); }
  }, [branchId, isArabic]);

  useAutoRefresh(() => load(page, true), { enabled: !loading });

  useEffect(() => {
    activeBranch.current = branchId;
    listRequestVersion.current += 1;
    detailRequestVersion.current += 1;
    setData(null); setInvoice(null); setPage(1);
    void load(1);
  }, [branchId, load]);

  async function showInvoice(id: string) {
    const version = ++detailRequestVersion.current;
    const requestedBranch = branchId;
    setDetailLoading(true); setError(null);
    try {
      const result = await apiRequest<InvoiceDetail>(`/invoices/${id}`);
      if (version !== detailRequestVersion.current || activeBranch.current !== requestedBranch) return;
      setInvoice(result);
    } catch (e) {
      if (version !== detailRequestVersion.current || activeBranch.current !== requestedBranch) return;
      setError(errorText(e, isArabic ? 'تعذر تحميل تفاصيل الفاتورة.' : 'Could not load invoice details.'));
    } finally { if (version === detailRequestVersion.current && activeBranch.current === requestedBranch) setDetailLoading(false); }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader icon="invoices" eyebrow={isArabic ? 'المالية' : 'BILLING'} title={t.title} description={`${branch?.name ?? ''} · ${t.description}`} />
      {error && <InlineAlert message={error} action={<button className="font-bold underline" onClick={() => invoice ? void showInvoice(invoice.id) : void load(page)} type="button">{t.retry}</button>} />}
      {loading && <LoadingState label={isArabic ? 'جارٍ التحميل…' : 'Loading…'} />}

      {!invoice ? <Panel className="space-y-4">
        <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-start text-sm"><thead className="text-xs text-slate-500"><tr><th className="p-2">{t.invoiceNo}</th>{show('member') && <th className="p-2">{t.member}</th>}{show('date') && <th className="p-2">{t.date}</th>}<th className="p-2">{t.total}</th>{show('outstanding') && <th className="p-2">{t.outstanding}</th>}{show('currency') && <th className="p-2">{t.currency}</th>}<th className="p-2">{t.actions}</th></tr></thead>
          <tbody>{data?.items.map((item) => <tr className="border-t border-slate-100" key={item.id}><td className="p-2 font-semibold" dir="ltr">{item.invoiceNo}</td>{show('member') && <td className="p-2">{item.member ? `${item.member.memberNo} — ${item.member.fullName}` : t.walkIn}</td>}{show('date') && <td className="whitespace-nowrap p-2">{dateText(item.issueDate)}</td>}<td className="p-2" dir="ltr">{amount(item.total, item.currency)}</td>{show('outstanding') && <td className="p-2" dir="ltr">{amount(item.outstanding, item.currency)}</td>}{show('currency') && <td className="p-2">{item.currency}</td>}<td className="p-2"><button className="secondary-button" disabled={detailLoading} onClick={() => void showInvoice(item.id)} type="button">{t.detail}</button></td></tr>)}</tbody></table></div>
        {!data?.items.length && !loading && <EmptyState icon={<ReceiptText className="h-6 w-6" />}>{t.empty}</EmptyState>}
        {data && <div className="flex items-center justify-between gap-3 text-xs text-slate-500"><span>{isArabic ? `صفحة ${data.page} من ${pages} · ${data.total} فاتورة` : `Page ${data.page} of ${pages} · ${data.total} invoices`}</span><div className="flex gap-2"><button className="secondary-button" disabled={page <= 1 || loading} onClick={() => void load(page - 1)} type="button"><BackChevron />{t.previous}</button><button className="secondary-button" disabled={page >= pages || loading} onClick={() => void load(page + 1)} type="button">{t.next}<ForwardChevron /></button></div></div>}
      </Panel> : <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="no-print flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-400">{t.detail}</p><h2 className="mt-1 text-xl font-black" dir="ltr">{invoice.invoiceNo}</h2></div><div className="flex gap-2">{layout.buttons.print !== 'HIDDEN' && <button className="secondary-button" onClick={() => window.print()} type="button"><Printer className="h-4 w-4" />{t.print}</button>}<button className="secondary-button" onClick={() => setInvoice(null)} type="button"><BackArrow />{t.back}</button></div></div>
        <div className="no-print grid gap-3 sm:grid-cols-4">{[[t.total, amount(invoice.total, invoice.currency)],[t.allocated, amount(invoice.allocated, invoice.currency)],[t.credited, amount(invoice.credited, invoice.currency)],[t.outstanding, amount(invoice.outstanding, invoice.currency)]].map(([label,value]) => <div className="rounded-xl bg-slate-50 p-4" key={label}><p className="text-xs text-slate-500">{label}</p><p className="mt-2 font-extrabold" dir="ltr">{value}</p></div>)}</div>
        <div className="no-print grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-slate-100 p-4"><h3 className="font-bold">{t.customer}</h3><p className="mt-2 text-sm">{invoice.member ? `${invoice.member.memberNo} — ${invoice.member.fullName}` : t.walkIn}</p>{invoice.member && <p className="mt-1 text-sm" dir="ltr">{invoice.member.phone}</p>}</div><div className="rounded-xl border border-slate-100 p-4"><h3 className="font-bold">{invoice.branch.name} · {invoice.branch.code}</h3><p className="mt-2 text-sm">{t.issued}: {invoice.issueDate}</p><p className="mt-1 text-sm">{t.status}: {invoice.status}</p></div></div>
        <div className="no-print space-y-3"><h3 className="font-bold">{t.lines}</h3><div className="overflow-x-auto"><table className="w-full min-w-[600px] text-start text-sm"><thead className="text-xs text-slate-500"><tr><th className="p-2">{t.lines}</th><th className="p-2">{t.quantity}</th><th className="p-2">{t.unitPrice}</th><th className="p-2">{t.lineDiscount}</th><th className="p-2">{t.lineTotal}</th></tr></thead><tbody>{invoice.lines.map((line) => <tr className="border-t border-slate-100" key={line.lineNo}><td className="p-2">{line.description}</td><td className="p-2">{line.quantity}</td><td className="p-2" dir="ltr">{amount(line.unitPrice, invoice.currency)}</td><td className="p-2" dir="ltr">{amount(line.discount, invoice.currency)}</td><td className="p-2" dir="ltr">{amount(line.lineTotal, invoice.currency)}</td></tr>)}</tbody></table></div></div>
        <div className="no-print grid gap-4 sm:grid-cols-2"><div className="space-y-2"><h3 className="font-bold">{t.payments}</h3>{invoice.allocations.length ? invoice.allocations.map((item,index) => <p className="rounded-lg bg-slate-50 p-3 text-sm" key={item.receiptNo + index}>{item.receiptNo} · <PaymentMethodMark isArabic={isArabic} method={item.method} /> · {timeText(item.paidAt,isArabic)} · {amount(item.amount,invoice.currency)}</p>) : <p className="text-sm text-slate-500">{isArabic ? 'لا توجد دفعات مخصصة.' : 'No allocated payments.'}</p>}</div><div className="space-y-2"><h3 className="font-bold">{t.notes}</h3>{invoice.creditNotes.length ? invoice.creditNotes.map((item) => <p className="rounded-lg bg-slate-50 p-3 text-sm" key={item.creditNoteNo}>{item.creditNoteNo} · {item.reason} · {amount(item.total,invoice.currency)}</p>) : <p className="text-sm text-slate-500">{isArabic ? 'لا توجد إشعارات دائنة.' : 'No credit notes.'}</p>}</div></div>
        <section className="invoice-print-root" id="invoice-print-view" aria-label={isArabic ? 'نسخة طباعة الفاتورة' : 'Printable invoice'}>
          <header className="flex items-start justify-between gap-4 border-b border-slate-300 pb-4"><div><h1 className="text-2xl font-black">ARIMAS GYM</h1><p>{invoice.branch.name}</p><p>{isArabic ? 'رمز الفرع' : 'Branch code'}: {invoice.branch.code}</p></div><div className="text-end"><h2 className="text-xl font-bold">{isArabic ? 'فاتورة' : 'INVOICE'}</h2><p>{invoice.invoiceNo}</p><p>{t.issued}: {invoice.issueDate}</p></div></header>
          <section className="my-5"><h3 className="font-bold">{t.customer}</h3><p>{invoice.member ? `${invoice.member.memberNo} — ${invoice.member.fullName}` : t.walkIn}</p>{invoice.member && <p dir="ltr">{invoice.member.phone}</p>}</section>
          <h3 className="mb-2 font-bold">{t.lines}</h3><table className="w-full text-start text-sm"><thead><tr><th className="border p-2">#</th><th className="border p-2">{isArabic ? 'الوصف' : 'Description'}</th><th className="border p-2">{t.quantity}</th><th className="border p-2">{t.unitPrice}</th><th className="border p-2">{t.lineDiscount}</th><th className="border p-2">{t.lineTotal}</th></tr></thead><tbody>{invoice.lines.map((line) => <tr key={line.lineNo}><td className="border p-2">{line.lineNo}</td><td className="border p-2">{line.description}</td><td className="border p-2">{line.quantity}</td><td className="border p-2" dir="ltr">{amount(line.unitPrice,invoice.currency)}</td><td className="border p-2" dir="ltr">{amount(line.discount,invoice.currency)}</td><td className="border p-2" dir="ltr">{amount(line.lineTotal,invoice.currency)}</td></tr>)}</tbody></table>
          <table className="ms-auto mt-5 w-full max-w-sm text-sm"><tbody><tr><th className="p-2 text-start">{t.subtotal}</th><td className="p-2 text-end" dir="ltr">{amount(invoice.subtotal,invoice.currency)}</td></tr><tr><th className="p-2 text-start">{t.discount}</th><td className="p-2 text-end" dir="ltr">{amount(invoice.discountTotal,invoice.currency)}</td></tr><tr><th className="p-2 text-start">{t.tax}</th><td className="p-2 text-end" dir="ltr">{amount(invoice.taxTotal,invoice.currency)}</td></tr><tr className="border-t-2 border-slate-900 font-black"><th className="p-2 text-start">{t.total}</th><td className="p-2 text-end" dir="ltr">{amount(invoice.total,invoice.currency)}</td></tr></tbody></table>
          <p className="mt-8 border-t border-slate-200 pt-3 text-xs text-slate-500">{isArabic ? 'هذه نسخة مطبوعة من الفاتورة الصادرة في النظام. لا تُنشئ هذه النسخة مستنداً مالياً جديداً ولا تعدّل السجل الأصلي.' : 'This is a print copy of the issued invoice. Printing does not create a new financial document or modify the original record.'}</p>
        </section>
      </section>}
    </div>
  );
}
