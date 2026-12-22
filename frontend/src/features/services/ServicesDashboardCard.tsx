import { useEffect, useState } from 'react';
import { AppIcon } from '../../shared/ui/AppIcon';
import DashboardActionCard from '../dashboard/DashboardActionCard';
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

  const quickNames = summary?.quickActions.map((s) => s.name).slice(0, 3).join(' · ');

  return (
    <section aria-label={pick('الخدمات والحجوزات', 'Services and bookings')} className="grid gap-3 sm:grid-cols-2" style={{ order: 9 }}>
      {summary && (
        <DashboardActionCard
          footer={quickNames || pick(`${summary.plansWithServices} باقة تشمل خدمات`, `${summary.plansWithServices} packages include services`)}
          icon={<AppIcon className="h-6 w-6" name="services" />}
          onClick={() => onOpen('services')}
          section="services"
          showArrow
          title={pick('الخدمات', 'Services')}
        >
          <span className="mt-4 block text-4xl font-black tabular-nums text-slate-950">{summary.activeServices}</span>
          <span className="mt-1 block text-sm font-semibold text-slate-500">{pick('الخدمات النشطة', 'Active services')}</span>
        </DashboardActionCard>
      )}
      {counts && (
        <DashboardActionCard
          footer={pick('الحصص والخدمات', 'Sessions and services')}
          icon={<AppIcon className="h-6 w-6" name="serviceBookings" />}
          onClick={() => onOpen('serviceBookings')}
          section="serviceBookings"
          showArrow
          title={pick('الحجوزات', 'Bookings')}
        >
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
        </DashboardActionCard>
      )}
    </section>
  );
}
