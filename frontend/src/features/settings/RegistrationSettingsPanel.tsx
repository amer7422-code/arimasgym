import { useEffect, useState } from 'react';
import { AppIcon } from '../../shared/ui/AppIcon';
import { LoaderCircle } from 'lucide-react';
import { AlertCircle, CheckCircle2, Save } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';

// MEM-ADD-004: Settings → Customers and registration → Registration and identity. The rules that apply when a
// member is added. They are stored with the subscription settings (organisation-wide, subscription.settings.manage),
// and only these fields are sent, so this panel and the subscription settings page never overwrite each other.

type RegistrationRules = {
  requirePhoto: boolean;
  requireIdentity: boolean;
  requireGender: boolean;
  requireBirthDate: boolean;
  requireEmergencyContact: boolean;
  requireGuardianForMinors: boolean;
  // MEM-APP-PHOTO: members may change their own photo from the member app.
  memberPhotoSelfService: boolean;
};

const FIELDS: (keyof RegistrationRules)[] = ['requirePhoto', 'requireIdentity', 'requireGender', 'requireBirthDate', 'requireEmergencyContact'];

export default function RegistrationSettingsPanel({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const [rules, setRules] = useState<RegistrationRules | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<RegistrationRules>('/subscription-settings')
      .then((loaded) => { if (active) setRules(pick(loaded)); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : t.loadFailed); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t.loadFailed]);

  function change(key: keyof RegistrationRules, value: boolean) {
    setSaved(false);
    setRules((current) => (current ? { ...current, [key]: value } : current));
  }

  async function save() {
    if (!rules) return;
    setSaving(true);
    setError(null);
    try {
      setRules(pick(await apiRequest<RegistrationRules>('/subscription-settings', { method: 'PUT', body: rules })));
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="registration-settings">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="registration" variant="badge" />
        <div>
          <h2 className="text-lg font-black text-slate-950" id="registration-settings">{t.title}</h2>
          <p className="text-sm text-slate-500">{t.subtitle}</p>
        </div>
      </header>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{t.loading}</p>
      ) : !rules ? (
        <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>
      ) : (
        <>
          <fieldset className="space-y-2">
            <legend className="text-sm font-bold">{t.fields}</legend>
            <p className="text-xs text-slate-500">{t.fieldsHint}</p>
            {FIELDS.map((key) => (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 px-4 py-3" key={key}>
                <span className="text-sm font-bold text-slate-800">{t.labels[key]}</span>
                <div aria-label={t.labels[key]} className="flex rounded-xl border border-slate-200 p-0.5 text-xs font-bold" role="radiogroup">
                  {([[true, t.required], [false, t.optional]] as const).map(([value, name]) => (
                    <button aria-checked={rules[key] === value} className={`rounded-lg px-3 py-1.5 ${rules[key] === value ? 'bg-slate-900 text-white' : 'text-slate-600'}`} key={name} onClick={() => change(key, value)} role="radio" type="button">{name}</button>
                  ))}
                </div>
              </div>
            ))}
          </fieldset>

          <label className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200 px-4 py-3">
            <span>
              <span className="block text-sm font-bold text-slate-800">{t.labels.requireGuardianForMinors}</span>
              <span className="block text-xs text-slate-500">{t.guardianHint}</span>
            </span>
            <input checked={rules.requireGuardianForMinors} className="mt-1 h-5 w-5" onChange={(e) => change('requireGuardianForMinors', e.target.checked)} role="switch" type="checkbox" />
          </label>

          <label className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200 px-4 py-3">
            <span>
              <span className="block text-sm font-bold text-slate-800">{t.labels.memberPhotoSelfService}</span>
              <span className="block text-xs text-slate-500">{t.photoSelfServiceHint}</span>
            </span>
            <input checked={rules.memberPhotoSelfService} className="mt-1 h-5 w-5" name="memberPhotoSelfService" onChange={(e) => change('memberPhotoSelfService', e.target.checked)} role="switch" type="checkbox" />
          </label>

          {error && <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>}
          {saved && <p className="flex items-center gap-2 text-sm text-emerald-700" role="status"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />{t.saved}</p>}
          <button className="primary-button" disabled={saving} onClick={() => void save()} type="button">
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}{t.save}
          </button>
        </>
      )}
    </section>
  );
}

function pick(s: RegistrationRules): RegistrationRules {
  return {
    requirePhoto: s.requirePhoto, requireIdentity: s.requireIdentity, requireGender: s.requireGender,
    requireBirthDate: s.requireBirthDate, requireEmergencyContact: s.requireEmergencyContact, requireGuardianForMinors: s.requireGuardianForMinors,
    memberPhotoSelfService: s.memberPhotoSelfService ?? false,
  };
}

function text(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    title: p('التسجيل والهوية', 'Registration and identity'),
    subtitle: p('ما يُطلب من بيانات عند إضافة عضو جديد، في كل الفروع.', 'What is asked for when a new member is added, in every branch.'),
    fields: p('بيانات العضو عند الإضافة', 'Member details when adding'),
    fieldsHint: p('الاسم والهاتف إلزاميان دائماً. يمكن لمن لديه صلاحية التجاوز إكمال التسجيل بسبب مكتوب.', 'Name and phone are always required. Staff allowed to override can still save with a written reason.'),
    required: p('إلزامي', 'Required'),
    optional: p('اختياري', 'Optional'),
    labels: {
      requirePhoto: p('صورة العميل', 'Member photo'),
      requireIdentity: p('إثبات الهوية', 'Identity document'),
      requireGender: p('الجنس', 'Gender'),
      requireBirthDate: p('تاريخ الميلاد', 'Birth date'),
      requireEmergencyContact: p('جهة اتصال الطوارئ (الاسم والهاتف)', 'Emergency contact (name and phone)'),
      requireGuardianForMinors: p('ولي الأمر إلزامي لمن هم دون 18 سنة', 'A guardian is required under 18'),
      memberPhotoSelfService: p('السماح للعضو بتغيير صورته من تطبيق العملاء', 'Members may change their photo in the member app'),
    } as Record<keyof RegistrationRules, string>,
    photoSelfServiceHint: p('الصورة الجديدة تظهر للموظفين في ملف العضو وعند الدخول، وكل تغيير يُسجَّل.', 'The new photo shows to staff on the member profile and at the door, and every change is recorded.'),
    guardianHint: p('لا يمكن تجاوزه. الباقات التي تتطلب ولي أمر تُحدَّد من نموذج الباقة.', 'Cannot be overridden. Packages that need a guardian are set on the package form.'),
    save: p('حفظ', 'Save'),
    saved: p('تم الحفظ.', 'Saved.'),
    loading: p('جارٍ التحميل…', 'Loading…'),
    loadFailed: p('تعذر تحميل الإعدادات.', 'Could not load the settings.'),
    saveFailed: p('تعذر الحفظ.', 'Could not save.'),
  };
}
