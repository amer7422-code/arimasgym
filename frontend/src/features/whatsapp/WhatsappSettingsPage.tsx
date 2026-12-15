import { useEffect, useState, type FormEvent } from 'react';
import { CircleAlert, CircleCheck, KeyRound, LoaderCircle, PlugZap } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { InlineAlert, LoadingState, PageHeader } from '../../shared/ui/Primitives';
import { formatDate } from '../../shared/formatters';
import type { WhatsappSettings } from './whatsappTypes';

type Props = { isArabic: boolean };

type Form = {
  defaultCountryCode: string;
  phoneNumberId: string;
  businessAccountId: string;
  displayPhoneNumber: string;
  stopKeywords: string;
  timezone: string;
  quietStartHour: string;
  quietEndHour: string;
  minGapSeconds: string;
  maxGapSeconds: string;
  expiryReminderDays: string;
  winBackDays: string;
  inactiveDays: string;
  automationHour: string;
};

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

function formFrom(settings: WhatsappSettings): Form {
  return {
    defaultCountryCode: settings.defaultCountryCode,
    phoneNumberId: settings.phoneNumberId ?? '',
    businessAccountId: settings.businessAccountId ?? '',
    displayPhoneNumber: settings.displayPhoneNumber ?? '',
    stopKeywords: (settings.stopKeywords ?? []).join('، '),
    timezone: settings.timezone ?? 'Africa/Khartoum',
    quietStartHour: String(settings.quietStartHour ?? 22),
    quietEndHour: String(settings.quietEndHour ?? 8),
    minGapSeconds: String(settings.minGapSeconds ?? 20),
    maxGapSeconds: String(settings.maxGapSeconds ?? 60),
    expiryReminderDays: String(settings.expiryReminderDays ?? 3),
    winBackDays: String(settings.winBackDays ?? 7),
    inactiveDays: String(settings.inactiveDays ?? 14),
    automationHour: String(settings.automationHour ?? 10),
  };
}

// WA-001 phase 1: where the official WhatsApp Cloud API connection is described, ready for a provider to be
// linked later. Only non-secret identifiers are saved here; the access token is set on the server, never typed
// into this page. Sending stays off in this phase.
export default function WhatsappSettingsPage({ isArabic }: Props) {
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [settings, setSettings] = useState<WhatsappSettings | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const t = {
    eyebrow: isArabic ? 'التسويق' : 'Marketing',
    title: isArabic ? 'إعدادات واتساب' : 'WhatsApp settings',
    description: isArabic
      ? 'بيانات الربط مع واجهة واتساب الرسمية (WhatsApp Cloud API) لربطها بمزوّد لاحقاً، ورمز الدولة الافتراضي للأرقام.'
      : 'Connection details for the official WhatsApp Cloud API, ready to link a provider later, and the default country code.',
    connection: isArabic ? 'الربط الرسمي عبر واجهة API' : 'Official API connection',
    provider: isArabic ? 'المزوّد: WhatsApp Cloud API من Meta' : 'Provider: Meta WhatsApp Cloud API',
    notConfigured: isArabic ? 'غير مكتمل' : 'Not configured',
    readyNotConnected: isArabic ? 'البيانات مكتملة، والإرسال غير مفعّل بعد' : 'Details complete; sending not enabled yet',
    sendingOff: isArabic
      ? 'الإرسال متوقف في هذه المرحلة. سيُفعّل في مرحلة لاحقة بعد اختيار المزوّد وموافقتك.'
      : 'Sending is off in this phase. It is enabled in a later phase, after a provider is chosen and approved.',
    token: isArabic ? 'رمز الوصول (Access token)' : 'Access token',
    tokenSet: isArabic ? 'مضبوط على الخادم' : 'Set on the server',
    tokenMissing: isArabic ? 'غير مضبوط' : 'Not set',
    tokenHelp: isArabic
      ? 'لا يُكتب رمز الوصول هنا ولا يُحفظ في قاعدة البيانات. يضيفه المسؤول في إعدادات الخادم باسم WHATSAPP_CLOUD_ACCESS_TOKEN.'
      : 'The token is never typed here or stored in the database. An administrator sets WHATSAPP_CLOUD_ACCESS_TOKEN on the server.',
    phoneNumberId: isArabic ? 'معرّف رقم الهاتف (Phone number ID)' : 'Phone number ID',
    businessAccountId: isArabic ? 'معرّف حساب واتساب للأعمال (WABA ID)' : 'WhatsApp Business Account ID',
    displayPhone: isArabic ? 'رقم واتساب الظاهر للعملاء' : 'Displayed WhatsApp number',
    countryCode: isArabic ? 'رمز الدولة الافتراضي' : 'Default country code',
    countryHelp: isArabic ? 'أرقام فقط دون علامة +، مثل 249 للسودان.' : 'Digits only without +, e.g. 249 for Sudan.',
    idsHelp: isArabic ? 'تجدها في لوحة WhatsApp Manager لدى Meta أو لدى المزوّد المعتمد.' : 'Shown in Meta WhatsApp Manager or by your provider.',
    save: isArabic ? 'حفظ الإعدادات' : 'Save settings',
    saved: isArabic ? 'تم حفظ الإعدادات.' : 'Settings saved.',
    updated: isArabic ? 'آخر تحديث' : 'Last updated',
    loading: isArabic ? 'جارٍ تحميل الإعدادات…' : 'Loading settings…',
    loadFailed: isArabic ? 'تعذر تحميل الإعدادات.' : 'Could not load the settings.',
    saveFailed: isArabic ? 'تعذر حفظ الإعدادات.' : 'Could not save the settings.',
    stopKeywords: isArabic ? 'كلمات الإيقاف' : 'Stop words',
    rules: isArabic ? 'قواعد الإرسال' : 'Sending rules',
    rulesHelp: isArabic
      ? 'لا تخرج أي رسالة في ساعات الهدوء، ويفصل بين كل رسالتين من الرقم نفسه وقت عشوائي بين الحدين. هذا يقلل خطر حظر الرقم.'
      : 'No message leaves in quiet hours, and each number waits a random time between the two limits before its next message. This lowers the risk of a ban.',
    timezone: isArabic ? 'المنطقة الزمنية' : 'Time zone',
    quietStart: isArabic ? 'بداية ساعات الهدوء (0 إلى 23)' : 'Quiet hours start (0 to 23)',
    quietEnd: isArabic ? 'نهاية ساعات الهدوء (0 إلى 23)' : 'Quiet hours end (0 to 23)',
    minGap: isArabic ? 'أقل فاصل بين رسالتين (ثوانٍ)' : 'Shortest gap between messages (seconds)',
    maxGap: isArabic ? 'أطول فاصل بين رسالتين (ثوانٍ)' : 'Longest gap between messages (seconds)',
    timing: isArabic ? 'توقيت الرسائل التلقائية' : 'Automatic message timing',
    timingHelp: isArabic
      ? 'تُجهَّز رسائل التذكير والانتهاء والغياب وأعياد الميلاد مرة كل يوم من هذه الساعة. تشغيل كل رسالة واختيار قالبها من شاشة الرسائل التلقائية.'
      : 'Reminder, expiry, absence and birthday messages are prepared once a day from this hour. Turn each on and pick its template on the automatic messages screen.',
    expiryDays: isArabic ? 'التذكير قبل انتهاء الاشتراك (أيام)' : 'Reminder before a subscription ends (days)',
    winBackDays: isArabic ? 'رسالة العودة بعد الانتهاء (أيام)' : 'Come-back message after it ends (days)',
    inactiveDays: isArabic ? 'رسالة الغياب بعد آخر زيارة (أيام)' : 'Absence message after the last visit (days)',
    automationHour: isArabic ? 'ساعة الإرسال (0 إلى 23)' : 'Sending hour (0 to 23)',
    stopHelp: isArabic
      ? 'إذا أرسل شخص إحدى هذه الكلمات وحدها، تُسحب موافقته على الرسائل الخدمية والتسويقية فوراً. افصل بينها بفاصلة.'
      : 'When someone sends one of these words on its own, their service and marketing consent is withdrawn at once. Separate them with commas.',
  };

  useEffect(() => {
    let active = true;
    apiRequest<WhatsappSettings>('/whatsapp/settings')
      .then((result) => {
        if (!active) return;
        setSettings(result);
        setForm(formFrom(result));
      })
      .catch((error: unknown) => { if (active) setLoadError(messageFor(error, t.loadFailed)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // Loaded once when the page opens.
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form || saving) return;
    setSaving(true);
    setSaveError(null);
    setNotice(null);
    const stopKeywords = form.stopKeywords.split(/[,،\n]/).map((word) => word.trim()).filter((word) => word.length > 0);
    try {
      const result = await apiRequest<WhatsappSettings>('/whatsapp/settings', {
        method: 'PUT',
        body: {
          defaultCountryCode: form.defaultCountryCode.trim(),
          phoneNumberId: form.phoneNumberId.trim() || null,
          businessAccountId: form.businessAccountId.trim() || null,
          displayPhoneNumber: form.displayPhoneNumber.trim() || null,
          ...(stopKeywords.length > 0 ? { stopKeywords } : {}),
          timezone: form.timezone.trim(),
          quietStartHour: Number(form.quietStartHour),
          quietEndHour: Number(form.quietEndHour),
          minGapSeconds: Number(form.minGapSeconds),
          maxGapSeconds: Number(form.maxGapSeconds),
          expiryReminderDays: Number(form.expiryReminderDays),
          winBackDays: Number(form.winBackDays),
          inactiveDays: Number(form.inactiveDays),
          automationHour: Number(form.automationHour),
        },
      });
      setSettings(result);
      setForm(formFrom(result));
      setNotice(t.saved);
    } catch (error) {
      setSaveError(messageFor(error, t.saveFailed));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingState label={t.loading} />;
  if (loadError || !settings || !form) return <InlineAlert message={loadError ?? t.loadFailed} />;

  const complete = settings.status === 'CONFIGURED_NOT_CONNECTED';

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t.eyebrow} title={t.title} description={t.description} />

      <div className="grid gap-4 md:grid-cols-3">
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm md:col-span-2">
          <div className="flex items-start gap-3">
            <PlugZap aria-hidden="true" className="mt-0.5 h-5 w-5 text-emerald-700" />
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold text-slate-900">{t.connection}</h2>
              <p className="mt-1 text-sm text-slate-500">{t.provider}</p>
            </div>
            <span className={`ms-auto inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${complete ? 'bg-amber-50 text-amber-800' : 'bg-rose-50 text-rose-700'}`} data-testid="whatsapp-status">
              {complete ? <CircleCheck aria-hidden="true" className="h-4 w-4" /> : <CircleAlert aria-hidden="true" className="h-4 w-4" />}
              {complete ? t.readyNotConnected : t.notConfigured}
            </span>
          </div>
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">{t.sendingOff}</p>
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <KeyRound aria-hidden="true" className="h-5 w-5 text-slate-500" />
            <h2 className="font-extrabold text-slate-900">{t.token}</h2>
          </div>
          <p className={`mt-3 text-sm font-bold ${settings.accessTokenConfigured ? 'text-emerald-700' : 'text-rose-700'}`}>
            {settings.accessTokenConfigured ? t.tokenSet : t.tokenMissing}
          </p>
          <p className="mt-2 text-xs text-slate-500">{t.tokenHelp}</p>
        </section>
      </div>

      <form className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" onSubmit={(event) => void save(event)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-2 text-sm font-semibold text-slate-700">
            <span>{t.phoneNumberId}</span>
            <input className="form-control" dir="ltr" inputMode="numeric" onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })} pattern="[0-9]{5,32}" value={form.phoneNumberId} />
          </label>
          <label className="block space-y-2 text-sm font-semibold text-slate-700">
            <span>{t.businessAccountId}</span>
            <input className="form-control" dir="ltr" inputMode="numeric" onChange={(e) => setForm({ ...form, businessAccountId: e.target.value })} pattern="[0-9]{5,32}" value={form.businessAccountId} />
          </label>
          <label className="block space-y-2 text-sm font-semibold text-slate-700">
            <span>{t.displayPhone}</span>
            <input className="form-control" dir="ltr" inputMode="tel" onChange={(e) => setForm({ ...form, displayPhoneNumber: e.target.value })} placeholder="+249 912 344 135" value={form.displayPhoneNumber} />
          </label>
          <label className="block space-y-2 text-sm font-semibold text-slate-700">
            <span>{t.countryCode}</span>
            <input className="form-control" dir="ltr" inputMode="numeric" onChange={(e) => setForm({ ...form, defaultCountryCode: e.target.value })} pattern="[1-9][0-9]{0,3}" required value={form.defaultCountryCode} />
            <span className="block text-xs font-normal text-slate-500">{t.countryHelp}</span>
          </label>
          <label className="block space-y-2 text-sm font-semibold text-slate-700 sm:col-span-2">
            <span>{t.stopKeywords}</span>
            <input className="form-control" onChange={(e) => setForm({ ...form, stopKeywords: e.target.value })} value={form.stopKeywords} />
            <span className="block text-xs font-normal text-slate-500">{t.stopHelp}</span>
          </label>
        </div>
        <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4" data-testid="whatsapp-send-rules">
          <legend className="px-1 text-sm font-extrabold text-slate-900">{t.rules}</legend>
          <p className="text-xs text-slate-500">{t.rulesHelp}</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <label className="block space-y-2 text-sm font-semibold text-slate-700">
              <span>{t.timezone}</span>
              <input className="form-control" dir="ltr" onChange={(e) => setForm({ ...form, timezone: e.target.value })} required value={form.timezone} />
            </label>
            <label className="block space-y-2 text-sm font-semibold text-slate-700">
              <span>{t.quietStart}</span>
              <input className="form-control" dir="ltr" max={23} min={0} onChange={(e) => setForm({ ...form, quietStartHour: e.target.value })} required type="number" value={form.quietStartHour} />
            </label>
            <label className="block space-y-2 text-sm font-semibold text-slate-700">
              <span>{t.quietEnd}</span>
              <input className="form-control" dir="ltr" max={23} min={0} onChange={(e) => setForm({ ...form, quietEndHour: e.target.value })} required type="number" value={form.quietEndHour} />
            </label>
            <label className="block space-y-2 text-sm font-semibold text-slate-700">
              <span>{t.minGap}</span>
              <input className="form-control" dir="ltr" max={600} min={5} onChange={(e) => setForm({ ...form, minGapSeconds: e.target.value })} required type="number" value={form.minGapSeconds} />
            </label>
            <label className="block space-y-2 text-sm font-semibold text-slate-700">
              <span>{t.maxGap}</span>
              <input className="form-control" dir="ltr" max={600} min={5} onChange={(e) => setForm({ ...form, maxGapSeconds: e.target.value })} required type="number" value={form.maxGapSeconds} />
            </label>
          </div>
        </fieldset>
        <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4" data-testid="whatsapp-automation-timing">
          <legend className="px-1 text-sm font-extrabold text-slate-900">{t.timing}</legend>
          <p className="text-xs text-slate-500">{t.timingHelp}</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block space-y-2 text-sm font-semibold text-slate-700">
              <span>{t.expiryDays}</span>
              <input className="form-control" dir="ltr" max={30} min={1} onChange={(e) => setForm({ ...form, expiryReminderDays: e.target.value })} required type="number" value={form.expiryReminderDays} />
            </label>
            <label className="block space-y-2 text-sm font-semibold text-slate-700">
              <span>{t.winBackDays}</span>
              <input className="form-control" dir="ltr" max={90} min={1} onChange={(e) => setForm({ ...form, winBackDays: e.target.value })} required type="number" value={form.winBackDays} />
            </label>
            <label className="block space-y-2 text-sm font-semibold text-slate-700">
              <span>{t.inactiveDays}</span>
              <input className="form-control" dir="ltr" max={90} min={3} onChange={(e) => setForm({ ...form, inactiveDays: e.target.value })} required type="number" value={form.inactiveDays} />
            </label>
            <label className="block space-y-2 text-sm font-semibold text-slate-700">
              <span>{t.automationHour}</span>
              <input className="form-control" dir="ltr" max={23} min={0} onChange={(e) => setForm({ ...form, automationHour: e.target.value })} required type="number" value={form.automationHour} />
            </label>
          </div>
        </fieldset>
        <p className="text-xs text-slate-500">{t.idsHelp}</p>
        {saveError && <InlineAlert message={saveError} />}
        {notice && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800" role="status">{notice}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button className="primary-button disabled:opacity-50" disabled={saving} type="submit">
            {saving && <LoaderCircle aria-hidden="true" className="me-1 inline h-4 w-4 animate-spin" />}{t.save}
          </button>
          {settings.updatedAt && <span className="text-xs text-slate-500">{t.updated}: {formatDate(settings.updatedAt, locale, { dateStyle: 'medium', timeStyle: 'short' })}</span>}
        </div>
      </form>
    </div>
  );
}
