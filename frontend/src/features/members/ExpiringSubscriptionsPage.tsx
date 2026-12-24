import { Stepper } from '../../shared/ui/Stepper';
import { PageIcon } from '../../shared/ui/PageIcon';
import { DateTile } from '../../shared/ui/Shapes';
import { EmptyState } from '../../shared/ui/Primitives';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useCallback, useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Hourglass, Phone } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { formatDate } from '../../shared/formatters';

// MEM-ADD-003: subscriptions of this branch's members that end soon or ended lately, for calls and renewals.
type Row = {
  subscriptionId: string;
  member: { id: string; memberNo: number; fullName: string; phone: string | null };
  plan: { id: string; name: string };
  endDate: string;
  daysLeft: number;
  state: string;
  renewed: boolean;
};
type Page = { items: Row[]; page: number; pageSize: number; total: number; withinDays: number; expiredDays: number; truncated: boolean };

export default function ExpiringSubscriptionsPage({ isArabic }: { isArabic: boolean }) {
  const auth = useAuth();
  const branchId = auth.branchId ?? '';
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [withinDays, setWithinDays] = useState<number | null>(null);
  const [expiredDays, setExpiredDays] = useState(0);
  const [includeRenewed, setIncludeRenewed] = useState(false);
  const [pageNo, setPageNo] = useState(1);
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = {
    eyebrow: isArabic ? 'إدارة النادي' : 'CLUB MANAGEMENT',
    title: isArabic ? 'الاشتراكات المنتهية قريباً' : 'Expiring subscriptions',
    description: isArabic ? 'أعضاء هذا الفرع الذين ينتهي اشتراكهم قريباً أو انتهى مؤخراً، للتواصل معهم والتجديد.' : "Members of this branch whose subscription ends soon or ended lately, to call them and renew.",
    within: isArabic ? 'ينتهي خلال (يوم)' : 'Ends within (days)',
    expired: isArabic ? 'وانتهى منذ (يوم)' : 'Ended within the last (days)',
    renewed: isArabic ? 'أظهر من جدّد' : 'Show members who renewed',
    renewedBadge: isArabic ? 'جدّد' : 'Renewed',
    empty: isArabic ? 'لا توجد اشتراكات في هذه الفترة.' : 'No subscriptions in this window.',
    chooseBranch: isArabic ? 'اختر الفرع أولاً.' : 'Choose a branch first.',
    failed: isArabic ? 'تعذر تحميل القائمة.' : 'Could not load the list.',
    truncated: isArabic ? 'القائمة طويلة جداً، قلّل عدد الأيام لترى الكل.' : 'Too many to show; narrow the window to see them all.',
    total: (n: number) => (isArabic ? `${n} اشتراك` : `${n} subscriptions`),
    prev: isArabic ? 'السابق' : 'Previous',
    next: isArabic ? 'التالي' : 'Next',
    daysLeft: (d: number) => (d === 0 ? (isArabic ? 'ينتهي اليوم' : 'Ends today') : d > 0 ? (isArabic ? `باقٍ ${d} يوم` : `${d} days left`) : isArabic ? `انتهى منذ ${-d} يوم` : `Ended ${-d} days ago`),
  };

  const load = useCallback(async () => {
    if (!branchId) return;
    setPage(null);
    const params = new URLSearchParams({ branchId, expiredDays: String(expiredDays), includeRenewed: String(includeRenewed), page: String(pageNo), pageSize: '50' });
    if (withinDays !== null) params.set('withinDays', String(withinDays));
    try {
      const result = await apiRequest<Page>(`/subscriptions/expiring?${params.toString()}`);
      setPage(result);
      setError(null);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.failed);
    }
  }, [branchId, withinDays, expiredDays, includeRenewed, pageNo, t.failed]);

  useEffect(() => { void load(); }, [load]);

  if (!branchId) return <div className="rounded-3xl bg-amber-50 p-5 text-sm text-amber-800" role="alert">{t.chooseBranch}</div>;
  const clampDays = (value: string) => Math.max(0, Math.min(90, Number(value) || 0));
  const lastPage = page ? Math.max(1, Math.ceil(page.total / page.pageSize)) : 1;

  return (
    <div className="space-y-6" dir={isArabic ? 'rtl' : 'ltr'}>
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{t.eyebrow}</p>
        <h1 className="mt-2 text-2xl font-black text-slate-950"><PageIcon name="expiring" />{t.title}</h1>
        <p className="mt-2 text-sm leading-7 text-slate-500">{t.description}</p>
      </header>
      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1"><span className="block text-xs font-bold">{t.within}</span><Stepper><input className="form-control w-28" max={90} min={0} onChange={(e) => { setWithinDays(clampDays(e.target.value)); setPageNo(1); }} type="number" value={withinDays ?? page?.withinDays ?? ''} /></Stepper></label>
          <label className="space-y-1"><span className="block text-xs font-bold">{t.expired}</span><Stepper><input className="form-control w-28" max={90} min={0} onChange={(e) => { setExpiredDays(clampDays(e.target.value)); setPageNo(1); }} type="number" value={expiredDays} /></Stepper></label>
          <label className="flex items-center gap-2 pb-2 text-sm font-semibold"><input checked={includeRenewed} onChange={(e) => { setIncludeRenewed(e.target.checked); setPageNo(1); }} type="checkbox" />{t.renewed}</label>
        </div>
        {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
        {!page && !error ? <LoaderCircle className="h-5 w-5 animate-spin text-slate-400" /> : page && (
          <>
            <p className="text-xs text-slate-500">{t.total(page.total)}</p>
            {page.truncated && <p className="text-xs text-amber-700">{t.truncated}</p>}
            {page.items.length === 0 ? <EmptyState icon={<Hourglass className="h-6 w-6" />}>{t.empty}</EmptyState> : (
              <ul className="divide-y divide-slate-100">
                {page.items.map((row) => (
                  <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={row.subscriptionId}>
                    <div className="flex items-center gap-3"><DateTile date={row.endDate} locale={locale} tone={row.daysLeft < 0 ? 'danger' : row.daysLeft <= 2 ? 'warning' : 'neutral'} /><div>
                      <a className="text-sm font-black text-teal-800 hover:underline" href={`#/members/${encodeURIComponent(row.member.id)}`}>#{row.member.memberNo} · {row.member.fullName}</a>
                      <p className="text-xs text-slate-500">{row.plan.name} · {formatDate(row.endDate, locale, { dateStyle: 'medium' })}</p>
                    </div></div>
                    <div className="flex items-center gap-2">
                      {row.renewed && <StatusBadge tone="success">{t.renewedBadge}</StatusBadge>}
                      <StatusBadge status={row.daysLeft < 0 ? 'EXPIRED' : 'UPCOMING'} tone={row.daysLeft < 0 ? 'danger' : row.daysLeft <= 2 ? 'warning' : 'neutral'}>{t.daysLeft(row.daysLeft)}</StatusBadge>
                      {row.member.phone && <a aria-label={row.member.phone} className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50" dir="ltr" href={`tel:${row.member.phone}`}><Phone className="h-4 w-4" /></a>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {lastPage > 1 && (
              <div className="flex items-center gap-2">
                <button className="rounded-xl border border-slate-200 px-3 py-1 text-sm font-bold disabled:opacity-40" disabled={pageNo <= 1} onClick={() => setPageNo((n) => n - 1)} type="button">{t.prev}</button>
                <span className="text-xs text-slate-500">{pageNo} / {lastPage}</span>
                <button className="rounded-xl border border-slate-200 px-3 py-1 text-sm font-bold disabled:opacity-40" disabled={pageNo >= lastPage} onClick={() => setPageNo((n) => n + 1)} type="button">{t.next}</button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
