import { Stepper } from '../../shared/ui/Stepper';
import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { AlertCircle, CheckCircle2, Save } from '../../shared/ui/solidGlyphs';
import { AppIcon } from '../../shared/ui/AppIcon';
import { SettingToggleRow } from '../../shared/ui/SettingToggleRow';
import { ApiError, apiRequest } from '../../api/client';

// SUB-RENEW-01: Subscription settings → 6. Renewals and returning customers (owner approved on 2026-12-24). Every rule
// starts off, so selling is as it was: no sale is marked as a renewal, no returning-customer price and no dashboard
// card. The renewal list days moved here from the general section and keep their 7 days. The returning price itself
// is set per package in the package form. The section uses "إعدادات الاشتراكات" (subscription.settings.manage); only
// these fields are sent, so the other sections keep what they have.

export type RenewSettings = {
  renewAutoTag: boolean;
  expiringWindowDays: number;
  renewDashboardCard: boolean;
  returningDays: number;
};

const KEYS: (keyof RenewSettings)[] = ['renewAutoTag', 'expiringWindowDays', 'renewDashboardCard', 'returningDays'];

export function pickRenewSettings(s: RenewSettings): RenewSettings {
  return Object.fromEntries(KEYS.map((key) => [key, s[key]])) as RenewSettings;
}

const clamp = (value: string, min: number, max: number) => Math.max(min, Math.min(max, Math.trunc(Number(value) || 0)));

export default function RenewSettingsPanel({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const [settings, setSettings] = useState<RenewSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<RenewSettings>('/subscription-settings')
      .then((loaded) => { if (active) setSettings(pickRenewSettings(loaded)); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : t.loadFailed); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t.loadFailed]);

  function patch(change: Partial<RenewSettings>) {
    setSaved(false);
    setSettings((current) => (current ? { ...current, ...change } : current));
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      const loaded = await apiRequest<RenewSettings>('/subscription-settings', { method: 'PUT', body: settings });
      setSettings(pickRenewSettings(loaded));
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="renew-settings">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="renewSettings" variant="badge" />
        <div>
          <h2 className="text-lg font-black text-slate-950" id="renew-settings">{t.title}</h2>
          <p className="text-sm text-slate-500">{t.subtitle}</p>
        </div>
      </header>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{t.loading}</p>
      ) : !settings ? (
        <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>
      ) : (
        <>
          <fieldset className="rounded-2xl border border-slate-200 px-4 pt-3">
            <legend className="px-1 text-sm font-black text-slate-900">{t.renewalsTitle}</legend>
            <SettingToggleRow checked={settings.renewAutoTag} description={t.autoTagHint} isArabic={isArabic} label={t.autoTag} onChange={(on) => patch({ renewAutoTag: on })} />
            <div className="grid gap-1 border-b border-slate-100 py-3 text-sm font-bold text-slate-700">
              <label className="grid max-w-xs gap-1">{t.windowDays}
                <Stepper><input className="form-control" inputMode="numeric" max={90} min={1} name="expiringWindowDays" onChange={(e) => patch({ expiringWindowDays: clamp(e.target.value, 1, 90) })} type="number" value={settings.expiringWindowDays} /></Stepper>
              </label>
              <span className="text-xs font-normal text-slate-500">{t.windowHint}</span>
            </div>
            <SettingToggleRow checked={settings.renewDashboardCard} description={t.cardHint} isArabic={isArabic} label={t.card} onChange={(on) => patch({ renewDashboardCard: on })} />
          </fieldset>

          <fieldset className="space-y-2 rounded-2xl border border-slate-200 p-4">
            <legend className="px-1 text-sm font-black text-slate-900">{t.returningTitle}</legend>
            <label className="grid max-w-xs gap-1 text-sm font-bold text-slate-700">{t.returningDays}
              <Stepper><input className="form-control" inputMode="numeric" max={3650} min={0} name="returningDays" onChange={(e) => patch({ returningDays: clamp(e.target.value, 0, 3650) })} type="number" value={settings.returningDays} /></Stepper>
            </label>
            <p className="text-xs leading-6 text-slate-500">{settings.returningDays > 0 ? t.returningOn(settings.returningDays) : t.returningOff}</p>
            <p className="text-xs leading-6 text-slate-500">{t.returningPrice} <a className="font-bold text-slate-900 underline" href="#/plans">{t.openPlans}</a></p>
          </fieldset>

          <ul className="space-y-1 rounded-2xl bg-slate-50 p-3 text-xs leading-6 text-slate-600">
            <li>{t.noteList} <a className="font-bold text-slate-900 underline" href="#/club/expiring">{t.openList}</a></li>
            <li>{t.noteBell}</li>
            <li>{t.noteWhatsapp} <a className="font-bold text-slate-900 underline" href="#/marketing/whatsapp/automations">{t.openWhatsapp}</a></li>
            <li>{t.noteRoles}</li>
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
    title: p('التجديدات والعملاء العائدون', 'Renewals and returning customers'),
    subtitle: p('تمييز التجديد عن الاشتراك الجديد، وقائمة التجديدات، وسعر خاص للعضو الذي يعود بعد انقطاع، لكل الفروع.', 'Telling renewals from new subscriptions, the renewal list, and a special price for a member who comes back after a break, in every branch.'),
    renewalsTitle: p('التجديدات', 'Renewals'),
    autoTag: p('تمييز التجديد تلقائياً', 'Mark renewals automatically'),
    autoTagHint: p('بيع باقة لعضو كان لديه اشتراك سابق من نوع الباقة نفسه يُسجَّل «تجديد»، ويظهر في ملفه ويُعد في الإحصاءات منفصلاً عن الاشتراكات الجديدة.', 'A sale to a member who had a subscription of the same package type is marked "Renewal", shows on their profile and is counted apart from new subscriptions.'),
    windowDays: p('قائمة التجديدات تعرض الاشتراكات التي تنتهي خلال (أيام)', 'The renewal list shows subscriptions ending within (days)'),
    windowHint: p('تستخدمها قائمة «اشتراكات تنتهي قريباً» وتنبيه الجرس وبطاقة لوحة التحكم. من 1 إلى 90 يوماً، مثلاً 60.', 'Used by the expiring subscriptions list, the bell alert and the dashboard card. 1 to 90 days, for example 60.'),
    card: p('بطاقة التجديدات المستحقة في لوحة التحكم', 'Renewals due card on the dashboard'),
    cardHint: p('بطاقة في الإجراءات السريعة بعدد الاشتراكات التي تنتهي خلال هذه الأيام ولم تُجدَّد، وتفتح القائمة. تظهر لمن لديه صلاحية متابعة الاشتراكات المنتهية.', 'A quick-action card with the number of subscriptions ending within these days and not yet renewed; it opens the list. Shown to staff who may follow up expiring subscriptions.'),
    returningTitle: p('العميل العائد', 'Returning customer'),
    returningDays: p('أيام منذ انتهاء آخر اشتراك ليُعد العضو عائداً', 'Days since the last subscription ended to count as returning'),
    returningOff: p('0 يعني أن سعر العميل العائد متوقف.', '0 turns the returning-customer price off.'),
    returningOn: (days: number) => (ar ? `العضو الذي انتهى آخر اشتراك له منذ ${days} يوماً أو أكثر يُعد عائداً، ويملأ نموذج البيع سعر العائد للباقة، ويمكن البيع به دون صلاحية الخصم. السعر الأقل منه ما زال يحتاج صلاحية الخصم.` : `A member whose last subscription ended ${days} or more days ago counts as returning. The sell form fills the package's returning price, and staff may sell at it without the discount permission; a lower price still needs it.`),
    returningPrice: p('سعر العميل العائد يُحدد لكل باقة في نموذج الباقة، ويبقى فارغاً للباقات التي لا تريد لها سعراً خاصاً.', "The returning price is set per package in the package form; leave it empty for packages that should have none."),
    openPlans: p('فتح الباقات', 'Open packages'),
    noteList: p('قائمة التجديدات:', 'The renewal list:'),
    openList: p('اشتراكات تنتهي قريباً', 'Expiring subscriptions'),
    noteBell: p('تنبيه الجرس للاشتراكات التي تنتهي قريباً أو انتهت يُشغَّل ويُوقف من الإعدادات > التواصل والإشعارات > مركز التنبيهات.', 'The bell alert for subscriptions ending soon or ended is turned on and off in Settings > Communication and notifications > Notification centre.'),
    noteWhatsapp: p('رسالتا واتساب قبل انتهاء الاشتراك وبعد انتهائه موجودتان في أتمتة واتساب، وتعملان كما هما.', 'The WhatsApp messages before and after a subscription ends are in the WhatsApp automations and work as they are.'),
    openWhatsapp: p('أتمتة واتساب', 'WhatsApp automations'),
    noteRoles: p('التجديد التلقائي الذي يبيع الاشتراك التالي ويسجله ديناً على العضو غير مفعّل، لأنه قرار مالي.', 'An automatic renewal that sells the next subscription and records it as debt is not built, because it is a money decision.'),
    loading: p('جارٍ التحميل...', 'Loading...'),
    loadFailed: p('تعذر تحميل إعدادات التجديدات.', 'Could not load the renewal settings.'),
    saveFailed: p('تعذر حفظ إعدادات التجديدات.', 'Could not save the renewal settings.'),
    saved: p('حُفظت إعدادات التجديدات.', 'Renewal settings saved.'),
    save: p('حفظ', 'Save'),
  };
}
