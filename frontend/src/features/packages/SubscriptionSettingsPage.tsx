import { Stepper } from '../../shared/ui/Stepper';
import { ForwardChevron } from '../../shared/ui/DirectionIcons';
import AppIcon, { type AppIconName } from '../../shared/ui/AppIcon';
import { PageIcon } from '../../shared/ui/PageIcon';
import { PhoneBackButton, showFromTop } from '../../shared/ui/PhoneBackButton';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LoaderCircle, Plus, X } from 'lucide-react';
import { AlertCircle, CheckCircle2, Save } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { packagesApi, type PackageType } from './packagesApi';
import FreezeSettingsPanel from './FreezeSettingsPanel';
import TransferSettingsPanel from './TransferSettingsPanel';
import CancelSettingsPanel from './CancelSettingsPanel';
import RenewSettingsPanel from './RenewSettingsPanel';
import InstalmentSettingsPanel from './InstalmentSettingsPanel';
import ChangeSettingsPanel from './ChangeSettingsPanel';
import StartSettingsPanel from './StartSettingsPanel';
import PlanPolicySettingsPanel from './PlanPolicySettingsPanel';
import ReasonsSettingsPanel from './ReasonsSettingsPanel';
import InvitePolicySettingsPanel from './InvitePolicySettingsPanel';
import PointsSettingsPanel from './PointsSettingsPanel';

// MEM-ADD-001: organisation-wide rules for selling subscriptions. Section 1 (general rules), section 2 (freezing,
// SUB-FREEZE-01), section 3 (transfers between members, SUB-TRANSFER-01) and section 4 (upgrade and change between
// packages, SUB-CHANGE-01) are live; the other sections are listed so the owner can see what comes next, and open
// nothing yet.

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

// SUB-INST-01: 7. Instalments and debt is built; SUB-START-01 (8) and SUB-PLANS-01 (9) followed, so the sections
// still to come start at 10.
const LATER_SECTIONS_AR = [
  'الحضور والدخول', 'الحصص والجلسات', 'العروض والخصومات', 'الإشعارات', 'الأجهزة والبوابات', 'التقارير',
];
const LATER_SECTIONS_EN = [
  'Attendance and entry', 'Classes and sessions', 'Offers and discounts', 'Notifications', 'Devices and gates', 'Reports',
];

type SectionId = 'general' | 'freeze' | 'transfer' | 'change' | 'cancel' | 'renew' | 'instalments' | 'start' | 'plans' | 'reasons' | 'invites' | 'points';

/** APPLE-08: the drawing before each name in the list. A new section has to choose one, or the type check fails. */
const SECTION_ICONS: Readonly<Record<SectionId, AppIconName>> = {
  general: 'subscriptionSettings',
  freeze: 'freezeSettings',
  transfer: 'transferSettings',
  change: 'changeSettings',
  cancel: 'cancelSettings',
  renew: 'renewSettings',
  instalments: 'instalmentSettings',
  start: 'startSettings',
  plans: 'planPolicySettings',
  reasons: 'reasonSettings',
  invites: 'invitePolicySettings',
  points: 'pointsSettings',
};

export default function SubscriptionSettingsPage({ isArabic }: Props) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [types, setTypes] = useState<PackageType[]>([]);
  const [newSource, setNewSource] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // SUB-FREEZE-01: which section the page shows.
  const [section, setSection] = useState<SectionId>('general');
  // SET-PHONE-01: a narrow screen shows the list of sections or the open section, one at a time.
  const [listShown, setListShown] = useState(true);
  const top = useRef<HTMLDivElement>(null);

  const t = {
    eyebrow: isArabic ? 'الباقات' : 'PACKAGES',
    title: isArabic ? 'إعدادات الاشتراكات' : 'Subscription settings',
    description: isArabic ? 'قواعد بيع الاشتراكات لكل الفروع. تُطبَّق عند إضافة عضو جديد.' : 'Rules for selling subscriptions in every branch. They apply when a new member is added.',
    general: isArabic ? 'القواعد العامة' : 'General rules',
    freeze: isArabic ? 'التجميد' : 'Freezing',
    transfer: isArabic ? 'التحويل بين الأعضاء' : 'Transfers between members',
    change: isArabic ? 'الترقية والتغيير بين الباقات' : 'Upgrade and change between packages',
    cancel: isArabic ? 'الاسترداد والإلغاء' : 'Refunds and cancellations',
    renew: isArabic ? 'التجديدات والعملاء العائدون' : 'Renewals and returning customers',
    instalments: isArabic ? 'الأقساط والمديونية' : 'Instalments and debt',
    start: isArabic ? 'البداية وأول حضور' : 'Start and first attendance',
    plans: isArabic ? 'سياسة الباقات' : 'Package policy',
    reasons: isArabic ? 'أسباب التغييرات المالية' : 'Reasons for financial changes',
    invites: isArabic ? 'سياسة الدعوات' : 'Invitation policy',
    points: isArabic ? 'المكافآت والنقاط' : 'Rewards and points',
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
    videoUrl: isArabic ? 'رابط فيديو الشرح للموظفين (https)' : 'Staff walkthrough video link (https)',
    savedOk: isArabic ? 'تم حفظ الإعدادات.' : 'Settings saved.',
    loading: isArabic ? 'جارٍ التحميل…' : 'Loading…',
    registrationMoved: isArabic ? 'إثبات الهوية وولي الأمر والصورة والبيانات الإلزامية عند إضافة عضو: الإعدادات ← العملاء والتسجيل ← التسجيل والهوية.' : 'Identity, guardian, photo and required details for a new member: Settings → Customers and registration → Registration and identity.',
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
      // Registration rules (identity, guardian, photo, required details) are saved from Settings → Customers and registration.
      const { subscriptionOptional, ptRequiresGymMembership, ptMinAge, ptPlanTypeIds, sources } = settings;
      const body = {
        subscriptionOptional, ptRequiresGymMembership, ptMinAge, ptPlanTypeIds, sources,
        healthProfileMode: settings.healthProfileMode, defaultFollowUpDays: settings.defaultFollowUpDays,
        helpVideoUrl: settings.helpVideoUrl ?? '', trainerCapacity: settings.trainerCapacity,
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
        <h1 className="mt-2 text-2xl font-black text-slate-950"><PageIcon name="subscriptionSettings" />{t.title}</h1>
        <p className="mt-2 text-sm leading-7 text-slate-500">{t.description}</p>
      </header>

      <div className="scroll-mt-24 grid items-start gap-5 lg:grid-cols-[16rem_minmax(0,1fr)]" ref={top}>
        {!listShown && (
          <div className="lg:hidden">
            <PhoneBackButton label={isArabic ? 'كل الأقسام' : 'All sections'} onClick={() => { setListShown(true); showFromTop(top.current, 'lg'); }} wideFrom="lg" />
          </div>
        )}
        <nav aria-label={t.title} className={`rounded-3xl border border-slate-200 bg-white p-3 shadow-sm ${listShown ? '' : 'max-lg:hidden'}`}>
          <ol className="space-y-1 text-sm">
            {([['general', t.general], ['freeze', t.freeze], ['transfer', t.transfer], ['change', t.change], ['cancel', t.cancel], ['renew', t.renew], ['instalments', t.instalments], ['start', t.start], ['plans', t.plans], ['reasons', t.reasons], ['invites', t.invites], ['points', t.points]] as const).map(([id, name], index) => (
              <li key={id}>
                <button
                  aria-current={section === id ? 'page' : undefined}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-start font-bold ${section === id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'}`}
                  onClick={() => { setSection(id); setListShown(false); showFromTop(top.current, 'lg'); }}
                  type="button"
                >
                  <span className="settings-row-name"><AppIcon className="settings-row-icon" iconClassName="h-4 w-4" name={SECTION_ICONS[id]} variant="badge" /><span>{index + 1}. {name}</span></span>
                  <ForwardChevron className="settings-row-chevron h-4 w-4" />
                </button>
              </li>
            ))}
            {later.map((name, index) => (
              <li key={name}>
                <span className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-slate-400">
                  <span>{index + 13}. {name}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold">{t.later}</span>
                </span>
              </li>
            ))}
          </ol>
        </nav>

        <div className={`min-w-0 ${listShown ? 'max-lg:hidden' : ''}`}>
        {section === 'freeze' ? <FreezeSettingsPanel isArabic={isArabic} /> : section === 'transfer' ? <TransferSettingsPanel isArabic={isArabic} /> : section === 'change' ? <ChangeSettingsPanel isArabic={isArabic} /> : section === 'cancel' ? <CancelSettingsPanel isArabic={isArabic} /> : section === 'renew' ? <RenewSettingsPanel isArabic={isArabic} /> : section === 'instalments' ? <InstalmentSettingsPanel isArabic={isArabic} /> : section === 'start' ? <StartSettingsPanel isArabic={isArabic} /> : section === 'plans' ? <PlanPolicySettingsPanel isArabic={isArabic} /> : section === 'reasons' ? <ReasonsSettingsPanel isArabic={isArabic} /> : section === 'invites' ? <InvitePolicySettingsPanel isArabic={isArabic} /> : section === 'points' ? <PointsSettingsPanel isArabic={isArabic} /> : (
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
                  ['ptRequiresGymMembership', t.ptGym],
                ] as const).map(([key, label]) => (
                  <label className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 px-4 py-3" key={key}>
                    <span className="text-sm font-bold text-slate-800">{label}</span>
                    <input checked={settings[key]} className="h-5 w-5" onChange={(event) => patch({ [key]: event.target.checked } as Partial<Settings>)} role="switch" type="checkbox" />
                  </label>
                ))}
              </div>

              <p className="rounded-2xl bg-slate-50 p-3 text-xs text-slate-600">{t.registrationMoved}</p>

              <div className="grid gap-4 md:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-sm font-bold">{t.healthMode}</span>
                  <select className="form-control" onChange={(event) => patch({ healthProfileMode: event.target.value as Settings['healthProfileMode'] })} value={settings.healthProfileMode}>
                    {(['OFF', 'OPTIONAL', 'REQUIRED'] as const).map((mode) => <option key={mode} value={mode}>{t.healthModes[mode]}</option>)}
                  </select>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-bold">{t.followUpDays}</span>
                  <Stepper><input className="form-control" max={365} min={0} onChange={(event) => patch({ defaultFollowUpDays: event.target.value === '' ? null : Math.max(0, Math.min(365, Number(event.target.value) || 0)) })} placeholder="—" type="number" value={settings.defaultFollowUpDays ?? ''} /></Stepper>
                  <span className="text-xs text-slate-500">{t.followUpDaysHint}</span>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-bold">{t.trainerCapacity}</span>
                  <Stepper><input className="form-control" max={1000} min={1} onChange={(event) => patch({ trainerCapacity: Math.max(1, Math.min(1000, Number(event.target.value) || 1)) })} type="number" value={settings.trainerCapacity} /></Stepper>
                  <span className="text-xs text-slate-500">{t.trainerCapacityHint}</span>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-bold">{t.videoUrl}</span>
                  <input className="form-control" dir="ltr" maxLength={500} onChange={(event) => patch({ helpVideoUrl: event.target.value })} pattern="https://.+" placeholder="https://" type="url" value={settings.helpVideoUrl ?? ''} />
                </label>
              </div>

              <label className="block max-w-xs space-y-1.5">
                <span className="text-sm font-bold">{t.ptMinAge}</span>
                <Stepper><input className="form-control" max={99} min={0} onChange={(event) => patch({ ptMinAge: Math.max(0, Math.min(99, Number(event.target.value) || 0)) })} type="number" value={settings.ptMinAge} /></Stepper>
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
        )}
        </div>
      </div>
    </div>
  );
}
