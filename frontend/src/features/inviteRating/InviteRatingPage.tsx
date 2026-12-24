import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, apiRequest } from '../../api/client';
import { Button, TextAreaField } from '../../shared/ui/Controls';
import PageIcon from '../../shared/ui/PageIcon';
import { EmptyState, LoadingState } from '../../shared/ui/Primitives';
import { CheckCircle2, SolidStar } from '../../shared/ui/solidGlyphs';

// SUB-INVITES-02: the page an invited guest opens from the WhatsApp rating link (#/rate/<token>), without signing in.
// One rating per visit, 1 to 5 stars and an optional note. The server checks the link and answers with the guest's
// first name, the club and the branch only.

const TOKEN = /^#\/rate\/([A-Za-z0-9_-]{20,48})$/;

export function ratingTokenFromHash(hash: string): string | null {
  return TOKEN.exec(hash)?.[1] ?? null;
}

type PageData = { gymName: string; branchName: string; guestFirstName: string; rated: boolean };
export type RatingProblem = 'invalid' | 'ended' | 'failed';

/** What the page tells the guest when opening the link fails: 410 means the 30 days have passed, 404 a wrong link. */
export function ratingProblem(err: unknown): RatingProblem {
  if (err instanceof ApiError && err.status === 410) return 'ended';
  if (err instanceof ApiError && err.status === 404) return 'invalid';
  return 'failed';
}
type Problem = RatingProblem;

export default function InviteRatingPage({ token, isArabic = true }: { token: string; isArabic?: boolean }) {
  const t = words(isArabic);
  const [data, setData] = useState<PageData | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const path = `/invite-ratings/${encodeURIComponent(token)}`;

  useEffect(() => {
    let active = true;
    apiRequest<PageData>(path)
      .then((page) => { if (active) setData(page); })
      .catch((err: unknown) => {
        if (!active) return;
        setProblem(ratingProblem(err));
      });
    return () => { active = false; };
  }, [path]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (score < 1) { setError(t.pickStars); return; }
    setSending(true);
    setError(null);
    try {
      await apiRequest(path, { method: 'POST', body: { score, ...(comment.trim() ? { comment: comment.trim() } : {}) } });
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setDone(true);
      else setError(err instanceof ApiError ? err.message : t.failed);
    } finally {
      setSending(false);
    }
  }

  let body;
  if (problem) {
    body = <EmptyState description={problem === 'ended' ? t.endedText : problem === 'invalid' ? t.invalidText : t.failed} title={problem === 'ended' ? t.ended : t.invalid} />;
  } else if (!data) {
    body = <LoadingState label={t.loading} rows={2} />;
  } else if (done || data.rated) {
    body = <EmptyState description={t.thanksText(data.gymName)} icon={<CheckCircle2 className="h-6 w-6 text-emerald-600" />} title={t.thanks} />;
  } else {
    body = (
      <form className="space-y-5" onSubmit={submit}>
        <header className="space-y-1 text-center">
          <p className="text-xs font-semibold text-text-secondary">{data.gymName} · {data.branchName}</p>
          <h1 className="text-xl font-bold text-text-primary"><PageIcon name="ratings" />{t.hello(data.guestFirstName)}</h1>
          <p className="text-sm text-text-secondary">{t.ask}</p>
        </header>
        <div aria-label={t.stars} className="flex justify-center gap-1" dir="ltr" role="radiogroup">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              aria-checked={score === n}
              aria-label={t.starLabel(n)}
              className="grid size-12 place-items-center rounded-ui-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              key={n}
              onClick={() => { setScore(n); setError(null); }}
              role="radio"
              type="button"
            >
              <SolidStar className={`h-8 w-8 ${n <= score ? 'text-amber-500' : 'text-slate-300'}`} />
            </button>
          ))}
        </div>
        <TextAreaField label={t.comment} maxLength={500} name="comment" onChange={(e) => setComment(e.target.value)} rows={3} value={comment} />
        {error && <p className="rounded-ui-control bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>}
        <Button className="w-full" loading={sending} type="submit">{t.send}</Button>
      </form>
    );
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-surface-muted p-4" dir={isArabic ? 'rtl' : 'ltr'}>
      <section className="w-full max-w-sm rounded-ui-card border border-border-default bg-surface p-6 shadow-sm">{body}</section>
    </main>
  );
}

function words(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    loading: p('جارٍ فتح صفحة التقييم', 'Opening the rating page'),
    hello: (name: string) => (ar ? `أهلاً ${name}` : `Hello ${name}`),
    ask: p('كيف كانت زيارتك؟ اختر من نجمة إلى خمس.', 'How was your visit? Pick one to five stars.'),
    stars: p('التقييم', 'Rating'),
    starLabel: (n: number) => (ar ? `${n} من 5` : `${n} of 5`),
    comment: p('ملاحظة (اختيارية)', 'A note (optional)'),
    send: p('إرسال التقييم', 'Send the rating'),
    pickStars: p('اختر عدد النجوم أولاً.', 'Pick the stars first.'),
    thanks: p('شكراً لتقييمك', 'Thank you for your rating'),
    thanksText: (gym: string) => (ar ? `وصل رأيك إلى ${gym}.` : `Your view reached ${gym}.`),
    invalid: p('الرابط غير صالح', 'This link is not valid'),
    invalidText: p('تأكد أنك فتحت الرابط كما وصلك في الرسالة.', 'Check that you opened the link as it came in the message.'),
    ended: p('انتهت مدة الرابط', 'This link has ended'),
    endedText: p('يعمل رابط التقييم 30 يوماً بعد الزيارة.', 'The rating link works for 30 days after the visit.'),
    failed: p('تعذر الاتصال الآن. حاول مرة أخرى بعد قليل.', 'Could not connect just now. Try again in a little while.'),
  };
}
