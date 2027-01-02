import { useEffect, useMemo, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { AlertCircle, CalendarDays } from '../../shared/ui/solidGlyphs';
import { BackChevron, ForwardChevron } from '../../shared/ui/DirectionIcons';
import { ApiError, apiRequest } from '../../api/client';
import { formatDate } from '../../shared/formatters';

type CalendarDay = {
  date: string;
  allowedEntries: number;
  deniedAttempts: number;
  hasAttendance: boolean;
  status: 'ATTENDED' | 'DENIED_ONLY' | 'NO_ACTIVITY';
};
type CalendarResponse = {
  memberId: string;
  branch: { id: string; name: string; timezone: string };
  period: { from: string; to: string };
  summary: { attendedDays: number; allowedEntries: number; deniedAttempts: number };
  days: CalendarDay[];
};
type Props = { memberId: string; branchId: string; branchTimezone: string; isArabic: boolean };

function addDays(value: string, amount: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}
function monthBounds(month: string): { from: string; to: string } {
  const parts = month.split('-');
  const year = Number(parts[0] ?? '1970');
  const monthNumber = Number(parts[1] ?? '1');
  return { from: `${month}-01`, to: new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10) };
}
function dateInZone(timeZone: string): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function mondayOf(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  const day = (date.getUTCDay() + 6) % 7;
  return addDays(value, -day);
}

export default function MemberAttendanceCalendar({ memberId, branchId, branchTimezone, isArabic }: Props) {
  const today = dateInZone(branchTimezone);
  const [view, setView] = useState<'MONTH' | 'WEEK'>('MONTH');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [weekStart, setWeekStart] = useState(mondayOf(today));
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const period = useMemo(() => view === 'MONTH' ? monthBounds(month) : { from: weekStart, to: addDays(weekStart, 6) }, [view, month, weekStart]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ branchId, from: period.from, to: period.to });
    apiRequest<CalendarResponse>(`/members/${memberId}/attendance-calendar?${params.toString()}`)
      .then((response) => { if (active) setData(response); })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof ApiError || reason instanceof Error ? reason.message : (isArabic ? 'تعذر تحميل تقويم الحضور.' : 'Could not load attendance calendar.'));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [memberId, branchId, period.from, period.to, isArabic]);

  const days = data?.days ?? [];
  const periodLabel = view === 'MONTH'
    ? formatDate(`${period.from}T12:00:00.000Z`, isArabic ? 'ar-EG' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    : `${period.from} — ${period.to}`;
  const leadingBlanks = view === 'MONTH' ? (new Date(`${period.from}T00:00:00.000Z`).getUTCDay() + 6) % 7 : 0;
  const weekdayLabels = Array.from({ length: 7 }, (_, index) => {
    const monday = addDays('2026-01-05', index);
    return new Intl.DateTimeFormat(isArabic ? 'ar-EG' : 'en-GB', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${monday}T12:00:00.000Z`));
  });
  const labels = {
    title: isArabic ? 'تقويم حضور العضو' : 'Member attendance calendar',
    month: isArabic ? 'شهري' : 'Month',
    week: isArabic ? 'أسبوعي' : 'Week',
    attended: isArabic ? 'أيام الحضور' : 'Attended days',
    visits: isArabic ? 'الزيارات الناجحة' : 'Successful visits',
    denied: isArabic ? 'محاولات مرفوضة' : 'Denied attempts',
    loading: isArabic ? 'جارٍ تحميل التقويم…' : 'Loading calendar…',
    noData: isArabic ? 'لا توجد حركات في هذه الفترة.' : 'No activity in this period.',
    previous: isArabic ? 'السابق' : 'Previous',
    next: isArabic ? 'التالي' : 'Next',
    attendedDay: isArabic ? 'حضور' : 'Attended',
    deniedOnly: isArabic ? 'رفض فقط' : 'Denied only',
    noActivity: isArabic ? 'لا نشاط' : 'No activity',
  };
  const shiftPeriod = (direction: number) => {
    if (view === 'MONTH') {
      const parts = month.split('-');
      const year = Number(parts[0] ?? '1970');
      const monthNumber = Number(parts[1] ?? '1');
      const next = new Date(Date.UTC(year, monthNumber - 1 + direction, 1));
      setMonth(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`);
    } else setWeekStart(addDays(weekStart, direction * 7));
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-label={labels.title}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2"><CalendarDays className="h-5 w-5 text-slate-500" /><h3 className="font-semibold text-slate-900">{labels.title}</h3></div>
        <div className="flex items-center gap-2">
          <div aria-label={isArabic ? 'طريقة العرض' : 'View'} className="view-switch inline-flex rounded-xl border border-slate-200 p-1" role="group">
            <button type="button" aria-pressed={view === 'MONTH'} onClick={() => setView('MONTH')} className={`rounded-lg px-3 py-1.5 text-sm ${view === 'MONTH' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>{labels.month}</button>
            <button type="button" aria-pressed={view === 'WEEK'} onClick={() => setView('WEEK')} className={`rounded-lg px-3 py-1.5 text-sm ${view === 'WEEK' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>{labels.week}</button>
          </div>
          <button type="button" onClick={() => shiftPeriod(-1)} className="rounded-lg border border-slate-200 p-2" aria-label={labels.previous}><BackChevron /></button>
          <button type="button" onClick={() => shiftPeriod(1)} className="rounded-lg border border-slate-200 p-2" aria-label={labels.next}><ForwardChevron /></button>
        </div>
      </div>
      {error && <p role="alert" className="mt-3 flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700"><AlertCircle className="h-4 w-4" />{error}</p>}
      {loading ? (
        <p className="mt-5 flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{labels.loading}</p>
      ) : data ? (
        <>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{labels.attended}</p><p className="mt-1 text-xl font-semibold tabular-nums">{data.summary.attendedDays}</p></div>
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{labels.visits}</p><p className="mt-1 text-xl font-semibold tabular-nums">{data.summary.allowedEntries}</p></div>
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{labels.denied}</p><p className="mt-1 text-xl font-semibold tabular-nums">{data.summary.deniedAttempts}</p></div>
          </div>
          <p className="mb-2 mt-4 text-sm font-semibold text-slate-700">{periodLabel}</p>
          <div className="grid grid-cols-7 gap-1.5">
            {weekdayLabels.map((label, index) => <div key={index} className="py-1 text-center text-xs font-medium text-slate-500">{label}</div>)}
            {Array.from({ length: leadingBlanks }, (_, index) => <div key={`blank-${index}`} />)}
            {days.map((day) => (
              <div key={day.date} title={`${day.date}: ${day.allowedEntries} / ${day.deniedAttempts}`} className={`min-h-16 rounded-xl border p-2 text-center ${day.status === 'ATTENDED' ? 'border-emerald-200 bg-emerald-50' : day.status === 'DENIED_ONLY' ? 'border-amber-200 bg-amber-50' : 'border-slate-100 bg-slate-50'}`}>
                <p className="text-sm font-medium text-slate-800">{Number(day.date.slice(-2))}</p>
                <p className="mt-1 text-[10px] text-slate-600">{day.status === 'ATTENDED' ? labels.attendedDay : day.status === 'DENIED_ONLY' ? labels.deniedOnly : labels.noActivity}</p>
                {day.allowedEntries > 0 && <p className="text-[10px] font-semibold tabular-nums text-emerald-700">{day.allowedEntries}</p>}
              </div>
            ))}
          </div>
        </>
      ) : <p className="mt-4 text-sm text-slate-500">{labels.noData}</p>}
    </section>
  );
}
