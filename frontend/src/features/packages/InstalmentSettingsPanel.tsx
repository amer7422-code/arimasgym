import { Stepper } from '../../shared/ui/Stepper';
import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { AlertCircle, CheckCircle2, Save } from '../../shared/ui/solidGlyphs';
import { AppIcon } from '../../shared/ui/AppIcon';
import { SettingToggleRow } from '../../shared/ui/SettingToggleRow';
import { ApiError, apiRequest } from '../../api/client';

// SUB-INST-01: Subscription settings → 7. Instalments and debt, phase 1 (owner approved on 2026-12-24). Everything
// starts off, so selling is as it was: a partial payment leaves the rest as debt with no schedule. Turned on, staff
// with "البيع بالتقسيط" sell a package with a first payment now and the rest in dated instalments. SUB-INST-02 adds the
// steps for a late instalment (grace days, follow-up, booking block, entry stop), each off. The section uses "إعدادات الاشتراكات" (subscription.settings.manage); only these
// fields are sent, so the other sections keep what they have.

export type InstalmentSettings = {
  instalmentsEnabled: boolean;
  instalmentMaxCount: number;
  instalmentIntervalDays: number;
  instalmentMinFirstType: 'FIXED' | 'PERCENT';
  instalmentMinFirstValue: string;
  instalmentEarlyPay: boolean;
  instalmentBell: boolean;
  instalmentRemindDays: number;
  instalmentOverdueBanner: boolean;
  instalmentGraceDays: number;
  instalmentFollowUp: boolean;
  instalmentFollowUpDays: number;
  instalmentBookingBlock: boolean;
  instalmentBookingBlockDays: number;
  instalmentEntryStop: boolean;
  instalmentEntryStopDays: number;
};

const KEYS: (keyof InstalmentSettings)[] = [
  'instalmentsEnabled', 'instalmentMaxCount', 'instalmentIntervalDays', 'instalmentMinFirstType', 'instalmentMinFirstValue',
  'instalmentEarlyPay', 'instalmentBell', 'instalmentRemindDays', 'instalmentOverdueBanner', 'instalmentGraceDays',
  'instalmentFollowUp', 'instalmentFollowUpDays', 'instalmentBookingBlock', 'instalmentBookingBlockDays',
  'instalmentEntryStop', 'instalmentEntryStopDays',
];

export function pickInstalmentSettings(s: InstalmentSettings): InstalmentSettings {
  return Object.fromEntries(KEYS.map((key) => [key, s[key]])) as InstalmentSettings;
}

const clamp = (value: string, min: number, max: number) => Math.max(min, Math.min(max, Math.trunc(Number(value) || 0)));
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

export default function InstalmentSettingsPanel({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const [settings, setSettings] = useState<InstalmentSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<InstalmentSettings>('/subscription-settings')
      .then((loaded) => { if (active) setSettings(pickInstalmentSettings(loaded)); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : t.loadFailed); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t.loadFailed]);

  function patch(change: Partial<InstalmentSettings>) {
    setSaved(false);
    setSettings((current) => (current ? { ...current, ...change } : current));
  }

  const valueOk = settings ? MONEY.test(settings.instalmentMinFirstValue) && !(settings.instalmentMinFirstType === 'PERCENT' && Number(settings.instalmentMinFirstValue) > 100) : false;

  async function save() {
    if (!settings || !valueOk) return;
    setSaving(true);
    setError(null);
    try {
      const body = { ...settings, instalmentMinFirstValue: Number(settings.instalmentMinFirstValue).toFixed(2) };
      const loaded = await apiRequest<InstalmentSettings>('/subscription-settings', { method: 'PUT', body });
      setSettings(pickInstalmentSettings(loaded));
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="instalment-settings">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="instalmentSettings" variant="badge" />
        <div>
          <h2 className="text-lg font-black text-slate-950" id="instalment-settings">{t.title}</h2>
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
            <legend className="px-1 text-sm font-black text-slate-900">{t.plansTitle}</legend>
            <SettingToggleRow checked={settings.instalmentsEnabled} description={t.enabledHint} isArabic={isArabic} label={t.enabled} onChange={(on) => patch({ instalmentsEnabled: on })} />
            <div className="grid gap-3 border-b border-slate-100 py-3 text-sm font-bold text-slate-700 sm:grid-cols-2">
              <label className="grid gap-1">{t.maxCount}
                <Stepper><input className="form-control" inputMode="numeric" max={24} min={2} name="instalmentMaxCount" onChange={(e) => patch({ instalmentMaxCount: clamp(e.target.value, 2, 24) })} type="number" value={settings.instalmentMaxCount} /></Stepper>
              </label>
              <label className="grid gap-1">{t.interval}
                <Stepper><input className="form-control" inputMode="numeric" max={365} min={1} name="instalmentIntervalDays" onChange={(e) => patch({ instalmentIntervalDays: clamp(e.target.value, 1, 365) })} type="number" value={settings.instalmentIntervalDays} /></Stepper>
              </label>
              <span className="text-xs font-normal text-slate-500 sm:col-span-2">{t.countHint(settings.instalmentMaxCount, settings.instalmentIntervalDays)}</span>
            </div>
            <SettingToggleRow checked={settings.instalmentEarlyPay} description={t.earlyHint} isArabic={isArabic} label={t.early} onChange={(on) => patch({ instalmentEarlyPay: on })} />
          </fieldset>

          <fieldset className="space-y-2 rounded-2xl border border-slate-200 p-4">
            <legend className="px-1 text-sm font-black text-slate-900">{t.minTitle}</legend>
            <div className="grid gap-3 text-sm font-bold text-slate-700 sm:grid-cols-2">
              <label className="grid gap-1">{t.minType}
                <select className="form-control" name="instalmentMinFirstType" onChange={(e) => patch({ instalmentMinFirstType: e.target.value === 'PERCENT' ? 'PERCENT' : 'FIXED' })} value={settings.instalmentMinFirstType}>
                  <option value="FIXED">{t.fixed}</option>
                  <option value="PERCENT">{t.percent}</option>
                </select>
              </label>
              <label className="grid gap-1">{settings.instalmentMinFirstType === 'PERCENT' ? t.minPercent : t.minAmount}
                <input aria-invalid={!valueOk} className="form-control" inputMode="decimal" name="instalmentMinFirstValue" onChange={(e) => patch({ instalmentMinFirstValue: e.target.value.trim() })} value={settings.instalmentMinFirstValue} />
              </label>
            </div>
            {!valueOk && <p className="text-xs font-bold text-rose-700" role="alert">{settings.instalmentMinFirstType === 'PERCENT' ? t.badPercent : t.badAmount}</p>}
            <p className="text-xs leading-6 text-slate-500">{t.minHint} <a className="font-bold text-slate-900 underline" href="#/plans">{t.openPlans}</a></p>
          </fieldset>

          <fieldset className="rounded-2xl border border-slate-200 px-4 pt-3">
            <legend className="px-1 text-sm font-black text-slate-900">{t.alertsTitle}</legend>
            <SettingToggleRow checked={settings.instalmentBell} description={t.bellHint} isArabic={isArabic} label={t.bell} onChange={(on) => patch({ instalmentBell: on })} />
            <div className="grid gap-1 border-b border-slate-100 py-3 text-sm font-bold text-slate-700">
              <label className="grid max-w-xs gap-1">{t.remindDays}
                <Stepper><input className="form-control" inputMode="numeric" max={60} min={0} name="instalmentRemindDays" onChange={(e) => patch({ instalmentRemindDays: clamp(e.target.value, 0, 60) })} type="number" value={settings.instalmentRemindDays} /></Stepper>
              </label>
              <span className="text-xs font-normal text-slate-500">{t.remindHint}</span>
            </div>
            <SettingToggleRow checked={settings.instalmentOverdueBanner} description={t.bannerHint} isArabic={isArabic} label={t.banner} onChange={(on) => patch({ instalmentOverdueBanner: on })} />
          </fieldset>

          <fieldset className="rounded-2xl border border-slate-200 px-4 pt-3">
            <legend className="px-1 text-sm font-black text-slate-900">{t.lateTitle}</legend>
            <div className="grid gap-1 border-b border-slate-100 py-3 text-sm font-bold text-slate-700">
              <label className="grid max-w-xs gap-1">{t.graceDays}
                <Stepper><input className="form-control" inputMode="numeric" max={60} min={0} name="instalmentGraceDays" onChange={(e) => patch({ instalmentGraceDays: clamp(e.target.value, 0, 60) })} type="number" value={settings.instalmentGraceDays} /></Stepper>
              </label>
              <span className="text-xs font-normal text-slate-500">{t.graceHint}</span>
            </div>
            <LateStep checked={settings.instalmentFollowUp} days={settings.instalmentFollowUpDays} description={t.followUpHint} isArabic={isArabic} label={t.followUp} max={90} name="instalmentFollowUpDays" onChecked={(on) => patch({ instalmentFollowUp: on })} onDays={(days) => patch({ instalmentFollowUpDays: days })} daysLabel={t.lateDays} />
            <LateStep checked={settings.instalmentBookingBlock} days={settings.instalmentBookingBlockDays} description={t.bookingHint} isArabic={isArabic} label={t.booking} max={180} name="instalmentBookingBlockDays" onChecked={(on) => patch({ instalmentBookingBlock: on })} onDays={(days) => patch({ instalmentBookingBlockDays: days })} daysLabel={t.lateDays} />
            <LateStep checked={settings.instalmentEntryStop} days={settings.instalmentEntryStopDays} description={t.entryHint} isArabic={isArabic} label={t.entry} max={365} name="instalmentEntryStopDays" onChecked={(on) => patch({ instalmentEntryStop: on })} onDays={(days) => patch({ instalmentEntryStopDays: days })} daysLabel={t.lateDays} />
          </fieldset>

          <ul className="space-y-1 rounded-2xl bg-slate-50 p-3 text-xs leading-6 text-slate-600">
            <li>{t.noteRoles}</li>
            <li>{t.noteWhatsapp} <a className="font-bold text-slate-900 underline" href="#/marketing/whatsapp/automations">{t.openWhatsapp}</a></li>
            <li>{t.noteEntry} <a className="font-bold text-slate-900 underline" href="#/settings">{t.openSettings}</a></li>
            <li>{t.noteLater}</li>
          </ul>

          {error && <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>}
          {saved && <p className="flex items-center gap-2 text-sm text-emerald-700" role="status"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />{t.saved}</p>}
          <button className="primary-button" disabled={saving || !valueOk} onClick={() => void save()} type="button">
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}{t.save}
          </button>
        </>
      )}
    </section>
  );
}

// One step for a late instalment: its switch, and the late days (after the grace days) that start it.
function LateStep(props: {
  checked: boolean; days: number; description: string; isArabic: boolean; label: string; daysLabel: string; max: number; name: string;
  onChecked: (on: boolean) => void; onDays: (days: number) => void;
}) {
  return (
    <div className="border-b border-slate-100 pb-3">
      <SettingToggleRow checked={props.checked} description={props.description} isArabic={props.isArabic} label={props.label} onChange={props.onChecked} />
      <label className="grid max-w-xs gap-1 text-sm font-bold text-slate-700">{props.daysLabel}
        <Stepper><input className="form-control" disabled={!props.checked} inputMode="numeric" max={props.max} min={1} name={props.name} onChange={(e) => props.onDays(clamp(e.target.value, 1, props.max))} type="number" value={props.days} /></Stepper>
      </label>
    </div>
  );
}

function text(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    title: p('الأقساط والمديونية', 'Instalments and debt'),
    subtitle: p('بيع الباقة بدفعة أولى الآن والباقي على أقساط بتواريخ استحقاق، مع التذكير والتنبيهات، لكل الفروع.', 'Selling a package with a first payment now and the rest in dated instalments, with reminders and alerts, in every branch.'),
    plansTitle: p('خطط التقسيط', 'Instalment plans'),
    enabled: p('السماح بالبيع بالتقسيط', 'Allow selling on instalments'),
    enabledHint: p('عند تشغيله يختار الموظف في نموذج البيع «بالتقسيط»، فيدفع العضو الدفعة الأولى الآن ويُقسَّم الباقي على أقساط تظهر في ملفه. الفاتورة تبقى بالسعر كاملاً.', 'When on, staff pick "on instalments" in the sell form: the member pays the first payment now and the rest is split into instalments shown on their profile. The invoice keeps the full price.'),
    maxCount: p('أقصى عدد للأقساط مع الدفعة الأولى', 'Most instalments, first payment included'),
    interval: p('الأيام بين كل قسط وآخر', 'Days between two instalments'),
    countHint: (count: number, days: number) => (ar ? `مثلاً: ${count} أقساط، قسط كل ${days} يوماً. يمكن للموظف تعديل التواريخ والمبالغ قبل البيع.` : `For example ${count} instalments, one every ${days} days. Staff can change the dates and amounts before selling.`),
    early: p('السماح بدفع القسط قبل موعده', 'Allow paying an instalment early'),
    earlyHint: p('عند إيقافه لا تُسدد الدفعة إلا ما استحق حتى اليوم؛ الدفع الموجه للاشتراك يُرفض، والزائد من الدفع العام يبقى رصيداً للعضو.', 'When off, a payment settles only what is due by today: a payment aimed at the subscription is refused, and the rest of a general payment stays as the member\'s credit.'),
    minTitle: p('الحد الأدنى للدفعة الأولى', 'Minimum first payment'),
    minType: p('نوع الحد الأدنى', 'Minimum type'),
    fixed: p('مبلغ ثابت', 'Fixed amount'),
    percent: p('نسبة من السعر', 'Percent of the price'),
    minAmount: p('المبلغ (0 يعني بلا حد)', 'Amount (0 = no minimum)'),
    minPercent: p('النسبة % (0 يعني بلا حد)', 'Percent (0 = no minimum)'),
    badAmount: p('اكتب مبلغاً صحيحاً، مثل 100000 أو 2500.50.', 'Enter a valid amount, like 100000 or 2500.50.'),
    badPercent: p('اكتب نسبة من 0 إلى 100.', 'Enter a percent from 0 to 100.'),
    minHint: p('لكل باقة أن تحدد حدها الخاص في نموذج الباقة، ويُستخدم هذا الحد للباقات التي لم تحدد شيئاً.', 'Each package can set its own minimum in the package form; this one applies to packages that set none.'),
    openPlans: p('فتح الباقات', 'Open packages'),
    alertsTitle: p('التذكير والتنبيهات', 'Reminders and alerts'),
    bell: p('تنبيه الجرس للأقساط القادمة والمتأخرة', 'Bell alerts for upcoming and overdue instalments'),
    bellHint: p('يظهر في الجرس لمن يتابع الاشتراكات المنتهية: قسط يستحق خلال أيام التذكير، وقسط تأخر عن موعده.', 'Shown in the bell to staff who follow up expiring subscriptions: an instalment due within the reminder days, and one past its due day.'),
    remindDays: p('التذكير قبل الاستحقاق بـ (أيام)', 'Remind before the due day (days)'),
    remindHint: p('تستخدمها الجرس ورسالة واتساب «تذكير بقسط قادم». من 0 إلى 60 يوماً.', 'Used by the bell and the "Upcoming instalment reminder" WhatsApp message. 0 to 60 days.'),
    banner: p('شريط تحذير الأقساط المتأخرة في لوحة التحكم', 'Overdue instalments warning bar on the dashboard'),
    bannerHint: p('شريط فوق البحث في لوحة التحكم بعدد الأقساط المتأخرة ومبلغها في الفرع، لمن يرى البيانات المالية للأعضاء.', 'A bar above the dashboard search with the number and amount of overdue instalments in the branch, for staff who may see members\' finances.'),
    noteRoles: p('البيع بالتقسيط وإعادة جدولة الأقساط صلاحيتان في الأدوار، للمالك وحده حتى تمنحهما لغيره.', 'Selling on instalments and rescheduling instalments are two permissions in Roles, the owner\'s alone until granted to others.'),
    noteWhatsapp: p('رسالتا واتساب «تذكير بقسط قادم» و«قسط متأخر» في أتمتة واتساب، متوقفتان حتى تختار لهما قالباً.', 'The WhatsApp messages "Upcoming instalment reminder" and "Overdue instalment" are in the WhatsApp automations, off until you pick a template.'),
    openWhatsapp: p('أتمتة واتساب', 'WhatsApp automations'),
    lateTitle: p('خطوات التأخر في السداد', 'Steps for a late instalment'),
    graceDays: p('فترة السماح بعد موعد القسط (أيام)', 'Grace days after the due day'),
    graceHint: p('لا يُعد القسط متأخراً قبل انتهائها، وتُحسب أيام كل خطوة بعدها. من 0 إلى 60 يوماً.', 'An instalment is not late before these end; each step counts its days after them. 0 to 60 days.'),
    lateDays: p('تبدأ بعد أيام تأخر', 'Starts after late days'),
    followUp: p('متابعة تلقائية للقسط المتأخر', 'Automatic follow-up for a late instalment'),
    followUpHint: p('تُفتح مهمة اتصال واحدة لكل قسط متأخر في متابعات العضو بفرعه، باسم من باع الاشتراك.', 'Opens one call task per late instalment in the member\'s follow-ups at their branch, in the name of whoever sold the subscription.'),
    booking: p('منع الحجز الجديد', 'Pause new bookings'),
    bookingHint: p('لا يُحجز للعضو من الاستقبال أو من تطبيقه حتى يُسدد القسط المتأخر. صلاحية «تجاوز منع الحجز للأقساط المتأخرة» تسمح بالحجز.', 'No new bookings for the member from reception or their app until the late instalment is paid. The "Book despite a late instalment" permission still allows it.'),
    entry: p('إيقاف الدخول', 'Stop entry'),
    entryHint: p('يُمنع العضو من الدخول بسبب «قسط متأخر» في سجل الدخول، حتى يُسدد القسط.', 'The member is refused at the door with the reason "late instalment" in the entry log until the instalment is paid.'),
    noteEntry: p('الباب لا يحسب الأقساط التي لم يحن موعدها ديناً، ويحسب ما حان منها حسب قاعدة دخول المدينين في الإعدادات > الاستقبال والمبيعات.', 'The door does not count instalments not yet due as debt; what is due follows the debtor entry rule in Settings > Reception and sales.'),
    openSettings: p('الإعدادات', 'Settings'),
    noteLater: p('غرامة التأخر غير مضافة، لأنها قرار مالي يحتاج موافقتك.', 'There is no late fee, since it is a money decision that needs your approval.'),
    loading: p('جارٍ التحميل...', 'Loading...'),
    loadFailed: p('تعذر تحميل إعدادات الأقساط.', 'Could not load the instalment settings.'),
    saveFailed: p('تعذر حفظ إعدادات الأقساط.', 'Could not save the instalment settings.'),
    saved: p('حُفظت إعدادات الأقساط.', 'Instalment settings saved.'),
    save: p('حفظ', 'Save'),
  };
}
