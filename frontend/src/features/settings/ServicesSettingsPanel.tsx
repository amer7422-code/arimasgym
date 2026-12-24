import { Stepper } from '../../shared/ui/Stepper';
import { useEffect, useState } from 'react';
import { AppIcon } from '../../shared/ui/AppIcon';
import { LoaderCircle } from 'lucide-react';
import { AlertCircle, CheckCircle2, Save } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import {
  BUTTON_LABELS, errorText, FIELD_LABELS, FIELD_MODES, fetchServiceSettings, layoutOf, LIMIT_LABELS, LIMIT_RANGES, MODE_LABELS, RULE_LABELS,
  type ButtonMode, type FieldMode, type ServiceButton, type ServiceField, type ServiceLayout, type ServiceLimit, type ServiceRule, type ServiceSettings,
} from '../services/servicesShared';

// SRV-01: Settings → Services and bookings (service.settings.manage, the owner by default). One switch turns the whole
// services section on; it is off until the owner turns it on. Every field of the service form can be hidden, optional
// or required, and every button shown or hidden, so a new field or button added to the layout appears here by itself.
export default function ServicesSettingsPanel({ isArabic, onSaved }: { isArabic: boolean; onSaved?: (settings: ServiceSettings) => void }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [enabled, setEnabled] = useState(false);
  const [layout, setLayout] = useState<ServiceLayout | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    fetchServiceSettings()
      .then((loaded) => { if (active) { setEnabled(loaded.enabled); setLayout(loaded.layout); } })
      .catch((reason: unknown) => { if (active) setError(errorText(reason, pick('تعذر تحميل الإعدادات.', 'Could not load the settings.'))); });
    return () => { active = false; };
  }, []);

  function edit(change: (current: ServiceLayout) => ServiceLayout) {
    setLayout((current) => (current ? change(current) : current));
    setSaved(false);
  }

  async function save() {
    if (!layout) return;
    const outOfRange = (Object.keys(LIMIT_RANGES) as ServiceLimit[]).find((key) => {
      const value = layout.limits[key];
      return !Number.isInteger(value) || value < LIMIT_RANGES[key].min || value > LIMIT_RANGES[key].max;
    });
    if (outOfRange) {
      const range = LIMIT_RANGES[outOfRange];
      setError(pick(`${LIMIT_LABELS[outOfRange].ar}: اكتب رقماً من ${range.min} إلى ${range.max}.`, `${LIMIT_LABELS[outOfRange].en}: enter a number from ${range.min} to ${range.max}.`));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await apiRequest<{ enabled: boolean; layout: Partial<ServiceLayout> }>('/service-settings', { method: 'PUT', body: { enabled, formLayout: layout } });
      const next = { enabled: result.enabled, layout: layoutOf(result.layout) };
      setEnabled(next.enabled);
      setLayout(next.layout);
      setSaved(true);
      onSaved?.(next);
    } catch (reason) {
      setError(errorText(reason, pick('تعذر حفظ الإعدادات.', 'Could not save the settings.')));
    } finally {
      setSaving(false);
    }
  }

  const label = (value: { ar: string; en: string }) => (isArabic ? value.ar : value.en);

  return (
    <section aria-labelledby="services-settings" className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="services" variant="badge" />
        <div>
          <h2 className="text-lg font-black" id="services-settings">{pick('الخدمات والحجوزات', 'Services and bookings')}</h2>
          <p className="text-sm text-slate-500">{pick('تشغيل قسم الخدمات، وما يظهر في نموذج الخدمة وملف العضو.', 'Turn the services section on, and choose what shows on the service form and the member file.')}</p>
        </div>
      </header>
      {!layout && !error && <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ التحميل…', 'Loading…')}</p>}
      {error && <p className="flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert"><AlertCircle className="h-4 w-4" />{error}</p>}
      {layout && (
        <div className="space-y-5">
          <label className="flex items-start gap-3 rounded-2xl bg-slate-50 p-4 text-sm">
            <input checked={enabled} className="mt-1" onChange={(e) => { setEnabled(e.target.checked); setSaved(false); }} role="switch" type="checkbox" />
            <span>
              <span className="block font-extrabold">{pick('تشغيل الخدمات', 'Services are on')}</span>
              <span className="block text-slate-500">{pick('عند الإيقاف يختفي قسم الخدمات وأرصدة الخدمات من ملف العضو، ولا تُحذف أي بيانات.', 'When off, the services section and service balances are hidden. No data is removed.')}</span>
            </span>
          </label>

          <fieldset className="space-y-2">
            <legend className="text-sm font-bold">{pick('حقول نموذج الخدمة', 'Service form fields')}</legend>
            {(Object.keys(FIELD_MODES) as ServiceField[]).map((field) => (
              <label className="flex flex-wrap items-center justify-between gap-3 text-sm" key={field}>
                <span>{label(FIELD_LABELS[field])}</span>
                <select className="form-control w-40" onChange={(e) => edit((l) => ({ ...l, fields: { ...l.fields, [field]: e.target.value as FieldMode } }))} value={layout.fields[field]}>
                  {FIELD_MODES[field].map((mode) => <option key={mode} value={mode}>{label(MODE_LABELS[mode])}</option>)}
                </select>
              </label>
            ))}
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-bold">{pick('الأزرار والبطاقات', 'Buttons and cards')}</legend>
            {(Object.keys(BUTTON_LABELS) as ServiceButton[]).map((button) => (
              <label className="flex items-center gap-3 text-sm" key={button}>
                <input checked={layout.buttons[button] === 'SHOWN'} onChange={(e) => edit((l) => ({ ...l, buttons: { ...l.buttons, [button]: (e.target.checked ? 'SHOWN' : 'HIDDEN') as ButtonMode } }))} role="switch" type="checkbox" />
                {label(BUTTON_LABELS[button])}
              </label>
            ))}
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-bold">{pick('قواعد', 'Rules')}</legend>
            {(Object.keys(RULE_LABELS) as ServiceRule[]).map((rule) => (
              <label className="flex items-center gap-3 text-sm" key={rule}>
                <input checked={layout.rules[rule]} onChange={(e) => edit((l) => ({ ...l, rules: { ...l.rules, [rule]: e.target.checked } }))} role="switch" type="checkbox" />
                {label(RULE_LABELS[rule])}
              </label>
            ))}
          </fieldset>

          {/* SET-SRV-LIMITS-03: limits of booking in the member app. Members book at their home branch only. */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-bold">{pick('حدود الحجز من تطبيق العضو', 'Member app booking limits')}</legend>
            <p className="text-xs text-slate-500">{pick('تُطبق عند تشغيل الحجز من التطبيق. العضو يحجز في فرعه الأساسي فقط.', 'They apply when app booking is on. Members book at their home branch only.')}</p>
            {(Object.keys(LIMIT_LABELS) as ServiceLimit[]).map((limit) => (
              <label className="flex flex-wrap items-center justify-between gap-3 text-sm" key={limit}>
                <span>{label(LIMIT_LABELS[limit])} <span className="text-xs text-slate-500">({pick(`من ${LIMIT_RANGES[limit].min} إلى ${LIMIT_RANGES[limit].max}`, `${LIMIT_RANGES[limit].min} to ${LIMIT_RANGES[limit].max}`)})</span></span>
                <Stepper>
                  <input
                    className="form-control w-28 tabular-nums"
                    inputMode="numeric"
                    max={LIMIT_RANGES[limit].max}
                    min={LIMIT_RANGES[limit].min}
                    name={limit}
                    onChange={(e) => edit((l) => ({ ...l, limits: { ...l.limits, [limit]: Number(e.target.value) } }))}
                    type="number"
                    value={layout.limits[limit]}
                  />
                </Stepper>
              </label>
            ))}
          </fieldset>

          <div className="flex items-center gap-3">
            <button className="primary-button" disabled={saving} onClick={() => void save()} type="button">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{pick('حفظ', 'Save')}</button>
            {saved && <span className="flex items-center gap-1 text-sm text-emerald-700" role="status"><CheckCircle2 className="h-4 w-4" />{pick('حُفظت الإعدادات.', 'Settings saved.')}</span>}
          </div>
        </div>
      )}
    </section>
  );
}
