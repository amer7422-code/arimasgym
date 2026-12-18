import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { AppIcon } from '../../shared/ui/AppIcon';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { fetchServiceSettings, query, type BookingCounts, type ServicesSummary } from './servicesShared';

// SRV-01 and SRV-02: the two dashboard cards in the dashboard's own style (accent bar, tinted icon tile, big figure).
// «الخدمات» opens the services list; «الحجوزات» opens the day's bookings. The services and bookings pages are reached
// from here only, not from the sidebar (owner, Dec 18). Each card shows only to staff who may open its page, while
// services are on and the owner has not hidden that card in Settings > الخدمات والحجوزات.
type Section = 'services' | 'serviceBookings';

export default function ServicesDashboardCard({ isArabic, onOpen }: { isArabic: boolean; onOpen: (section: Section) => void }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const canServices = auth.hasPermission('service.read');
  const canBookings = auth.hasPermission('service.booking.read') || auth.hasPermission('service.booking.own');
  const [summary, setSummary] = useState<ServicesSummary | null>(null);
  const [counts, setCounts] = useState<BookingCounts | null>(null);

  useEffect(() => {
    if ((!canServices && !canBookings) || !branchId) return;
    let active = true;
    fetchServiceSettings()
      .then((settings) => {
        if (!settings.enabled) return;
        if (canServices && settings.layout.buttons.dashboardCard === 'SHOWN') {
          apiRequest<ServicesSummary>(`/services/summary${query({ branchId })}`).then((s) => { if (active) setSummary(s); }).catch(() => undefined);
        }
        if (canBookings && settings.layout.buttons.bookingsDashboardCard === 'SHOWN') {
          apiRequest<BookingCounts>(`/service-bookings/counts${query({ branchId })}`).then((c) => { if (active) setCounts(c); }).catch(() => undefined);
        }
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [canServices, canBookings, branchId]);

  if (!summary && !counts) return null;

  const cardClass = 'group relative flex min-h-40 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 pt-6 text-start transition hover:border-slate-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500';
  const arrow = <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:-translate-x-1 rtl:rotate-0 ltr:rotate-180" />;
  const quickNames = summary?.quickActions.map((s) => s.name).slice(0, 3).join(' · ');

  return (
    <section aria-label={pick('الخدمات والحجوزات', 'Services and bookings')} className="grid gap-3 sm:grid-cols-2" style={{ order: 9 }}>
      {summary && (
        <button className={cardClass} data-section="services" onClick={() => onOpen('services')} type="button">
          <span aria-hidden="true" className="dashboard-card-accent absolute inset-x-0 top-0 h-1" />
          <span className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-3">
              <span className="dashboard-action-icon grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700"><AppIcon className="h-6 w-6" name="services" /></span>
              <span className="font-extrabold text-slate-950">{pick('الخدمات', 'Services')}</span>
            </span>
            {arrow}
          </span>
          <span className="mt-4 block text-4xl font-black tabular-nums text-slate-950">{summary.activeServices}</span>
          <span className="mt-1 block text-sm font-semibold text-slate-500">{pick('الخدمات النشطة', 'Active services')}</span>
          <span className="mt-auto block border-t border-slate-100 pt-3 text-xs text-slate-500">
            {quickNames || pick(`${summary.plansWithServices} باقة تشمل خدمات`, `${summary.plansWithServices} packages include services`)}
          </span>
        </button>
      )}
      {counts && (
        <button className={cardClass} data-section="serviceBookings" onClick={() => onOpen('serviceBookings')} type="button">
          <span aria-hidden="true" className="dashboard-card-accent absolute inset-x-0 top-0 h-1" />
          <span className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-3">
              <span className="dashboard-action-icon grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700"><AppIcon className="h-6 w-6" name="serviceBookings" /></span>
              <span className="font-extrabold text-slate-950">{pick('الحجوزات', 'Bookings')}</span>
            </span>
            {arrow}
          </span>
          <span className="mt-4 grid grid-cols-2 divide-x divide-slate-200 rtl:divide-x-reverse">
            <span className="pe-4">
              <span className="block text-4xl font-black tabular-nums text-slate-950">{counts.today}</span>
              <span className="mt-1 block text-sm font-semibold text-slate-500">{pick('حجوزات اليوم', "Today's bookings")}</span>
            </span>
            <span className="ps-4">
              <span className="block text-4xl font-black tabular-nums text-slate-950">{counts.upcoming}</span>
              <span className="mt-1 block text-sm font-semibold text-slate-500">{pick('الحجوزات القادمة', 'Upcoming bookings')}</span>
            </span>
          </span>
          <span className="mt-auto block border-t border-slate-100 pt-3 text-xs text-slate-500">{pick('الحصص والخدمات', 'Sessions and services')}</span>
        </button>
      )}
    </section>
  );
}
