import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { AlertCircle, CheckCircle2, Info, Save } from '../../shared/ui/solidGlyphs';
import { AppIcon } from '../../shared/ui/AppIcon';
import { SettingToggleRow } from '../../shared/ui/SettingToggleRow';
import { ApiError, apiRequest } from '../../api/client';

// SUB-PLANS-01: Subscription settings → 9. Package policy, matching the owner's reference "سياسة الباقات" (Dec 24).
// The defaults keep today's behaviour: the add-member form shows the package types first, and no two subscriptions
// of a member overlap. Only these fields are sent, so the other sections keep what they have.

export type PlanPolicySettings = {
  planTypesFirst: boolean;
  overlapByType: boolean;
  // PKG-DAYS-01: packages may limit attendance days.
  visitDaysEnabled: boolean;
  // FIT-PLANS-01: a sale gives the package's workout and meal template, and members see their plans in their app.
  assignPlanTemplates: boolean;
  memberAppFitnessPlans: boolean;
};

const KEYS: (keyof PlanPolicySettings)[] = ['planTypesFirst', 'overlapByType', 'visitDaysEnabled', 'assignPlanTemplates', 'memberAppFitnessPlans'];

export function pickPlanPolicySettings(s: PlanPolicySettings): PlanPolicySettings {
  return Object.fromEntries(KEYS.map((key) => [key, s[key]])) as PlanPolicySettings;
}

export default function PlanPolicySettingsPanel({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const [settings, setSettings] = useState<PlanPolicySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<PlanPolicySettings>('/subscription-settings')
      .then((loaded) => { if (active) setSettings(pickPlanPolicySettings(loaded)); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : t.loadFailed); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t.loadFailed]);

  function patch(change: Partial<PlanPolicySettings>) {
    setSaved(false);
    setSettings((current) => (current ? { ...current, ...change } : current));
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      const loaded = await apiRequest<PlanPolicySettings>('/subscription-settings', { method: 'PUT', body: settings });
      setSettings(pickPlanPolicySettings(loaded));
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="plan-policy-settings">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="planPolicySettings" variant="badge" />
        <div>
          <h2 className="text-lg font-black text-slate-950" id="plan-policy-settings">{t.title}</h2>
          <p className="text-sm text-slate-500">{t.subtitle}</p>
        </div>
      </header>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{t.loading}</p>
      ) : !settings ? (
        <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>
      ) : (
        <>
          <p className="flex items-start gap-2 rounded-2xl bg-sky-50 p-3 text-sm leading-7 text-slate-600"><Info className="mt-1.5 h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />{t.intro}</p>

          <div className="rounded-2xl border border-slate-200 px-4">
            <SettingToggleRow checked={settings.planTypesFirst} description={t.typesFirstHint} isArabic={isArabic} label={t.typesFirst} onChange={(on) => patch({ planTypesFirst: on })} />
            <SettingToggleRow checked={settings.assignPlanTemplates} description={t.templatesHint} isArabic={isArabic} label={t.templates} onChange={(on) => patch({ assignPlanTemplates: on })} />
            <SettingToggleRow checked={settings.overlapByType} description={t.overlapHint} isArabic={isArabic} label={t.overlap} onChange={(on) => patch({ overlapByType: on })} />
            <SettingToggleRow checked={settings.visitDaysEnabled} description={t.visitDaysHint} isArabic={isArabic} label={t.visitDays} onChange={(on) => patch({ visitDaysEnabled: on })} />
            <SettingToggleRow checked={settings.memberAppFitnessPlans} description={t.memberPlansHint} isArabic={isArabic} label={t.memberPlans} onChange={(on) => patch({ memberAppFitnessPlans: on })} />
          </div>

          <ul className="space-y-1 rounded-2xl bg-slate-50 p-3 text-xs leading-6 text-slate-600">
            <li>{t.notePrice}</li>
            <li>{t.noteTypes} <a className="font-bold text-slate-900 underline" href="#/plans">{t.openPlans}</a></li>
            <li>{t.noteDoor}</li>
          </ul>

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

function text(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    title: p('سياسة الباقات', 'Package policy'),
    subtitle: p('كيف تُعرض الباقات عند التسجيل، وكيف تتجاور اشتراكات العضو الواحد، لكل الفروع.', 'How packages are shown when a member is added, and how one member’s subscriptions sit together, in every branch.'),
    intro: p('تحكم في عرض الباقات وترتيب الاشتراكات التابعة لنوع الباقة نفسه.', 'Control how packages are shown and how subscriptions of the same package type are ordered.'),
    typesFirst: p('فصل أنواع الباقات عند إضافة سجل جديد', 'Separate package types when adding a new record'),
    typesFirstHint: p('عند التفعيل، يعرض اختيار الباقة أنواع الباقات أولاً كبطاقات، ثم يرشّح الباقات حسب النوع المحدد. عند الإيقاف تظهر كل الباقات في قائمة واحدة مقسّمة حسب النوع.', 'On, the package choice shows the package types first as cards, then the packages of the chosen type. Off, every package shows in one list grouped by type.'),
    templates: p('تعيين قوالب الباقة تلقائياً', 'Assign package templates automatically'),
    templatesHint: p('عند التفعيل، يحصل العضو على نسخة من قالبي التمارين والوجبات المحددين في الباقة فور اشتراكه، إلا إن كانت له خطة جارية من النوع نفسه. تختار القالبين من صفحة تعديل الباقة.', 'On, a member gets a copy of the package’s workout and meal template on subscribing, unless a plan of that kind is already running. Choose the templates on the package’s edit page.'),
    overlap: p('منع تداخل اشتراكات نفس النوع', 'Prevent overlap within the same type'),
    overlapHint: p('عند التفعيل، يمكن للعضو أن يجمع اشتراكات من أنواع باقات مختلفة في الوقت نفسه، مثل الجيم والتدريب الشخصي، ويبدأ الاشتراك الجديد من نفس نوع الباقة بعد انتهاء الاشتراك النشط الحالي. عند الإيقاف لا يتداخل أي اشتراكين للعضو، كما هو الآن.', 'On, a member may hold subscriptions of different package types at once, such as gym and personal training, and a new subscription of the same type starts after the current one ends. Off, no two subscriptions of a member overlap, as now.'),
    visitDays: p('عدد أيام الحضور في الباقات', 'Attendance-day limits on packages'),
    visitDaysHint: p('عند التفعيل، يمكن أن تحدد لكل باقة عدد أيام الحضور في الأسبوع أو الشهر أو طوال الاشتراك، ويمنع الباب الدخول بعد استخدامها. الباقات التي لم تحدد لها عدداً تبقى بلا حد. عند الإيقاف يختفي الحقل من الباقة ولا تُحسب الأيام.', 'On, each package may set how many days the member attends per week, per month or over the subscription, and the door refuses entry once they are used. Packages without a number stay unlimited. Off, the package form hides the field and no days are counted.'),
    memberPlans: p('إظهار الخطط في تطبيق الأعضاء', 'Show plans in the member app'),
    memberPlansHint: p('عند التفعيل، يرى العضو خططه الجارية للتمارين والتغذية في تطبيق الأعضاء عند توفره. عند الإيقاف تبقى للموظفين فقط.', 'On, members see their running workout and meal plans in the member app once it is available. Off, only staff see them.'),
    notePrice: p('تغيير سعر الباقة يطبَّق على المبيعات الجديدة فقط، والاشتراكات القائمة تبقى بسعرها.', 'A package price change applies to new sales only; existing subscriptions keep their price.'),
    noteTypes: p('أنواع الباقات وتحديد باقات التدريب الشخصي تُضبط من صفحة الباقات.', 'Package types, and which of them are personal training, are set on the packages page.'),
    openPlans: p('فتح الباقات', 'Open packages'),
    noteDoor: p('إن كان للعضو اشتراكان صالحان اليوم، يُستخدم عند الباب الذي ينتهي أولاً.', 'When a member has two subscriptions valid today, the door uses the one that ends first.'),
    loading: p('جارٍ التحميل...', 'Loading...'),
    loadFailed: p('تعذر تحميل سياسة الباقات.', 'Could not load the package policy.'),
    saveFailed: p('تعذر حفظ سياسة الباقات.', 'Could not save the package policy.'),
    saved: p('حُفظت سياسة الباقات.', 'Package policy saved.'),
    save: p('حفظ', 'Save'),
  };
}
