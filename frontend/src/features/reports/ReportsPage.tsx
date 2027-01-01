import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, BarChart3, CheckCircle2 } from '../../shared/ui/solidGlyphs';
import { ChartKey, PartsBar, shareText } from '../../shared/ui/Charts';
import { DateTile, LevelBar, Monogram, PaymentMethodMark } from '../../shared/ui/Shapes';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { EmptyState, InlineAlert, LoadingState, PageHeader, Panel } from '../../shared/ui/Primitives';
import { ApiError, apiRequest } from '../../api/client';
import { formatAmount, formatCurrency } from '../../shared/formatters';
import { useAuth } from '../../auth/AuthProvider';
import ReasonsReportPanel from './ReasonsReportPanel';

type CurrencyBucket = { net: string; byMethod?: Record<string, string> };
type SummaryBranch = {
  branch: { id: string; code: string; name: string; currency: string };
  revenueByCurrency: Record<string, string>;
  collectionsByCurrency: Record<string, CurrencyBucket>;
  checkInsAllowed: number; checkInsDenied: number; newMembers: number; newSubscriptions: number;
};
type SummaryTotal = {
  currency: string; revenueByCurrency: Record<string, string>;
  collectionsByCurrency: Record<string, CurrencyBucket>;
  checkInsAllowed: number; checkInsDenied: number; newMembers: number; newSubscriptions: number;
};
type Summary = { from: string; to: string; branches: SummaryBranch[]; total: SummaryTotal | null };
type Expiring = { branch: string; member: { id: string; memberNo: number; fullName: string; phone: string }; plan: string; endDate: string; remainingSessions: number | null };
type Debtor = { member: { memberNo: number; fullName: string; phone: string; homeBranch: { code: string } } | null; currency: string; balance: string };
type TrialLine = { account: string; debit: string; credit: string };
type TrialBalance = { branch: string; currency: string; lines: TrialLine[]; totalDebit: string; totalCredit: string; balanced: boolean };
// SUB-TRANSFER-01: transferFees appear only when the subscription settings show transfer fees in the report.
type MonthlyCurrency = { revenue: string; expenses: string; net: string; sales?: string; salesCount?: number; transferFees?: string; payments: string; refunds: string; collectionsNet: string };
type MonthlySeller = { sellerId: string | null; sellerName: string | null; currency: string; sales: string; salesCount: number; transferFees?: string };
type Monthly = { month: string; branches: { branch: { id: string; code: string; name: string; currency: string }; byCurrency: Record<string, MonthlyCurrency>; salesView?: 'own' | 'all'; salesBySeller?: MonthlySeller[] }[]; totalByCurrency: Record<string, MonthlyCurrency>; salesViewOptions?: Array<'own' | 'all'> };
type ReportData = { summary: Summary; monthly: Monthly; expiring: Expiring[]; debtors: Debtor[]; trialBalance: TrialBalance[] };
// REP-LISTS-01: the lists behind these figures open on their own page.
// ACC-02: and the accounts behind them on theirs.
type Props = { isArabic: boolean; onOpenLists?: () => void; onOpenAccounting?: () => void };
const initialDate = new Date().toLocaleDateString('en-CA');
const errorText = (error: unknown, fallback: string) => error instanceof ApiError || error instanceof Error ? error.message : fallback;
const currencyValues = (values: Record<string, string> | undefined) => Object.entries(values ?? {});
const collectionValues = (values: Record<string, CurrencyBucket> | undefined) => Object.entries(values ?? {});

/** APPLE-06: how the money came in. The bar shows only when every method is above zero, because a refund larger than what
 *  was collected has no place in a whole. */
function CollectionsByMethod({ methods, isArabic }: { methods: Record<string, string> | undefined; isArabic: boolean }) {
  const rows = Object.entries(methods ?? {});
  if (rows.length < 2) return null;
  const amounts = rows.map(([, amount]) => Number(amount));
  const whole = amounts.every((amount) => amount >= 0);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  return (
    <div className="mt-2 space-y-2">
      {whole && <PartsBar values={amounts} />}
      <ul className="space-y-1 text-xs text-slate-600">
        {rows.map(([method, amount], index) => (
          <li className="flex items-center justify-between gap-3" key={method}>
            <span className="inline-flex items-center gap-2">{whole && <ChartKey index={index} />}<PaymentMethodMark isArabic={isArabic} method={method} /></span>
            <span className="tabular-nums"><span dir="ltr">{formatAmount(amount)}</span>{whole && <> · {shareText(Number(amount), amounts, locale)}</>}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ReportsPage({ isArabic, onOpenLists, onOpenAccounting }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;
  const requestVersion = useRef(0);
  const branch = auth.branches.find((item) => item.id === branchId);
  // SUB-REASONS-02: the reasons and fees report shows only with its own permission.
  const canSeeReasons = auth.hasPermission('report.reasons.view');
  // REP-BR-01: every branch the staff member may see reports for, added up per currency; the server picks the branches.
  const [allBranches, setAllBranches] = useState(false);
  const everyBranch = allBranches && auth.branches.length > 1;
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [from, setFrom] = useState(initialDate);
  const [to, setTo] = useState(initialDate);
  const [month, setMonth] = useState(initialDate.slice(0, 7));
  const [salesView, setSalesView] = useState<'own' | 'all'>('all');
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const t = {
    title: isArabic ? 'التقارير' : 'Reports',
    description: isArabic ? 'مؤشرات تشغيلية ومالية مصدرها الخادم، مع فصل الأرصدة حسب العملة.' : 'Server-derived operational and financial reporting, with currency-separated balances.',
    scope: isArabic ? 'فروع التقرير' : 'Report branches',
    thisBranch: isArabic ? 'هذا الفرع' : 'This branch',
    everyBranch: isArabic ? 'كل فروعي' : 'All my branches',
    from: isArabic ? 'من تاريخ' : 'From',
    to: isArabic ? 'إلى تاريخ' : 'To',
    summary: isArabic ? 'ملخص الأداء حسب الفرع' : 'Branch performance summary',
    monthly: isArabic ? 'الإحصائيات المالية الشهرية' : 'Monthly financial statistics',
    month: isArabic ? 'الشهر' : 'Month',
    expenses: isArabic ? 'المصروفات' : 'Expenses',
    sales: isArabic ? 'مبيعات الاشتراكات' : 'Subscription sales',
    ownSales: isArabic ? 'مبيعاتي' : 'My sales',
    allSales: isArabic ? 'كل المبيعات' : 'All sales',
    seller: isArabic ? 'البائع' : 'Seller',
    salesCount: isArabic ? 'عدد المبيعات' : 'Sales count',
    transferFees: isArabic ? 'منها رسوم تحويل' : 'Of which transfer fees',
    transferFeesColumn: isArabic ? 'رسوم التحويل' : 'Transfer fees',
    net: isArabic ? 'صافي النتيجة' : 'Net result',
    payments: isArabic ? 'المدفوعات' : 'Payments',
    refunds: isArabic ? 'المرتجعات' : 'Refunds',
    monthlyNote: isArabic ? 'تُحتسب من القيود المرحلة وفواتير الاشتراكات الصادرة والمدفوعات؛ لا يقفل التقرير الفترة ولا يجمّد الأرقام.' : 'Calculated from posted journal entries, issued subscription invoices and payments. This report does not close the period or freeze figures.',
    revenue: isArabic ? 'الإيراد حسب العملة' : 'Revenue by currency',
    collections: isArabic ? 'صافي التحصيل حسب العملة' : 'Net collections by currency',
    allowed: isArabic ? 'دخول مسموح' : 'Allowed check-ins',
    denied: isArabic ? 'دخول مرفوض' : 'Denied check-ins',
    members: isArabic ? 'أعضاء جدد' : 'New members',
    subscriptions: isArabic ? 'اشتراكات جديدة' : 'New subscriptions',
    expiring: isArabic ? 'اشتراكات تنتهي خلال 7 أيام' : 'Subscriptions expiring within 7 days',
    debtors: isArabic ? 'الأعضاء أصحاب الأرصدة المستحقة' : 'Members with outstanding balances',
    trial: isArabic ? 'ميزان المراجعة' : 'Trial balance',
    member: isArabic ? 'العضو' : 'Member',
    phone: isArabic ? 'الهاتف' : 'Phone',
    plan: isArabic ? 'الخطة' : 'Plan',
    endDate: isArabic ? 'تاريخ الانتهاء' : 'End date',
    sessions: isArabic ? 'الجلسات المتبقية' : 'Sessions remaining',
    balance: isArabic ? 'الرصيد المستحق' : 'Outstanding balance',
    branch: isArabic ? 'الفرع' : 'Branch',
    account: isArabic ? 'الحساب' : 'Account',
    debit: isArabic ? 'مدين' : 'Debit',
    credit: isArabic ? 'دائن' : 'Credit',
    total: isArabic ? 'الإجمالي' : 'Total',
    balanced: isArabic ? 'متوازن' : 'Balanced',
    unbalanced: isArabic ? 'غير متوازن — يتطلب المراجعة' : 'Unbalanced — review required',
    noData: isArabic ? 'لا توجد بيانات للفترة المحددة.' : 'No data for the selected period.',
    retry: isArabic ? 'إعادة المحاولة' : 'Retry',
  };

  // A quiet reload (LIVE-SYNC-01) keeps the figures on screen and never cancels a reload the staff member started.
  const load = useCallback(async (startDate: string, endDate: string, quiet = false) => {
    if (!branchId) return;
    const version = quiet ? requestVersion.current : ++requestVersion.current;
    if (!quiet) { setLoading(true); setError(null); }
    try {
      const scope = everyBranch ? '' : `branchId=${encodeURIComponent(branchId)}`;
      const and = scope && `&${scope}`;
      const only = scope && `?${scope}`;
      const [summary, monthly, expiring, debtors, trialBalance] = await Promise.all([
        apiRequest<Summary>(`/reports/summary?from=${encodeURIComponent(startDate)}&to=${encodeURIComponent(endDate)}${and}`),
        apiRequest<Monthly>(`/reports/monthly?month=${encodeURIComponent(month)}${and}&salesView=${salesView}`),
        apiRequest<Expiring[]>(`/reports/expiring?days=7${and}`),
        apiRequest<Debtor[]>(`/reports/debtors${only}`),
        apiRequest<TrialBalance[]>(`/reports/trial-balance${only}`),
      ]);
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setData({ summary, monthly, expiring, debtors, trialBalance });
      if (quiet) setError(null);
    } catch (e) {
      if (quiet) throw e;
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setError(errorText(e, isArabic ? 'تعذر تحميل التقارير.' : 'Could not load reports.'));
    } finally { if (!quiet && version === requestVersion.current && activeBranch.current === branchId) setLoading(false); }
  }, [branchId, everyBranch, isArabic, month, salesView]);

  useAutoRefresh(() => load(from, to, true), { enabled: !loading });

  useEffect(() => {
    activeBranch.current = branchId;
    requestVersion.current += 1;
    setData(null);
    void load(from, to);
  }, [branchId, from, to, month, load]);

  const hasRows = Boolean(data && (data.summary.branches.length || data.monthly.branches.length || data.expiring.length || data.debtors.length || data.trialBalance.length));

  return (
    <div className="space-y-6">
      <PageHeader
        actions={(onOpenLists || onOpenAccounting) && (
          <>
            {onOpenAccounting && <button className="secondary-button" onClick={onOpenAccounting} type="button">{isArabic ? 'المحاسبة' : 'Accounting'}</button>}
            {onOpenLists && <button className="secondary-button" onClick={onOpenLists} type="button">{isArabic ? 'قوائم التقارير' : 'Report lists'}</button>}
          </>
        )}
        description={`${everyBranch ? t.everyBranch : branch?.name ?? ''} · ${t.description}`}
        eyebrow={isArabic ? 'التقارير والتحليلات' : 'ANALYTICS'}
        icon="reports"
        title={t.title}
      />
      {auth.branches.length > 1 && (
        <div className="view-switch flex w-fit rounded-lg border border-slate-200 p-1" role="group" aria-label={t.scope}>
          {[false, true].map((every) => (
            <button aria-pressed={everyBranch === every} className={`rounded-md px-3 py-1 text-xs font-bold ${everyBranch === every ? 'bg-slate-900 text-white' : 'text-slate-600'}`} key={String(every)} onClick={() => setAllBranches(every)} type="button">{every ? t.everyBranch : t.thisBranch}</button>
          ))}
        </div>
      )}
      <Panel className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-sm"><span>{t.month}</span><input className="form-control" type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label>
        <label className="space-y-1 text-sm"><span>{t.from}</span><input className="form-control" type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} /></label>
        <label className="space-y-1 text-sm"><span>{t.to}</span><input className="form-control" type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} /></label>
      </Panel>
      {error && <InlineAlert message={error} action={<button className="font-bold underline" onClick={() => void load(from,to)} type="button">{t.retry}</button>} />}
      {loading && <LoadingState label={isArabic ? 'جارٍ تحميل التقارير…' : 'Loading reports…'} />}
      {!loading && !error && !hasRows && <EmptyState icon={<BarChart3 className="h-6 w-6" />}>{t.noData}</EmptyState>}

      {data && <>
      {data && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-extrabold">{t.monthly}</h2>
          <div className="flex items-center gap-2">
            {data.monthly.salesViewOptions?.length === 2 && (
              <div className="view-switch flex rounded-lg border border-slate-200 p-1" role="group" aria-label={isArabic ? 'نطاق عرض المبيعات' : 'Sales view'}>
                <button type="button" aria-pressed={salesView === 'all'} onClick={() => setSalesView('all')} className={`rounded-md px-3 py-1 text-xs font-bold ${salesView === 'all' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>{t.allSales}</button>
                <button type="button" aria-pressed={salesView === 'own'} onClick={() => setSalesView('own')} className={`rounded-md px-3 py-1 text-xs font-bold ${salesView === 'own' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>{t.ownSales}</button>
              </div>
            )}
            <span className="text-xs text-slate-500">{month}</span>
          </div>
        </div>
        <p className="text-xs text-slate-500">{t.monthlyNote}</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Object.entries(data.monthly.totalByCurrency).map(([currency, value]) => <article className="rounded-xl border border-slate-100 p-4" key={currency}>
            <h3 className="font-bold">{currency}</h3>
            <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
              {value.sales !== undefined && <p>{t.sales}<strong className="mt-1 block" dir="ltr">{formatAmount(value.sales)} ({value.salesCount ?? 0})</strong>{value.transferFees !== undefined && <span className="block text-xs text-slate-500">{t.transferFees}: <span dir="ltr">{formatAmount(value.transferFees)}</span></span>}</p>}
              <p>{t.revenue}<strong className="mt-1 block" dir="ltr">{formatAmount(value.revenue)}</strong><LevelBar kind="compare" max={Math.max(1, Number(value.revenue), Number(value.expenses))} value={Number(value.revenue)} /></p>
              <p>{t.expenses}<strong className="mt-1 block" dir="ltr">{formatAmount(value.expenses)}</strong><LevelBar kind="compare" max={Math.max(1, Number(value.revenue), Number(value.expenses))} value={Number(value.expenses)} /></p>
              <p>{t.net}<strong className="mt-1 block" dir="ltr">{formatAmount(value.net)}</strong></p>
              <p>{t.payments}<strong className="mt-1 block" dir="ltr">{formatAmount(value.payments)}</strong></p>
              <p>{t.refunds}<strong className="mt-1 block" dir="ltr">{formatAmount(value.refunds)}</strong></p>
              <p>{t.collections}<strong className="mt-1 block" dir="ltr">{formatAmount(value.collectionsNet)}</strong></p>
            </div>
          </article>)}
        </div>
        <div className="space-y-2">{data.monthly.branches.map((row) => <article className="rounded-xl border border-slate-100 p-3" key={row.branch.id}>
          <h3 className="mb-2 text-sm font-bold">{row.branch.code} — {row.branch.name}</h3>
          {Object.entries(row.byCurrency).map(([currency, value]) => <p className="text-xs text-slate-600" dir="auto" key={currency}>{currency}: {value.sales !== undefined ? `${t.sales} ${formatAmount(value.sales)} · ` : ''}{t.revenue} {formatAmount(value.revenue)} · {t.expenses} {formatAmount(value.expenses)} · {t.net} {formatAmount(value.net)}</p>)}
          {row.salesBySeller && row.salesBySeller.length > 0 && (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[360px] text-start text-xs">
                <thead className="text-slate-500"><tr><th className="p-2">{t.seller}</th><th className="p-2">{t.sales}</th><th className="p-2">{t.salesCount}</th>{row.salesBySeller.some((s) => s.transferFees !== undefined) && <th className="p-2">{t.transferFeesColumn}</th>}</tr></thead>
                <tbody>{row.salesBySeller.map((seller, index) => <tr className="border-t border-slate-100" key={seller.sellerId ?? `unassigned-${seller.currency}-${index}`}>
                  <td className="p-2"><span className="person-name">{seller.sellerName && <Monogram name={seller.sellerName} />}<span>{seller.sellerName ?? (isArabic ? 'غير محدد' : 'Unassigned')} · {seller.currency}</span></span></td>
                  <td className="p-2"><span dir="ltr">{formatAmount(seller.sales)}</span>{(row.salesBySeller ?? []).length > 1 && <LevelBar kind="compare" max={Math.max(1, ...(row.salesBySeller ?? []).filter((s) => s.currency === seller.currency).map((s) => Number(s.sales)))} value={Number(seller.sales)} />}</td>
                  <td className="p-2" dir="ltr">{seller.salesCount}</td>
                  {(row.salesBySeller ?? []).some((s) => s.transferFees !== undefined) && <td className="p-2" dir="ltr">{formatAmount(seller.transferFees ?? '0.00')}</td>}
                </tr>)}</tbody>
              </table>
            </div>
          )}
        </article>)}</div>
      </section>}

        {data.summary.total && <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {[[t.allowed,String(data.summary.total.checkInsAllowed)],[t.denied,String(data.summary.total.checkInsDenied)],[t.members,String(data.summary.total.newMembers)],[t.subscriptions,String(data.summary.total.newSubscriptions)]].map(([label,value]) => <div className="rounded-2xl border border-slate-200 bg-white p-5" key={label}><p className="text-xs text-slate-500">{label}</p><p className="mt-2 text-2xl font-black">{value}</p></div>)}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 col-span-2"><p className="text-xs text-slate-500">{t.revenue}</p>{currencyValues(data.summary.total.revenueByCurrency).map(([currency,value]) => <p className="mt-2 font-extrabold" dir="ltr" key={currency}>{formatCurrency(value, currency)}</p>)}<p className="mt-3 text-xs text-slate-500">{t.collections}</p>{collectionValues(data.summary.total.collectionsByCurrency).map(([currency,value]) => <div key={currency}><p className="mt-1 font-bold" dir="ltr">{formatCurrency(value.net, currency)}</p><CollectionsByMethod isArabic={isArabic} methods={value.byMethod} /></div>)}</div>
        </section>}
        {canSeeReasons && <ReasonsReportPanel everyBranch={everyBranch} from={from} isArabic={isArabic} to={to} />}
        {!data.summary.total && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">{isArabic ? 'تختلف عملات الفروع؛ لذلك لم يجمع النظام الإجماليات المالية في رقم واحد. تُعرض كل عملة منفصلة أدناه.' : 'Branch home currencies differ. Financial totals are not combined into one figure; each currency is shown separately below.'}</p>}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2"><BarChart3 className="h-5 w-5 text-slate-500" /><h2 className="font-extrabold">{t.summary}</h2></div>
          <div className="space-y-4">{data.summary.branches.map((row) => <article className="rounded-xl border border-slate-100 p-4" key={row.branch.id}>
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{row.branch.code} — {row.branch.name}</h3><span className="rounded-full bg-slate-100 px-3 py-1 text-xs">{row.branch.currency}</span></div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div><p className="text-xs text-slate-500">{t.revenue}</p>{currencyValues(row.revenueByCurrency).length ? currencyValues(row.revenueByCurrency).map(([currency,value]) => <p className="mt-1 text-sm font-bold" dir="ltr" key={currency}>{formatCurrency(value, currency)}</p>) : <p className="text-sm text-slate-400">—</p>}</div>
              <div><p className="text-xs text-slate-500">{t.collections}</p>{collectionValues(row.collectionsByCurrency).length ? collectionValues(row.collectionsByCurrency).map(([currency,value]) => <div key={currency}><p className="mt-1 text-sm font-bold" dir="ltr">{formatCurrency(value.net, currency)}</p>{!data.summary.total && <CollectionsByMethod isArabic={isArabic} methods={value.byMethod} />}</div>) : <p className="text-sm text-slate-400">—</p>}</div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4"><p>{t.allowed}: <b>{row.checkInsAllowed}</b></p><p>{t.denied}: <b>{row.checkInsDenied}</b></p><p>{t.members}: <b>{row.newMembers}</b></p><p>{t.subscriptions}: <b>{row.newSubscriptions}</b></p></div>
          </article>)}</div>
        </section>

        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-extrabold">{t.expiring}</h2>
          {data.expiring.length ? <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-start text-sm"><thead className="text-xs text-slate-500"><tr><th className="p-2">{t.member}</th><th className="p-2">{t.phone}</th><th className="p-2">{t.plan}</th><th className="p-2">{t.branch}</th><th className="p-2">{t.endDate}</th><th className="p-2">{t.sessions}</th></tr></thead><tbody>{data.expiring.map((row,index) => <tr className="border-t border-slate-100" key={row.member.id + row.endDate + index}><td className="p-2"><span className="person-name"><Monogram id={row.member.id} name={row.member.fullName} /><span>{row.member.memberNo} — {row.member.fullName}</span></span></td><td className="p-2" dir="ltr">{row.member.phone}</td><td className="p-2">{row.plan}</td><td className="p-2">{row.branch}</td><td className="p-2"><span className="inline-flex items-center gap-2.5"><DateTile date={row.endDate} locale={locale} tone="warning" />{row.endDate}</span></td><td className="p-2">{row.remainingSessions ?? '—'}</td></tr>)}</tbody></table></div> : <p className="text-sm text-slate-500">{t.noData}</p>}
        </section>

        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-extrabold">{t.debtors}</h2>
          {data.debtors.length ? <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-start text-sm"><thead className="text-xs text-slate-500"><tr><th className="p-2">{t.member}</th><th className="p-2">{t.phone}</th><th className="p-2">{t.branch}</th><th className="p-2">{t.balance}</th></tr></thead><tbody>{data.debtors.map((row,index) => <tr className="border-t border-slate-100" key={(row.member?.memberNo ?? 'unknown') + row.currency + index}><td className="p-2">{row.member ? <span className="person-name"><Monogram name={row.member.fullName} /><span>{row.member.memberNo} — {row.member.fullName}</span></span> : '—'}</td><td className="p-2" dir="ltr">{row.member?.phone ?? '—'}</td><td className="p-2">{row.member?.homeBranch.code ?? '—'}</td><td className="p-2 font-bold" dir="ltr">{formatCurrency(row.balance, row.currency)}</td></tr>)}</tbody></table></div> : <p className="text-sm text-slate-500">{t.noData}</p>}
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-extrabold">{t.trial}</h2>
          {data.trialBalance.length ? data.trialBalance.map((report,index) => <article className="space-y-3 rounded-xl border border-slate-100 p-4" key={report.branch + report.currency + index}>
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{t.branch}: {report.branch}</h3><span className="rounded-full bg-slate-100 px-3 py-1 text-xs">{report.currency}</span></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-start text-sm"><thead className="text-xs text-slate-500"><tr><th className="p-2">{t.account}</th><th className="p-2">{t.debit}</th><th className="p-2">{t.credit}</th></tr></thead><tbody>{report.lines.map((line) => <tr className="border-t border-slate-100" key={line.account}><td className="p-2">{line.account}</td><td className="p-2" dir="ltr">{formatAmount(line.debit)}</td><td className="p-2" dir="ltr">{formatAmount(line.credit)}</td></tr>)}<tr className="border-t-2 border-slate-300 font-extrabold"><td className="p-2">{t.total}</td><td className="p-2" dir="ltr">{formatAmount(report.totalDebit)}</td><td className="p-2" dir="ltr">{formatAmount(report.totalCredit)}</td></tr></tbody></table></div>
            <p className={`flex items-center gap-1.5 text-sm font-bold ${report.balanced ? 'text-emerald-700' : 'text-rose-700'}`} role="status">{report.balanced ? <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" /> : <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />}{report.balanced ? t.balanced : t.unbalanced}</p>
          </article>) : <p className="text-sm text-slate-500">{t.noData}</p>}
        </section>
      </>}
    </div>
  );
}
