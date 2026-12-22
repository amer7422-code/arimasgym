import { useEffect, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { APP_ICONS } from '../../shared/ui/AppIcon';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { fetchServiceSettings, query, type BookingCounts, type ServicesSummary } from './servicesShared';

export type ServiceQuickAction = {
  id: 'services' | 'serviceBookings';
  label: string;
  description: string;
  footer: ReactNode;
  icon: LucideIcon;
};

/**
 * SRV-01/02, moved by DASH-DND-01 (owner, 22 Dec): "بطاقتي الخدمات و الحجوزات تحذف منها الاسهم ⬅ و تضاف في الإجراءات
 * السريعة نفس مقاس البطاقات". The services and bookings cards are now two quick actions of the same size as the others,
 * with their figures in the card's footer line and no arrow. The rules for showing them are unchanged: services are
 * on, the owner has not hidden that card in Settings > الخدمات والحجوزات, and the account may open its page. The
 * services and bookings pages are still reached from here, not from the sidebar (owner, Dec 18).
 */
export function useServiceQuickActions(isArabic: boolean): ServiceQuickAction[] {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const canServices = auth.hasPermission('service.read');
  const canBookings = auth.hasPermission('service.booking.read') || auth.hasPermission('service.booking.own');
  const [summary, setSummary] = useState<ServicesSummary | null>(null);
  const [counts, setCounts] = useState<BookingCounts | null>(null);

  useEffect(() => {
    setSummary(null);
    setCounts(null);
    if ((!canServices && !canBookings) || !branchId) return undefined;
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

  const items: ServiceQuickAction[] = [];
  if (summary) {
    const quickNames = summary.quickActions.map((s) => s.name).slice(0, 2).join(' · ');
    const description = pick('الخدمات النشطة', 'Active services');
    items.push({
      id: 'services',
      label: pick('الخدمات', 'Services'),
      description,
      footer: <>{description}: <b className="tabular-nums text-slate-900">{summary.activeServices}</b>{quickNames ? ` · ${quickNames}` : ''}</>,
      icon: APP_ICONS.services.icon,
    });
  }
  if (counts) {
    items.push({
      id: 'serviceBookings',
      label: pick('الحجوزات', 'Bookings'),
      description: pick('حجوزات اليوم والحجوزات القادمة', "Today's and upcoming bookings"),
      footer: <>{pick('اليوم', 'Today')}: <b className="tabular-nums text-slate-900">{counts.today}</b> · {pick('القادمة', 'Upcoming')}: <b className="tabular-nums text-slate-900">{counts.upcoming}</b></>,
      icon: APP_ICONS.serviceBookings.icon,
    });
  }
  return items;
}
