import { Stepper } from '../../shared/ui/Stepper';
import { useEffect, useState, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { AlertCircle, CheckCircle2, Info, Save } from '../../shared/ui/solidGlyphs';
import { AppIcon } from '../../shared/ui/AppIcon';
import { SettingToggleRow } from '../../shared/ui/SettingToggleRow';
import { ApiError, apiRequest } from '../../api/client';

// SUB-POINTS-01: Subscription settings → 12. Rewards and points (owner approved the seven proposed decisions on
// 2026-12-24). Off until the owner turns it on: a paid sale earns its package's points (set in the package form, 0 on
// every package), an allowed visit earns the visit points once a day (0), 100 points buy one free day on the member's
// current subscription, points last 365 days (0 = they never expire), and a cancelled sale takes back what is left of
// its points. Swapping points and changing them by hand each have their own permission, the owner's alone at first.
// Only these fields are sent, so the other sections keep what they have.

export type PointsSettings = {
  pointsEnabled: boolean;
  pointsPerVisit: number;
  pointsPerFreeDay: number;
  pointsExpiryDays: number;
};

const KEYS: (keyof PointsSettings)[] = ['pointsEnabled', 'pointsPerVisit', 'pointsPerFreeDay', 'pointsExpiryDays'];

export function pickPoints(s: PointsSettings): PointsSettings {
  return Object.fromEntries(KEYS.map((key) => [key, s[key]])) as PointsSettings;
}

const clamp = (value: string, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(value) || min)));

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
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : t.loadFailed); })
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
      setError(reason instanceof ApiError ? reason.message : t.saveFailed);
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

          <Card title={t.earnTitle}>
            <div className="grid gap-1 py-3">
              <span className="text-sm font-bold text-slate-700">{t.sale}</span>
              <span className="text-xs leading-6 text-slate-500">{t.saleHint}</span>
              <a className="w-fit text-sm font-bold text-sky-700 underline-offset-4 hover:underline" data-points-packages href="#/plans">{t.openPackages}</a>
            </div>
            <label className="grid max-w-xs gap-1 py-3 text-sm font-bold text-slate-700">{t.visit}
              <span className="text-xs font-normal leading-6 text-slate-500">{t.visitHint}</span>
              <Stepper><input className="form-control" disabled={off} inputMode="numeric" max={1000} min={0} name="pointsPerVisit" onChange={(e) => patch({ pointsPerVisit: clamp(e.target.value, 0, 1000) })} type="number" value={settings.pointsPerVisit} /></Stepper>
            </label>
          </Card>

          <Card title={t.useTitle}>
            <label className="grid max-w-xs gap-1 py-3 text-sm font-bold text-slate-700">{t.perDay}
              <span className="text-xs font-normal leading-6 text-slate-500">{t.perDayHint}</span>
              <Stepper><input className="form-control" disabled={off} inputMode="numeric" max={100000} min={1} name="pointsPerFreeDay" onChange={(e) => patch({ pointsPerFreeDay: clamp(e.target.value, 1, 100000) })} type="number" value={settings.pointsPerFreeDay} /></Stepper>
            </label>
            <label className="grid max-w-xs gap-1 py-3 text-sm font-bold text-slate-700">{t.expiry}
              <span className="text-xs font-normal leading-6 text-slate-500">{t.expiryHint}</span>
              <Stepper><input className="form-control" disabled={off} inputMode="numeric" max={3650} min={0} name="pointsExpiryDays" onChange={(e) => patch({ pointsExpiryDays: clamp(e.target.value, 0, 3650) })} type="number" value={settings.pointsExpiryDays} /></Stepper>
            </label>
            <Coming label={t.discount} note={t.discountNote} />
          </Card>

          <ul className="space-y-1 rounded-2xl bg-slate-50 p-3 text-xs leading-6 text-slate-600">
            <li>{t.noteCancel}</li>
            <li>{t.notePermissions}</li>
            <li>{t.noteInvite}</li>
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

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-2xl border border-slate-200 px-4 pt-3">
      <legend className="px-1 text-sm font-black text-slate-900">{title}</legend>
      <div className="divide-y divide-slate-100">{children}</div>
    </fieldset>
  );
}

function Coming({ label, note }: { label: string; note: string }) {
  return (
    <div className="flex items-start justify-between gap-3 py-3" data-coming="true">
      <div className="grid gap-0.5">
        <span className="text-sm font-bold text-slate-400">{label}</span>
        <span className="text-xs leading-6 text-slate-400">{note}</span>
      </div>
    </div>
  );
}

function text(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    title: p('المكافآت والنقاط', 'Rewards and points'),
    subtitle: p('نقاط يكسبها العضو من الباقات والزيارات ويستبدلها أياماً مجانية.', 'Points members earn from packages and visits, and swap for free days.'),
    intro: p('كل شيء هنا مطفأ حتى تشغّله. النقاط تُستبدل أياماً مجانية فقط، فلا تحتاج قيمة بعملة كل فرع.', 'Everything here is off until you turn it on. Points buy free days only, so they need no value in each branch currency.'),
    loading: p('جارٍ تحميل الإعدادات', 'Loading the settings'),
    loadFailed: p('تعذر تحميل الإعدادات.', 'Could not load the settings.'),
    saveFailed: p('تعذر حفظ الإعدادات.', 'Could not save the settings.'),
    saved: p('حُفظت الإعدادات.', 'Settings saved.'),
    save: p('حفظ', 'Save'),
    mainTitle: p('التشغيل', 'On or off'),
    enabled: p('تشغيل المكافآت والنقاط', 'Turn on rewards and points'),
    enabledHint: p('حين يُطفأ لا يكسب أحد نقاطاً ولا يستبدلها، وتبقى الأرصدة كما هي.', 'While off nobody earns or swaps points, and balances stay as they are.'),
    earnTitle: p('كسب النقاط', 'Earning points'),
    sale: p('نقاط الباقة عند البيع', "A package's points on sale"),
    saleHint: p('تكتب عدد نقاط كل باقة في نموذج الباقة، ويبدأ صفراً. تُحسب عند بيعها بسعر أعلى من صفر، نقداً أو بالأقساط، لا عند تغيير الباقة.', "You set each package's points in the package form, starting at 0. A sale above 0 earns them, paid now or in instalments; a package change does not."),
    openPackages: p('فتح الباقات', 'Open packages'),
    visit: p('نقاط كل زيارة', 'Points for a visit'),
    visitHint: p('لكل دخول مسموح، مرة واحدة في اليوم. صفر يعني لا نقاط للزيارات.', 'For each allowed entry, once a day. 0 means visits earn nothing.'),
    useTitle: p('استبدال النقاط وانتهاؤها', 'Using points and when they end'),
    perDay: p('النقاط لليوم المجاني الواحد', 'Points for one free day'),
    perDayHint: p('يُضاف اليوم إلى اشتراك العضو الحالي، ويجب أن يكون الاشتراك سارياً.', "The day is added to the member's current subscription, which has to be running."),
    expiry: p('مدة بقاء النقاط بالأيام', 'Days points last'),
    expiryHint: p('من يوم كسبها. صفر يعني أنها لا تنتهي. تُصرف النقاط الأقرب انتهاءً أولاً.', 'From the day they are earned. 0 means they never end. The points that end first are used first.'),
    discount: p('الخصم بالنقاط على التجديد أو المتجر', 'Points as a discount on renewals or the shop'),
    discountNote: p('لاحقاً: يحتاج قيمة للنقطة بعملة كل فرع.', 'Later: it needs a point value in each branch currency.'),
    noteCancel: p('إلغاء اشتراك يسحب ما بقي من نقاط بيعه، ولا ينزل رصيد أحد تحت الصفر.', 'Cancelling a subscription takes back what is left of its sale points, and no balance goes below 0.'),
    notePermissions: p('الاستبدال والتعديل اليدوي من ملف العضو، لكل منهما صلاحية في الأدوار، وهما لك وحدك في البداية.', "Swapping and changing points by hand are on the member's file. Each has its permission in Roles, and both are yours alone at first."),
    noteInvite: p('مكافأة دعوة صديق تبقى أياماً مجانية كما هي في سياسة الدعوات.', 'The invite-a-friend reward stays as free days, as in the invitation policy.'),
  };
}
