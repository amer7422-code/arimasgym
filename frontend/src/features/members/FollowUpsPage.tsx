import { Monogram } from '../../shared/ui/Shapes';
import { PageIcon } from '../../shared/ui/PageIcon';
import { PhoneCall } from '../../shared/ui/solidGlyphs';
import { EmptyState } from '../../shared/ui/Primitives';
import { useCallback, useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { FollowUpRow, type FollowUp } from './MemberCarePanels';
import { TabPanel, Tabs } from '../../shared/ui/Tabs';
import { CALLS_HASH } from '../followUp/followUpShared';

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
    description: isArabic ? 'مواعيد التواصل مع الأعضاء في هذا الفرع. سجّل التواصل ونتيجته، أو ألغِ المتابعة.' : 'Planned contacts with members at this branch. Record the contact and what came of it, or cancel it.',
    views: { overdue: isArabic ? 'متأخرة' : 'Overdue', today: isArabic ? 'اليوم' : 'Due today', upcoming: isArabic ? 'القادمة' : 'Upcoming', closed: isArabic ? 'المغلقة' : 'Closed' },
    calls: isArabic ? 'المكالمات والمتابعة' : 'Calls and follow-up',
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
        <h1 className="mt-2 text-2xl font-black text-slate-950"><PageIcon name="followUps" />{t.title}</h1>
        <p className="mt-2 text-sm leading-7 text-slate-500">{t.description}</p>
        <a className="secondary-button mt-3" href={CALLS_HASH}>{t.calls}</a>
      </header>
      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs idBase="follow-ups" items={(Object.keys(t.views) as View[]).map((key) => ({ id: key, label: t.views[key] }))} label={isArabic ? 'عروض المتابعات' : 'Follow-up views'} onChange={setView} value={view} variant="pill" />
          <label className="flex items-center gap-2 text-sm font-semibold"><input checked={mine} onChange={(e) => setMine(e.target.checked)} type="checkbox" />{t.mine}</label>
        </div>
        <TabPanel className="space-y-4" idBase="follow-ups" value={view}>
        {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
        {!page && !error ? <LoaderCircle className="h-5 w-5 animate-spin text-slate-400" /> : page && (
          <>
            <p className="text-xs text-slate-500">{t.total(page.total)}</p>
            {page.items.length === 0 ? <EmptyState icon={<PhoneCall className="h-6 w-6" />}>{t.empty}</EmptyState> : (
              <div className="space-y-3">
                {page.items.map((item) => (
                  <div key={item.id}>
                    <span className="person-name mb-2"><Monogram id={item.memberId} name={item.memberName} /><a className="text-sm font-black text-teal-800 hover:underline" href={`#/members/${encodeURIComponent(item.memberId)}`}>#{item.memberNo} · {item.memberName}</a></span>
                    <ul><FollowUpRow isArabic={isArabic} item={item} onChange={() => void load()} /></ul>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        </TabPanel>
      </section>
    </div>
  );
}
