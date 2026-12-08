import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, BarChart3, LoaderCircle, RefreshCw } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';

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
type ReportData = { summary: Summary; expiring: Expiring[]; debtors: Debtor[]; trialBalance: TrialBalance[] };
type Props = { isArabic: boolean };
const initialDate = new Date().toLocaleDateString('en-CA');
const errorText = (error: unknown, fallback: string) => error instanceof ApiError || error instanceof Error ? error.message : fallback;
const currencyValues = (values: Record<string, string> | undefined) => Object.entries(values ?? {});
const collectionValues = (values: Record<string, CurrencyBucket> | undefined) => Object.entries(values ?? {});

export default function ReportsPage({ isArabic }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;
  const requestVersion = useRef(0);
  const branch = auth.branches.find((item) => item.id === branchId);
  const [from, setFrom] = useState(initialDate);
  const [to, setTo] = useState(initialDate);
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const t = {
    title: isArabic ? 'التقارير' : 'Reports',
    description: isArabic ? 'مؤشرات تشغيلية ومالية مصدرها الخادم، مع فصل الأرصدة حسب العملة.' : 'Server-derived operational and financial reporting, with currency-separated balances.',
    from: isArabic ? 'من تاريخ' : 'From',
    to: isArabic ? 'إلى تاريخ' : 'To',
    summary: isArabic ? 'ملخص الأداء حسب الفرع' : 'Branch performance summary',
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

  const load = useCallback(async (startDate: string, endDate: string) => {
    if (!branchId) return;
    const version = ++requestVersion.current;
    setLoading(true); setError(null);
    try {
      const scope = `branchId=${encodeURIComponent(branchId)}`;
      const [summary, expiring, debtors, trialBalance] = await Promise.all([
        apiRequest<Summary>(`/reports/summary?from=${encodeURIComponent(startDate)}&to=${encodeURIComponent(endDate)}&${scope}`),
        apiRequest<Expiring[]>(`/reports/expiring?days=7&${scope}`),
        apiRequest<Debtor[]>(`/reports/debtors?${scope}`),
        apiRequest<TrialBalance[]>(`/reports/trial-balance?${scope}`),
      ]);
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setData({ summary, expiring, debtors, trialBalance });
    } catch (e) {
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setError(errorText(e, isArabic ? 'تعذر تحميل التقارير.' : 'Could not load reports.'));
    } finally { if (version === requestVersion.current && activeBranch.current === branchId) setLoading(false); }
  }, [branchId, isArabic]);

  useEffect(() => {
    activeBranch.current = branchId;
    requestVersion.current += 1;
    setData(null);
    void load(from, to);
  }, [branchId, from, to, load]);

  const hasRows = Boolean(data && (data.summary.branches.length || data.expiring.length || data.debtors.length || data.trialBalance.length));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs font-bold uppercase tracking-wider text-slate-400">ANALYTICS</p><h1 className="mt-2 text-2xl font-black">{t.title}</h1><p className="mt-1 text-sm text-slate-500">{branch?.name} · {t.description}</p></div>
        <button className="secondary-button" disabled={loading} onClick={() => void load(from,to)} type="button"><RefreshCw className="h-4 w-4" />{isArabic ? 'تحديث' : 'Refresh'}</button>
      </header>
      <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <label className="space-y-1 text-sm"><span>{t.from}</span><input className="form-control" type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} /></label>
        <label className="space-y-1 text-sm"><span>{t.to}</span><input className="form-control" type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} /></label>
      </section>
      {error && <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-4 text-sm text-rose-800" role="alert"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><div className="min-w-0 flex-1">{error}<button className="ms-3 font-bold underline" onClick={() => void load(from,to)} type="button">{t.retry}</button></div></div>}
      {loading && <div className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{isArabic ? 'جارٍ تحميل التقارير…' : 'Loading reports…'}</div>}
      {!loading && !error && !hasRows && <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">{t.noData}</p>}

      {data && <>
        {data.summary.total && <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[[t.allowed,String(data.summary.total.checkInsAllowed)],[t.denied,String(data.summary.total.checkInsDenied)],[t.members,String(data.summary.total.newMembers)],[t.subscriptions,String(data.summary.total.newSubscriptions)]].map(([label,value]) => <div className="rounded-2xl border border-slate-200 bg-white p-5" key={label}><p className="text-xs text-slate-500">{label}</p><p className="mt-2 text-2xl font-black">{value}</p></div>)}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:col-span-2"><p className="text-xs text-slate-500">{t.revenue}</p>{currencyValues(data.summary.total.revenueByCurrency).map(([currency,value]) => <p className="mt-2 font-extrabold" dir="ltr" key={currency}>{value} {currency}</p>)}<p className="mt-3 text-xs text-slate-500">{t.collections}</p>{collectionValues(data.summary.total.collectionsByCurrency).map(([currency,value]) => <p className="mt-1 font-bold" dir="ltr" key={currency}>{value.net} {currency}</p>)}</div>
        </section>}
        {!data.summary.total && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">{isArabic ? 'تختلف عملات الفروع؛ لذلك لم يجمع النظام الإجماليات المالية في رقم واحد. تُعرض كل عملة منفصلة أدناه.' : 'Branch home currencies differ. Financial totals are not combined into one figure; each currency is shown separately below.'}</p>}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2"><BarChart3 className="h-5 w-5 text-slate-500" /><h2 className="font-extrabold">{t.summary}</h2></div>
          <div className="space-y-4">{data.summary.branches.map((row) => <article className="rounded-xl border border-slate-100 p-4" key={row.branch.id}>
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{row.branch.code} — {row.branch.name}</h3><span className="rounded-full bg-slate-100 px-3 py-1 text-xs">{row.branch.currency}</span></div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div><p className="text-xs text-slate-500">{t.revenue}</p>{currencyValues(row.revenueByCurrency).length ? currencyValues(row.revenueByCurrency).map(([currency,value]) => <p className="mt-1 text-sm font-bold" dir="ltr" key={currency}>{value} {currency}</p>) : <p className="text-sm text-slate-400">—</p>}</div>
              <div><p className="text-xs text-slate-500">{t.collections}</p>{collectionValues(row.collectionsByCurrency).length ? collectionValues(row.collectionsByCurrency).map(([currency,value]) => <p className="mt-1 text-sm font-bold" dir="ltr" key={currency}>{value.net} {currency}</p>) : <p className="text-sm text-slate-400">—</p>}</div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4"><p>{t.allowed}: <b>{row.checkInsAllowed}</b></p><p>{t.denied}: <b>{row.checkInsDenied}</b></p><p>{t.members}: <b>{row.newMembers}</b></p><p>{t.subscriptions}: <b>{row.newSubscriptions}</b></p></div>
          </article>)}</div>
        </section>

        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-extrabold">{t.expiring}</h2>
          {data.expiring.length ? <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-start text-sm"><thead className="text-xs text-slate-500"><tr><th className="p-2">{t.member}</th><th className="p-2">{t.phone}</th><th className="p-2">{t.plan}</th><th className="p-2">{t.branch}</th><th className="p-2">{t.endDate}</th><th className="p-2">{t.sessions}</th></tr></thead><tbody>{data.expiring.map((row,index) => <tr className="border-t border-slate-100" key={row.member.id + row.endDate + index}><td className="p-2">{row.member.memberNo} — {row.member.fullName}</td><td className="p-2" dir="ltr">{row.member.phone}</td><td className="p-2">{row.plan}</td><td className="p-2">{row.branch}</td><td className="p-2">{row.endDate}</td><td className="p-2">{row.remainingSessions ?? '—'}</td></tr>)}</tbody></table></div> : <p className="text-sm text-slate-500">{t.noData}</p>}
        </section>

        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-extrabold">{t.debtors}</h2>
          {data.debtors.length ? <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-start text-sm"><thead className="text-xs text-slate-500"><tr><th className="p-2">{t.member}</th><th className="p-2">{t.phone}</th><th className="p-2">{t.branch}</th><th className="p-2">{t.balance}</th></tr></thead><tbody>{data.debtors.map((row,index) => <tr className="border-t border-slate-100" key={(row.member?.memberNo ?? 'unknown') + row.currency + index}><td className="p-2">{row.member ? `${row.member.memberNo} — ${row.member.fullName}` : '—'}</td><td className="p-2" dir="ltr">{row.member?.phone ?? '—'}</td><td className="p-2">{row.member?.homeBranch.code ?? '—'}</td><td className="p-2 font-bold" dir="ltr">{row.balance} {row.currency}</td></tr>)}</tbody></table></div> : <p className="text-sm text-slate-500">{t.noData}</p>}
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-extrabold">{t.trial}</h2>
          {data.trialBalance.length ? data.trialBalance.map((report,index) => <article className="space-y-3 rounded-xl border border-slate-100 p-4" key={report.branch + report.currency + index}>
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{t.branch}: {report.branch}</h3><span className="rounded-full bg-slate-100 px-3 py-1 text-xs">{report.currency}</span></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-start text-sm"><thead className="text-xs text-slate-500"><tr><th className="p-2">{t.account}</th><th className="p-2">{t.debit}</th><th className="p-2">{t.credit}</th></tr></thead><tbody>{report.lines.map((line) => <tr className="border-t border-slate-100" key={line.account}><td className="p-2">{line.account}</td><td className="p-2" dir="ltr">{line.debit}</td><td className="p-2" dir="ltr">{line.credit}</td></tr>)}<tr className="border-t-2 border-slate-300 font-extrabold"><td className="p-2">{t.total}</td><td className="p-2" dir="ltr">{report.totalDebit}</td><td className="p-2" dir="ltr">{report.totalCredit}</td></tr></tbody></table></div>
            <p className={`text-sm font-bold ${report.balanced ? 'text-emerald-700' : 'text-rose-700'}`} role="status">{report.balanced ? t.balanced : t.unbalanced}</p>
          </article>) : <p className="text-sm text-slate-500">{t.noData}</p>}
        </section>
      </>}
    </div>
  );
}
