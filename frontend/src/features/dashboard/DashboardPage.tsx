import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, AlertCircle, ArrowLeft, BarChart3, Building2, CalendarDays, ClipboardList, FileText, FileUp, Handshake, LoaderCircle, RefreshCw, ScanLine, Users, Wallet } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';

type SummaryBranch = {
  branch: { id: string; code: string; name: string; currency: string };
  revenueByCurrency: Record<string, string>;
  collectionsByCurrency: Record<string, { net: string }>;
  checkInsAllowed: number;
  checkInsDenied: number;
  newMembers: number;
  newSubscriptions: number;
};
type SummaryTotal = {
  revenueByCurrency: Record<string, string>;
  collectionsByCurrency: Record<string, { net: string }>;
  checkInsAllowed: number;
  checkInsDenied: number;
  newMembers: number;
  newSubscriptions: number;
};
type DashboardSummary = { from: string; to: string; branches: SummaryBranch[]; total: SummaryTotal | null };
type Destination = 'reception' | 'members' | 'leads' | 'cash' | 'invoices' | 'audit' | 'reports' | 'import' | 'administration';
type Props = { isArabic: boolean; onNavigate: (destination: Destination) => void };

const today = (timeZone?: string) => new Intl.DateTimeFormat('en-CA', timeZone ? { timeZone } : undefined).format(new Date());

export default function DashboardPage({ isArabic, onNavigate }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const activeBranch = auth.branches.find((item) => item.id === branchId);
  const branchTimeZone = activeBranch?.timezone;
  const canViewReports = auth.hasPermission('report.view');
  const requestVersion = useRef(0);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    if (!canViewReports || !branchId) {
      setSummary(null);
      setLoading(false);
      setError(null);
      return;
    }
    const version = ++requestVersion.current;
    setLoading(true);
    setError(null);
    const date = today(branchTimeZone);
    try {
      const result = await apiRequest<DashboardSummary>(`/reports/summary?from=${encodeURIComponent(date)}&to=${encodeURIComponent(date)}&branchId=${encodeURIComponent(branchId)}`);
      if (version === requestVersion.current) setSummary(result);
    } catch (reason) {
      if (version === requestVersion.current) setError(reason instanceof Error ? reason.message : (isArabic ? 'تعذر تحميل مؤشرات اليوم.' : "Today's indicators could not be loaded."));
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [branchId, branchTimeZone, canViewReports, isArabic]);

  useEffect(() => {
    void loadSummary();
    return () => { requestVersion.current += 1; };
  }, [loadSummary]);

  const t = {
    overview: isArabic ? 'نظرة عامة' : 'OVERVIEW',
    greeting: isArabic ? 'مرحبًا' : 'Welcome',
    branch: isArabic ? 'الفرع النشط' : 'Active branch',
    today: isArabic ? 'ملخص اليوم' : "Today's summary",
    allowed: isArabic ? 'دخول مسموح' : 'Allowed check-ins',
    denied: isArabic ? 'دخول مرفوض' : 'Denied check-ins',
    members: isArabic ? 'أعضاء جدد' : 'New members',
    subscriptions: isArabic ? 'اشتراكات جديدة' : 'New subscriptions',
    revenue: isArabic ? 'الإيراد حسب العملة' : 'Revenue by currency',
    collections: isArabic ? 'صافي التحصيل حسب العملة' : 'Net collections by currency',
    quick: isArabic ? 'إجراءات سريعة' : 'Quick actions',
    noBranch: isArabic ? 'اختر فرعًا لعرض مؤشرات التشغيل.' : 'Select a branch to view operational indicators.',
    noPermission: isArabic ? 'مؤشرات الأداء غير متاحة لدورك. يمكنك استخدام الإجراءات المسموح بها أدناه.' : 'Performance indicators are not available for your role. Use the permitted actions below.',
    noData: isArabic ? 'لا توجد بيانات مسجلة لهذا اليوم.' : 'No activity has been recorded for today.',
    retry: isArabic ? 'إعادة المحاولة' : 'Retry',
    reception: isArabic ? 'الاستقبال والحضور' : 'Reception & attendance',
    membersAction: isArabic ? 'إدارة الأعضاء' : 'Manage members',
    leads: isArabic ? 'العملاء المحتملون' : 'Leads & follow-ups',
    cash: isArabic ? 'الصندوق والمدفوعات' : 'Cash & payments',
    invoices: isArabic ? 'الفواتير' : 'Invoices',
    audit: isArabic ? 'سجل التدقيق' : 'Audit log',
    reports: isArabic ? 'التقارير والتحليلات' : 'Reports & analytics',
    import: isArabic ? 'استيراد الأعضاء' : 'Import members',
    administration: isArabic ? 'الإدارة والإعدادات' : 'Administration',
  };

  const actions: { id: Destination; label: string; description: string; icon: typeof ScanLine; allowed: boolean }[] = [
    { id: 'reception', label: t.reception, description: isArabic ? 'تسجيل الحضور ومراجعة قرارات الدخول' : 'Record attendance and review access decisions', icon: ScanLine, allowed: auth.hasPermission('checkin.record') },
    { id: 'members', label: t.membersAction, description: isArabic ? 'البحث في ملفات الأعضاء وإدارة الاشتراكات' : 'Find member profiles and manage memberships', icon: Users, allowed: auth.hasPermission('member.read') },
    { id: 'leads', label: t.leads, description: isArabic ? 'متابعة الاستفسارات وتحويل العملاء' : 'Follow up enquiries and convert leads', icon: Handshake, allowed: auth.hasPermission('lead.manage') },
    { id: 'cash', label: t.cash, description: isArabic ? 'جلسات الصندوق والمدفوعات والتحصيل' : 'Cash sessions, payments and collections', icon: Wallet, allowed: auth.hasPermission('cash.session') || auth.hasPermission('payment.collect') },
    { id: 'invoices', label: t.invoices, description: isArabic ? 'مراجعة الفواتير الصادرة وطباعتها' : 'Review and print issued invoices', icon: FileText, allowed: auth.hasPermission('invoice.read') },
    { id: 'audit', label: t.audit, description: isArabic ? 'مراجعة سجل الأحداث والتغييرات' : 'Review recorded events and changes', icon: ClipboardList, allowed: auth.hasPermission('audit.read') },
    { id: 'reports', label: t.reports, description: isArabic ? 'عرض التقارير التشغيلية والمالية' : 'View operational and financial reports', icon: BarChart3, allowed: canViewReports },
    { id: 'import', label: t.import, description: isArabic ? 'استيراد الأعضاء مع المعاينة والتحقق' : 'Import members with validation preview', icon: FileUp, allowed: auth.hasPermission('import.run') },
    { id: 'administration', label: t.administration, description: isArabic ? 'إدارة الفروع والخطط والفريق' : 'Manage branches, plans and staff', icon: Building2, allowed: auth.hasPermission('branch.manage') || auth.hasPermission('plan.manage') || auth.hasPermission('staff.manage') },
  ];
  const visibleActions = actions.filter((action) => action.allowed && (action.id !== 'reception' || visibleWidgets.reception));
  const totals = summary?.total;
  const branchRows = summary?.branches ?? [];
  const hasMetrics = Boolean(totals || branchRows.length);

  return (
    <div className="space-y-7">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{t.overview}</p>
          <h1 className="mt-2 text-2xl font-black text-slate-950">{t.greeting}، {auth.user?.fullName || auth.user?.phone || ''}</h1>
          <p className="mt-2 flex items-center gap-2 text-sm text-slate-500"><Building2 className="h-4 w-4" aria-hidden="true" />{activeBranch ? `${t.branch}: ${activeBranch.name}` : t.noBranch}</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600"><CalendarDays className="h-4 w-4" />{today(branchTimeZone)}</span>
      </header>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-lg font-extrabold text-slate-950">{t.today}</h2><p className="mt-1 text-sm text-slate-500">{activeBranch?.name ?? ''}</p></div>
          <div className="flex items-center gap-2">{widgetControls('summary')}{canViewReports && <button className="secondary-button" disabled={loading || !branchId} onClick={() => void loadSummary()} type="button"><RefreshCw className="h-4 w-4" />{isArabic ? 'تحديث' : 'Refresh'}</button>}</div>
        </div>
        {!canViewReports ? <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">{t.noPermission}</p> : loading ? <p className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500" role="status"><LoaderCircle className="h-4 w-4 animate-spin" />{isArabic ? 'جارٍ تحميل مؤشرات اليوم…' : "Loading today's indicators…"}</p> : error ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800" role="alert"><span className="flex items-center gap-2"><AlertCircle className="h-4 w-4" />{error}</span><button className="font-bold underline" onClick={() => void loadSummary()} type="button">{t.retry}</button></div> : !hasMetrics ? <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">{t.noData}</p> : <>
          {totals && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[[t.allowed, totals.checkInsAllowed], [t.denied, totals.checkInsDenied], [t.members, totals.newMembers], [t.subscriptions, totals.newSubscriptions]].map(([label, value]) => <article className="rounded-2xl border border-slate-200 bg-white p-5" key={label}><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-3xl font-black tabular-nums text-slate-950">{value}</p></article>)}
          </div>}
          {branchRows.map((row) => <article className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5" key={row.branch.id}>
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-extrabold">{row.branch.name} · {row.branch.code}</h3><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{row.branch.currency}</span></div>
            {!totals && <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[[t.allowed, row.checkInsAllowed], [t.denied, row.checkInsDenied], [t.members, row.newMembers], [t.subscriptions, row.newSubscriptions]].map(([label, value]) => <div className="rounded-xl bg-slate-50 p-3" key={label}><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-black tabular-nums">{value}</p></div>)}
            </div>}
            <div className="grid gap-4 sm:grid-cols-2">
              <div><p className="text-xs font-semibold text-slate-500">{t.revenue}</p>{Object.entries(row.revenueByCurrency ?? {}).map(([currency, amount]) => <p className="mt-2 text-sm font-extrabold" dir="ltr" key={currency}>{amount} {currency}</p>)}</div>
              <div><p className="text-xs font-semibold text-slate-500">{t.collections}</p>{Object.entries(row.collectionsByCurrency ?? {}).map(([currency, amount]) => <p className="mt-2 text-sm font-extrabold" dir="ltr" key={currency}>{amount.net} {currency}</p>)}</div>
            </div>
          </article>)}
        </>}
      </section>}

      {visibleWidgets.quick && <section className="space-y-4" style={{ order: widgetOrder.indexOf('quick') }} {...widgetDropProps('quick')}>
        <div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-extrabold text-slate-950">{t.quick}</h2><p className="mt-1 text-sm text-slate-500">{isArabic ? 'تظهر هنا الوظائف المتاحة وفق صلاحيات حسابك.' : 'Only actions granted to your account are shown here.'}</p></div>{widgetControls('quick')}</div>
        {visibleActions.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleActions.map((action) => { const Icon = action.icon; return <button data-section={action.id} className="group flex min-h-28 items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5 text-start transition hover:border-slate-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500" key={action.id} onClick={() => onNavigate(action.id)} type="button"><span className="dashboard-action-icon grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700"><Icon className="h-5 w-5" aria-hidden="true" /></span><span className="min-w-0 flex-1"><span className="block font-bold text-slate-900">{action.label}</span><span className="mt-1 block text-sm leading-6 text-slate-500">{action.description}</span></span><ArrowLeft className="mt-1 h-4 w-4 shrink-0 text-slate-400 transition group-hover:-translate-x-1 rtl:rotate-0 ltr:rotate-180" aria-hidden="true" /></button>; })}
        </div> : <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">{isArabic ? 'لا توجد إجراءات متاحة لحسابك.' : 'No actions are available for your account.'}</p>}
      </section>

      </section>}

      <section className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5">
        <Activity className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
        <p className="text-sm leading-7 text-slate-600">{isArabic ? 'تُعرض المؤشرات من واجهات النظام الحالية فقط. لا ينشئ هذا الملخص عمليات مالية أو قرارات دخول، وتظل قواعد العمل والصلاحيات ونطاق الفرع خاضعة للخادم.' : 'Indicators come only from existing system APIs. This overview does not create financial operations or access decisions; business rules, permissions and branch scope remain server-enforced.'}</p>
      </section>
    </div>
  );
}
