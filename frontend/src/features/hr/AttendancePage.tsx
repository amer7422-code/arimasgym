import { EmptyState } from '../../shared/ui/Primitives';
import { PageIcon } from '../../shared/ui/PageIcon';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Clock3, Download, LogIn, LogOut, Pencil } from '../../shared/ui/solidGlyphs';
import { clearLoadError } from '../../shared/liveSync/loadError';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { EmployeeFileLink } from './EmployeeFileLink';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { formatTime } from '../../shared/formatters';
import { AttendanceCorrectionForm, PendingCorrections } from './AttendanceCorrections';
import { attendanceCsv, downloadText } from './attendanceCsv';
import PermitMarks from '../shiftRequests/PermitMarks';
import { durationText, errorText, isoDay, newIdempotencyKey, query, SOURCE_LABELS, STATUS_LABELS, weekdayName, weekdayOfIso, type AttendanceCorrection, type AttendanceDaily, type AttendanceDay, type DayStatus, type StaffScanResult } from './hrShared';

// HR-SHIFTS-03: staff attendance of one branch, day by day, matched to the planned shifts. Late and early leave count
// only on strict shifts and only past the branch's grace minutes (Settings: shifts). Clock-ins come from the staff
// code at reception or from a manager at the moment; anything in the past goes through a correction.

type Props = { isArabic: boolean };
type ExceptionFilter = 'all' | 'late' | 'early' | 'overtime' | 'missing';

const MISSING: DayStatus[] = ['ABSENT', 'NO_CHECKOUT', 'NO_CHECKIN'];

export default function AttendancePage({ isArabic }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const auth = useAuth();
  const branchId = auth.branchId;
  const canRecord = auth.hasPermission('hr.attendance.record');
  const canCorrect = auth.hasPermission('hr.attendance.correct');
  const today = isoDay(new Date());
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [employeeId, setEmployeeId] = useState('');
  const [status, setStatus] = useState<DayStatus | 'all'>('all');
  const [exception, setException] = useState<ExceptionFilter>('all');
  const [data, setData] = useState<AttendanceDaily | null>(null);
  const [pending, setPending] = useState<AttendanceCorrection[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [correcting, setCorrecting] = useState<string | null>(null);
  const [manualEmployee, setManualEmployee] = useState('');
  const loadError = useRef<string | null>(null);

  // A quiet reload (LIVE-SYNC-01) keeps the day on screen, shows no spinner and leaves a change's message alone.
  const load = useCallback(async (quiet = false) => {
    if (!branchId) return;
    if (!quiet) { setLoading(true); setError(null); }
    try {
      const [daily, corrections] = await Promise.all([
        apiRequest<AttendanceDaily>(`/hr/attendance${query({ branchId, from, to })}`),
        apiRequest<AttendanceCorrection[]>(`/hr/attendance/corrections${query({ branchId, status: 'PENDING' })}`),
      ]);
      setData(daily);
      setPending(corrections);
      if (quiet) clearLoadError(setError, loadError);
    } catch (e) {
      if (quiet) throw e;
      setError(loadError.current = errorText(e, pick('تعذر تحميل الحضور.', 'Could not load attendance.')));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [branchId, from, to]);

  useEffect(() => { void load(); }, [load]);
  // Refreshes itself, but not while a correction is being written or a change is being saved.
  useAutoRefresh(() => load(true), { enabled: !loading && !busy && correcting === null });

  async function changed(message: string) {
    setNotice(message);
    setCorrecting(null);
    await load();
  }

  async function record(employeeProfileId: string, type: 'IN' | 'OUT') {
    if (!branchId) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const result = await apiRequest<StaffScanResult>('/hr/attendance/events', { method: 'POST', body: { branchId, employeeProfileId, type }, headers: { 'Idempotency-Key': newIdempotencyKey() } });
      await changed(result.duplicate
        ? pick(`سُجّل ${result.type === 'IN' ? 'حضور' : 'انصراف'} ${result.fullName} قبل لحظات، فلم يُكرر.`, `${result.fullName}'s ${result.type === 'IN' ? 'clock-in' : 'clock-out'} was recorded moments ago, so it was not repeated.`)
        : pick(`سُجّل ${result.type === 'IN' ? 'حضور' : 'انصراف'} ${result.fullName} الآن.`, `${result.fullName} ${result.type === 'IN' ? 'clocked in' : 'clocked out'} now.`));
    } catch (e) {
      setError(errorText(e, pick('تعذر تسجيل الحضور.', 'Could not record attendance.')));
    } finally {
      setBusy(false);
    }
  }

  const rows = useMemo(() => (data?.rows ?? []).filter((r) => {
    if (employeeId && r.employee.employeeProfileId !== employeeId) return false;
    if (status !== 'all' && r.status !== status) return false;
    if (exception === 'late') return r.lateMinutes > 0;
    if (exception === 'early') return r.earlyLeaveMinutes > 0;
    if (exception === 'overtime') return r.overtimeMinutes > 0;
    if (exception === 'missing') return MISSING.includes(r.status);
    return true;
  }), [data, employeeId, status, exception]);

  const stats = data?.stats;
  const tz = data?.timeZone;
  const time = (iso: string | null) => (iso && tz ? formatTime(iso, locale, tz) : '—');
  const isSelf = (r: AttendanceDay) => r.employee.userId !== null && r.employee.userId === auth.user?.id;
  const rowKey = (r: AttendanceDay) => `${r.employee.employeeProfileId}|${r.workDate}|${r.shift?.id ?? 'none'}`;
  const cards = stats ? [
    { label: pick('السجلات', 'Records'), value: stats.rows, tone: 'text-slate-900' },
    { label: pick('حاضر', 'Present'), value: stats.present, tone: 'text-emerald-700' },
    { label: pick('غائب', 'Absent'), value: stats.absent, tone: 'text-rose-700' },
    { label: pick('متأخر', 'Late'), value: stats.late, tone: 'text-amber-700' },
    { label: pick('خروج مبكر', 'Early leave'), value: stats.earlyLeave, tone: 'text-orange-700' },
    { label: pick('عمل إضافي', 'Overtime'), value: stats.overtime, tone: 'text-indigo-700' },
    { label: pick('في الدوام الآن', 'On shift now'), value: stats.open, tone: 'text-sky-700' },
    { label: pick('أيام إجازة', 'Leave days'), value: stats.onLeave, tone: 'text-violet-700' },
    { label: pick('تصحيحات معلقة', 'Pending corrections'), value: stats.pendingCorrections, tone: 'text-slate-700' },
  ] : [];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{pick('الورديات والحضور', 'SHIFTS & ATTENDANCE')}</p>
          <h1 className="mt-2 text-2xl font-black text-slate-950"><PageIcon name="staffAttendance" />{pick('سجلات حضور الموظفين', 'Staff attendance')}</h1>
          {data && <p className="mt-2 text-sm text-slate-500">{pick(`مهلة التأخير ${data.lateGraceMinutes} د، ومهلة الخروج المبكر ${data.earlyLeaveGraceMinutes} د، على الورديات الصارمة فقط.`, `Late grace ${data.lateGraceMinutes} min and early-leave grace ${data.earlyLeaveGraceMinutes} min, on strict shifts only.`)}</p>}
        </div>
        <div className="flex gap-2">
          <button className="secondary-button" disabled={!data || rows.length === 0} onClick={() => data && downloadText(`attendance-${from}-${to}.csv`, attendanceCsv(rows, data.timeZone, isArabic))} type="button"><Download className="h-4 w-4" />CSV</button>
        </div>
      </header>

      {stats && <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-9">
        {cards.map((c) => <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" key={c.label}><p className="text-xs text-slate-500">{c.label}</p><p className={`mt-1 text-xl font-black ${c.tone}`}>{c.value}</p></div>)}
      </section>}

      <PendingCorrections canDecide={canCorrect} corrections={pending} currentUserId={auth.user?.id ?? null} isArabic={isArabic} onChanged={changed} timeZone={tz ?? 'UTC'} />

      <section className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <label className="space-y-1 text-sm"><span>{pick('من', 'From')}</span><input className="form-control" max={to} onChange={(e) => setFrom(e.target.value)} type="date" value={from} /></label>
        <label className="space-y-1 text-sm"><span>{pick('إلى', 'To')}</span><input className="form-control" min={from} onChange={(e) => setTo(e.target.value)} type="date" value={to} /></label>
        <label className="min-w-44 space-y-1 text-sm"><span>{pick('الموظف', 'Employee')}</span>
          <select className="form-control" onChange={(e) => setEmployeeId(e.target.value)} value={employeeId}>
            <option value="">{pick('الكل', 'All')}</option>
            {(data?.employees ?? []).map((e) => <option key={e.employeeProfileId} value={e.employeeProfileId}>{e.fullName}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm"><span>{pick('الحالة', 'Status')}</span>
          <select className="form-control" onChange={(e) => setStatus(e.target.value as DayStatus | 'all')} value={status}>
            <option value="all">{pick('الكل', 'All')}</option>
            {(Object.keys(STATUS_LABELS) as DayStatus[]).map((s) => <option key={s} value={s}>{isArabic ? STATUS_LABELS[s].ar : STATUS_LABELS[s].en}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm"><span>{pick('الاستثناءات', 'Exceptions')}</span>
          <select className="form-control" onChange={(e) => setException(e.target.value as ExceptionFilter)} value={exception}>
            <option value="all">{pick('الكل', 'All')}</option>
            <option value="late">{pick('تأخير', 'Late')}</option>
            <option value="early">{pick('خروج مبكر', 'Early leave')}</option>
            <option value="overtime">{pick('عمل إضافي', 'Overtime')}</option>
            <option value="missing">{pick('غياب أو بصمة ناقصة', 'Absent or a missing punch')}</option>
          </select>
        </label>
      </section>

      {canRecord && data && <section className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <label className="min-w-56 flex-1 space-y-1 text-sm"><span>{pick('تسجيل حضور الآن (لموظف نسي رمزه)', 'Record now (for someone without their code)')}</span>
          <select className="form-control" onChange={(e) => setManualEmployee(e.target.value)} value={manualEmployee}>
            <option value="">{pick('اختر موظفاً…', 'Choose a person…')}</option>
            {data.employees.filter((e) => e.userId !== auth.user?.id).map((e) => <option key={e.employeeProfileId} value={e.employeeProfileId}>{e.fullName}</option>)}
          </select>
        </label>
        <button className="primary-button" disabled={busy || !manualEmployee} onClick={() => void record(manualEmployee, 'IN')} type="button"><LogIn className="h-4 w-4" />{pick('حضور', 'Clock in')}</button>
        <button className="secondary-button" disabled={busy || !manualEmployee} onClick={() => void record(manualEmployee, 'OUT')} type="button"><LogOut className="h-4 w-4" />{pick('انصراف', 'Clock out')}</button>
      </section>}

      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}
      {loading && <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ التحميل…', 'Loading…')}</p>}
      {!loading && data && rows.length === 0 && <EmptyState icon={<Clock3 className="h-6 w-6" />}>{pick('لا توجد سجلات في هذه الفترة.', 'No records in this period.')}</EmptyState>}

      {data && rows.length > 0 && <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-[64rem] w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              {[pick('الموظف', 'Employee'), pick('التاريخ', 'Date'), pick('الوردية', 'Shift'), pick('الحضور', 'In'), pick('الانصراف', 'Out'), pick('الاستراحة', 'Break'), pick('الحالة', 'Status'), pick('تأخير', 'Late'), pick('خروج مبكر', 'Early'), pick('إضافي', 'Overtime'), pick('ساعات العمل', 'Worked'), ''].map((h, i) => <th className="p-3 text-start" key={i}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const key = rowKey(r);
              const label = STATUS_LABELS[r.status];
              const sources = [...new Set(r.events.map((e) => e.source))];
              return (
                <Fragment key={key}>
                  <tr className="border-t border-slate-100">
                    <td className="p-3 font-semibold"><EmployeeFileLink employeeProfileId={r.employee.employeeProfileId} name={r.employee.fullName} note={`#${r.employee.employeeNo}`} /></td>
                    <td className="p-3"><span dir="ltr">{r.workDate}</span><span className="block text-xs text-slate-500">{weekdayName(weekdayOfIso(r.workDate), isArabic)}</span></td>
                    <td className="p-3">{r.shift ? <><span className="font-semibold">{r.shift.name}</span><span className="block whitespace-nowrap text-xs text-slate-500"><bdi>{time(r.shift.startsAt)}</bdi> – <bdi>{time(r.shift.endsAt)}</bdi></span></> : <span className="text-xs text-slate-400">{pick('بلا وردية', 'No shift')}</span>}</td>
                    <td className="p-3"><span dir="ltr">{time(r.firstIn)}</span>{r.firstIn && r.shift?.kind === 'STRICT' && <StatusBadge className="ms-1" tone={r.lateMinutes > 0 ? 'warning' : 'success'}>{r.lateMinutes > 0 ? pick('متأخر', 'Late') : pick('في الموعد', 'On time')}</StatusBadge>}</td>
                    <td className="p-3" dir="ltr">{time(r.lastOut)}</td>
                    <td className="p-3 text-xs">{r.shift && r.shift.breakMinutes > 0 ? durationText(r.shift.breakMinutes, isArabic) : '—'}</td>
                    <td className="p-3"><StatusBadge status={r.status} tone={label.tone}>{isArabic ? label.ar : label.en}</StatusBadge>{r.leave && <span className="block text-xs text-violet-700">{r.leave.typeName}{r.leave.paid ? '' : pick(' · بدون أجر', ' · unpaid')}</span>}<PermitMarks isArabic={isArabic} permits={r.permits} timeZone={tz} />{sources.length > 0 && <span className="block text-xs text-slate-400">{sources.map((s) => (isArabic ? SOURCE_LABELS[s].ar : SOURCE_LABELS[s].en)).join('، ')}</span>}</td>
                    <td className="p-3 text-xs">{r.lateMinutes ? durationText(r.lateMinutes, isArabic) : '—'}</td>
                    <td className="p-3 text-xs">{r.earlyLeaveMinutes ? durationText(r.earlyLeaveMinutes, isArabic) : '—'}</td>
                    <td className="p-3 text-xs">{r.overtimeMinutes ? durationText(r.overtimeMinutes, isArabic) : '—'}</td>
                    <td className="p-3 text-xs font-bold">{r.workedMinutes ? durationText(r.workedMinutes, isArabic) : '—'}</td>
                    <td className="p-3">{(canRecord || canCorrect) && <button aria-label={pick(`تصحيح سجل ${r.employee.fullName}`, `Correct ${r.employee.fullName}'s record`)} className="secondary-button" disabled={busy || isSelf(r)} onClick={() => setCorrecting(correcting === key ? null : key)} title={isSelf(r) ? pick('اطلب تصحيح سجلك من صفحة «حضوري».', 'Ask for your own correction from "My attendance".') : undefined} type="button"><Pencil className="h-4 w-4" /></button>}</td>
                  </tr>
                  {correcting === key && branchId && tz && <tr><td className="p-3" colSpan={12}>
                    <AttendanceCorrectionForm branchId={branchId} employeeName={r.employee.fullName} employeeProfileId={r.employee.employeeProfileId} events={r.events} isArabic={isArabic} onCancel={() => setCorrecting(null)} onDone={(m) => void changed(m)} timeZone={tz} workDate={r.workDate} />
                  </td></tr>}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>}
    </div>
  );
}
