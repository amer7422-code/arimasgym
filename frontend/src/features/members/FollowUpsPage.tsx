import { useCallback, useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { FollowUpRow, type FollowUp } from './MemberCarePanels';

// MEM-ADD-002: the branch's follow-up list: overdue, due today, upcoming and closed, with "mine only".
type View = 'overdue' | 'today' | 'upcoming' | 'closed';
type Page = { items: FollowUp[]; page: number; pageSize: number; total: number };

export default function FollowUpsPage({ isArabic }: { isArabic: boolean }) {
  const auth = useAuth();
  const branchId = auth.branchId ?? '';
  const [view, setView] = useState<View>('today');
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = {
    eyebrow: isArabic ? 'إدارة النادي' : 'CLUB MANAGEMENT',
    title: isArabic ? 'متابعات الأعضاء' : 'Member follow-ups',
    description: isArabic ? 'مواعيد التواصل مع الأعضاء في هذا الفرع. أنجز المتابعة أو ألغها واكتب النتيجة.' : 'Planned contacts with members at this branch. Mark them done or cancelled and note the outcome.',
    views: { overdue: isArabic ? 'متأخرة' : 'Overdue', today: isArabic ? 'اليوم والمتأخرة' : 'Due today', upcoming: isArabic ? 'القادمة' : 'Upcoming', closed: isArabic ? 'المغلقة' : 'Closed' },
    mine: isArabic ? 'متابعاتي فقط' : 'Mine only',
    empty: isArabic ? 'لا توجد متابعات هنا.' : 'Nothing here.',
    chooseBranch: isArabic ? 'اختر الفرع أولاً.' : 'Choose a branch first.',
    failed: isArabic ? 'تعذر تحميل المتابعات.' : 'Could not load follow-ups.',
    total: (n: number) => (isArabic ? `${n} متابعة` : `${n} follow-ups`),
  };

  const load = useCallback(async () => {
    if (!branchId) return;
    setPage(null);
    try {
      setPage(await apiRequest<Page>(`/member-follow-ups?branchId=${encodeURIComponent(branchId)}&view=${view}${mine ? '&mine=true' : ''}`));
      setError(null);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.failed);
    }
  }, [branchId, view, mine, t.failed]);

  useEffect(() => { void load(); }, [load]);

  if (!branchId) return <div className="rounded-3xl bg-amber-50 p-5 text-sm text-amber-800" role="alert">{t.chooseBranch}</div>;

  return (
    <div className="space-y-6" dir={isArabic ? 'rtl' : 'ltr'}>
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{t.eyebrow}</p>
        <h1 className="mt-2 text-2xl font-black text-slate-950">{t.title}</h1>
        <p className="mt-2 text-sm leading-7 text-slate-500">{t.description}</p>
      </header>
      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2" role="tablist">
            {(Object.keys(t.views) as View[]).map((key) => (
              <button aria-selected={view === key} className={`rounded-xl px-3 py-2 text-sm font-bold ${view === key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`} key={key} onClick={() => setView(key)} role="tab" type="button">{t.views[key]}</button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold"><input checked={mine} onChange={(e) => setMine(e.target.checked)} type="checkbox" />{t.mine}</label>
        </div>
        {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
        {!page && !error ? <LoaderCircle className="h-5 w-5 animate-spin text-slate-400" /> : page && (
          <>
            <p className="text-xs text-slate-500">{t.total(page.total)}</p>
            {page.items.length === 0 ? <p className="text-sm text-slate-500">{t.empty}</p> : (
              <div className="space-y-3">
                {page.items.map((item) => (
                  <div key={item.id}>
                    <a className="mb-1 block text-sm font-black text-teal-800 hover:underline" href={`#/members/${encodeURIComponent(item.memberId)}`}>#{item.memberNo} · {item.memberName}</a>
                    <ul><FollowUpRow isArabic={isArabic} item={item} onChange={() => void load()} /></ul>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
