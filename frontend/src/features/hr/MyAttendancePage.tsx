import { DateTile, LevelBar } from '../../shared/ui/Shapes';
import { PageIcon } from '../../shared/ui/PageIcon';
import { EmptyState } from '../../shared/ui/Primitives';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { LoaderCircle, RefreshCw, RotateCcw } from 'lucide-react';
import { Clock3, CalendarPlus, QrCode, Pencil } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { formatTime } from '../../shared/formatters';
import { AttendanceCorrectionForm } from './AttendanceCorrections';
import { LeaveRequestForm } from './LeaveRequestForm';
import { MyPayslips } from './MyPayslips';
import MyAdvances from '../advances/MyAdvances';
import MyPayExtras from '../payExtras/MyPayExtras';
import MyRecordsSection from '../people/MyRecordsSection';
import MyReviews from '../reviews/MyReviews';
import PointsCard from '../staffPoints/PointsCard';
import MyRequestsCard from '../shiftRequests/MyRequestsCard';
import PermitMarks from '../shiftRequests/PermitMarks';
import { addDaysIso, durationText, errorText, isoDay, LEAVE_STATUS_LABELS, query, STATUS_LABELS, weekdayName, weekdayOfIso, type LeaveRequest, type MyAttendance, type MyLeaves, type StaffCode } from './hrShared';

// HR-SHIFTS-03: the signed-in staff member's own attendance. The code changes every minute and is scanned at the
// club's reception (or the kiosk), so it only works for someone standing there. There is no clock-in from the phone.
// A missing or wrong punch is a correction request, decided by a manager other than the person.

type Props = { isArabic: boolean };

export default function MyAttendancePage({ isArabic }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [code, setCode] = useState<StaffCode | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [mine, setMine] = useState<MyAttendance | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [correcting, setCorrecting] = useState<string | null>(null);
  const [leaves, setLeaves] = useState<MyLeaves | null>(null);
  const [asking, setAsking] = useState(false);
  const timer = useRef<number | null>(null);

  const loadCode = useCallback(async () => {
    setCodeError(null);
    try {
      setCode(await apiRequest<StaffCode>('/hr/attendance/me/code'));
    } catch (e) {
      setCode(null);
      if (e instanceof ApiError && e.status === 404) setCodeError(pick('لا يوجد ملف موظف مرتبط بحسابك. اطلب من المدير إكمال ملفك.', 'No staff file is linked to your account. Ask a manager to complete it.'));
      else if (e instanceof ApiError && e.status === 403) setCodeError(pick('حساب الكشك لا يملك رمز حضور.', 'A kiosk account has no attendance code.'));
      else setCodeError(errorText(e, pick('تعذر تحميل الرمز.', 'Could not load the code.')));
    }
  }, [isArabic]);

  const loadMine = useCallback(async () => {
    setLoading(true); setError(null);
    const today = isoDay(new Date());
    try {
      setMine(await apiRequest<MyAttendance>(`/hr/attendance/me${query({ from: addDaysIso(today, -13), to: today })}`));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setError(pick('يظهر سجل حضورك هنا بعد إكمال ملفك.', 'Your attendance shows here once your file is complete.'));
      else setError(errorText(e, pick('تعذر تحميل سجلك.', 'Could not load your record.')));
    } finally {
      setLoading(false);
    }
  }, [isArabic]);

  // HR-LEAVES-04: the reader's own leave for this year.
  const loadLeaves = useCallback(async () => {
    try {
      setLeaves(await apiRequest<MyLeaves>(`/hr/leaves/me${query({ year: isoDay(new Date()).slice(0, 4) })}`));
    } catch {
      setLeaves(null);
    }
  }, []);

  useEffect(() => { void loadCode(); void loadMine(); void loadLeaves(); }, [loadCode, loadMine, loadLeaves]);

  async function withdraw(request: LeaveRequest) {
    if (!(await askConfirm({ title: pick(`سحب طلب ${request.typeName} (${request.days} يوم)؟`, `Withdraw the ${request.typeName} request (${request.days} days)?`), tone: 'danger', confirmLabel: pick('سحب الطلب', 'Withdraw') }))) return;
    setError(null);
    try {
      await apiRequest(`/hr/leaves/${request.id}/cancel`, { method: 'POST' });
      setNotice(pick('سُحب الطلب.', 'The request was withdrawn.'));
      await loadLeaves();
    } catch (e) {
      setError(errorText(e, pick('تعذر سحب الطلب.', 'Could not withdraw the request.')));
    }
  }

  // Counts down to the code's expiry and fetches a new one a few seconds before it runs out.
  useEffect(() => {
    if (!code) return;
    let renewing = false;
    const tick = () => {
      const left = Math.max(0, Math.round((Date.parse(code.expiresAt) - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left <= 5 && !renewing) { renewing = true; void loadCode(); }
    };
    tick();
    timer.current = window.setInterval(tick, 1000);
    return () => { if (timer.current !== null) window.clearInterval(timer.current); };
  }, [code, loadCode]);

  async function corrected(message: string) {
    setNotice(message);
    setCorrecting(null);
    await loadMine();
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{pick('الورديات والحضور', 'SHIFTS & ATTENDANCE')}</p>
        <h1 className="mt-2 text-2xl font-black text-slate-950"><PageIcon name="myAttendance" />{pick('حضوري', 'My attendance')}</h1>
        <p className="mt-2 text-sm text-slate-500">{pick('اعرض هذا الرمز على ماسح الاستقبال عند الحضور والانصراف. يتغير الرمز كل دقيقة.', 'Show this code to the reception scanner when you arrive and leave. It changes every minute.')}</p>
      </header>

      <section className="flex flex-col items-center gap-3 rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        {codeError && <>
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="alert">{codeError}</p>
          <button className="secondary-button" onClick={() => void loadCode()} type="button"><RefreshCw className="h-4 w-4" />{pick('حاول مجدداً', 'Try again')}</button>
        </>}
        {!code && !codeError && <LoaderCircle className="h-6 w-6 animate-spin text-slate-400" />}
        {code && <>
          <img alt={pick('رمز الحضور', 'Attendance code')} className="h-64 w-64 rounded-2xl bg-white p-2 ring-1 ring-slate-200" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(code.qrSvg)}`} />
          <p className="font-bold">{code.fullName}</p>
          <p className="flex items-center gap-2 text-sm text-slate-500"><QrCode className="h-4 w-4" />{pick(`يتجدد خلال ${secondsLeft} ثانية`, `Renews in ${secondsLeft} s`)}</p>
          <button className="secondary-button" onClick={() => void loadCode()} type="button"><RefreshCw className="h-4 w-4" />{pick('رمز جديد', 'New code')}</button>
        </>}
      </section>

      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}
      {loading && <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ التحميل…', 'Loading…')}</p>}

      {leaves && <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-extrabold">{pick(`إجازاتي ${leaves.year}`, `My leave ${leaves.year}`)}</h2>
          {leaves.branches.length > 0 && leaves.types.length > 0 && <button className="primary-button" onClick={() => setAsking((v) => !v)} type="button"><CalendarPlus className="h-4 w-4" />{pick('طلب إجازة', 'Ask for leave')}</button>}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {leaves.types.map((t) => {
            const b = leaves.balances.find((x) => x.leaveTypeId === t.id);
            return (
              <div className="rounded-xl border p-3" key={t.id} style={{ borderColor: t.color }}>
                <p className="text-xs text-slate-500">{t.name}{t.paid ? '' : pick(' · بدون أجر', ' · unpaid')}</p>
                <p className="mt-1 text-lg font-black">{b && b.remaining !== null ? pick(`متبقي ${b.remaining} من ${b.allowance}`, `${b.remaining} of ${b.allowance} left`) : pick(`${b?.used ?? 0} يوم`, `${b?.used ?? 0} days`)}</p>
                {b && b.allowance !== null && b.remaining !== null && <LevelBar kind="left" max={b.allowance} value={b.remaining} />}
                {b && b.pending > 0 && <p className="text-xs text-amber-700">{pick(`${b.pending} يوم بانتظار القرار`, `${b.pending} days waiting`)}</p>}
              </div>
            );
          })}
        </div>
        {asking && <LeaveRequestForm balances={leaves.balances} branches={leaves.branches} isArabic={isArabic} onCancel={() => setAsking(false)} onDone={(m) => { setAsking(false); setNotice(m); void loadLeaves(); }} types={leaves.types} />}
        {leaves.requests.length > 0 && <ul className="divide-y divide-slate-100 text-sm">
          {leaves.requests.map((r) => {
            const label = LEAVE_STATUS_LABELS[r.status];
            return (
              <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={r.id}>
                <span className="person-name"><DateTile date={r.startsOn} locale={locale} /><span><span className="font-semibold">{r.typeName}</span> <span dir="ltr">{r.startsOn === r.endsOn ? r.startsOn : `${r.startsOn} → ${r.endsOn}`}</span> · {pick(`${r.days} يوم`, `${r.days} days`)}
                  {r.decisionNote && <span className="block text-xs text-slate-500">{r.decisionNote}</span>}</span></span>
                <span className="flex items-center gap-2">
                  <StatusBadge status={r.status} tone={label.tone}>{isArabic ? label.ar : label.en}</StatusBadge>
                  {r.status === 'PENDING' && <button aria-label={pick('سحب الطلب', 'Withdraw the request')} className="secondary-button" onClick={() => void withdraw(r)} type="button"><RotateCcw className="h-4 w-4" /></button>}
                </span>
              </li>
            );
          })}
        </ul>}
      </section>}

      <MyRequestsCard isArabic={isArabic} />

      <MyRecordsSection isArabic={isArabic} />

      <MyReviews compact isArabic={isArabic} />

      <PointsCard isArabic={isArabic} />

      <MyAdvances compact isArabic={isArabic} />

      <MyPayExtras compact isArabic={isArabic} />

      <MyPayslips isArabic={isArabic} />

      {mine && <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <h2 className="border-b border-slate-100 p-4 font-extrabold">{pick('آخر أسبوعين', 'The last two weeks')}</h2>
        {mine.rows.length === 0 && <EmptyState icon={<Clock3 className="h-6 w-6" />}>{pick('لا ورديات ولا بصمات في هذه الفترة.', 'No shifts or punches in this period.')}</EmptyState>}
        {mine.rows.length > 0 && <table className="min-w-[44rem] w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500"><tr>{[pick('التاريخ', 'Date'), pick('الوردية', 'Shift'), pick('الحضور', 'In'), pick('الانصراف', 'Out'), pick('الحالة', 'Status'), pick('ساعات العمل', 'Worked'), ''].map((h, i) => <th className="p-3 text-start" key={i}>{h}</th>)}</tr></thead>
          <tbody>
            {[...mine.rows].reverse().map((r) => {
              const key = `${r.workDate}|${r.shift?.id ?? 'none'}|${r.branchId}`;
              const label = STATUS_LABELS[r.status];
              const t = (iso: string | null) => (iso ? formatTime(iso, locale) : '—');
              return (
                <Fragment key={key}>
                  <tr className="border-t border-slate-100">
                    <td className="p-3"><span dir="ltr">{r.workDate}</span><span className="block text-xs text-slate-500">{weekdayName(weekdayOfIso(r.workDate), isArabic)}</span></td>
                    <td className="p-3">{r.shift ? <>{r.shift.name}<span className="block text-xs text-slate-500" dir="ltr">{t(r.shift.startsAt)}–{t(r.shift.endsAt)}</span></> : '—'}</td>
                    <td className="p-3" dir="ltr">{t(r.firstIn)}</td>
                    <td className="p-3" dir="ltr">{t(r.lastOut)}</td>
                    <td className="p-3"><StatusBadge status={r.status} tone={label.tone}>{isArabic ? label.ar : label.en}</StatusBadge>{r.lateMinutes > 0 && <span className="block text-xs text-amber-700">{pick(`تأخير ${durationText(r.lateMinutes, true)}`, `Late ${durationText(r.lateMinutes, false)}`)}</span>}<PermitMarks isArabic={isArabic} permits={r.permits} /></td>
                    <td className="p-3 text-xs font-bold">{r.workedMinutes ? durationText(r.workedMinutes, isArabic) : '—'}</td>
                    <td className="p-3"><button aria-label={pick(`طلب تصحيح ${r.workDate}`, `Ask to correct ${r.workDate}`)} className="secondary-button" onClick={() => setCorrecting(correcting === key ? null : key)} type="button"><Pencil className="h-4 w-4" /></button></td>
                  </tr>
                  {correcting === key && <tr><td className="p-3" colSpan={7}>
                    <AttendanceCorrectionForm branchId={r.branchId} employeeName={mine.fullName} employeeProfileId={mine.employeeProfileId} events={r.events} isArabic={isArabic} onCancel={() => setCorrecting(null)} onDone={(m) => void corrected(m)} timeZone={Intl.DateTimeFormat().resolvedOptions().timeZone} workDate={r.workDate} />
                  </td></tr>}
                </Fragment>
              );
            })}
          </tbody>
        </table>}
      </section>}
    </div>
  );
}
