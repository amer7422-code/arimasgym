import { Stepper } from '../../shared/ui/Stepper';
import { useEffect, useState } from 'react';
import { LoaderCircle, Plus } from 'lucide-react';
import { Gift, Save, Trash2 } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { errorText, fetchServiceSettings, query, type PlanServices, type Service } from './servicesShared';

// SRV-01: free services a package includes ("3 cupping sessions"). Shown on the package edit screen to anyone who can
// edit packages, while services are on. A sale copies the list into the subscription, so a later change here only
// affects new subscriptions. A package for every branch takes services for every branch; a branch package also takes
// its own branch's services (the server checks both).

type Row = { serviceId: string; quantity: string };

export default function PlanServicesEditor({ isArabic, planId, planBranchId }: { isArabic: boolean; planId: string; planBranchId: string | null }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = planBranchId ?? auth.branchId;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [catalog, setCatalog] = useState<Service[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    fetchServiceSettings().then((loaded) => { if (active) setEnabled(loaded.enabled); }).catch(() => { if (active) setEnabled(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!branchId || !enabled) return;
    let active = true;
    Promise.all([
      apiRequest<PlanServices>(`/plans/${planId}/services`),
      apiRequest<Service[]>(`/services${query({ branchId, status: 'active' })}`),
    ])
      .then(([current, services]) => {
        if (!active) return;
        setRows(current.services.map((s) => ({ serviceId: s.serviceId, quantity: String(s.quantity) })));
        setCatalog(services.filter((s) => (planBranchId ? s.branchId === null || s.branchId === planBranchId : s.branchId === null)));
      })
      .catch((reason: unknown) => { if (active) setError(errorText(reason, pick('تعذر تحميل خدمات الباقة.', 'Could not load the package services.'))); });
    return () => { active = false; };
  }, [planId, branchId, planBranchId, enabled]);

  function change(index: number, next: Partial<Row>) {
    setRows((current) => current?.map((row, i) => (i === index ? { ...row, ...next } : row)) ?? current);
    setSaved(false);
  }

  async function save() {
    if (!rows) return;
    setBusy(true);
    setError(null);
    try {
      const body = { services: rows.filter((r) => r.serviceId).map((r) => ({ serviceId: r.serviceId, quantity: Number(r.quantity) })) };
      const result = await apiRequest<PlanServices>(`/plans/${planId}/services`, { method: 'PUT', body });
      setRows(result.services.map((s) => ({ serviceId: s.serviceId, quantity: String(s.quantity) })));
      setSaved(true);
    } catch (reason) {
      setError(errorText(reason, pick('تعذر حفظ خدمات الباقة.', 'Could not save the package services.')));
    } finally {
      setBusy(false);
    }
  }

  const used = new Set(rows?.map((r) => r.serviceId) ?? []);
  // Services switched off in Settings: the package screen stays as it was.
  if (!enabled) return null;

  return (
    <section aria-label={pick('خدمات مجانية ضمن الباقة', 'Free services in the package')} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-950"><Gift aria-hidden="true" className="h-5 w-5 text-slate-500" />{pick('خدمات مجانية ضمن الباقة', 'Free services in the package')}</h2>
      <p className="text-xs text-slate-500">{pick('تُنسخ هذه الخدمات إلى كل اشتراك جديد في الباقة، ويُسجّل استخدامها من ملف العضو. التعديل لا يغيّر الاشتراكات الحالية.', 'These are copied into every new subscription of the package and used from the member file. A change does not alter existing subscriptions.')}</p>
      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      {rows === null && !error && <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ التحميل…', 'Loading…')}</p>}
      {rows && (
        <>
          {rows.length === 0 && <p className="text-sm text-slate-500">{pick('لا تشمل الباقة خدمات بعد.', 'The package includes no services yet.')}</p>}
          {rows.map((row, index) => (
            <div className="grid items-end gap-2 sm:grid-cols-[1fr_7rem_auto]" key={`${row.serviceId}-${index}`}>
              <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('الخدمة', 'Service')}
                <select className="form-control" onChange={(e) => change(index, { serviceId: e.target.value })} value={row.serviceId}>
                  <option value="">{pick('اختر خدمة', 'Choose a service')}</option>
                  {catalog.filter((s) => s.id === row.serviceId || !used.has(s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('العدد', 'Count')}
                <Stepper><input className="form-control" max={999} min={1} onChange={(e) => change(index, { quantity: e.target.value })} required type="number" value={row.quantity} /></Stepper>
              </label>
              <button aria-label={pick('إزالة', 'Remove')} className="secondary-button" onClick={() => { setRows((current) => current?.filter((_, i) => i !== index) ?? current); setSaved(false); }} type="button"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <button className="secondary-button" disabled={rows.length >= 50 || catalog.length === used.size} onClick={() => { setRows((current) => [...(current ?? []), { serviceId: '', quantity: '1' }]); setSaved(false); }} type="button"><Plus className="h-4 w-4" />{pick('إضافة خدمة', 'Add a service')}</button>
            <button className="primary-button" disabled={busy || rows.some((r) => !r.serviceId || !(Number(r.quantity) >= 1))} onClick={() => void save()} type="button">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{pick('حفظ الخدمات', 'Save services')}</button>
            {saved && <span className="text-sm text-emerald-700" role="status">{pick('حُفظت خدمات الباقة.', 'Package services saved.')}</span>}
          </div>
        </>
      )}
    </section>
  );
}
