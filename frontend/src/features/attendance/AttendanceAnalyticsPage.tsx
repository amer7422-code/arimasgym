import { useEffect, useMemo, useState } from 'react';
import { LoaderCircle, RefreshCw } from 'lucide-react';
import { AlertCircle, BarChart3 } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { formatNumber } from '../../shared/formatters';
import { EmptyState, PageHeader, Panel } from '../../shared/ui/Primitives';

type GenderBucket = { gender: 'MALE' | 'FEMALE' | 'UNSPECIFIED'; members: number | null; visits: number | null; suppressed: boolean };
type Trend = { date: string; periodEnd: string; successfulVisits: number | null; uniqueMembers: number | null; deniedAttempts: number | null; guestVisits: number | null; guestDeniedAttempts: number | null; privacySuppressed?: boolean };
type AnalyticsReport = {
  branch: { id: string; name: string; timezone: string };
  period: { from: string; to: string };
  privacySuppressed?: boolean;
  totals: { successfulVisits: number | null; uniqueMembers: number | null; averageVisitsPerMember: number | null; deniedAttempts: number | null; guestVisits: number | null; guestDeniedAttempts: number | null };
  genderBasis: 'CURRENT_MEMBER_PROFILE';
  groupBy: 'DAY' | 'WEEK' | 'MONTH';
  genderDistribution: GenderBucket[];
  trends: Trend[];
};
type Comparison = { period: { from: string; to: string }; branches: AnalyticsReport[] };
type PeriodMetricChange = { current: number | null; previous: number | null; difference: number | null; percentChange: number | null; suppressed?: boolean };
type PeriodComparison = { branch: AnalyticsReport['branch']; currentPeriod: { from: string; to: string }; comparisonPeriod: { from: string; to: string }; genderBasis: 'CURRENT_MEMBER_PROFILE'; changes: Record<string, PeriodMetricChange> };
type Props = { isArabic: boolean };

function currentMonthRange(timeZone: string): { from: string; to: string } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit' }).formatToParts(new Date()).map((part) => [part.type, part.value]));
  const year = Number(parts.year);
  const month = Number(parts.month);
  const from = `${parts.year}-${parts.month}-01`;
  const to = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return { from, to };
}

function csvCell(value: unknown): string {
  let text = String(value ?? '');
  if (/^[=+@-]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character] ?? character);
}
function downloadBlob(filename: string, content: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function previousMonthRange(timeZone: string): { from: string; to: string } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit' }).formatToParts(new Date()).map((part) => [part.type, part.value]));
  const year = Number(parts.year);
  const month = Number(parts.month);
  const previous = new Date(Date.UTC(year, month - 2, 1));
  const from = `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, '0')}-01`;
  const to = new Date(Date.UTC(previous.getUTCFullYear(), previous.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
  return { from, to };
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError || error instanceof Error ? error.message : fallback;
}

export default function AttendanceAnalyticsPage({ isArabic }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const branchTimezone = auth.branches.find((item) => item.id === branchId)?.timezone ?? 'Africa/Khartoum';
  const canCompareBranches = auth.hasPermission('attendance.analytics.all_branches');
  const canExport = auth.hasPermission('attendance.analytics.read') && auth.hasPermission('attendance.report.export');
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const initial = useMemo(() => currentMonthRange(branchTimezone), [branchTimezone]);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [gender, setGender] = useState('');
  const [method, setMethod] = useState('');
  const [result, setResult] = useState('');
  const [groupBy, setGroupBy] = useState<'DAY' | 'WEEK' | 'MONTH'>('DAY');
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const previousInitial = useMemo(() => previousMonthRange(branchTimezone), [branchTimezone]);
  const [compareFrom, setCompareFrom] = useState(previousInitial.from);
  const [compareTo, setCompareTo] = useState(previousInitial.to);
  const [periodComparison, setPeriodComparison] = useState<PeriodComparison | null>(null);

  const labels = {
    title: isArabic ? 'تحليلات الحضور' : 'Attendance analytics',
    description: isArabic ? 'الزيارات الناجحة والمحاولات المرفوضة واتجاهات الحضور حسب الفرع والفترة.' : 'Successful visits, denied attempts and attendance trends by branch and period.',
    from: isArabic ? 'من' : 'From',
    to: isArabic ? 'إلى' : 'To',
    gender: isArabic ? 'الجنس' : 'Gender',
    method: isArabic ? 'طريقة التسجيل' : 'Method',
    result: isArabic ? 'النتيجة' : 'Result',
    groupBy: isArabic ? 'تجميع الفترة' : 'Group by',
    day: isArabic ? 'يومي' : 'Daily',
    week: isArabic ? 'أسبوعي' : 'Weekly',
    month: isArabic ? 'شهري' : 'Monthly',
    all: isArabic ? 'الكل' : 'All',
    male: isArabic ? 'ذكر' : 'Male',
    female: isArabic ? 'أنثى' : 'Female',
    unspecified: isArabic ? 'غير محدد' : 'Unspecified',
    qr: 'QR',
    manual: isArabic ? 'يدوي' : 'Manual',
    invite: isArabic ? 'دعوة' : 'Invite',
    allowed: isArabic ? 'مسموح' : 'Allowed',
    denied: isArabic ? 'مرفوض' : 'Denied',
    visits: isArabic ? 'الزيارات الناجحة' : 'Successful visits',
    unique: isArabic ? 'الأعضاء الفريدون' : 'Unique members',
    average: isArabic ? 'متوسط الزيارات لكل عضو' : 'Average visits per member',
    deniedAttempts: isArabic ? 'محاولات مرفوضة' : 'Denied attempts',
    guestVisits: isArabic ? 'زيارات الضيوف' : 'Guest visits',
    guestDenied: isArabic ? 'رفض الضيوف' : 'Denied guest attempts',
    byGender: isArabic ? 'توزيع الحضور حسب الجنس' : 'Attendance by gender',
    members: isArabic ? 'الأعضاء' : 'Members',
    trend: isArabic ? 'اتجاهات الحضور' : 'Attendance trends',
    branchComparison: isArabic ? 'مقارنة الفروع' : 'Branch comparison',
    comparePeriod: isArabic ? 'مقارنة فترة سابقة' : 'Compare with another period',
    compareFrom: isArabic ? 'بداية الفترة المقارنة' : 'Comparison from',
    compareTo: isArabic ? 'نهاية الفترة المقارنة' : 'Comparison to',
    periodComparison: isArabic ? 'مقارنة الفترات' : 'Period comparison',
    currentPeriod: isArabic ? 'الفترة الحالية' : 'Current period',
    previousPeriod: isArabic ? 'الفترة المقارنة' : 'Comparison period',
    metric: isArabic ? 'المؤشر' : 'Metric',
    difference: isArabic ? 'الفرق' : 'Difference',
    percentChange: isArabic ? 'التغير %' : 'Change %',
    branch: isArabic ? 'الفرع' : 'Branch',
    suppressed: isArabic ? 'مخفي لحماية الخصوصية (أقل من 5 أعضاء)' : 'Hidden for privacy (fewer than 5 members)',
    currentGender: isArabic ? 'التصنيف حسب الجنس يعتمد على بيانات ملف العضو الحالية.' : 'Gender classification uses the member profile’s current value.',
    loading: isArabic ? 'جارٍ تحميل التحليلات…' : 'Loading analytics…',
    empty: isArabic ? 'لا توجد بيانات حضور في هذه الفترة.' : 'No attendance data for this period.',
    retry: isArabic ? 'تحديث' : 'Refresh',
    exportCsv: isArabic ? 'تصدير CSV' : 'Export CSV',
    exportExcel: isArabic ? 'تصدير Excel' : 'Export Excel',
    exportPdf: isArabic ? 'طباعة / PDF' : 'Print / PDF',
    exportError: isArabic ? 'تعذر تجهيز التقرير للتصدير.' : 'Could not prepare the report for export.',
  };

  useEffect(() => {
    let active = true;
    if (!branchId) { setReport(null); setComparison(null); setLoading(false); return; }
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ branchId, from, to });
    if (gender) params.set('gender', gender);
    if (method) params.set('method', method);
    if (result) params.set('result', result);
    params.set('groupBy', groupBy);
    const requests: Promise<unknown>[] = [
      apiRequest<AnalyticsReport>(`/attendance/analytics/summary?${params.toString()}`),
    ];
    if (canCompareBranches) {
      const compareParams = new URLSearchParams({ from, to });
      if (gender) compareParams.set('gender', gender);
      if (method) compareParams.set('method', method);
      if (result) compareParams.set('result', result);
      compareParams.set('groupBy', groupBy);
      requests.push(apiRequest<Comparison>(`/attendance/analytics/branches?${compareParams.toString()}`));
    }
    Promise.all(requests).then(([summary, compare]) => {
      if (!active) return;
      setReport(summary as AnalyticsReport);
      setComparison((compare as Comparison | undefined) ?? null);
    }).catch((reason: unknown) => {
      if (active) setError(errorMessage(reason, isArabic ? 'تعذر تحميل تحليلات الحضور.' : 'Could not load attendance analytics.'));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [branchId, from, to, gender, method, result, groupBy, canCompareBranches, refreshKey, isArabic]);

  useEffect(() => {
    let active = true;
    if (!branchId || !compareFrom || !compareTo) { setPeriodComparison(null); return; }
    setPeriodComparison(null);
    const params = new URLSearchParams({ branchId, from, to, compareFrom, compareTo });
    if (gender) params.set('gender', gender);
    if (method) params.set('method', method);
    if (result) params.set('result', result);
    params.set('groupBy', groupBy);
    apiRequest<PeriodComparison>(`/attendance/analytics/period-comparison?${params.toString()}`)
      .then((value) => { if (active) setPeriodComparison(value); })
      .catch((reason: unknown) => { if (active) setError(errorMessage(reason, isArabic ? 'تعذرت مقارنة الفترات.' : 'Could not compare periods.')); });
    return () => { active = false; };
  }, [branchId, from, to, compareFrom, compareTo, gender, method, result, groupBy, refreshKey, isArabic]);

  const number = (value: number) => formatNumber(value, locale);
  const genderLabel = (value: GenderBucket['gender']) => value === 'MALE' ? labels.male : value === 'FEMALE' ? labels.female : labels.unspecified;
  const maxVisits = Math.max(1, ...(report?.trends.map((day) => day.successfulVisits ?? 0) ?? []));
  const noData = report && report.totals.successfulVisits === 0 && report.totals.deniedAttempts === 0 && report.totals.guestVisits === 0;

  const exportReport = async (format: 'CSV' | 'EXCEL' | 'PDF') => {
    if (!branchId || !canExport) return;
    const printWindow = format === 'PDF' ? window.open('', '_blank') : null;
    if (format === 'PDF' && !printWindow) { setError(labels.exportError); return; }
    try {
      const params = new URLSearchParams({ branchId, from, to, format });
      if (gender) params.set('gender', gender);
      if (method) params.set('method', method);
      if (result) params.set('result', result);
      params.set('groupBy', groupBy);
      const response = await apiRequest<{ format: 'CSV' | 'EXCEL' | 'PDF'; filename: string; report: AnalyticsReport }>(
        `/attendance/analytics/export?${params.toString()}`,
      );
      const exportRows: unknown[][] = [
        ['Branch', response.report.branch.name],
        ['Period', response.report.period.from, response.report.period.to],
        ['Successful visits', response.report.totals.successfulVisits ?? labels.suppressed],
        ['Unique members', response.report.totals.uniqueMembers ?? labels.suppressed],
        ['Average visits per member', response.report.totals.averageVisitsPerMember ?? labels.suppressed],
        ['Denied attempts', response.report.totals.deniedAttempts ?? labels.suppressed],
        ['Guest visits', response.report.totals.guestVisits ?? labels.suppressed],
        ['Denied guest attempts', response.report.totals.guestDeniedAttempts ?? labels.suppressed],
        ['Gender basis', response.report.genderBasis],
        ...response.report.genderDistribution.map((bucket) => ['Gender', genderLabel(bucket.gender), bucket.suppressed ? labels.suppressed : bucket.members, bucket.suppressed ? '' : bucket.visits]),
        ...response.report.trends.map((day) => ['Period', day.date, day.periodEnd, day.successfulVisits ?? labels.suppressed, day.uniqueMembers ?? labels.suppressed, day.deniedAttempts ?? labels.suppressed, day.guestVisits ?? labels.suppressed, day.guestDeniedAttempts ?? labels.suppressed]),
      ];
      if (format === 'CSV') {
        const csv = '\\uFEFF' + exportRows.map((row) => row.map(csvCell).join(',')).join('\\r\\n');
        downloadBlob(`${response.filename}.csv`, csv, 'text/csv;charset=utf-8');
      } else if (format === 'EXCEL') {
        const table = exportRows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('');
        const workbook = `<!doctype html><html><head><meta charset="utf-8"></head><body><table>${table}</table></body></html>`;
        downloadBlob(`${response.filename}.xls`, workbook, 'application/vnd.ms-excel;charset=utf-8');
      } else {
        if (!printWindow) throw new Error(labels.exportError);
        const table = exportRows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('');
        printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(response.filename)}</title><style>body{font-family:Arial,sans-serif;padding:24px}table{border-collapse:collapse;width:100%}td{border:1px solid #ddd;padding:8px}tr:nth-child(even){background:#f7f7f7}@media print{body{padding:0}}</style></head><body><h1>${escapeHtml(response.report.branch.name)}</h1><p>${escapeHtml(response.report.period.from)} — ${escapeHtml(response.report.period.to)}</p><table>${table}</table></body></html>`);
        printWindow.document.close();
        printWindow.focus();
        printWindow.print();
      }
    } catch (reason) {
      printWindow?.close();
      setError(errorMessage(reason, labels.exportError));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader title={labels.title} description={labels.description} />
      <Panel>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <label className="text-sm text-slate-600">{labels.from}<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900" /></label>
          <label className="text-sm text-slate-600">{labels.to}<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900" /></label>
          <label className="text-sm text-slate-600">{labels.gender}<select value={gender} onChange={(event) => setGender(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"><option value="">{labels.all}</option><option value="MALE">{labels.male}</option><option value="FEMALE">{labels.female}</option><option value="UNSPECIFIED">{labels.unspecified}</option></select></label>
          <label className="text-sm text-slate-600">{labels.method}<select value={method} onChange={(event) => setMethod(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"><option value="">{labels.all}</option><option value="QR">{labels.qr}</option><option value="MANUAL">{labels.manual}</option><option value="INVITE">{labels.invite}</option></select></label>
          <label className="text-sm text-slate-600">{labels.result}<select value={result} onChange={(event) => setResult(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"><option value="">{labels.all}</option><option value="ALLOWED">{labels.allowed}</option><option value="DENIED">{labels.denied}</option></select></label>
          <label className="text-sm text-slate-600">{labels.groupBy}<select value={groupBy} onChange={(event) => setGroupBy(event.target.value as 'DAY' | 'WEEK' | 'MONTH')} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"><option value="DAY">{labels.day}</option><option value="WEEK">{labels.week}</option><option value="MONTH">{labels.month}</option></select></label>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm text-slate-600">{labels.compareFrom}<input type="date" value={compareFrom} onChange={(event) => setCompareFrom(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900" /></label>
          <label className="text-sm text-slate-600">{labels.compareTo}<input type="date" value={compareTo} onChange={(event) => setCompareTo(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900" /></label>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          {canExport && <>
            <button type="button" onClick={() => void exportReport('CSV')} className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700">{labels.exportCsv}</button>
            <button type="button" onClick={() => void exportReport('EXCEL')} className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700">{labels.exportExcel}</button>
            <button type="button" onClick={() => void exportReport('PDF')} className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700">{labels.exportPdf}</button>
          </>}
          <button type="button" onClick={() => setRefreshKey((value) => value + 1)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"><RefreshCw className="h-4 w-4" />{labels.retry}</button>
        </div>
      </Panel>
      {error && <div role="alert" className="flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700"><AlertCircle className="h-4 w-4" />{error}</div>}
      {loading ? <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{labels.loading}</div> : report ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            {[
              [labels.visits, report.totals.successfulVisits],
              [labels.unique, report.totals.uniqueMembers],
              [labels.average, report.totals.averageVisitsPerMember],
              [labels.deniedAttempts, report.totals.deniedAttempts],
              [labels.guestVisits, report.totals.guestVisits],
              [labels.guestDenied, report.totals.guestDeniedAttempts],
            ].map(([label, value]) => <div key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{value === null ? labels.suppressed : number(Number(value))}</p></div>)}
          </div>
          {noData && <EmptyState icon={<BarChart3 className="h-6 w-6" />} title={labels.empty} />}
          <Panel>
            <div className="mb-3"><h2 className="font-semibold text-slate-900">{labels.byGender}</h2><p className="mt-1 text-xs text-slate-500">{labels.currentGender}</p></div>
            <div className="space-y-3">
              {report.genderDistribution.map((bucket) => (
                <div key={bucket.gender} className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2 last:border-0">
                  <span className="text-sm font-medium text-slate-700">{genderLabel(bucket.gender)}</span>
                  {bucket.suppressed ? <span className="text-xs text-slate-500">{labels.suppressed}</span> : <span className="text-sm tabular-nums text-slate-700">{number(bucket.members ?? 0)} {labels.members} · {number(bucket.visits ?? 0)} {labels.visits}</span>}
                </div>
              ))}
            </div>
          </Panel>
          <Panel>
            <h2 className="mb-3 font-semibold text-slate-900">{labels.trend}</h2>
            <div className="space-y-3">
              {report.trends.map((day) => <div key={day.date} className="grid grid-cols-[90px_1fr_70px] items-center gap-3 text-sm">
                <span className="tabular-nums text-slate-600">{day.date}{day.periodEnd !== day.date && <span> — {day.periodEnd}</span>}</span>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-slate-700" style={{ width: `${Math.min(100, (day.successfulVisits ?? 0) / maxVisits * 100)}%` }} /></div>
                <span className="text-right tabular-nums text-slate-700">{day.privacySuppressed ? labels.suppressed : number(day.successfulVisits ?? 0)}</span>
              </div>)}
            </div>
          </Panel>
          {periodComparison && <Panel>
            <h2 className="mb-2 font-semibold text-slate-900">{labels.periodComparison}</h2>
            <p className="mb-3 text-xs text-slate-500">{labels.currentPeriod}: {periodComparison.currentPeriod.from} — {periodComparison.currentPeriod.to} · {labels.previousPeriod}: {periodComparison.comparisonPeriod.from} — {periodComparison.comparisonPeriod.to}</p>
            <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead><tr className="border-b text-left text-slate-500"><th className="p-2">{labels.metric}</th><th className="p-2">{labels.currentPeriod}</th><th className="p-2">{labels.previousPeriod}</th><th className="p-2">{labels.difference}</th><th className="p-2">{labels.percentChange}</th></tr></thead><tbody>{Object.entries(periodComparison.changes).map(([key, change]) => {
              const metric = key === 'successfulVisits' ? labels.visits : key === 'uniqueMembers' ? labels.unique : key === 'averageVisitsPerMember' ? labels.average : key === 'deniedAttempts' ? labels.deniedAttempts : key === 'guestVisits' ? labels.guestVisits : labels.guestDenied;
              return <tr key={key} className="border-b border-slate-100"><td className="p-2 font-medium text-slate-800">{metric}</td><td className="p-2 tabular-nums">{change.suppressed ? labels.suppressed : number(change.current ?? 0)}</td><td className="p-2 tabular-nums">{change.suppressed ? labels.suppressed : number(change.previous ?? 0)}</td><td className="p-2 tabular-nums">{change.suppressed ? '—' : `${(change.difference ?? 0) > 0 ? '+' : ''}${number(change.difference ?? 0)}`}</td><td className="p-2 tabular-nums">{change.suppressed || change.percentChange === null ? '—' : `${change.percentChange > 0 ? '+' : ''}${number(change.percentChange)}%`}</td></tr>;
            })}</tbody></table></div>
          </Panel>}
          {comparison && <Panel>
            <h2 className="mb-3 font-semibold text-slate-900">{labels.branchComparison}</h2>
            <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-sm"><thead><tr className="border-b text-left text-slate-500"><th className="p-2">{labels.branch}</th><th className="p-2">{labels.visits}</th><th className="p-2">{labels.unique}</th><th className="p-2">{labels.deniedAttempts}</th></tr></thead><tbody>{comparison.branches.map((row) => <tr key={row.branch.id} className="border-b border-slate-100"><td className="p-2 font-medium text-slate-800">{row.branch.name}</td><td className="p-2 tabular-nums">{row.privacySuppressed ? labels.suppressed : number(row.totals.successfulVisits ?? 0)}</td><td className="p-2 tabular-nums">{row.privacySuppressed ? labels.suppressed : number(row.totals.uniqueMembers ?? 0)}</td><td className="p-2 tabular-nums">{row.privacySuppressed ? labels.suppressed : number(row.totals.deniedAttempts ?? 0)}</td></tr>)}</tbody></table></div>
          </Panel>}
        </>
      ) : null}
    </div>
  );
}
