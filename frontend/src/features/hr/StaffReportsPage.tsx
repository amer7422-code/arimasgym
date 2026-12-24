import { Stepper } from '../../shared/ui/Stepper';
import { PageIcon } from '../../shared/ui/PageIcon';
import { useCallback, useEffect, useState } from 'react';
import { BarSeries, ChartKey, PartsBar, type ChartBar } from '../../shared/ui/Charts';
import { LoadingState } from '../../shared/ui/Primitives';
import { LevelBar } from '../../shared/ui/Shapes';
import { Download } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { downloadText } from './attendanceCsv';
import { EmployeeFileLink } from './EmployeeFileLink';
import { durationText, errorText, isoDay, query, type LeaveBalances } from './hrShared';
import { PAYROLL_STATUS_LABELS, monthName, moneyText, type PayrollStatus } from './payrollShared';
import {
  CLASSIFICATION_LABELS, csvText, words,
  type AttendanceReport, type HeadcountReport, type PayrollCostReport, type StaffScreenSettings,
} from './staffScreensShared';

// HR-SCREENS-06: staff reports of the branch in view. Each report shows while the club shows it (Settings > staff
// screens) and the reader holds the reports permission and the HR permission of its data; each downloads as CSV.
// Payroll cost is in the branch's own currency only.
type ReportId = 'headcount' | 'attendance' | 'leaves' | 'payrollCost';
type Props = { isArabic: boolean };

export default function StaffReportsPage({ isArabic }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const today = isoDay(new Date());
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [month, setMonth] = useState(Number(today.slice(5, 7)));
  const [settings, setSettings] = useState<StaffScreenSettings | null>(null);
  const [report, setReport] = useState<ReportId | null>(null);
  const [headcount, setHeadcount] = useState<HeadcountReport | null>(null);
  const [attendance, setAttendance] = useState<AttendanceReport | null>(null);
  const [leaves, setLeaves] = useState<LeaveBalances | null>(null);
  const [cost, setCost] = useState<PayrollCostReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canView = auth.hasPermission('report.view');
  const reportRows: { id: ReportId; label: string; allowed: boolean }[] = settings ? [
    { id: 'headcount', label: pick('عدد الموظفين', 'Headcount'), allowed: settings.reportHeadcount && canView && auth.hasPermission('hr.employee.read') },
    { id: 'attendance', label: pick('الحضور الشهري', 'Monthly attendance'), allowed: settings.reportAttendance && canView && auth.hasPermission('hr.attendance.read') },
    { id: 'leaves', label: pick('استخدام الإجازات', 'Leave usage'), allowed: settings.reportLeaves && canView && auth.hasPermission('hr.leaves.read') },
    { id: 'payrollCost', label: pick('تكلفة الرواتب', 'Payroll cost'), allowed: settings.reportPayrollCost && canView && auth.hasPermission('hr.payroll.read') },
  ] : [];
  const available = reportRows.filter((r) => r.allowed);

  useEffect(() => {
    apiRequest<StaffScreenSettings>('/hr/screen-settings').then(setSettings).catch(() => setSettings(null));
  }, []);

  useEffect(() => {
    if (report === null && available.length > 0) setReport(available[0]?.id ?? null);
  }, [report, available]);

  const load = useCallback(async () => {
    if (!branchId || !report) return;
    setLoading(true);
    setError(null);
    try {
      const monthQuery = query({ branchId, year: String(year), month: String(month) });
      const yearQuery = query({ branchId, year: String(year) });
      if (report === 'headcount') setHeadcount(await apiRequest<HeadcountReport>(`/hr/reports/headcount${monthQuery}`));
      if (report === 'attendance') setAttendance(await apiRequest<AttendanceReport>(`/hr/reports/attendance${monthQuery}`));
      if (report === 'leaves') setLeaves(await apiRequest<LeaveBalances>(`/hr/reports/leaves${yearQuery}`));
      if (report === 'payrollCost') setCost(await apiRequest<PayrollCostReport>(`/hr/reports/payroll-cost${yearQuery}`));
    } catch (err) {
      setError(errorText(err, pick('تعذر تحميل التقرير.', 'Could not load the report.')));
    } finally {
      setLoading(false);
    }
  }, [branchId, report, year, month, isArabic]);

  useEffect(() => { void load(); }, [load]);

  function download() {
    const stamp = report === 'leaves' || report === 'payrollCost' ? String(year) : `${year}-${String(month).padStart(2, '0')}`;
    if (report === 'headcount' && headcount) {
      const rows: (string | number)[][] = [
        [pick('الإجمالي', 'Total'), headcount.total], [pick('بحساب دخول', 'With login'), headcount.withLogin],
        [pick('حساب مفعّل', 'Active login'), headcount.activeLogin], [pick('حساب معطّل', 'Disabled login'), headcount.disabledLogin],
        ...Object.entries(headcount.classifications).map(([k, v]) => [words(CLASSIFICATION_LABELS[k], isArabic, k), v]),
        ...headcount.teams.map((t) => [`${pick('فريق', 'Team')}: ${t.name}`, t.members]),
      ];
      downloadText(`headcount-${stamp}.csv`, csvText([pick('البند', 'Item'), pick('العدد', 'Count')], rows));
    }
    if (report === 'attendance' && attendance) {
      downloadText(`attendance-${stamp}.csv`, csvText(
        isArabic ? ['رقم الموظف', 'الموظف', 'حاضر', 'غائب', 'إجازة', 'أيام التأخير', 'دقائق التأخير', 'خروج مبكر', 'دقائق العمل', 'تصحيحات'] : ['Employee no.', 'Employee', 'Present', 'Absent', 'On leave', 'Late days', 'Late minutes', 'Early leave', 'Worked minutes', 'Corrections'],
        attendance.rows.map((r) => [r.employee.employeeNo, r.employee.fullName, r.summary.present, r.summary.absent, r.summary.onLeave, r.summary.lateDays, r.summary.lateMinutes, r.summary.earlyLeaveDays, r.summary.workedMinutes, r.corrections]),
      ));
    }
    if (report === 'leaves' && leaves) {
      const header = [pick('رقم الموظف', 'Employee no.'), pick('الموظف', 'Employee'), ...leaves.types.flatMap((t) => [`${t.name} ${pick('مستخدم', 'used')}`, `${t.name} ${pick('متبقٍ', 'left')}`])];
      downloadText(`leave-${stamp}.csv`, csvText(header, leaves.rows.map((r) => [r.employee.employeeNo, r.employee.fullName, ...leaves.types.flatMap((t) => {
        const b = r.balances.find((x) => x.leaveTypeId === t.id);
        return [b?.used ?? 0, b?.remaining ?? ''];
      })])));
    }
    if (report === 'payrollCost' && cost) {
      downloadText(`payroll-cost-${stamp}.csv`, csvText(
        isArabic ? ['الشهر', 'العملة', 'القسائم', 'المصروفة', 'الأساسي', 'الإضافات', 'الخصومات', 'الصافي'] : ['Month', 'Currency', 'Payslips', 'Paid', 'Base', 'Additions', 'Deductions', 'Net'],
        [...cost.months.map((m) => [m.month, cost.currency, m.slips, m.paid, m.basePay, m.additions, m.deductions, m.net]),
          [pick('الإجمالي', 'Total'), cost.currency, '', '', cost.totals.basePay, cost.totals.additions, cost.totals.deductions, cost.totals.net]],
      ));
    }
  }

  const monthly = report === 'headcount' || report === 'attendance';
  const costBars: ChartBar[] = [...(cost?.months ?? [])].sort((a, b) => a.month - b.month).map((m) => ({
    key: m.periodId, label: monthName(m.month, isArabic), short: monthName(m.month, isArabic), value: Number(m.net),
  }));
  return (
    <div className="space-y-4" dir={isArabic ? 'rtl' : 'ltr'}>
      <header className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h1 className="text-xl font-black"><PageIcon name="staffReports" />{pick('تقارير الموظفين', 'Staff reports')}</h1>
        <p className="text-sm text-slate-500">{pick('للفرع المختار. كل تقرير يُنزّل ملفاً.', 'For the branch in view. Each report downloads as a file.')}</p>
      </header>
      {settings && available.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">{pick('لا تقرير متاح لك هنا.', 'No report is open to you here.')}</p>}
      {available.length > 0 && <div className="flex flex-wrap items-end gap-2">
        <div aria-label={pick('التقرير', 'Report')} className="view-switch flex flex-wrap rounded-lg border border-slate-200 p-1" role="group">{available.map((r) => <button aria-pressed={report === r.id} className={`rounded-md px-3 py-1 text-sm font-bold ${report === r.id ? 'bg-slate-900 text-white' : 'text-slate-600'}`} key={r.id} onClick={() => setReport(r.id)} type="button">{r.label}</button>)}</div>
        <label className="space-y-1 text-sm"><span>{pick('السنة', 'Year')}</span><Stepper><input className="form-control w-24" max={2100} min={2000} onChange={(e) => setYear(Number(e.target.value))} type="number" value={year} /></Stepper></label>
        {monthly && <label className="space-y-1 text-sm"><span>{pick('الشهر', 'Month')}</span><select className="form-control" onChange={(e) => setMonth(Number(e.target.value))} value={month}>{Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{monthName(m, isArabic)}</option>)}</select></label>}
        <button className="secondary-button" disabled={loading} onClick={download} type="button"><Download className="h-4 w-4" />{pick('تنزيل', 'Download')}</button>
      </div>}
      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      {loading && <LoadingState label={pick('جارٍ التحميل…', 'Loading…')} rows={4} />}

      {!loading && report === 'headcount' && headcount && <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div><dt className="text-slate-500">{pick('الإجمالي', 'Total')}</dt><dd className="text-2xl font-black">{headcount.total}</dd></div>
          <div><dt className="text-slate-500">{pick('حساب مفعّل', 'Active login')}</dt><dd className="text-2xl font-black">{headcount.activeLogin}</dd></div>
          <div><dt className="text-slate-500">{pick('انضموا', 'Joined')}</dt><dd className="text-2xl font-black">{headcount.joined.length}</dd></div>
          <div><dt className="text-slate-500">{pick('غادروا', 'Left')}</dt><dd className="text-2xl font-black">{headcount.left.length}</dd></div>
        </dl>
        <PartsBar values={Object.values(headcount.classifications)} />
        <ul className="flex flex-wrap gap-x-4 gap-y-2">{Object.entries(headcount.classifications).map(([k, v], index) => <li className="inline-flex items-center gap-2" key={k}><ChartKey index={index} />{words(CLASSIFICATION_LABELS[k], isArabic, k)}: {v}</li>)}</ul>
        {headcount.teams.length > 0 && <p>{headcount.teams.map((t) => `${t.name}: ${t.members}`).join(' · ')}</p>}
        {[...headcount.joined.map((j) => ({ id: j.employeeProfileId, name: j.fullName, text: pick(`انضم ${j.startsOn}`, `Joined ${j.startsOn}`) })), ...headcount.left.map((l) => ({ id: l.employeeProfileId, name: l.fullName, text: pick(`غادر ${l.endsOn}`, `Left ${l.endsOn}`) }))]
          .map((p) => <p key={`${p.id}-${p.text}`}><EmployeeFileLink employeeProfileId={p.id} name={p.name} note={p.text} /></p>)}
      </section>}

      {!loading && report === 'attendance' && attendance && <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <table className="w-full text-sm">
          <thead><tr className="text-start text-slate-500"><th className="p-2 text-start">{pick('الموظف', 'Employee')}</th><th className="p-2">{pick('حاضر', 'Present')}</th><th className="p-2">{pick('غائب', 'Absent')}</th><th className="p-2">{pick('إجازة', 'Leave')}</th><th className="p-2">{pick('تأخير', 'Late')}</th><th className="p-2">{pick('ساعات العمل', 'Worked')}</th><th className="p-2">{pick('تصحيحات', 'Corrections')}</th></tr></thead>
          <tbody>
            {attendance.rows.length === 0 && <tr><td className="p-3 text-slate-500" colSpan={7}>{pick('لا أحد يعمل في هذا الفرع هذا الشهر.', 'Nobody worked at this branch this month.')}</td></tr>}
            {attendance.rows.map((r) => <tr className="border-t border-slate-100" key={r.employee.employeeProfileId}>
              <td className="p-2"><EmployeeFileLink employeeProfileId={r.employee.employeeProfileId} name={r.employee.fullName} /></td>
              <td className="p-2 text-center">{r.summary.present}</td><td className="p-2 text-center">{r.summary.absent}</td><td className="p-2 text-center">{r.summary.onLeave}</td>
              <td className="p-2 text-center">{r.summary.lateDays}</td><td className="p-2 text-center">{durationText(r.summary.workedMinutes, isArabic)}</td><td className="p-2 text-center">{r.corrections}</td>
            </tr>)}
          </tbody>
        </table>
      </section>}

      {!loading && report === 'leaves' && leaves && <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <table className="w-full text-sm">
          <thead><tr className="text-slate-500"><th className="p-2 text-start">{pick('الموظف', 'Employee')}</th>{leaves.types.map((t) => <th className="p-2" key={t.id}>{t.name}</th>)}</tr></thead>
          <tbody>
            {leaves.rows.map((r) => <tr className="border-t border-slate-100" key={r.employee.employeeProfileId}>
              <td className="p-2"><EmployeeFileLink employeeProfileId={r.employee.employeeProfileId} name={r.employee.fullName} /></td>
              {leaves.types.map((t) => {
                const b = r.balances.find((x) => x.leaveTypeId === t.id);
                return <td className="p-2 text-center" key={t.id}>{b?.used ?? 0}{b?.remaining !== null && b?.remaining !== undefined && <> / {b.remaining}<LevelBar kind="left" max={b.used + b.remaining} value={b.remaining} /></>}</td>;
              })}
            </tr>)}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate-500">{pick('المستخدم / المتبقي من الأيام.', 'Days used / days left.')}</p>
      </section>}

      {!loading && report === 'payrollCost' && cost && costBars.length > 1 && <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <BarSeries bars={costBars} isArabic={isArabic} locale={isArabic ? 'ar-EG' : 'en-GB'} name={pick('صافي الرواتب كل شهر', 'Net payroll each month')} summary={pick(`صافي الرواتب كل شهر من ${year}`, `Net payroll each month of ${year}`)} valueText={(value) => moneyText(String(value), cost.currency)} />
      </section>}
      {!loading && report === 'payrollCost' && cost && <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <table className="w-full text-sm">
          <thead><tr className="text-slate-500"><th className="p-2 text-start">{pick('الشهر', 'Month')}</th><th className="p-2">{pick('الحالة', 'Status')}</th><th className="p-2">{pick('القسائم', 'Payslips')}</th><th className="p-2">{pick('الصافي', 'Net')}</th></tr></thead>
          <tbody>
            {cost.months.length === 0 && <tr><td className="p-3 text-slate-500" colSpan={4}>{pick('لا أشهر معتمدة في هذه السنة.', 'No approved months this year.')}</td></tr>}
            {cost.months.map((m) => <tr className="border-t border-slate-100" key={m.periodId}>
              <td className="p-2">{monthName(m.month, isArabic)}</td>
              <td className="p-2 text-center">{isArabic ? PAYROLL_STATUS_LABELS[m.status as PayrollStatus]?.ar ?? m.status : PAYROLL_STATUS_LABELS[m.status as PayrollStatus]?.en ?? m.status}</td>
              <td className="p-2 text-center">{m.paid}/{m.slips}</td>
              <td className="p-2 text-center font-semibold" dir="ltr">{moneyText(m.net, cost.currency)}</td>
            </tr>)}
          </tbody>
          <tfoot><tr className="border-t-2 border-slate-200 font-black"><td className="p-2">{pick('الإجمالي', 'Total')}</td><td /><td /><td className="p-2 text-center" dir="ltr">{moneyText(cost.totals.net, cost.currency)}</td></tr></tfoot>
        </table>
      </section>}
    </div>
  );
}
