import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, LoaderCircle, Plus, Save, X } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { packagesApi, type PackageType } from './packagesApi';

// MEM-ADD-001: organisation-wide rules for selling subscriptions. Section 1 (general rules) is live;
// the other sections are listed so the owner can see what comes next, and open nothing yet.

type Settings = {
  subscriptionOptional: boolean;
  requireIdentity: boolean;
  requireGuardianForMinors: boolean;
  ptRequiresGymMembership: boolean;
  ptMinAge: number;
  ptPlanTypeIds: string[];
  sources: string[];
  healthProfileMode: 'OFF' | 'OPTIONAL' | 'REQUIRED';
  defaultFollowUpDays: number | null;
  helpVideoUrl: string | null;
  trainerCapacity: number;
  freezeBackdateMaxDays: number;
  expiringWindowDays: number;
  // MEM-ADD-004: fields required when a member is added.
  requirePhoto: boolean;
  requireGender: boolean;
  requireBirthDate: boolean;
  requireEmergencyContact: boolean;
  updatedAt: string;
};

type Props = { isArabic: boolean };

const LATER_SECTIONS_AR = [
  'التجميد', 'التحويل بين الأعضاء', 'الترقية والتخفيض', 'الاسترداد والإلغاء', 'التجديد التلقائي', 'الأقساط والمديونية',
  'الحضور والدخول', 'الحصص والجلسات', 'العروض والخصومات', 'الإشعارات', 'الأجهزة والبوابات', 'التقارير',
];
const LATER_SECTIONS_EN = [
  'Freezing', 'Transfers between members', 'Upgrades and downgrades', 'Refunds and cancellations', 'Automatic renewal', 'Instalments and debt',
  'Attendance and entry', 'Classes and sessions', 'Offers and discounts', 'Notifications', 'Devices and gates', 'Reports',
];

export default function SubscriptionSettingsPage({ isArabic }: Props) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [types, setTypes] = useState<PackageType[]>([]);
  const [newSource, setNewSource] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const t = {
    eyebrow: isArabic ? 'الباقات' : 'PACKAGES',
    title: isArabic ? 'إعدادات الاشتراكات' : 'Subscription settings',
    description: isArabic ? 'قواعد بيع الاشتراكات لكل الفروع. تُطبَّق عند إضافة عضو جديد.' : 'Rules for selling subscriptions in every branch. They apply when a new member is added.',
    general: isArabic ? 'القواعد العامة' : 'General rules',
    later: isArabic ? 'مرحلة لاحقة' : 'Later phase',
    subscriptionOptional: isArabic ? 'يمكن إضافة عضو بدون اشتراك' : 'A member can be added without a subscription',
    requireIdentity: isArabic ? 'إثبات الهوية إلزامي' : 'An identity document is required',
    requireGuardian: isArabic ? 'ولي الأمر إلزامي لمن هم دون 18 سنة' : 'A guardian is required for members under 18',
    ptGym: isArabic ? 'التدريب الشخصي يتطلب اشتراك جيم ساري' : 'Personal training needs an active gym subscription',
    ptMinAge: isArabic ? 'أقل عمر للتدريب الشخصي' : 'Minimum age for personal training',
    ptTypes: isArabic ? 'أنواع الباقات التي تُعد تدريبًا شخصيًا' : 'Package types that count as personal training',
    noTypes: isArabic ? 'لا توجد أنواع باقات بعد.' : 'No package types yet.',
    sources: isArabic ? 'مصادر التسجيل' : 'Registration sources',
    addSource: isArabic ? 'إضافة مصدر' : 'Add source',
    removeSource: isArabic ? 'حذف المصدر' : 'Remove source',
    save: isArabic ? 'حفظ الإعدادات' : 'Save settings',
    healthMode: isArabic ? 'الملف الرياضي والصحي عند الإضافة' : 'Sport and health profile when adding a member',
    healthModes: { OFF: isArabic ? 'مخفي' : 'Hidden', OPTIONAL: isArabic ? 'اختياري' : 'Optional', REQUIRED: isArabic ? 'مطلوب (الأسئلة الصحية الخمسة)' : 'Required (the five health questions)' },
    followUpDays: isArabic ? 'اقتراح المتابعة القادمة بعد (أيام)' : 'Suggest the next follow-up after (days)',
    followUpDaysHint: isArabic ? 'اتركه فارغاً لعدم الاقتراح.' : 'Leave empty to suggest none.',
    trainerCapacity: isArabic ? 'الحد الأقصى لمشتركي المدرب' : 'Most members per trainer',
    trainerCapacityHint: isArabic ? 'يُقترح المدرب الأقل انشغالاً ممن لم يصل لهذا الحد.' : 'The least busy trainer below this limit is suggested.',
    backdate: isArabic ? 'أقصى عدد أيام للتجميد بأثر رجعي' : 'Most days a freeze may start in the past',
    backdateHint: isArabic ? 'لمن لديه صلاحية التجميد بأثر رجعي. صفر يمنعه.' : 'For staff allowed to backdate freezes. Zero turns it off.',
    expiringWindow: isArabic ? 'قائمة الاشتراكات التي تنتهي قريباً تعرض (أيام)' : 'The expiring list looks ahead (days)',
    videoUrl: isArabic ? 'رابط فيديو الشرح للموظفين (https)' : 'Staff walkthrough video link (https)',
    savedOk: isArabic ? 'تم حفظ الإعدادات.' : 'Settings saved.',
    loading: isArabic ? 'جارٍ التحميل…' : 'Loading…',
    fields: isArabic ? 'بيانات العضو عند الإضافة' : 'Member details when adding',
    fieldsHint: isArabic ? 'الاسم والهاتف إلزاميان دائماً. يمكن لمن لديه صلاحية التجاوز إكمال التسجيل بسبب مكتوب.' : 'Name and phone are always required. Staff allowed to override can still save with a written reason.',
    required: isArabic ? 'إلزامي' : 'Required',
    optional: isArabic ? 'اختياري' : 'Optional',
    fieldPhoto: isArabic ? 'صورة العميل' : 'Member photo',
    fieldGender: isArabic ? 'الجنس' : 'Gender',
    fieldBirthDate: isArabic ? 'تاريخ الميلاد' : 'Birth date',
    fieldEmergency: isArabic ? 'جهة اتصال الطوارئ (الاسم والهاتف)' : 'Emergency contact (name and phone)',
    fieldIdentity: isArabic ? 'إثبات الهوية' : 'Identity document',
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<Settings>('/subscription-settings'),
      packagesApi.types().catch(() => [] as PackageType[]),
    ]).then(([loaded, loadedTypes]) => {
      if (!active) return;
      setSettings(loaded);
      setTypes(loadedTypes.filter((type) => type.isActive || loaded.ptPlanTypeIds.includes(type.id)));
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof ApiError ? reason.message : String(reason));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  function patch(change: Partial<Settings>) {
    setSaved(false);
    setSettings((current) => current ? { ...current, ...change } : current);
  }

  function addSource() {
    const value = newSource.trim();
    if (!settings || !value || settings.sources.includes(value) || settings.sources.length >= 30) return;
    patch({ sources: [...settings.sources, value.slice(0, 60)] });
    setNewSource('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      const { subscriptionOptional, requireIdentity, requireGuardianForMinors, ptRequiresGymMembership, ptMinAge, ptPlanTypeIds, sources } = settings;
      const body = {
        subscriptionOptional, requireIdentity, requireGuardianForMinors, ptRequiresGymMembership, ptMinAge, ptPlanTypeIds, sources,
        healthProfileMode: settings.healthProfileMode, defaultFollowUpDays: settings.defaultFollowUpDays,
        helpVideoUrl: settings.helpVideoUrl ?? '', trainerCapacity: settings.trainerCapacity,
        freezeBackdateMaxDays: settings.freezeBackdateMaxDays, expiringWindowDays: settings.expiringWindowDays,
        requirePhoto: settings.requirePhoto, requireGender: settings.requireGender,
        requireBirthDate: settings.requireBirthDate, requireEmergencyContact: settings.requireEmergencyContact,
      };
      const next = await apiRequest<Settings>('/subscription-settings', { method: 'PUT', body });
      setSettings(next);
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  }

  const later = isArabic ? LATER_SECTIONS_AR : LATER_SECTIONS_EN;

  return (
    <div className="space-y-6" dir={isArabic ? 'rtl' : 'ltr'}>
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{t.eyebrow}</p>
        <h1 className="mt-2 text-2xl font-black text-slate-950">{t.title}</h1>
        <p className="mt-2 text-sm leading-7 text-slate-500">{t.description}</p>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label={t.title} className="rounded-3xl border border-slate-200 bg-white p-3 shadow-sm">
          <ol className="space-y-1 text-sm">
            <li><span aria-current="page" className="flex items-center justify-between rounded-xl bg-slate-900 px-3 py-2 font-bold text-white">1. {t.general}</span></li>
            {later.map((name, index) => (
              <li key={name}>
                <span className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-slate-400">
                  <span>{index + 2}. {name}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold">{t.later}</span>
                </span>
              </li>
            ))}
          </ol>
        </nav>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          {loading ? (
            <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{t.loading}</p>
          ) : !settings ? (
            <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>
          ) : (
            <form className="space-y-6" onSubmit={submit}>
              <h2 className="text-lg font-black text-slate-950">1. {t.general}</h2>
              <div className="space-y-3">
                {([
                  ['subscriptionOptional', t.subscriptionOptional],
                  ['requireGuardianForMinors', t.requireGuardian],
                  ['ptRequiresGymMembership', t.ptGym],
                ] as const).map(([key, label]) => (
                  <label className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 px-4 py-3" key={key}>
                    <span className="text-sm font-bold text-slate-800">{label}</span>
                    <input checked={settings[key]} className="h-5 w-5" onChange={(event) => patch({ [key]: event.target.checked } as Partial<Settings>)} type="checkbox" />
                  </label>
                ))}
              </div>

              <fieldset className="space-y-2">
                <legend className="text-sm font-bold">{t.fields}</legend>
                <p className="text-xs text-slate-500">{t.fieldsHint}</p>
                {([
                  ['requirePhoto', t.fieldPhoto],
                  ['requireIdentity', t.fieldIdentity],
                  ['requireGender', t.fieldGender],
                  ['requireBirthDate', t.fieldBirthDate],
                  ['requireEmergencyContact', t.fieldEmergency],
                ] as const).map(([key, label]) => (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 px-4 py-3" key={key}>
                    <span className="text-sm font-bold text-slate-800">{label}</span>
                    <div className="flex rounded-xl border border-slate-200 p-0.5 text-xs font-bold" role="radiogroup" aria-label={label}>
                      {([[true, t.required], [false, t.optional]] as const).map(([value, name]) => (
                        <button aria-checked={settings[key] === value} className={`rounded-lg px-3 py-1.5 ${settings[key] === value ? 'bg-slate-900 text-white' : 'text-slate-600'}`} key={name} onClick={() => patch({ [key]: value } as Partial<Settings>)} role="radio" type="button">{name}</button>
                      ))}
                    </div>
                  </div>
                ))}
              </fieldset>

              <div className="grid gap-4 md:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-sm font-bold">{t.healthMode}</span>
                  <select className="form-control" onChange={(event) => patch({ healthProfileMode: event.target.value as Settings['healthProfileMode'] })} value={settings.healthProfileMode}>
                    {(['OFF', 'OPTIONAL', 'REQUIRED'] as const).map((mode) => <option key={mode} value={mode}>{t.healthModes[mode]}</option>)}
                  </select>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-bold">{t.followUpDays}</span>
                  <input className="form-control" max={365} min={0} onChange={(event) => patch({ defaultFollowUpDays: event.target.value === '' ? null : Math.max(0, Math.min(365, Number(event.target.value) || 0)) })} placeholder="—" type="number" value={settings.defaultFollowUpDays ?? ''} />
                  <span className="text-xs text-slate-500">{t.followUpDaysHint}</span>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-bold">{t.trainerCapacity}</span>
                  <input className="form-control" max={1000} min={1} onChange={(event) => patch({ trainerCapacity: Math.max(1, Math.min(1000, Number(event.target.value) || 1)) })} type="number" value={settings.trainerCapacity} />
                  <span className="text-xs text-slate-500">{t.trainerCapacityHint}</span>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-bold">{t.backdate}</span>
                  <input className="form-control" max={60} min={0} onChange={(event) => patch({ freezeBackdateMaxDays: Math.max(0, Math.min(60, Number(event.target.value) || 0)) })} type="number" value={settings.freezeBackdateMaxDays} />
                  <span className="text-xs text-slate-500">{t.backdateHint}</span>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-bold">{t.expiringWindow}</span>
                  <input className="form-control" max={90} min={1} onChange={(event) => patch({ expiringWindowDays: Math.max(1, Math.min(90, Number(event.target.value) || 1)) })} type="number" value={settings.expiringWindowDays} />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-bold">{t.videoUrl}</span>
                  <input className="form-control" dir="ltr" maxLength={500} onChange={(event) => patch({ helpVideoUrl: event.target.value })} pattern="https://.+" placeholder="https://" type="url" value={settings.helpVideoUrl ?? ''} />
                </label>
              </div>

              <label className="block max-w-xs space-y-1.5">
                <span className="text-sm font-bold">{t.ptMinAge}</span>
                <input className="form-control" max={99} min={0} onChange={(event) => patch({ ptMinAge: Math.max(0, Math.min(99, Number(event.target.value) || 0)) })} type="number" value={settings.ptMinAge} />
              </label>

              <fieldset className="space-y-2">
                <legend className="text-sm font-bold">{t.ptTypes}</legend>
                {types.length === 0 ? <p className="text-sm text-slate-500">{t.noTypes}</p> : (
                  <div className="flex flex-wrap gap-2">
                    {types.map((type) => {
                      const checked = settings.ptPlanTypeIds.includes(type.id);
                      return (
                        <label className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold ${checked ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-700'}`} key={type.id}>
                          <input checked={checked} className="sr-only" onChange={() => patch({ ptPlanTypeIds: checked ? settings.ptPlanTypeIds.filter((id) => id !== type.id) : [...settings.ptPlanTypeIds, type.id] })} type="checkbox" />
                          {type.name}
                        </label>
                      );
                    })}
                  </div>
                )}
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-sm font-bold">{t.sources}</legend>
                <ul className="flex flex-wrap gap-2">
                  {settings.sources.map((source) => (
                    <li className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-1 pe-1 ps-3 text-sm" key={source}>
                      {source}
                      <button aria-label={`${t.removeSource}: ${source}`} className="icon-button h-7 w-7 p-1" onClick={() => patch({ sources: settings.sources.filter((item) => item !== source) })} type="button"><X className="h-4 w-4" aria-hidden="true" /></button>
                    </li>
                  ))}
                </ul>
                <div className="flex max-w-md gap-2">
                  <input aria-label={t.addSource} className="form-control" maxLength={60} onChange={(event) => setNewSource(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addSource(); } }} value={newSource} />
                  <button className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" disabled={!newSource.trim() || settings.sources.length >= 30} onClick={addSource} type="button"><Plus className="inline h-4 w-4" aria-hidden="true" /> {t.addSource}</button>
                </div>
              </fieldset>

              {error && <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>}
              {saved && <p className="flex items-center gap-2 text-sm text-emerald-700" role="status"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />{t.savedOk}</p>}
              <button className="primary-button" disabled={saving} type="submit">
                {saving ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}{t.save}
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
