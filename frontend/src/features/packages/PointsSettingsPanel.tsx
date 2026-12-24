import { Stepper } from '../../shared/ui/Stepper';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { LoaderCircle, Plus } from 'lucide-react';
import { AlertCircle, CheckCircle2, Info, Pencil, Save, Trash2 } from '../../shared/ui/solidGlyphs';
import { AppIcon } from '../../shared/ui/AppIcon';
import { SettingToggleRow } from '../../shared/ui/SettingToggleRow';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { ApiError, apiRequest } from '../../api/client';
import { formatCurrency } from '../../shared/formatters';
import { packagesApi, type Package } from './packagesApi';

// SUB-POINTS-01: Subscription settings → 12. Rewards and points. The owner approved seven decisions, then sent the
// reference picture «إعدادات نظام النقاط التلقائية» and chose «طابق الصورة». Everything is off until the owner turns
// it on: the main switch; the days before a subscription ends in which a renewal earns; the three ways to apply points
// (renewals, reminders, inviting a friend); "N points = an amount" rates for a discount at sale, one a currency; and
// each package's points. Visit points, the free-day price and how long points last stay as decided before.
// The switches save with the Save button; a rate and a package's points save at once.

export type PointsSettings = {
  pointsEnabled: boolean;
  pointsPerVisit: number;
  pointsPerFreeDay: number;
  pointsExpiryDays: number;
  pointsRenewalEnabled: boolean;
  pointsRenewalDays: number;
  pointsReminderEnabled: boolean;
  pointsInviteEnabled: boolean;
  pointsPerInvite: number;
};

export type PointRate = { id: string; currency: string; amount: string; points: number; isActive: boolean; updatedAt: string };

const KEYS: (keyof PointsSettings)[] = [
  'pointsEnabled', 'pointsPerVisit', 'pointsPerFreeDay', 'pointsExpiryDays', 'pointsRenewalEnabled', 'pointsRenewalDays',
  'pointsReminderEnabled', 'pointsInviteEnabled', 'pointsPerInvite',
];

export function pickPoints(s: PointsSettings): PointsSettings {
  return Object.fromEntries(KEYS.map((key) => [key, s[key]])) as PointsSettings;
}

const clamp = (value: string, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(value) || min)));
const RATES = '/subscription-settings/point-rates';
const errorOf = (reason: unknown, fallback: string) => (reason instanceof ApiError ? reason.message : fallback);
const iconButton = 'inline-grid h-8 w-8 place-items-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50';

export default function PointsSettingsPanel({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const [settings, setSettings] = useState<PointsSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<PointsSettings>('/subscription-settings')
      .then((loaded) => { if (active) setSettings(pickPoints(loaded)); })
      .catch((reason: unknown) => { if (active) setError(errorOf(reason, t.loadFailed)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t.loadFailed]);

  function patch(change: Partial<PointsSettings>) {
    setSaved(false);
    setSettings((current) => (current ? { ...current, ...change } : current));
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      const loaded = await apiRequest<PointsSettings>('/subscription-settings', { method: 'PUT', body: settings });
      setSettings(pickPoints(loaded));
      setSaved(true);
    } catch (reason) {
      setError(errorOf(reason, t.saveFailed));
    } finally {
      setSaving(false);
    }
  }

  const off = !settings?.pointsEnabled;

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="points-settings">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="pointsSettings" variant="badge" />
        <div>
          <h2 className="text-lg font-black text-slate-950" id="points-settings">{t.title}</h2>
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

          <Card title={t.mainTitle}>
            <SettingToggleRow checked={settings.pointsEnabled} description={t.enabledHint} isArabic={isArabic} label={t.enabled} onChange={(on) => patch({ pointsEnabled: on })} />
          </Card>

          <Card title={t.renewalDays}>
            <label className="grid max-w-xs gap-1 py-3 text-sm font-bold text-slate-700">{t.renewalDays}
              <Stepper><input className="form-control" disabled={off} inputMode="numeric" max={90} min={0} name="pointsRenewalDays" onChange={(e) => patch({ pointsRenewalDays: clamp(e.target.value, 0, 90) })} type="number" value={settings.pointsRenewalDays} /></Stepper>
              <span className="text-xs font-normal leading-6 text-slate-500">{t.renewalDaysHint}</span>
            </label>
          </Card>

          <Card title={t.applyTitle}>
            <SettingToggleRow checked={settings.pointsRenewalEnabled} description={t.renewalHint} disabled={off} isArabic={isArabic} label={t.renewal} onChange={(on) => patch({ pointsRenewalEnabled: on })} />
            <SettingToggleRow checked={settings.pointsReminderEnabled} description={t.reminderHint} disabled={off} isArabic={isArabic} label={t.reminder} onChange={(on) => patch({ pointsReminderEnabled: on })} />
            <SettingToggleRow checked={settings.pointsInviteEnabled} description={t.inviteHint} disabled={off} isArabic={isArabic} label={t.invite} onChange={(on) => patch({ pointsInviteEnabled: on })} />
            <label className="grid max-w-xs gap-1 py-3 text-sm font-bold text-slate-700">{t.perInvite}
              <Stepper><input className="form-control" disabled={off || !settings.pointsInviteEnabled} inputMode="numeric" max={100000} min={1} name="pointsPerInvite" onChange={(e) => patch({ pointsPerInvite: clamp(e.target.value, 1, 100000) })} type="number" value={settings.pointsPerInvite} /></Stepper>
            </label>
          </Card>

          <Card title={t.earnTitle}>
            <label className="grid max-w-xs gap-1 py-3 text-sm font-bold text-slate-700">{t.visit}
              <span className="text-xs font-normal leading-6 text-slate-500">{t.visitHint}</span>
              <Stepper><input className="form-control" disabled={off} inputMode="numeric" max={1000} min={0} name="pointsPerVisit" onChange={(e) => patch({ pointsPerVisit: clamp(e.target.value, 0, 1000) })} type="number" value={settings.pointsPerVisit} /></Stepper>
            </label>
            <label className="grid max-w-xs gap-1 py-3 text-sm font-bold text-slate-700">{t.perDay}
              <span className="text-xs font-normal leading-6 text-slate-500">{t.perDayHint}</span>
              <Stepper><input className="form-control" disabled={off} inputMode="numeric" max={100000} min={1} name="pointsPerFreeDay" onChange={(e) => patch({ pointsPerFreeDay: clamp(e.target.value, 1, 100000) })} type="number" value={settings.pointsPerFreeDay} /></Stepper>
            </label>
            <label className="grid max-w-xs gap-1 py-3 text-sm font-bold text-slate-700">{t.expiry}
              <span className="text-xs font-normal leading-6 text-slate-500">{t.expiryHint}</span>
              <Stepper><input className="form-control" disabled={off} inputMode="numeric" max={3650} min={0} name="pointsExpiryDays" onChange={(e) => patch({ pointsExpiryDays: clamp(e.target.value, 0, 3650) })} type="number" value={settings.pointsExpiryDays} /></Stepper>
            </label>
          </Card>

          {error && <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>}
          {saved && <p className="flex items-center gap-2 text-sm text-emerald-700" role="status"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />{t.saved}</p>}
          <button className="primary-button" disabled={saving} onClick={() => void save()} type="button">
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}{t.save}
          </button>

          <PointRatesCard isArabic={isArabic} />
          <PackagePointsCard isArabic={isArabic} />

          <ul className="space-y-1 rounded-2xl bg-slate-50 p-3 text-xs leading-6 text-slate-600">
            <li>{t.noteCancel}</li>
            <li>{t.notePermissions}</li>
          </ul>
        </>
      )}
    </section>
  );
}

/** «استبدال خصم النقاط بالسعر»: "N points = an amount" of one currency; one active rate a currency. */
function PointRatesCard({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [rates, setRates] = useState<PointRate[] | null>(null);
  const [currencies, setCurrencies] = useState<string[]>([]);
  const [draft, setDraft] = useState({ currency: '', amount: '', points: '1' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let active = true;
    apiRequest<{ rates: PointRate[]; currencies: string[] }>(RATES)
      .then((loaded) => {
        if (!active) return;
        setRates(loaded.rates);
        setCurrencies(loaded.currencies);
        setDraft((d) => ({ ...d, currency: d.currency || loaded.currencies[0] || 'SDG' }));
      })
      .catch((reason: unknown) => { if (active) setError(errorOf(reason, t.loadFailed)); });
    return () => { active = false; };
  }, [version, t.loadFailed]);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(draft.amount.trim()) || Number(draft.amount) <= 0) {
      setError(t.rateAmountNeeded);
      return;
    }
    setBusy(true);
    try {
      await apiRequest<PointRate>(RATES, { method: 'POST', body: { currency: draft.currency, amount: draft.amount.trim(), points: clamp(draft.points, 1, 100000) } });
      setDraft((d) => ({ ...d, amount: '', points: '1' }));
      setError(null);
      reload();
    } catch (reason) {
      setError(errorOf(reason, t.saveFailed));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(rate: PointRate) {
    setBusy(true);
    try {
      await apiRequest<PointRate>(`${RATES}/${encodeURIComponent(rate.id)}`, { method: 'PATCH', body: { isActive: !rate.isActive } });
      setError(null);
      reload();
    } catch (reason) {
      setError(errorOf(reason, t.saveFailed));
    } finally {
      setBusy(false);
    }
  }

  async function remove(rate: PointRate) {
    const ok = await askConfirm({ title: t.rateDeleteAsk(formatCurrency(rate.amount, rate.currency, locale), rate.points), tone: 'danger', confirmLabel: t.delete });
    if (!ok) return;
    setBusy(true);
    try {
      await apiRequest(`${RATES}/${encodeURIComponent(rate.id)}`, { method: 'DELETE' });
      setError(null);
      reload();
    } catch (reason) {
      setError(errorOf(reason, t.saveFailed));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title={t.ratesTitle}>
      <p className="py-2 text-xs leading-6 text-slate-500">{t.ratesHint}</p>
      <form className="grid gap-2 py-3 sm:grid-cols-[1fr_1fr_8rem_auto] sm:items-end" data-point-rate-form onSubmit={add}>
        <label className="grid gap-1 text-sm font-bold text-slate-700">{t.rateAmount}
          <input className="form-control" inputMode="decimal" name="rateAmount" onChange={(e) => setDraft({ ...draft, amount: e.target.value })} placeholder="100.00" value={draft.amount} />
        </label>
        <label className="grid gap-1 text-sm font-bold text-slate-700">{t.currency}
          <select className="form-control" name="rateCurrency" onChange={(e) => setDraft({ ...draft, currency: e.target.value })} value={draft.currency}>
            {(currencies.length ? currencies : ['SDG']).map((code) => <option key={code} value={code}>{code}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-bold text-slate-700">{t.points}
          <Stepper><input className="form-control" inputMode="numeric" max={100000} min={1} name="ratePoints" onChange={(e) => setDraft({ ...draft, points: e.target.value })} type="number" value={draft.points} /></Stepper>
        </label>
        <button className="primary-button" disabled={busy} type="submit"><Plus className="h-4 w-4" aria-hidden="true" />{t.add}</button>
      </form>
      {error && <p className="py-2 text-sm text-rose-700" role="alert">{error}</p>}
      {rates === null ? <LoaderCircle className="my-3 h-5 w-5 animate-spin text-slate-400" aria-hidden="true" /> : rates.length === 0 ? (
        <p className="py-3 text-sm text-slate-500">{t.noRates}</p>
      ) : (
        <table className="my-3 w-full text-sm" data-point-rates>
          <thead><tr className="text-start text-xs text-slate-500"><th className="py-2 text-start">{t.priceCol}</th><th className="text-start">{t.points}</th><th className="text-start">{t.status}</th><th className="text-start">{t.actions}</th></tr></thead>
          <tbody>
            {rates.map((rate) => (
              <tr className="border-t border-slate-100" key={rate.id}>
                <td className="py-2 tabular-nums">{formatCurrency(rate.amount, rate.currency, locale)}</td>
                <td className="tabular-nums">{rate.points}</td>
                <td><StatusBadge tone={rate.isActive ? 'success' : 'neutral'}>{rate.isActive ? t.active : t.inactive}</StatusBadge></td>
                <td className="flex gap-1 py-2">
                  <button className="rounded-xl border border-slate-200 bg-white px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50" disabled={busy} onClick={() => void toggle(rate)} type="button">{rate.isActive ? t.turnOff : t.turnOn}</button>
                  <button aria-label={t.delete} className={iconButton} disabled={busy} onClick={() => void remove(rate)} type="button"><Trash2 className="h-4 w-4 text-rose-600" aria-hidden="true" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

/** «تعيين النقاط حسب الحزمة»: the points each package's sale earns, the same field as in the package form. */
function PackagePointsCard({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [packages, setPackages] = useState<Package[] | null>(null);
  const [planId, setPlanId] = useState('');
  const [points, setPoints] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    packagesApi.all()
      .then((loaded) => { if (active) setPackages(loaded.filter((p) => !p.archivedAt)); })
      .catch((reason: unknown) => { if (active) setError(errorOf(reason, t.loadFailed)); });
    return () => { active = false; };
  }, [version, t.loadFailed]);

  async function setFor(id: string, value: number) {
    setBusy(true);
    try {
      await packagesApi.update(id, { points: value });
      setError(null);
      setVersion((v) => v + 1);
    } catch (reason) {
      setError(errorOf(reason, t.saveFailed));
    } finally {
      setBusy(false);
    }
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!planId) {
      setError(t.pickPackage);
      return;
    }
    await setFor(planId, clamp(points, 0, 100000));
    setPlanId('');
    setPoints('1');
  }

  async function remove(pkg: Package) {
    const ok = await askConfirm({ title: t.packageRemoveAsk(pkg.name), confirmLabel: t.remove });
    if (ok) await setFor(pkg.id, 0);
  }

  const withPoints = (packages ?? []).filter((p) => (p.points ?? 0) > 0);

  return (
    <Card title={t.packagesTitle}>
      <form className="grid gap-2 py-3 sm:grid-cols-[1fr_8rem_auto] sm:items-end" data-package-points-form onSubmit={add}>
        <label className="grid gap-1 text-sm font-bold text-slate-700">{t.package}
          <select className="form-control" name="pointsPlan" onChange={(e) => setPlanId(e.target.value)} value={planId}>
            <option value="">{t.pickPackage}</option>
            {(packages ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-bold text-slate-700">{t.points}
          <Stepper><input className="form-control" inputMode="numeric" max={100000} min={0} name="planPoints" onChange={(e) => setPoints(e.target.value)} type="number" value={points} /></Stepper>
        </label>
        <button className="primary-button" disabled={busy} type="submit"><Plus className="h-4 w-4" aria-hidden="true" />{t.add}</button>
      </form>
      {error && <p className="py-2 text-sm text-rose-700" role="alert">{error}</p>}
      {packages === null ? <LoaderCircle className="my-3 h-5 w-5 animate-spin text-slate-400" aria-hidden="true" /> : withPoints.length === 0 ? (
        <p className="py-3 text-sm text-slate-500">{t.noPackages}</p>
      ) : (
        <table className="my-3 w-full text-sm" data-package-points>
          <thead><tr className="text-xs text-slate-500"><th className="py-2 text-start">{t.package}</th><th className="text-start">{t.priceCol}</th><th className="text-start">{t.points}</th><th className="text-start">{t.status}</th><th className="text-start">{t.actions}</th></tr></thead>
          <tbody>
            {withPoints.map((pkg) => (
              <tr className="border-t border-slate-100" key={pkg.id}>
                <td className="py-2">{pkg.name}</td>
                <td className="tabular-nums">{formatCurrency(pkg.price, pkg.currency, locale)}</td>
                <td className="tabular-nums">{pkg.points}</td>
                <td><StatusBadge tone={pkg.isActive ? 'success' : 'neutral'}>{pkg.isActive ? t.active : t.inactive}</StatusBadge></td>
                <td className="flex gap-1 py-2">
                  <button aria-label={t.edit} className={iconButton} disabled={busy} onClick={() => { setPlanId(pkg.id); setPoints(String(pkg.points ?? 0)); }} type="button"><Pencil className="h-4 w-4 text-amber-600" aria-hidden="true" /></button>
                  <button aria-label={t.remove} className={iconButton} disabled={busy} onClick={() => void remove(pkg)} type="button"><Trash2 className="h-4 w-4 text-rose-600" aria-hidden="true" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-2xl border border-slate-200 px-4 pt-3">
      <legend className="px-1 text-sm font-black text-slate-900">{title}</legend>
      <div className="divide-y divide-slate-100">{children}</div>
    </fieldset>
  );
}

function text(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    title: p('المكافآت والنقاط', 'Rewards and points'),
    subtitle: p('نظام النقاط التلقائية: يكسبها العضو من الباقات والزيارات والتجديد ودعوة صديق، ويستبدلها خصماً أو أياماً مجانية.', 'Automatic points: members earn them from packages, visits, renewals and invitations, and use them as a discount or free days.'),
    intro: p('كل شيء هنا مطفأ حتى تشغّله. الأسعار ونقاط الباقات تُحفظ فور إضافتها، والمفاتيح تُحفظ بزر الحفظ.', 'Everything here is off until you turn it on. Rates and package points save as you add them; the switches save with Save.'),
    loading: p('جارٍ تحميل الإعدادات', 'Loading the settings'),
    loadFailed: p('تعذر تحميل الإعدادات.', 'Could not load the settings.'),
    saveFailed: p('تعذر الحفظ.', 'Could not save.'),
    saved: p('حُفظت الإعدادات.', 'Settings saved.'),
    save: p('حفظ', 'Save'),
    mainTitle: p('التشغيل', 'On or off'),
    enabled: p('تفعيل نظام النقاط التلقائية', 'Turn on automatic points'),
    enabledHint: p('المفتاح الرئيسي. حين يُطفأ لا يكسب أحد نقاطاً ولا يستعملها، وتبقى الأرصدة كما هي.', 'The main switch. While off nobody earns or uses points, and balances stay as they are.'),
    renewalDays: p('الأيام المتبقية قبل نهاية الاشتراك', 'Days left before the subscription ends'),
    renewalDaysHint: p('يكسب العضو نقاط الباقة عند التجديد إذا جدّد وقد بقي من اشتراكه هذا العدد من الأيام أو أقل. صفر يعني أي وقت.', 'A renewal earns the package points when this many days or fewer are left on the subscription. 0 means any time.'),
    applyTitle: p('خيارات تطبيق النقاط', 'Where points apply'),
    renewal: p('تطبيق النقاط عند تجديد الاشتراكات', 'Points on renewals'),
    renewalHint: p('بيع اشتراك والعضو لديه اشتراك ساري أو قادم من النوع نفسه تجديد. حين يُطفأ لا يكسب التجديد نقاطاً، ويكسب البيع الأول دائماً.', 'A sale while the member has a running or coming subscription of the same type is a renewal. While off, renewals earn nothing; a first sale always earns.'),
    reminder: p('تطبيق النقاط عند إرسال التذكيرات', 'Points in reminders'),
    reminderHint: p('تُضاف إلى رسالتي التذكير بقرب انتهاء الاشتراك وبانتهائه جملة برصيد العضو وما يكفيه من أيام مجانية.', 'The reminders before and after a subscription ends add a line with the member\'s points and the free days they buy.'),
    invite: p('تطبيق النقاط عند إرسال التذكيرات لصديق', 'Points for inviting a friend'),
    inviteHint: p('يكسب صاحب الدعوة النقاط حين يشتري صديقه أول اشتراك مدفوع، بجانب الأيام المجانية في «دعوة صديق».', 'The inviter earns points when the friend buys a first paid subscription, alongside the free days of "Invite a friend".'),
    perInvite: p('نقاط كل دعوة', 'Points per invitation'),
    earnTitle: p('الزيارات والأيام المجانية والانتهاء', 'Visits, free days and expiry'),
    visit: p('نقاط كل زيارة', 'Points for a visit'),
    visitHint: p('لكل دخول مسموح، مرة واحدة في اليوم. صفر يعني لا نقاط للزيارات.', 'For each allowed entry, once a day. 0 means visits earn nothing.'),
    perDay: p('النقاط لليوم المجاني الواحد', 'Points for one free day'),
    perDayHint: p('يُضاف اليوم إلى اشتراك العضو الساري من ملفه.', "The day is added to the member's running subscription, from their file."),
    expiry: p('مدة بقاء النقاط بالأيام', 'Days points last'),
    expiryHint: p('من يوم كسبها. صفر يعني أنها لا تنتهي. تُستعمل النقاط الأقرب انتهاءً أولاً.', 'From the day they are earned. 0 means they never end. The points that end first are used first.'),
    ratesTitle: p('استبدال خصم النقاط بالسعر', 'Points as a discount on the price'),
    ratesHint: p('كم تساوي النقاط من المال لكل عملة. عند بيع اشتراك يمكن خصم نقاط العضو من السعر بالسعر المفعّل لعملة البيع. سعر واحد مفعّل لكل عملة.', 'What points are worth in each currency. A sale can take the member\'s points off the price at the active rate of its currency. One active rate a currency.'),
    rateAmount: p('السعر', 'Amount'),
    currency: p('العملة', 'Currency'),
    rateAmountNeeded: p('اكتب سعراً أكبر من صفر، بخانتين عشريتين على الأكثر.', 'Enter an amount above 0, with at most two decimals.'),
    rateDeleteAsk: (amount: string, points: number) => p(`حذف سعر ${points} نقطة = ${amount}؟`, `Delete the rate ${points} points = ${amount}?`),
    noRates: p('لا أسعار بعد، فلا يُخصم شيء بالنقاط.', 'No rates yet, so points take nothing off a price.'),
    priceCol: p('السعر', 'Price'),
    points: p('نقاط', 'Points'),
    status: p('الحالة', 'Status'),
    actions: p('الإجراءات', 'Actions'),
    active: p('نشط', 'Active'),
    inactive: p('متوقف', 'Off'),
    turnOn: p('تفعيل', 'Turn on'),
    turnOff: p('إيقاف', 'Turn off'),
    add: p('إضافة', 'Add'),
    edit: p('تعديل', 'Edit'),
    delete: p('حذف', 'Delete'),
    remove: p('إزالة', 'Remove'),
    packagesTitle: p('تعيين النقاط حسب الحزمة', 'Points by package'),
    package: p('الباقة', 'Package'),
    pickPackage: p('اختر الباقة', 'Choose the package'),
    noPackages: p('لا باقة لها نقاط بعد.', 'No package has points yet.'),
    packageRemoveAsk: (name: string) => p(`إزالة نقاط باقة «${name}»؟`, `Remove the points of "${name}"?`),
    noteCancel: p('إلغاء اشتراك يسحب ما بقي من نقاط بيعه، ويعيد النقاط التي خُصمت من سعره.', 'Cancelling a subscription takes back what is left of its sale points, and gives back the points taken off its price.'),
    notePermissions: p('استعمال النقاط في البيع وفي ملف العضو، وتعديلها يدوياً، لكل منها صلاحية في الأدوار، وهي لك وحدك في البداية.', "Using points at sale and on the member's file, and changing them by hand, each have a permission in Roles, yours alone at first."),
  };
}
