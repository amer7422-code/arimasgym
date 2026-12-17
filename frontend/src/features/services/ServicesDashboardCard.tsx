import { useEffect, useState } from 'react';
import { ArrowLeft, ConciergeBell } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { fetchServiceSettings, query, type ServicesSummary } from './servicesShared';

// SRV-01: a dashboard card with the service counts and the services marked "show in quick actions". Shown to staff
// with service.read while services are on and the owner has not hidden the card in Settings.
export default function ServicesDashboardCard({ isArabic, onOpen }: { isArabic: boolean; onOpen: () => void }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const allowed = auth.hasPermission('service.read');
  const [summary, setSummary] = useState<ServicesSummary | null>(null);

  useEffect(() => {
    if (!allowed || !branchId) return;
    let active = true;
    fetchServiceSettings()
      .then(async (settings) => {
        if (!settings.enabled || settings.layout.buttons.dashboardCard !== 'SHOWN') return;
        const loaded = await apiRequest<ServicesSummary>(`/services/summary${query({ branchId })}`);
        if (active) setSummary(loaded);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [allowed, branchId]);

  if (!summary) return null;

  return (
    <section aria-label={pick('الخدمات', 'Services')} className="rounded-2xl border border-slate-200 bg-white p-5" style={{ order: 9 }}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-950"><ConciergeBell aria-hidden="true" className="h-5 w-5 text-slate-500" />{pick('الخدمات', 'Services')}</h2>
        <button className="secondary-button" onClick={onOpen} type="button">{pick('فتح الخدمات', 'Open services')}<ArrowLeft aria-hidden="true" className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" /></button>
      </div>
      <p className="mt-2 text-sm text-slate-600">
        {pick(`${summary.activeServices} خدمة نشطة · ${summary.plansWithServices} باقة تشمل خدمات`, `${summary.activeServices} active services · ${summary.plansWithServices} packages include services`)}
      </p>
      {summary.quickActions.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {summary.quickActions.map((s) => (
            <li className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold" key={s.id}>{s.name}{s.price ? <span className="ms-1 font-normal text-slate-500" dir="ltr">{s.price} {s.currency}</span> : null}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
