import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { PageIcon } from '../../shared/ui/PageIcon';
import { LoaderCircle, RefreshCw } from 'lucide-react';
import { AlertCircle, Search } from '../../shared/ui/solidGlyphs';
import { ClearSearchButton } from '../../shared/ui/SearchField';
import { ApiError, apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { formatCurrency, formatDate, formatNumber } from '../../shared/formatters';
import { Monogram } from '../../shared/ui/Shapes';
import { StatusBadge, statusTone } from '../../shared/ui/StatusBadge';
import CounterPanel from '../shared/CounterPanel';
import { clearRegisterIntent, peekRegisterIntent } from './registerIntent';

type SubscriptionState = 'UPCOMING' | 'ACTIVE' | 'FROZEN' | 'SUSPENDED' | 'EXPIRED' | 'CANCELLED';
type PersistedStatus = 'ACTIVE' | 'FROZEN' | 'SUSPENDED' | 'CANCELLED';

type RegisterRow = {
  id: string;
  member: { id: string; memberNo: number; fullName: string };
  plan: { id: string; name: string };
  soldAtBranchId: string;
  startDate: string;
  endDate: string;
  status: PersistedStatus;
  state: SubscriptionState;
  price?: string;
  currency?: string;
  remainingSessions: number | null;
  frozenDaysUsed: number;
  maxFreezeDays: number;
  createdAt: string;
};

type RegisterResponse = { items: RegisterRow[]; page: number; pageSize: number; total: number };
// SUB-RENEW-01: renewals and sales to returning customers, counted apart from new subscriptions.
type RegisterStats = { total: number; active: number; upcoming: number; frozen: number; expired: number; cancelled: number; renewals?: number; returning?: number; asOf: string };
type Filters = {
  q: string;
  status: '' | PersistedStatus;
  startDateFrom: string;
  startDateTo: string;
  endDateFrom: string;
  endDateTo: string;
};

const emptyFilters: Filters = {
  q: '',
  status: '',
  startDateFrom: '',
  startDateTo: '',
  endDateFrom: '',
  endDateTo: '',
};

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

function stateLabel(state: SubscriptionState, isArabic: boolean): string {
  const labels: Record<SubscriptionState, [string, string]> = {
    UPCOMING: ['قادم', 'Upcoming'],
    ACTIVE: ['نشط', 'Active'],
    FROZEN: ['مجمّد', 'Frozen'],
    SUSPENDED: ['موقوف', 'Suspended'],
    EXPIRED: ['منتهي', 'Expired'],
    CANCELLED: ['ملغي', 'Cancelled'],
  };
  return labels[state][isArabic ? 0 : 1];
}

function statusLabel(status: PersistedStatus, isArabic: boolean): string {
  const labels: Record<PersistedStatus, [string, string]> = {
    ACTIVE: ['نشط', 'Active'],
    FROZEN: ['مجمّد', 'Frozen'],
    SUSPENDED: ['موقوف', 'Suspended'],
    CANCELLED: ['ملغي', 'Cancelled'],
  };
  return labels[status][isArabic ? 0 : 1];
}

export default function SubscriptionsRegisterPage({ isArabic }: { isArabic: boolean }) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;
  const requestVersion = useRef(0);
  const statsRequestVersion = useRef(0);
  const statsOptionsRef = useRef<{ period: string; dataScope: string; periodFrom?: string; periodTo?: string }>({ period: 'all', dataScope: 'currentBranch' });
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  // DASH-LOOK-01: a dashboard card may open this page already filtered, for the branch it was on.
  const intent = useRef({ branchId, filters: peekRegisterIntent() });
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState<Filters>(emptyFilters);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<RegisterResponse | null>(null);
  const [stats, setStats] = useState<RegisterStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const words = {
    title: isArabic ? 'سجل الاشتراكات' : 'Subscription register',
    description: isArabic
      ? 'سجل اشتراكات أعضاء الفرع المحدد، وفق فرع ملكية العضو وصلاحيات حسابك.'
      : 'Subscriptions owned by members of the selected branch, within your account permissions.',
    search: isArabic ? 'ابحث بالاسم أو الهاتف أو رقم العضوية' : 'Search name, phone or member number',
    status: isArabic ? 'الحالة المحفوظة' : 'Stored status',
    allStatuses: isArabic ? 'كل الحالات' : 'All statuses',
    active: isArabic ? 'نشط' : 'Active',
    frozen: isArabic ? 'مجمّد' : 'Frozen',
    suspended: isArabic ? 'موقوف' : 'Suspended',
    cancelled: isArabic ? 'ملغي' : 'Cancelled',
    startFrom: isArabic ? 'البداية من' : 'Start from',
    startTo: isArabic ? 'البداية إلى' : 'Start to',
    endFrom: isArabic ? 'النهاية من' : 'End from',
    endTo: isArabic ? 'النهاية إلى' : 'End to',
    apply: isArabic ? 'تطبيق البحث' : 'Apply filters',
    count: isArabic ? 'اشتراك' : 'subscriptions',
    member: isArabic ? 'العضو' : 'Member',
    plan: isArabic ? 'الخطة' : 'Plan',
    period: isArabic ? 'فترة الاشتراك' : 'Subscription period',
    state: isArabic ? 'الحالة الحالية' : 'Current state',
    saleBranch: isArabic ? 'فرع البيع' : 'Sold at',
    price: isArabic ? 'القيمة' : 'Price',
    financialUnavailable: isArabic ? 'غير متاح حسب الصلاحيات' : 'Not available for this permission scope',
    empty: isArabic ? 'لا توجد اشتراكات لهذا الفرع.' : 'No subscriptions found for this branch.',
    noResults: isArabic ? 'لا توجد اشتراكات تطابق عوامل البحث.' : 'No subscriptions match these filters.',
    loading: isArabic ? 'جارٍ تحميل سجل الاشتراكات…' : 'Loading subscription register…',
    retry: isArabic ? 'إعادة المحاولة' : 'Retry',
    previous: isArabic ? 'السابق' : 'Previous',
    next: isArabic ? 'التالي' : 'Next',
    page: isArabic ? 'صفحة' : 'Page',
    of: isArabic ? 'من' : 'of',
    readOnly: isArabic ? 'عرض فقط — لا تُنفّذ هذه الشاشة عمليات بيع أو تعديل.' : 'Read only — sales and changes are not available here.',
    unknownBranch: isArabic ? 'فرع آخر' : 'Other branch',
    statusDetail: isArabic ? 'الحالة المحفوظة' : 'Stored',
  };

  const load = useCallback(async (nextPage: number, nextFilters: Filters) => {
    if (!branchId) {
      setData(null);
      setStats(null);
      setLoading(false);
      setError(isArabic ? 'لا يوجد فرع نشط.' : 'No active branch.');
      return;
    }
    const version = ++requestVersion.current;
    const statsVersion = ++statsRequestVersion.current;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        branchId,
        page: String(nextPage),
        pageSize: '50',
      });
      if (nextFilters.q.trim()) params.set('q', nextFilters.q.trim());
      if (nextFilters.status) params.set('status', nextFilters.status);
      for (const key of ['startDateFrom', 'startDateTo', 'endDateFrom', 'endDateTo'] as const) {
        if (nextFilters[key]) params.set(key, nextFilters[key]);
      }
      const statsOptions = statsOptionsRef.current;
      params.set('period', statsOptions.period);
      params.set('dataScope', statsOptions.dataScope);
      if (statsOptions.periodFrom) params.set('periodFrom', statsOptions.periodFrom);
      if (statsOptions.periodTo) params.set('periodTo', statsOptions.periodTo);
      const [result, statsResult] = await Promise.all([
        apiRequest<RegisterResponse>(`/subscriptions?${params.toString()}`),
        apiRequest<RegisterStats>(`/subscriptions/stats?${params.toString()}`).catch(() => null),
      ]);
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setData(result);
      if (statsVersion === statsRequestVersion.current) setStats(statsResult);
      setPage(result.page);
    } catch (requestError) {
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setError(errorMessage(requestError, isArabic ? 'تعذر تحميل سجل الاشتراكات.' : 'Could not load subscription register.'));
    } finally {
      if (version === requestVersion.current && activeBranch.current === branchId) setLoading(false);
    }
  }, [branchId, isArabic]);

  const loadStats = useCallback(async (
    options: { period: string; dataScope: string; periodFrom?: string; periodTo?: string },
    nextFilters: Filters = appliedFilters,
  ) => {
    if (!branchId) return;
    const version = ++statsRequestVersion.current;
    const params = new URLSearchParams({ branchId, period: options.period, dataScope: options.dataScope });
    if (options.periodFrom) params.set('periodFrom', options.periodFrom);
    if (options.periodTo) params.set('periodTo', options.periodTo);
    if (nextFilters.q.trim()) params.set('q', nextFilters.q.trim());
    if (nextFilters.status) params.set('status', nextFilters.status);
    for (const key of ['startDateFrom', 'startDateTo', 'endDateFrom', 'endDateTo'] as const) {
      if (nextFilters[key]) params.set(key, nextFilters[key]);
    }
    const result = await apiRequest<RegisterStats>(`/subscriptions/stats?${params.toString()}`).catch(() => null);
    if (version === statsRequestVersion.current && activeBranch.current === branchId) setStats(result);
  }, [branchId, appliedFilters]);

  useEffect(() => {
    activeBranch.current = branchId;
    requestVersion.current += 1;
    statsRequestVersion.current += 1;
    clearRegisterIntent();
    const start: Filters = intent.current.branchId === branchId ? { ...emptyFilters, ...intent.current.filters } : emptyFilters;
    setFilters(start);
    setAppliedFilters(start);
    setPage(1);
    setData(null);
    setStats(null);
    void load(1, start);
  }, [branchId, load]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedFilters(filters);
    setPage(1);
    void load(1, filters);
  }

  function changePage(nextPage: number) {
    if (loading || !data || nextPage < 1 || nextPage > Math.max(1, Math.ceil(data.total / data.pageSize))) return;
    void load(nextPage, appliedFilters);
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const branchNames = new Map(auth.branches.map((branch) => [branch.id, branch.name] as const));

  return (
    <div className="space-y-6" dir={isArabic ? 'rtl' : 'ltr'}>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{isArabic ? 'إدارة النادي' : 'CLUB MANAGEMENT'}</p>
          <h1 className="mt-2 text-2xl font-black text-slate-950"><PageIcon name="subscriptions" />{words.title}</h1>
          <p className="mt-2 max-w-3xl text-sm leading-7 text-slate-500">{words.description}</p>
        </div>
        <p className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-500">{words.readOnly}</p>
      </header>

      <CounterPanel
        page="subscriptions"
        isArabic={isArabic}
        onOptionsChange={(options) => {
          const previous = statsOptionsRef.current;
          const changed = previous.period !== options.period
            || previous.dataScope !== options.dataScope
            || (previous.periodFrom ?? '') !== (options.periodFrom ?? '')
            || (previous.periodTo ?? '') !== (options.periodTo ?? '');
          statsOptionsRef.current = options;
          if (changed) void loadStats(options, appliedFilters);
        }}
        counters={[
          { key: 'total', label: isArabic ? 'إجمالي الاشتراكات' : 'Total subscriptions', value: stats ? formatNumber(stats.total, locale) : '—' },
          { key: 'active', label: isArabic ? 'النشطة' : 'Active', value: stats ? formatNumber(stats.active, locale) : '—' },
          { key: 'upcoming', label: isArabic ? 'القادمة' : 'Upcoming', value: stats ? formatNumber(stats.upcoming, locale) : '—' },
          { key: 'frozen', label: isArabic ? 'المجمّدة' : 'Frozen', value: stats ? formatNumber(stats.frozen, locale) : '—' },
          { key: 'expired', label: isArabic ? 'المنتهية' : 'Expired', value: stats ? formatNumber(stats.expired, locale) : '—' },
          { key: 'cancelled', label: isArabic ? 'الملغاة' : 'Cancelled', value: stats ? formatNumber(stats.cancelled, locale) : '—' },
          // SUB-RENEW-01: shown once there is a renewal or a sale to a returning customer to count.
          ...(stats && ((stats.renewals ?? 0) > 0 || (stats.returning ?? 0) > 0) ? [
            { key: 'renewals', label: isArabic ? 'التجديدات' : 'Renewals', value: formatNumber(stats.renewals ?? 0, locale) },
            { key: 'new', label: isArabic ? 'الاشتراكات الجديدة' : 'New subscriptions', value: formatNumber(Math.max(0, stats.total - (stats.renewals ?? 0)), locale) },
            { key: 'returning', label: isArabic ? 'لعملاء عائدين' : 'To returning customers', value: formatNumber(stats.returning ?? 0, locale) },
          ] : []),
        ]}
      />

      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <form className="space-y-3" onSubmit={applyFilters}>
          <div className="grid gap-3 lg:grid-cols-[minmax(16rem,2fr)_minmax(10rem,1fr)_auto]">
            <div className="relative min-w-0"><label className="block">
              <span className="sr-only">{words.search}</span>
              <Search className="pointer-events-none absolute start-3 top-3.5 h-4 w-4 text-slate-400" aria-hidden="true" />
              <input autoComplete="off" className="form-control ps-10! pe-10!" enterKeyHint="search" onChange={(event) => setFilters((current) => ({ ...current, q: event.target.value }))} placeholder={words.search} value={filters.q} />
            </label><ClearSearchButton label={isArabic ? 'مسح النص' : 'Clear text'} onClear={() => setFilters((current) => ({ ...current, q: '' }))} shown={filters.q !== ''} /></div>
            <label className="block">
              <span className="sr-only">{words.status}</span>
              <select aria-label={words.status} className="form-control" onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value as Filters['status'] }))} value={filters.status}>
                <option value="">{words.allStatuses}</option>
                <option value="ACTIVE">{words.active}</option>
                <option value="FROZEN">{words.frozen}</option>
                <option value="SUSPENDED">{words.suspended}</option>
                <option value="CANCELLED">{words.cancelled}</option>
              </select>
            </label>
            <button className="primary-button justify-center" type="submit"><Search className="h-4 w-4" />{words.apply}</button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {([
              ['startDateFrom', words.startFrom],
              ['startDateTo', words.startTo],
              ['endDateFrom', words.endFrom],
              ['endDateTo', words.endTo],
            ] as const).map(([key, label]) => (
              <label className="block space-y-1" key={key}>
                <span className="text-xs font-semibold text-slate-500">{label}</span>
                <input aria-label={label} className="form-control" onChange={(event) => setFilters((current) => ({ ...current, [key]: event.target.value }))} type="date" value={filters[key]} />
              </label>
            ))}
          </div>
        </form>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500" role="status"><LoaderCircle className="h-5 w-5 animate-spin" />{words.loading}</div>
        ) : error ? (
          <div className="rounded-2xl bg-rose-50 p-4 text-sm text-rose-700" role="alert">
            <p className="flex items-center gap-2"><AlertCircle className="h-4 w-4" />{error}</p>
            <button className="mt-3 inline-flex items-center gap-2 font-bold underline" onClick={() => void load(page, appliedFilters)} type="button"><RefreshCw className="h-4 w-4" />{words.retry}</button>
          </div>
        ) : data && data.items.length > 0 ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-500">
              <span>{formatNumber(data.total, locale)} {words.count}</span>
              <span>{words.status}: {appliedFilters.status ? statusLabel(appliedFilters.status, isArabic) : words.allStatuses}</span>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-slate-100">
              <table className="w-full min-w-[58rem] text-start text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-3">{words.member}</th>
                    <th className="px-3 py-3">{words.plan}</th>
                    <th className="px-3 py-3">{words.period}</th>
                    <th className="px-3 py-3">{words.state}</th>
                    <th className="px-3 py-3">{words.saleBranch}</th>
                    <th className="px-3 py-3">{words.price}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((row) => (
                    <tr data-testid={`subscription-register-row-${row.id}`} key={row.id}>
                      <td className="px-3 py-3">
                        <span className="flex items-center gap-3">
                          <Monogram id={row.member.id} name={row.member.fullName} />
                          <span className="block min-w-0">
                            <span className="block font-bold text-slate-900">{row.member.fullName}</span>
                            <span className="mt-1 block text-xs text-slate-500">{isArabic ? 'رقم العضوية' : 'Member'} #{formatNumber(row.member.memberNo, locale)} ·</span>
                          </span>
                        </span>
                      </td>
                      <td className="px-3 py-3 font-semibold">{row.plan.name}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-xs text-slate-600">{formatDate(row.startDate, locale, { dateStyle: 'short' })} — {formatDate(row.endDate, locale, { dateStyle: 'short' })}</td>
                      <td className="px-3 py-3">
                        <StatusBadge status={row.state} tone={statusTone(row.state)}>{stateLabel(row.state, isArabic)}</StatusBadge>
                        <p className="mt-1 text-[11px] text-slate-400">{words.statusDetail}: {statusLabel(row.status, isArabic)}</p>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-500">{branchNames.get(row.soldAtBranchId) ?? words.unknownBranch}</td>
                      <td className="px-3 py-3 whitespace-nowrap font-semibold tabular-nums">{row.price && row.currency ? formatCurrency(row.price, row.currency, locale) : words.financialUnavailable}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">{words.page} {formatNumber(data.page, locale)} {words.of} {formatNumber(pages, locale)}</p>
              <div className="flex gap-2">
                <button className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold disabled:opacity-40" disabled={loading || data.page <= 1} onClick={() => changePage(data.page - 1)} type="button">{words.previous}</button>
                <button className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold disabled:opacity-40" disabled={loading || data.page >= pages} onClick={() => changePage(data.page + 1)} type="button">{words.next}</button>
              </div>
            </div>
          </>
        ) : (
          <div className="py-14 text-center">
            <p className="font-semibold text-slate-700">{Object.values(appliedFilters).some(Boolean) ? words.noResults : words.empty}</p>
            {Object.values(appliedFilters).some(Boolean) && <button className="secondary-button mt-3" onClick={() => { setFilters(emptyFilters); setAppliedFilters(emptyFilters); setPage(1); void load(1, emptyFilters); }} type="button">{isArabic ? 'عرض كل الاشتراكات' : 'Show all subscriptions'}</button>}
          </div>
        )}
      </section>
    </div>
  );
}
