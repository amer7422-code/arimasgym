import { Monogram } from '../../shared/ui/Shapes';
import { PageIcon } from '../../shared/ui/PageIcon';
import { Users } from '../../shared/ui/solidGlyphs';
import { EmptyState } from '../../shared/ui/Primitives';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { errorText, STATUS_LABELS } from './hrShared';
import type { TrainerWorkspace } from './staffScreensShared';

// HR-SCREENS-06: the trainer's own members (subscriptions where they are the trainer) and their own day. The same
// data the trainer can already open elsewhere, gathered on one page; no phone numbers or payments. Trainers only,
// while the club shows it (Settings > staff screens).
type Props = { isArabic: boolean };

export default function TrainerWorkspacePage({ isArabic }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [data, setData] = useState<TrainerWorkspace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'soon'>('all');

  useEffect(() => {
    let active = true;
    apiRequest<TrainerWorkspace>('/hr/trainer/me')
      .then((loaded) => { if (active) setData(loaded); })
      .catch((err) => { if (active) setError(errorText(err, pick('تعذر فتح مساحة المدرب.', 'Could not open the trainer workspace.'))); });
    return () => { active = false; };
  }, []);

  if (error) return <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800" role="alert">{error}</p>;
  if (!data) return <p className="flex items-center gap-2 p-6 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ التحميل…', 'Loading…')}</p>;

  const soon = data.members.filter((m) => m.expiringSoon).length;
  const members = filter === 'soon' ? data.members.filter((m) => m.expiringSoon) : data.members;
  const todayRow = data.todayRows[0] ?? null;

  return (
    <div className="space-y-4" dir={isArabic ? 'rtl' : 'ltr'}>
      <header className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h1 className="text-xl font-black"><PageIcon name="trainerWorkspace" />{pick('مساحة المدرب', 'Trainer workspace')}</h1>
        <p className="text-sm text-slate-500">
          {data.onLeaveToday
            ? pick('أنت في إجازة اليوم.', 'You are on leave today.')
            : todayRow?.shift
              ? pick(`ورديتك اليوم: ${todayRow.shift.name}`, `Your shift today: ${todayRow.shift.name}`)
              : pick('لا وردية لك اليوم.', 'No shift for you today.')}
          {todayRow && !data.onLeaveToday && ` · ${isArabic ? STATUS_LABELS[todayRow.status].ar : STATUS_LABELS[todayRow.status].en}`}
        </p>
      </header>

      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><dt className="text-sm text-slate-500">{pick('أعضائي', 'My members')}</dt><dd className="text-2xl font-black">{data.members.length}</dd></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><dt className="text-sm text-slate-500">{pick('ينتهي اشتراكهم خلال 7 أيام', 'Ending within 7 days')}</dt><dd className="text-2xl font-black text-amber-700">{soon}</dd></div>
      </dl>

      <div aria-label={pick('عرض الأعضاء', 'Member view')} className="view-switch inline-flex gap-1 rounded-xl border border-slate-200 p-1" role="group">
        <button aria-pressed={filter === 'all'} className={`rounded-lg px-4 py-2 text-sm font-bold ${filter === 'all' ? 'bg-slate-900 text-white' : 'text-slate-600'}`} onClick={() => setFilter('all')} type="button">{pick('الكل', 'All')}</button>
        <button aria-pressed={filter === 'soon'} className={`rounded-lg px-4 py-2 text-sm font-bold ${filter === 'soon' ? 'bg-slate-900 text-white' : 'text-slate-600'}`} onClick={() => setFilter('soon')} type="button">{pick('ينتهي قريباً', 'Ending soon')}</button>
      </div>

      <ul className="space-y-2">
        {members.length === 0 && <li><EmptyState icon={<Users className="h-6 w-6" />}>{pick('لا أعضاء مسجلون باسمك الآن.', 'No members are assigned to you right now.')}</EmptyState></li>}
        {members.map((m) => <li className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm" key={m.subscriptionId}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="person-name"><Monogram id={m.memberId} name={m.memberName} /><a className="font-bold text-indigo-700 underline" href={`#/members/${encodeURIComponent(m.memberId)}`}>{m.memberName}</a></span>
            <StatusBadge status={m.expiringSoon ? 'UPCOMING' : null} tone={m.expiringSoon ? 'warning' : 'neutral'}><bdi dir="ltr">{m.endDate}</bdi></StatusBadge>
          </div>
          <p className="text-sm text-slate-500">
            #{m.memberNo} · {m.planName} · {m.branchName}
            {m.status === 'FROZEN' && pick(' · مجمّد', ' · frozen')}
            {m.remainingSessions !== null && pick(` · ${m.remainingSessions} جلسة متبقية`, ` · ${m.remainingSessions} sessions left`)}
            {m.preferredTime && ` · ${m.preferredTime}`}
          </p>
          {m.trainerNote && <p className="mt-1 text-sm">{m.trainerNote}</p>}
        </li>)}
      </ul>
    </div>
  );
}
