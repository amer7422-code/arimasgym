import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { LoaderCircle, Pencil, QrCode, RefreshCw } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { formatTime } from '../../shared/formatters';
import { AttendanceCorrectionForm } from './AttendanceCorrections';
import { addDaysIso, durationText, errorText, isoDay, query, STATUS_LABELS, weekdayName, weekdayOfIso, type MyAttendance, type StaffCode } from './hrShared';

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
      setError(errorText(e, pick('تعذر تحميل سجلك.', 'Could not load your record.')));
    } finally {
      setLoading(false);
    }
  }, [isArabic]);

  useEffect(() => { void loadCode(); void loadMine(); }, [loadCode, loadMine]);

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
        <h1 className="mt-2 text-2xl font-black text-slate-950">{pick('حضوري', 'My attendance')}</h1>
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

      {mine && <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <h2 className="border-b border-slate-100 p-4 font-extrabold">{pick('آخر أسبوعين', 'The last two weeks')}</h2>
        {mine.rows.length === 0 && <p className="p-6 text-center text-sm text-slate-500">{pick('لا ورديات ولا بصمات في هذه الفترة.', 'No shifts or punches in this period.')}</p>}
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
                    <td className="p-3"><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${label.tone}`}>{isArabic ? label.ar : label.en}</span>{r.lateMinutes > 0 && <span className="block text-xs text-amber-700">{pick(`تأخير ${durationText(r.lateMinutes, true)}`, `Late ${durationText(r.lateMinutes, false)}`)}</span>}</td>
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
