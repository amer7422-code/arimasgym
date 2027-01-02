import { Monogram } from '../../shared/ui/Shapes';
import { PageIcon } from '../../shared/ui/PageIcon';
import { CheckCircle2, Users } from '../../shared/ui/solidGlyphs';
import { EmptyState } from '../../shared/ui/Primitives';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { formatDate } from '../../shared/formatters';
import { useAuth } from '../../auth/AuthProvider';
import { isShown, useScreenLayout } from '../../shared/screenLayout/screenLayouts';
import { goToFitness } from '../fitness/fitnessShared';
import { COMMISSIONS_HASH, COMMISSION_READERS } from '../commissions/commissionsShared';
import TrainerTargetGlance from '../trainerTargets/TrainerTargetGlance';
import ScheduleView from '../trainers/ScheduleView';
import { trainerFileHash } from '../trainers/trainerFile';
import { preferredTimeText } from '../members/EnrollmentExtras';
import { completeTrainerSession, trainerSessionError } from '../members/trainerSessions';
import { errorText, STATUS_LABELS } from './hrShared';
import type { TrainerWorkspace } from './staffScreensShared';

// HR-SCREENS-06: the trainer's own members (subscriptions where they are the trainer) and their own day. The same
// data the trainer can already open elsewhere, gathered on one page; no phone numbers or payments. Trainers only,
// while the club shows it (Settings > staff screens).
// TRN-SESS-01: a trainer records here that a member's session took place, which takes one trainer session.
type Props = { isArabic: boolean };

export default function TrainerWorkspacePage({ isArabic }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [data, setData] = useState<TrainerWorkspace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'soon'>('all');
  const auth = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // FIT-PLANS-01: a new workout plan for one of the trainer's members, as far as the club shows it.
  const fitness = useScreenLayout('fitness');
  const canWritePlan = (auth.hasPermission('fitness.plan.own') || auth.hasPermission('fitness.plan.manage')) && isShown(fitness, 'buttons', 'assign') && isShown(fitness, 'columns', 'workouts');
  // TRN-FILE-01: the trainer's own schedule, and their file with the month's report.
  const trainers = useScreenLayout('trainers');
  const showSchedule = Boolean(auth.branchId && auth.user) && isShown(trainers, 'columns', 'workspace');
  const showFile = Boolean(auth.user) && (['profile', 'schedule', 'report'] as const).some((key) => isShown(trainers, 'columns', key));
  const canRecord = Boolean(auth.branchId) && (auth.hasPermission('service.booking.own') || auth.hasPermission('service.booking.complete'));

  async function recordSession(member: TrainerWorkspace['members'][number]) {
    if (!auth.branchId || !member.trainerSessions) return;
    setBusy(member.subscriptionId);
    setStepError(null);
    setNotice(null);
    try {
      const result = await completeTrainerSession({ subscriptionId: member.subscriptionId, branchId: auth.branchId, memberName: member.memberName, remaining: member.trainerSessions, isArabic });
      if (!result) return;
      setData((current) => current && { ...current, members: current.members.map((m) => (m.subscriptionId === result.subscriptionId ? { ...m, trainerSessions: result.remaining } : m)) });
      setNotice(pick(`سُجّلت جلسة ${member.memberName}. المتبقي ${result.remaining}.`, `${member.memberName}'s session is recorded. ${result.remaining} left.`));
    } catch (err) {
      setStepError(trainerSessionError(err, isArabic, pick('تعذر تسجيل الجلسة.', 'Could not record the session.')));
    } finally {
      setBusy(null);
    }
  }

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
        {showFile && auth.user && <a className="secondary-button mt-3" href={trainerFileHash(auth.user.id)}>{pick('ملفي وتقريري', 'My file and report')}</a>}
        {/* COMM-01: what the sessions and the sales earned. */}
        {COMMISSION_READERS.some((code) => auth.hasPermission(code)) && <a className="secondary-button ms-2 mt-3" href={COMMISSIONS_HASH}>{pick('عمولتي', 'My commission')}</a>}
      </header>

      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><dt className="text-sm text-slate-500">{pick('أعضائي', 'My members')}</dt><dd className="text-2xl font-black">{data.members.length}</dd></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><dt className="text-sm text-slate-500">{pick('ينتهي اشتراكهم خلال 7 أيام', 'Ending within 7 days')}</dt><dd className={`text-2xl font-black ${soon > 0 ? 'text-amber-700' : ''}`}>{soon}</dd></div>
      </dl>

      {/* TRN-TARGETS-01: nothing until a target is written. */}
      <TrainerTargetGlance isArabic={isArabic} />

      {showSchedule && auth.branchId && auth.user && (
        <section aria-label={pick('جدولي', 'My schedule')} className="space-y-3">
          <h2 className="text-lg font-black">{pick('جدولي', 'My schedule')}</h2>
          <ScheduleView branchId={auth.branchId} isArabic={isArabic} layout={trainers} trainerId={auth.user.id} />
        </section>
      )}

      <div aria-label={pick('عرض الأعضاء', 'Member view')} className="view-switch inline-flex gap-1 rounded-xl border border-slate-200 p-1" role="group">
        <button aria-pressed={filter === 'all'} className={`rounded-lg px-4 py-2 text-sm font-bold ${filter === 'all' ? 'bg-slate-900 text-white' : 'text-slate-600'}`} onClick={() => setFilter('all')} type="button">{pick('الكل', 'All')}</button>
        <button aria-pressed={filter === 'soon'} className={`rounded-lg px-4 py-2 text-sm font-bold ${filter === 'soon' ? 'bg-slate-900 text-white' : 'text-slate-600'}`} onClick={() => setFilter('soon')} type="button">{pick('ينتهي قريباً', 'Ending soon')}</button>
      </div>

      {stepError && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{stepError}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}

      <ul className="space-y-2">
        {members.length === 0 && <li><EmptyState icon={<Users className="h-6 w-6" />}>{pick('لا أعضاء مسجلون باسمك الآن.', 'No members are assigned to you right now.')}</EmptyState></li>}
        {members.map((m) => <li className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm" key={m.subscriptionId}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="person-name"><Monogram id={m.memberId} name={m.memberName} /><a className="font-bold text-indigo-700 underline" href={`#/members/${encodeURIComponent(m.memberId)}`}>{m.memberName}</a></span>
            <StatusBadge status={m.expiringSoon ? 'UPCOMING' : null} tone={m.expiringSoon ? 'warning' : 'neutral'}>{pick('حتى', 'Until')} {formatDate(m.endDate, isArabic ? 'ar-EG' : 'en-GB')}</StatusBadge>
          </div>
          <p className="text-sm text-slate-500">
            #{m.memberNo} · {m.planName} · {m.branchName}
            {m.status === 'FROZEN' && pick(' · مجمّد', ' · frozen')}
            {m.remainingSessions !== null && pick(` · ${m.remainingSessions} جلسة متبقية`, ` · ${m.remainingSessions} sessions left`)}
            {m.trainerSessions !== null && pick(` · جلسات المدرب المتبقية ${m.trainerSessions}`, ` · ${m.trainerSessions} trainer sessions left`)}
            {m.preferredTime && ` · ${preferredTimeText(m.preferredTime, isArabic)}`}
          </p>
          {m.trainerNote && <p className="mt-1 text-sm">{m.trainerNote}</p>}
          <div className="flex flex-wrap gap-2 [&:not(:empty)]:mt-2">
          {canRecord && m.sessionsByCompletion && m.trainerSessions !== null && m.trainerSessions > 0 && m.status === 'ACTIVE' && (
            <button className="secondary-button" disabled={busy !== null} onClick={() => void recordSession(m)} type="button">
              {busy === m.subscriptionId ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 aria-hidden="true" className="h-4 w-4" />}{pick('اكتملت الجلسة', 'Session completed')}
            </button>
          )}
          {canWritePlan && (
            <button className="secondary-button" onClick={() => goToFitness({ kind: 'WORKOUT', member: { id: m.memberId, fullName: m.memberName } })} type="button">{pick('خطة تمارين', 'Workout plan')}</button>
          )}
          </div>
        </li>)}
      </ul>
    </div>
  );
}
