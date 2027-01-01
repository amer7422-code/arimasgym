import { useCallback, useEffect, useState } from 'react';
import { LoaderCircle, RotateCcw } from 'lucide-react';
import { CheckCircle2, Dumbbell } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { askText } from '../../shared/ui/ConfirmDialog';
import MemberPlannedSessions from '../trainers/MemberPlannedSessions';
import {
  completeTrainerSession,
  TRAINER_SESSION_WORDS,
  trainerSessionError,
  type MemberTrainerSessions,
  type TrainerSessionEntry,
  type TrainerSessionResult,
} from './trainerSessions';

// TRN-SESS-01: the member file's trainer sessions: what each live subscription has left, who the trainer is, and the
// last sessions taken. "Session completed" shows to the desk and to the member's own trainer when the package takes
// sessions on completion and Settings shows the button. A manager may take a wrong one back once, with a reason.
// Nothing shows for a member whose subscriptions carry no trainer sessions.

type Props = {
  isArabic: boolean;
  memberId: string;
  memberName: string;
  branchId: string | null;
  showComplete: boolean;
  onChanged?: () => void;
};

export default function TrainerSessionsPanel({
  isArabic,
  memberId,
  memberName,
  branchId,
  showComplete,
  onChanged,
}: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [data, setData] = useState<MemberTrainerSessions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // TRN-FILE-01: recording or taking back a session here changes the planned ones too.
  const [turn, setTurn] = useState(0);

  const load = useCallback(async () => {
    if (!branchId) return;
    try {
      setData(
        await apiRequest<MemberTrainerSessions>(
          `/members/${encodeURIComponent(memberId)}/trainer-sessions?branchId=${encodeURIComponent(branchId)}`,
        ),
      );
      setError(null);
    } catch (reason) {
      setError(
        trainerSessionError(
          reason,
          isArabic,
          isArabic
            ? 'تعذر تحميل جلسات المدرب.'
            : 'Could not load the trainer sessions.',
        ),
      );
    }
  }, [memberId, branchId, isArabic]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(
    key: string,
    step: () => Promise<TrainerSessionResult | null>,
    done: (result: TrainerSessionResult) => string,
    failed: string,
  ) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const result = await step();
      if (!result) return;
      await load();
      setTurn((now) => now + 1);
      setNotice(done(result));
      onChanged?.();
    } catch (reason) {
      // Someone else may have changed the balance, so show it as it stands now beside the refusal.
      await load();
      setError(trainerSessionError(reason, isArabic, failed));
    } finally {
      setBusy(null);
    }
  }

  function complete(subscriptionId: string, remaining: number) {
    if (!branchId) return;
    void run(
      subscriptionId,
      () =>
        completeTrainerSession({
          subscriptionId,
          branchId,
          memberName,
          remaining,
          isArabic,
        }),
      (result) =>
        pick(
          `سُجّلت الجلسة. المتبقي ${result.remaining}.`,
          `Session recorded. ${result.remaining} left.`,
        ),
      pick('تعذر تسجيل الجلسة.', 'Could not record the session.'),
    );
  }

  function takeBack(entry: TrainerSessionEntry) {
    void run(
      entry.id,
      async () => {
        const reason = (
          await askText({
            title: pick(
              'إلغاء الجلسة وإرجاعها إلى الرصيد؟',
              'Take this session back?',
            ),
            message: pick(
              'تعود جلسة واحدة إلى رصيد العضو، ويبقى السجل ظاهراً مع السبب.',
              'One session returns to the member, and the record stays with the reason.',
            ),
            label: pick(
              'السبب (3 أحرف على الأقل)',
              'Reason (at least 3 letters)',
            ),
            required: true,
            maxLength: 300,
            confirmLabel: pick('إلغاء الجلسة', 'Take back'),
            cancelLabel: pick('رجوع', 'Back'),
          })
        )?.trim();
        if (!reason) return null;
        if (reason.length < 3)
          throw new Error(
            pick(
              'اكتب سبباً من 3 أحرف على الأقل.',
              'Write a reason of at least 3 letters.',
            ),
          );
        return apiRequest<TrainerSessionResult>(
          `/trainer-sessions/${encodeURIComponent(entry.id)}/reverse`,
          { method: 'POST', body: { reason } },
        );
      },
      (result) =>
        pick(
          `عادت الجلسة إلى الرصيد. المتبقي ${result.remaining}.`,
          `The session is back. ${result.remaining} left.`,
        ),
      pick('تعذر إلغاء الجلسة.', 'Could not take the session back.'),
    );
  }

  if (!data || (data.subscriptions.length === 0 && data.entries.length === 0)) {
    return error ? (
      <p
        className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800"
        role="alert"
      >
        {error}
      </p>
    ) : null;
  }

  const withTrainer = data.subscriptions.find(
    (sub) => sub.state === 'ACTIVE' && sub.remaining > 0 && sub.trainerId,
  );
  const plannable = withTrainer?.trainerId
    ? {
        subscriptionId: withTrainer.subscriptionId,
        trainerId: withTrainer.trainerId,
        trainerName: withTrainer.trainerName ?? '',
      }
    : null;
  const words = (code: string) =>
    TRAINER_SESSION_WORDS[code]
      ? pick(TRAINER_SESSION_WORDS[code].ar, TRAINER_SESSION_WORDS[code].en)
      : code;
  const time = (iso: string) =>
    new Date(iso).toLocaleString(isArabic ? 'ar' : 'en', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  const entryText = (entry: TrainerSessionEntry) =>
    [
      entry.planName,
      time(entry.at),
      entry.source === 'CHECK_IN'
        ? pick('خُصمت مع الحضور', 'Deducted at check-in')
        : null,
      entry.trainerName
        ? pick(`المدرب ${entry.trainerName}`, `Trainer ${entry.trainerName}`)
        : null,
      entry.recordedByName && entry.recordedByName !== entry.trainerName
        ? pick(
            `سجّلها ${entry.recordedByName}`,
            `Recorded by ${entry.recordedByName}`,
          )
        : null,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <section
      aria-label={pick('جلسات المدرب', 'Trainer sessions')}
      className="space-y-3 rounded-2xl border border-slate-200 p-4"
    >
      <h3 className="flex items-center gap-2 font-extrabold">
        <Dumbbell aria-hidden="true" className="h-4 w-4 text-slate-500" />
        {pick('جلسات المدرب', 'Trainer sessions')}
      </h3>
      {error && (
        <p
          className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800"
          role="alert"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"
          role="status"
        >
          {notice}
        </p>
      )}
      <ul className="grid gap-2">
        {data.subscriptions.map((sub) => (
          <li
            className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3"
            key={sub.subscriptionId}
          >
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{sub.planName}</span>
              <span className="block text-sm text-slate-500">
                {sub.trainerName
                  ? pick(
                      `المدرب ${sub.trainerName}`,
                      `Trainer ${sub.trainerName}`,
                    )
                  : pick('بلا مدرب محدد', 'No trainer assigned')}
              </span>
            </span>
            <span className="text-sm font-bold tabular-nums">
              {pick(`المتبقي ${sub.remaining}`, `${sub.remaining} left`)}
            </span>
            {sub.completedToday > 0 && (
              <span className="text-xs text-slate-500">
                {pick(
                  `اليوم: ${sub.completedToday}`,
                  `Today: ${sub.completedToday}`,
                )}
              </span>
            )}
            {sub.blockedReason && (
              <span className="basis-full text-xs text-amber-700">
                {words(sub.blockedReason)}
              </span>
            )}
            {showComplete &&
              sub.canComplete &&
              sub.mode === 'ON_TRAINING_COMPLETION' && (
                <button
                  className="secondary-button"
                  disabled={busy !== null || sub.blockedReason !== null}
                  onClick={() => complete(sub.subscriptionId, sub.remaining)}
                  type="button"
                >
                  {busy === sub.subscriptionId ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                  )}
                  {pick('اكتملت الجلسة', 'Session completed')}
                </button>
              )}
          </li>
        ))}
      </ul>
      {branchId && (
        <MemberPlannedSessions
          branchId={branchId}
          isArabic={isArabic}
          memberId={memberId}
          memberName={memberName}
          onChanged={() => {
            void load();
            onChanged?.();
          }}
          plannable={plannable}
          turn={turn}
        />
      )}
      {data.entries.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-bold text-slate-600">
            {pick('آخر الجلسات', 'Recent sessions')}
          </summary>
          <ul className="mt-2 grid gap-2">
            {data.entries.map((entry) => (
              <li
                className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 p-2"
                key={entry.id}
              >
                <span
                  className={`flex-1 ${entry.reversedAt ? 'text-slate-400 line-through' : ''}`}
                >
                  {entryText(entry)}
                </span>
                {entry.reversedAt && (
                  <span className="text-xs text-slate-500">
                    {pick('أُلغيت', 'Taken back')}
                    {entry.reversalReason ? `: ${entry.reversalReason}` : ''}
                  </span>
                )}
                {!entry.reversedAt &&
                  data.canReverse &&
                  entry.source === 'TRAINING_COMPLETED' && (
                    <button
                      className="secondary-button"
                      disabled={busy !== null}
                      onClick={() => takeBack(entry)}
                      type="button"
                    >
                      <RotateCcw className="h-4 w-4" />
                      {pick('إلغاء', 'Take back')}
                    </button>
                  )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
