import { useEffect, useState } from 'react';
import { CalendarCheck } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { formatAmount } from '../../shared/formatters';
import { fetchServiceSettings, query, STATUS_LABELS, type Booking } from './servicesShared';

// SRV-02: the member file's bookings (upcoming first, then the latest past ones). Read only; bookings are made and
// handled on the bookings page. Hidden while services are off or the member has no bookings.
export default function MemberBookingsPanel({ isArabic, memberId, branchId }: { isArabic: boolean; memberId: string; branchId: string | null }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [bookings, setBookings] = useState<Booking[] | null>(null);

  useEffect(() => {
    if (!branchId) return;
    let active = true;
    fetchServiceSettings()
      .then(async (settings) => {
        if (!settings.enabled) return;
        const list = await apiRequest<Booking[]>(`/members/${memberId}/service-bookings${query({ branchId })}`);
        if (active) setBookings(list);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [memberId, branchId]);

  if (!bookings || bookings.length === 0) return null;
  const now = Date.now();
  const upcoming = bookings.filter((b) => new Date(b.startsAt).getTime() >= now && (b.status === 'PENDING' || b.status === 'CONFIRMED')).reverse();
  const past = bookings.filter((b) => !upcoming.includes(b)).slice(0, 5);

  const row = (b: Booking) => (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm" key={b.id}>
      <span><strong>{b.service.name}</strong> · <span dir="ltr">{b.date} {b.start}</span>{b.freeUnit ? pick(' · من الباقة', ' · from the package') : ''}</span>
      <span className="text-xs font-bold text-slate-600">{isArabic ? STATUS_LABELS[b.status].ar : STATUS_LABELS[b.status].en}{Number(b.due) > 0 ? ` · ${pick('متبقٍ', 'due')} ${formatAmount(b.due)}` : ''}</span>
    </li>
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4" aria-label={pick('حجوزات الخدمات', 'Service bookings')}>
      <h3 className="flex items-center gap-2 font-extrabold"><CalendarCheck aria-hidden="true" className="h-5 w-5 text-slate-500" />{pick('حجوزات الخدمات', 'Service bookings')}</h3>
      {upcoming.length > 0 && <><p className="mt-3 text-xs font-bold text-slate-500">{pick('القادمة', 'Upcoming')}</p><ul className="mt-1 grid gap-1">{upcoming.map(row)}</ul></>}
      {past.length > 0 && <><p className="mt-3 text-xs font-bold text-slate-500">{pick('السابقة', 'Earlier')}</p><ul className="mt-1 grid gap-1">{past.map(row)}</ul></>}
    </section>
  );
}
