import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { apiRequest } from '../../api/client';
import { formatDate } from '../../shared/formatters';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { Button } from '../../shared/ui/Controls';
import { BackChevron, ForwardChevron } from '../../shared/ui/DirectionIcons';
import { InlineAlert } from '../../shared/ui/Primitives';
import { Monogram } from '../../shared/ui/Shapes';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { LEAD_TONES, leadStatusLabels, messageFor, monthDays, shiftMonth, type Lead } from './leadsShared';

type CalendarLead = Lead & { day: string };
type Month = { month: string; today: string; overdue: number; undated: number; truncated: boolean; items: CalendarLead[] };
type Props = {
  branchId: string;
  isArabic: boolean;
  version: number;
  refresh: boolean;
  /** The source follows the list's own column in Settings. */
  showSource: boolean;
  /** LEADS-02: a staff member, "none", or empty for everyone; and whether a day names who has the lead. */
  assignee: string;
  showAssignee: boolean;
  actions: (lead: Lead) => ReactNode;
  onShowDue: () => void;
};

/** LEADS-01: the follow-ups of a month by day. A day opens its people under the month, with the same buttons as the list. */
export default function LeadCalendar({ branchId, isArabic, version, refresh, showSource, assignee, showAssignee, actions, onShowDue }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const labels = leadStatusLabels(isArabic);
  const [month, setMonth] = useState(() => new Date().toLocaleDateString('en-CA').slice(0, 7));
  const [data, setData] = useState<Month | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const asked = useRef(0);

  const load = useCallback(async (quiet = false) => {
    const mine = quiet ? asked.current : ++asked.current;
    try {
      const answer = await apiRequest<Month>(`/leads/calendar?branchId=${encodeURIComponent(branchId)}&month=${month}${assignee ? `&assignedTo=${encodeURIComponent(assignee)}` : ''}`);
      if (mine !== asked.current) return;
      setData(answer);
      setError(null);
    } catch (reason) {
      if (quiet) throw reason;
      if (mine === asked.current) setError(messageFor(reason, isArabic ? 'تعذر تحميل التقويم.' : 'Could not load the calendar.'));
    }
  }, [branchId, month, assignee, isArabic]);

  useEffect(() => { void load(); }, [load, version]);
  useAutoRefresh(() => load(true), { enabled: refresh && data !== null });

  const shown = data?.month === month ? data : null;
  const { days, blanks } = monthDays(month);
  const open = day?.startsWith(month) ? day : shown?.today.startsWith(month) ? shown.today : null;
  const on = (date: string) => shown?.items.filter((lead) => lead.day === date) ?? [];
  const utc = (date: string) => `${date}T12:00:00.000Z`;
  const weekdays = Array.from({ length: 7 }, (_, index) => formatDate(new Date(Date.UTC(2026, 0, 5 + index, 12)), locale, { weekday: 'short', timeZone: 'UTC' }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-extrabold">{formatDate(utc(`${month}-01`), locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h3>
        <div className="flex gap-2">
          <button aria-label={p('الشهر السابق', 'Previous month')} className="icon-button" onClick={() => setMonth(shiftMonth(month, -1))} type="button"><BackChevron /></button>
          <button aria-label={p('الشهر التالي', 'Next month')} className="icon-button" onClick={() => setMonth(shiftMonth(month, 1))} type="button"><ForwardChevron /></button>
        </div>
      </div>
      {error && <InlineAlert action={<Button onClick={() => void load()} size="sm" variant="secondary">{p('إعادة المحاولة', 'Retry')}</Button>} message={error} />}
      {shown && (shown.overdue > 0 || shown.undated > 0) && (
        <p className="text-sm text-slate-600">
          {shown.overdue > 0 && <button className="font-bold text-rose-700 underline" onClick={onShowDue} type="button">{p(`متأخرة: ${shown.overdue}`, `Late: ${shown.overdue}`)}</button>}
          {shown.overdue > 0 && shown.undated > 0 && ' · '}
          {shown.undated > 0 && p(`بلا موعد: ${shown.undated}`, `No date: ${shown.undated}`)}
        </p>
      )}
      <div aria-busy={!shown && !error} className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {weekdays.map((name, index) => <div className="py-1 text-center text-xs font-medium text-slate-500" key={index}>{name}</div>)}
        {Array.from({ length: blanks }, (_, index) => <div key={`blank-${index}`} />)}
        {days.map((date) => {
          const people = on(date);
          const late = shown !== null && date < shown.today && people.length > 0;
          return (
            <button
              aria-label={`${formatDate(utc(date), locale, { day: 'numeric', month: 'long', timeZone: 'UTC' })}: ${people.length} ${p('متابعة', 'follow-ups')}`}
              aria-pressed={open === date}
              className={`min-h-14 rounded-xl border p-1.5 text-start align-top sm:min-h-20 ${open === date ? 'border-slate-900' : 'border-slate-200'} ${late ? 'bg-rose-50' : people.length > 0 ? 'bg-sky-50' : 'bg-white'}`}
              key={date}
              onClick={() => setDay(date)}
              type="button"
            >
              <span className={`text-xs tabular-nums ${date === shown?.today ? 'font-black underline' : 'font-medium'}`}>{Number(date.slice(-2))}</span>
              {people.length > 0 && <span className="block text-center text-sm font-black tabular-nums sm:hidden">{people.length}</span>}
              {people.slice(0, 2).map((lead) => <span className="hidden truncate text-xs text-slate-700 sm:block" key={lead.id}>{lead.fullName}</span>)}
              {people.length > 2 && <span className="hidden text-xs font-bold text-slate-500 sm:block">+{people.length - 2}</span>}
            </button>
          );
        })}
      </div>
      {shown?.truncated && <p className="text-xs text-amber-700" role="status">{p('المتابعات كثيرة، ولا تظهر كلها في هذا الشهر.', 'There are many follow-ups, and not all of them show this month.')}</p>}
      {shown && open && (
        <section aria-label={p('متابعات اليوم المختار', 'Follow-ups of the day chosen')} className="space-y-2">
          <h4 className="text-sm font-extrabold">{formatDate(utc(open), locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}</h4>
          {on(open).length === 0 && <p className="text-sm text-slate-500">{p('لا متابعات في هذا اليوم.', 'No follow-ups on this day.')}</p>}
          <ul className="space-y-2">
            {on(open).map((lead) => (
              <li className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm" key={lead.id}>
                <div>
                  <p className="person-name font-bold text-slate-900"><Monogram name={lead.fullName} />{lead.fullName}</p>
                  <p className="mt-1 text-xs text-slate-500"><bdi dir="ltr">{lead.phone}</bdi>{showSource && lead.source ? ` · ${lead.source}` : ''}{showAssignee && lead.assignedTo ? ` · ${p('يتابعه', 'Looked after by')} ${lead.assignedTo.name}` : ''}</p>
                </div>
                <StatusBadge status={lead.status} tone={LEAD_TONES[lead.status]}>{labels[lead.status]}</StatusBadge>
                <div className="w-full">{actions(lead)}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
