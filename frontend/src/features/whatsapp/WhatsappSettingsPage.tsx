import { HourSelect } from '../../shared/ui/HourSelect';
import { Stepper } from '../../shared/ui/Stepper';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { LoaderCircle, Plus, SlidersHorizontal } from 'lucide-react';
import { CircleAlert, CircleCheck, Smartphone, CalendarClock, KeyRound, Zap, Ban, Library, PlugZap, Send, Save, Unlink } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { InlineAlert, LoadingState, PageHeader } from '../../shared/ui/Primitives';
import { formatDate } from '../../shared/formatters';
import { WhatsappAutomationsSection } from './WhatsappAutomationsPage';
import { WhatsappDailySummaryCard } from './WhatsappDailySummaryCard';
import { WhatsappInboxCard } from './WhatsappInboxCard';
import type { WhatsappAccountList, WhatsappSettings } from './whatsappTypes';

type Props = {
  isArabic: boolean;
  canManageAccounts?: boolean;
  canManageMessages?: boolean;
  canManageTemplates?: boolean;
};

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

// Common country codes for the clubs this app serves. A saved code that is not listed stays selectable.
const COUNTRY_CODES: { code: string; ar: string; en: string }[] = [
  { code: '249', ar: 'السودان', en: 'Sudan' },
  { code: '20', ar: 'مصر', en: 'Egypt' },
  { code: '966', ar: 'السعودية', en: 'Saudi Arabia' },
  { code: '971', ar: 'الإمارات', en: 'United Arab Emirates' },
  { code: '974', ar: 'قطر', en: 'Qatar' },
  { code: '965', ar: 'الكويت', en: 'Kuwait' },
  { code: '968', ar: 'عُمان', en: 'Oman' },
  { code: '973', ar: 'البحرين', en: 'Bahrain' },
  { code: '962', ar: 'الأردن', en: 'Jordan' },
  { code: '218', ar: 'ليبيا', en: 'Libya' },
  { code: '211', ar: 'جنوب السودان', en: 'South Sudan' },
  { code: '235', ar: 'تشاد', en: 'Chad' },
  { code: '291', ar: 'إريتريا', en: 'Eritrea' },
  { code: '251', ar: 'إثيوبيا', en: 'Ethiopia' },
];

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

function autoSendIdOf(accounts: WhatsappAccountList | null): string {
  return accounts?.items.find((account) => account.isAutoSend)?.id ?? '';
}

function Card({ icon, title, help, children, testId, wide }: { icon: ReactNode; title: string; help?: string; children: ReactNode; testId?: string; wide?: boolean }) {
  return (
    <section className={`space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm ${wide ? 'lg:col-span-2' : ''}`} data-testid={testId}>
      <div className="flex items-start gap-3">
        {/* UI-ICONS-04: a card header icon stands on its own: white tile, drawing in its job colour (liquid glass). */}
        <span className="app-icon-tile grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">{icon}</span>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-slate-900">{title}</h2>
          {help && <p className="mt-1 text-xs text-slate-500">{help}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`block space-y-2 text-sm font-semibold text-slate-700 ${wide ? 'sm:col-span-2' : ''}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

// WhatsApp club management, set out as cards: a header with shortcuts and number counts, then one card per
// setting group, then the automatic messages. The official API card keeps only non-secret identifiers; the
// access token is set on the server, never typed into this page.
export default function WhatsappSettingsPage({ isArabic, canManageAccounts = false, canManageMessages = false, canManageTemplates = false }: Props) {
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [settings, setSettings] = useState<WhatsappSettings | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [accounts, setAccounts] = useState<WhatsappAccountList | null>(null);
  const [autoSendId, setAutoSendId] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const t = {
    eyebrow: isArabic ? 'التسويق' : 'Marketing',
    title: isArabic ? 'إدارة واتساب النادي' : 'Club WhatsApp',
    description: isArabic
      ? 'أرقام النادي والرسائل التلقائية وقواعد الإرسال في مكان واحد.'
      : 'The club numbers, automatic messages and sending rules in one place.',
    numbersChip: (count: number) => (isArabic ? `${count} رقم` : `${count} numbers`),
    bulk: isArabic ? 'الرسائل الجماعية' : 'Bulk messages',
    templates: isArabic ? 'القوالب' : 'Templates',
    addNumber: isArabic ? 'إضافة رقم' : 'Add a number',
    connected: isArabic ? 'متصل' : 'Connected',
    disconnected: isArabic ? 'غير متصل' : 'Not connected',
    total: isArabic ? 'إجمالي الأرقام' : 'Total numbers',
    sentToday: isArabic ? 'أُرسلت اليوم' : 'Sent today',
    held: isArabic ? 'رسائل محجوزة' : 'Held messages',
    autoSend: isArabic ? 'حساب الإرسال التلقائي' : 'Automatic sending number',
    autoSendHelp: isArabic
      ? 'الرقم الذي تخرج منه الرسائل التلقائية. إن لم تختر رقماً تبقى الرسائل محجوزة حتى تختاره.'
      : 'The number automatic messages go out from. With none chosen, messages wait until you choose one.',
    noAutoSend: isArabic ? 'بدون رقم' : 'No number',
    noNumbers: isArabic ? 'لا توجد أرقام بعد. أضف رقماً من شاشة الأرقام.' : 'No numbers yet. Add one on the numbers screen.',
    country: isArabic ? 'رمز الدولة الافتراضي' : 'Default country code',
    countryHelp: isArabic ? 'يُضاف للأرقام المحلية التي تبدأ بصفر.' : 'Added to local numbers that start with 0.',
    other: isArabic ? 'رمز آخر' : 'Other code',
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
      ? 'تُجهَّز رسائل التذكير والانتهاء والغياب وأعياد الميلاد مرة كل يوم من هذه الساعة.'
      : 'Reminder, expiry, absence and birthday messages are prepared once a day from this hour.',
    expiryDays: isArabic ? 'التذكير قبل انتهاء الاشتراك (أيام)' : 'Reminder before a subscription ends (days)',
    winBackDays: isArabic ? 'رسالة العودة بعد الانتهاء (أيام)' : 'Come-back message after it ends (days)',
    inactiveDays: isArabic ? 'رسالة الغياب بعد آخر زيارة (أيام)' : 'Absence message after the last visit (days)',
    automationHour: isArabic ? 'ساعة الإرسال (0 إلى 23)' : 'Sending hour (0 to 23)',
    stopKeywords: isArabic ? 'كلمات الإيقاف' : 'Stop words',
    stopHelp: isArabic
      ? 'إذا أرسل شخص إحدى هذه الكلمات وحدها، تتوقف رسائله الخدمية والتسويقية فوراً. افصل بينها بفاصلة.'
      : 'When someone sends one of these words on its own, their service and marketing messages stop at once. Separate them with commas.',
    connection: isArabic ? 'الربط الرسمي عبر واجهة API' : 'Official API connection',
    provider: isArabic ? 'المزوّد: WhatsApp Cloud API من Meta، جاهز للربط لاحقاً.' : 'Provider: Meta WhatsApp Cloud API, ready to link later.',
    notConfigured: isArabic ? 'غير مكتمل' : 'Not configured',
    readyNotConnected: isArabic ? 'البيانات مكتملة، والإرسال غير مفعّل بعد' : 'Details complete; sending not enabled yet',
    token: isArabic ? 'رمز الوصول (Access token)' : 'Access token',
    tokenSet: isArabic ? 'مضبوط على الخادم' : 'Set on the server',
    tokenMissing: isArabic ? 'غير مضبوط' : 'Not set',
    tokenHelp: isArabic
      ? 'لا يُكتب رمز الوصول هنا ولا يُحفظ في قاعدة البيانات. يضيفه المسؤول في إعدادات الخادم باسم WHATSAPP_CLOUD_ACCESS_TOKEN.'
      : 'The token is never typed here or stored in the database. An administrator sets WHATSAPP_CLOUD_ACCESS_TOKEN on the server.',
    phoneNumberId: isArabic ? 'معرّف رقم الهاتف (Phone number ID)' : 'Phone number ID',
    businessAccountId: isArabic ? 'معرّف حساب واتساب للأعمال (WABA ID)' : 'WhatsApp Business Account ID',
    displayPhone: isArabic ? 'رقم واتساب الظاهر للعملاء' : 'Displayed WhatsApp number',
    idsHelp: isArabic ? 'تجدها في لوحة WhatsApp Manager لدى Meta أو لدى المزوّد المعتمد.' : 'Shown in Meta WhatsApp Manager or by your provider.',
    save: isArabic ? 'حفظ الإعدادات' : 'Save settings',
    saved: isArabic ? 'تم حفظ الإعدادات.' : 'Settings saved.',
    updated: isArabic ? 'آخر تحديث' : 'Last updated',
    loading: isArabic ? 'جارٍ تحميل الإعدادات…' : 'Loading settings…',
    loadFailed: isArabic ? 'تعذر تحميل الإعدادات.' : 'Could not load the settings.',
    saveFailed: isArabic ? 'تعذر حفظ الإعدادات.' : 'Could not save the settings.',
  };

  useEffect(() => {
    let active = true;
    const accountsRequest = canManageAccounts
      ? apiRequest<WhatsappAccountList>('/whatsapp/accounts').catch(() => null)
      : Promise.resolve(null);
    Promise.all([apiRequest<WhatsappSettings>('/whatsapp/settings'), accountsRequest])
      .then(([result, accountList]) => {
        if (!active) return;
        setSettings(result);
        setForm(formFrom(result));
        setAccounts(accountList);
        setAutoSendId(autoSendIdOf(accountList));
      })
      .catch((error: unknown) => { if (active) setLoadError(messageFor(error, t.loadFailed)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // Loaded once when the page opens.
  }, []);

  // Only one number may send automatically, so the current one is released before another is chosen.
  async function saveAutoSend() {
    const current = autoSendIdOf(accounts);
    if (!accounts || current === autoSendId) return;
    try {
      if (current) await apiRequest(`/whatsapp/accounts/${current}`, { method: 'PATCH', body: { isAutoSend: false } });
      if (autoSendId) await apiRequest(`/whatsapp/accounts/${autoSendId}`, { method: 'PATCH', body: { isAutoSend: true } });
    } finally {
      const refreshed = await apiRequest<WhatsappAccountList>('/whatsapp/accounts').catch(() => accounts);
      setAccounts(refreshed);
      setAutoSendId(autoSendIdOf(refreshed));
    }
  }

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
      await saveAutoSend();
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
  const summary = accounts?.summary;
  const countryListed = COUNTRY_CODES.some((country) => country.code === form.defaultCountryCode);
  const shortcut = 'inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-3 py-2 text-sm font-bold text-white hover:bg-white/20';
  const stats = summary ? [
    { label: t.connected, value: summary.connected, tone: 'text-emerald-700', icon: <CircleCheck aria-hidden="true" className="h-5 w-5" /> },
    { label: t.disconnected, value: summary.disconnected + summary.notLinked, tone: 'text-rose-700', icon: <Unlink aria-hidden="true" className="h-5 w-5" /> },
    { label: t.total, value: summary.total, tone: 'text-slate-900', icon: <Smartphone aria-hidden="true" className="h-5 w-5" /> },
    { label: t.sentToday, value: summary.sentToday, tone: 'text-slate-900', icon: <Send aria-hidden="true" className="h-5 w-5" /> },
    { label: t.held, value: summary.heldMessages, tone: summary.heldMessages > 0 ? 'text-amber-700' : 'text-slate-900', icon: <CircleAlert aria-hidden="true" className="h-5 w-5" /> },
  ] : [];

  return (
    <div className="space-y-6">
      <PageHeader icon="whatsappSettings" eyebrow={t.eyebrow} title={t.title} description={t.description} />

      <section className="rounded-3xl bg-gradient-to-l from-emerald-600 to-teal-700 p-5 text-white shadow-sm sm:p-6" data-testid="whatsapp-hub">
        <div className="flex flex-wrap items-center gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15">
            <Smartphone aria-hidden="true" className="h-7 w-7" />
          </span>
          <div className="min-w-0">
            <h2 className="text-xl font-black">{t.title}</h2>
            <p className="mt-1 text-sm text-white/80">{t.description}</p>
          </div>
          {summary && <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-bold">{t.numbersChip(summary.total)}</span>}
        </div>
        {(canManageMessages || canManageTemplates || canManageAccounts) && (
          <div className="mt-5 flex flex-wrap gap-2">
            {canManageMessages && <a className={shortcut} href="#/marketing/whatsapp/messages"><Send aria-hidden="true" className="h-4 w-4" />{t.bulk}</a>}
            {canManageTemplates && <a className={shortcut} href="#/marketing/whatsapp/templates"><Library aria-hidden="true" className="h-4 w-4" />{t.templates}</a>}
            {canManageAccounts && <a className={shortcut} href="#/marketing/whatsapp/accounts"><Plus aria-hidden="true" className="h-4 w-4" />{t.addNumber}</a>}
          </div>
        )}
      </section>

      {stats.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-testid="whatsapp-stats">
          {stats.map((stat) => (
            <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm" key={stat.label}>
              <div className={`flex items-center gap-2 ${stat.tone}`}>{stat.icon}<span className="text-2xl font-black" dir="ltr">{stat.value}</span></div>
              <p className="mt-1 text-xs font-semibold text-slate-500">{stat.label}</p>
            </div>
          ))}
        </div>
      )}

      <form className="space-y-4" onSubmit={(event) => void save(event)}>
        <div className="grid gap-4 lg:grid-cols-2">
          {accounts && (
            <Card help={t.autoSendHelp} icon={<Zap aria-hidden="true" className="h-5 w-5" />} testId="whatsapp-auto-send" title={t.autoSend}>
              {accounts.items.length === 0 ? (
                <p className="text-sm text-slate-500">{t.noNumbers}</p>
              ) : (
                <select aria-label={t.autoSend} className="form-control" name="autoSendAccount" onChange={(e) => setAutoSendId(e.target.value)} value={autoSendId}>
                  <option value="">{t.noAutoSend}</option>
                  {accounts.items.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.label}{account.phoneNumber ? ` (${account.phoneNumber})` : ''}
                    </option>
                  ))}
                </select>
              )}
            </Card>
          )}

          <Card help={t.countryHelp} icon={<Smartphone aria-hidden="true" className="h-5 w-5" />} testId="whatsapp-country" title={t.country}>
            <select aria-label={t.country} className="form-control" name="defaultCountryCode" onChange={(e) => setForm({ ...form, defaultCountryCode: e.target.value })} value={form.defaultCountryCode}>
              {!countryListed && <option value={form.defaultCountryCode}>{`${t.other} (+${form.defaultCountryCode})`}</option>}
              {COUNTRY_CODES.map((country) => (
                <option key={country.code} value={country.code}>{`${isArabic ? country.ar : country.en} (+${country.code})`}</option>
              ))}
            </select>
          </Card>

          <Card help={t.timingHelp} icon={<CalendarClock aria-hidden="true" className="h-5 w-5" />} testId="whatsapp-automation-timing" title={t.timing}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t.expiryDays}>
                <Stepper><input className="form-control" dir="ltr" max={30} min={1} name="expiryReminderDays" onChange={(e) => setForm({ ...form, expiryReminderDays: e.target.value })} required type="number" value={form.expiryReminderDays} /></Stepper>
              </Field>
              <Field label={t.winBackDays}>
                <Stepper><input className="form-control" dir="ltr" max={90} min={1} name="winBackDays" onChange={(e) => setForm({ ...form, winBackDays: e.target.value })} required type="number" value={form.winBackDays} /></Stepper>
              </Field>
              <Field label={t.inactiveDays}>
                <Stepper><input className="form-control" dir="ltr" max={90} min={3} name="inactiveDays" onChange={(e) => setForm({ ...form, inactiveDays: e.target.value })} required type="number" value={form.inactiveDays} /></Stepper>
              </Field>
              <Field label={t.automationHour}>
                <HourSelect className="form-control" locale={locale} name="automationHour" onChange={(e) => setForm({ ...form, automationHour: e.target.value })} required value={form.automationHour} />
              </Field>
            </div>
          </Card>

          <Card help={t.rulesHelp} icon={<SlidersHorizontal aria-hidden="true" className="h-5 w-5" />} testId="whatsapp-send-rules" title={t.rules}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t.timezone} wide>
                <input className="form-control" dir="ltr" name="timezone" onChange={(e) => setForm({ ...form, timezone: e.target.value })} required value={form.timezone} />
              </Field>
              <Field label={t.quietStart}>
                <HourSelect className="form-control" locale={locale} name="quietStartHour" onChange={(e) => setForm({ ...form, quietStartHour: e.target.value })} required value={form.quietStartHour} />
              </Field>
              <Field label={t.quietEnd}>
                <HourSelect className="form-control" locale={locale} name="quietEndHour" onChange={(e) => setForm({ ...form, quietEndHour: e.target.value })} required value={form.quietEndHour} />
              </Field>
              <Field label={t.minGap}>
                <Stepper><input className="form-control" dir="ltr" max={600} min={5} name="minGapSeconds" onChange={(e) => setForm({ ...form, minGapSeconds: e.target.value })} required type="number" value={form.minGapSeconds} /></Stepper>
              </Field>
              <Field label={t.maxGap}>
                <Stepper><input className="form-control" dir="ltr" max={600} min={5} name="maxGapSeconds" onChange={(e) => setForm({ ...form, maxGapSeconds: e.target.value })} required type="number" value={form.maxGapSeconds} /></Stepper>
              </Field>
            </div>
          </Card>

          <Card help={t.stopHelp} icon={<Ban aria-hidden="true" className="h-5 w-5" />} testId="whatsapp-stop-words" title={t.stopKeywords}>
            <input aria-label={t.stopKeywords} className="form-control" name="stopKeywords" onChange={(e) => setForm({ ...form, stopKeywords: e.target.value })} value={form.stopKeywords} />
          </Card>

          <Card help={t.provider} icon={<PlugZap aria-hidden="true" className="h-5 w-5" />} testId="whatsapp-official-api" title={t.connection} wide>
            <div className="flex flex-wrap items-center gap-3">
              <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${complete ? 'bg-amber-50 text-amber-800' : 'bg-rose-50 text-rose-700'}`} data-testid="whatsapp-status">
                {complete ? <CircleCheck aria-hidden="true" className="h-4 w-4" /> : <CircleAlert aria-hidden="true" className="h-4 w-4" />}
                {complete ? t.readyNotConnected : t.notConfigured}
              </span>
              <span className={`inline-flex items-center gap-1 text-xs font-bold ${settings.accessTokenConfigured ? 'text-emerald-700' : 'text-rose-700'}`}>
                <KeyRound aria-hidden="true" className="h-4 w-4" />{t.token}: {settings.accessTokenConfigured ? t.tokenSet : t.tokenMissing}
              </span>
            </div>
            <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600">{t.tokenHelp}</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t.phoneNumberId}>
                <input className="form-control" dir="ltr" inputMode="numeric" name="phoneNumberId" onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })} pattern="[0-9]{5,32}" value={form.phoneNumberId} />
              </Field>
              <Field label={t.businessAccountId}>
                <input className="form-control" dir="ltr" inputMode="numeric" name="businessAccountId" onChange={(e) => setForm({ ...form, businessAccountId: e.target.value })} pattern="[0-9]{5,32}" value={form.businessAccountId} />
              </Field>
              <Field label={t.displayPhone}>
                <input className="form-control" dir="ltr" inputMode="tel" name="displayPhoneNumber" onChange={(e) => setForm({ ...form, displayPhoneNumber: e.target.value })} placeholder="+249 912 344 135" value={form.displayPhoneNumber} />
              </Field>
            </div>
            <p className="text-xs text-slate-500">{t.idsHelp}</p>
          </Card>
        </div>

        {saveError && <InlineAlert message={saveError} />}
        {notice && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800" role="status">{notice}</p>}
        <div className="sticky bottom-4 z-10 flex flex-wrap items-center gap-3 rounded-3xl border border-slate-200 bg-white/95 p-3 shadow-sm">
          <button className="primary-button disabled:opacity-50" disabled={saving} type="submit">
            {saving ? <LoaderCircle aria-hidden="true" className="me-1 inline h-4 w-4 animate-spin" /> : <Save aria-hidden="true" className="me-1 inline h-4 w-4" />}{t.save}
          </button>
          {settings.updatedAt && <span className="text-xs text-slate-500">{t.updated}: {formatDate(settings.updatedAt, locale, { dateStyle: 'medium', timeStyle: 'short' })}</span>}
        </div>
      </form>

      <WhatsappInboxCard isArabic={isArabic} />

      <WhatsappDailySummaryCard isArabic={isArabic} />

      <WhatsappAutomationsSection isArabic={isArabic} />
    </div>
  );
}
