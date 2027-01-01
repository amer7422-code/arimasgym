import { Stepper } from '../../shared/ui/Stepper';
import { useEffect, useState } from 'react';
import { LoaderCircle, Plus, X } from 'lucide-react';
import { AlertCircle, CheckCircle2, Save } from '../../shared/ui/solidGlyphs';
import { AppIcon } from '../../shared/ui/AppIcon';
import { SettingToggleRow } from '../../shared/ui/SettingToggleRow';
import { ApiError, apiRequest } from '../../api/client';

// SUB-FREEZE-01: Subscription settings → 2. Freezing. Every rule is its own switch and starts off, so freezing
// behaves as before until the owner turns a rule on. Staff with "تجاوز قواعد التجميد" (subscription.freeze.override,
// set in Roles) may still freeze past the count, last-days and minimum rules with a written reason. Only the freeze
// fields are sent, so the other sections keep what they have.

type ReasonMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';

export type FreezeSettings = {
  freezeBackdateMaxDays: number;
  freezeDefaultMaxDays: number;
  freezeMinDaysEnabled: boolean;
  freezeMinDays: number;
  freezeMaxCount: number;
  freezeBlockLastDays: number;
  freezeReasonMode: ReasonMode;
  freezeReasons: string[];
  freezeBackdateReasonRequired: boolean;
  freezeExhaustedAlert: boolean;
};

const DEFAULT_COUNT = 1;
const DEFAULT_LAST_DAYS = 3;

export function pickFreezeSettings(s: FreezeSettings): FreezeSettings {
  return {
    freezeBackdateMaxDays: s.freezeBackdateMaxDays,
    freezeDefaultMaxDays: s.freezeDefaultMaxDays,
    freezeMinDaysEnabled: s.freezeMinDaysEnabled,
    freezeMinDays: s.freezeMinDays,
    freezeMaxCount: s.freezeMaxCount,
    freezeBlockLastDays: s.freezeBlockLastDays,
    freezeReasonMode: s.freezeReasonMode,
    freezeReasons: s.freezeReasons,
    freezeBackdateReasonRequired: s.freezeBackdateReasonRequired,
    freezeExhaustedAlert: s.freezeExhaustedAlert,
  };
}

const clamp = (value: string, min: number, max: number) => Math.max(min, Math.min(max, Math.trunc(Number(value) || 0)));

export default function FreezeSettingsPanel({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const [settings, setSettings] = useState<FreezeSettings | null>(null);
  const [newReason, setNewReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<FreezeSettings>('/subscription-settings')
      .then((loaded) => { if (active) setSettings(pickFreezeSettings(loaded)); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : t.loadFailed); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t.loadFailed]);

  function patch(change: Partial<FreezeSettings>) {
    setSaved(false);
    setSettings((current) => (current ? { ...current, ...change } : current));
  }

  function addReason() {
    const value = newReason.trim().slice(0, 60);
    if (!settings || !value || settings.freezeReasons.includes(value) || settings.freezeReasons.length >= 20) return;
    patch({ freezeReasons: [...settings.freezeReasons, value] });
    setNewReason('');
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      setSettings(pickFreezeSettings(await apiRequest<FreezeSettings>('/subscription-settings', { method: 'PUT', body: settings })));
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  const reasonShown = settings ? settings.freezeReasonMode !== 'HIDDEN' : false;

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="freeze-settings">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="freezeSettings" variant="badge" />
        <div>
          <h2 className="text-lg font-black text-slate-950" id="freeze-settings">{t.title}</h2>
          <p className="text-sm text-slate-500">{t.subtitle}</p>
        </div>
      </header>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{t.loading}</p>
      ) : !settings ? (
        <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-bold text-slate-700">{t.defaultMax}
              <Stepper><input className="form-control" inputMode="numeric" max={365} min={0} name="freezeDefaultMaxDays" onChange={(e) => patch({ freezeDefaultMaxDays: clamp(e.target.value, 0, 365) })} type="number" value={settings.freezeDefaultMaxDays} /></Stepper>
              <span className="text-xs font-normal text-slate-500">{t.defaultMaxHint}</span>
            </label>
            <label className="grid gap-1 text-sm font-bold text-slate-700">{t.backdate}
              <Stepper><input className="form-control" inputMode="numeric" max={60} min={0} name="freezeBackdateMaxDays" onChange={(e) => patch({ freezeBackdateMaxDays: clamp(e.target.value, 0, 60) })} type="number" value={settings.freezeBackdateMaxDays} /></Stepper>
              <span className="text-xs font-normal text-slate-500">{t.backdateHint}</span>
            </label>
          </div>

          <div className="rounded-2xl border border-slate-200 px-4">
            <SettingToggleRow
              checked={settings.freezeMinDaysEnabled}
              description={t.minDaysHint}
              isArabic={isArabic}
              label={t.minDays}
              onChange={(on) => patch({ freezeMinDaysEnabled: on })}
            >
              <label className="grid max-w-xs gap-1 text-sm font-bold text-slate-700">{t.minDaysValue}
                <Stepper><input className="form-control" inputMode="numeric" max={90} min={1} name="freezeMinDays" onChange={(e) => patch({ freezeMinDays: clamp(e.target.value, 1, 90) })} type="number" value={settings.freezeMinDays} /></Stepper>
              </label>
            </SettingToggleRow>

            <SettingToggleRow
              checked={settings.freezeMaxCount > 0}
              description={t.maxCountHint}
              isArabic={isArabic}
              label={t.maxCount}
              onChange={(on) => patch({ freezeMaxCount: on ? DEFAULT_COUNT : 0 })}
            >
              <label className="grid max-w-xs gap-1 text-sm font-bold text-slate-700">{t.maxCountValue}
                <Stepper><input className="form-control" inputMode="numeric" max={20} min={1} name="freezeMaxCount" onChange={(e) => patch({ freezeMaxCount: clamp(e.target.value, 1, 20) })} type="number" value={settings.freezeMaxCount} /></Stepper>
              </label>
            </SettingToggleRow>

            <SettingToggleRow
              checked={settings.freezeBlockLastDays > 0}
              description={t.lastDaysHint}
              isArabic={isArabic}
              label={t.lastDays}
              onChange={(on) => patch({ freezeBlockLastDays: on ? DEFAULT_LAST_DAYS : 0 })}
            >
              <label className="grid max-w-xs gap-1 text-sm font-bold text-slate-700">{t.lastDaysValue}
                <Stepper><input className="form-control" inputMode="numeric" max={60} min={1} name="freezeBlockLastDays" onChange={(e) => patch({ freezeBlockLastDays: clamp(e.target.value, 1, 60) })} type="number" value={settings.freezeBlockLastDays} /></Stepper>
              </label>
            </SettingToggleRow>

            <SettingToggleRow
              checked={reasonShown}
              description={t.reasonHint}
              isArabic={isArabic}
              label={t.reason}
              onChange={(on) => patch({ freezeReasonMode: on ? 'OPTIONAL' : 'HIDDEN' })}
              onRequirementChange={(value) => patch({ freezeReasonMode: value === 'required' ? 'REQUIRED' : 'OPTIONAL' })}
              requirement={settings.freezeReasonMode === 'REQUIRED' ? 'required' : 'optional'}
            >
              <fieldset className="space-y-2">
                <legend className="text-sm font-bold text-slate-700">{t.reasons}</legend>
                <ul className="flex flex-wrap gap-2">
                  {settings.freezeReasons.map((item) => (
                    <li className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-1 pe-1 ps-3 text-sm" key={item}>
                      {item}
                      <button aria-label={`${t.removeReason}: ${item}`} className="icon-button h-7 w-7 p-1" onClick={() => patch({ freezeReasons: settings.freezeReasons.filter((r) => r !== item) })} type="button"><X className="h-4 w-4" aria-hidden="true" /></button>
                    </li>
                  ))}
                </ul>
                <div className="flex max-w-md gap-2">
                  <input aria-label={t.addReason} className="form-control" maxLength={60} onChange={(e) => setNewReason(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addReason(); } }} value={newReason} />
                  <button className="shrink-0 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" disabled={!newReason.trim() || settings.freezeReasons.length >= 20} onClick={addReason} type="button"><Plus className="inline h-4 w-4" aria-hidden="true" /> {t.addReason}</button>
                </div>
                <span className="block text-xs text-slate-500">{t.reasonsHint}</span>
              </fieldset>
            </SettingToggleRow>

            <SettingToggleRow
              checked={settings.freezeBackdateReasonRequired}
              description={t.backdateReasonHint}
              isArabic={isArabic}
              label={t.backdateReason}
              onChange={(on) => patch({ freezeBackdateReasonRequired: on })}
            />

            <SettingToggleRow
              checked={settings.freezeExhaustedAlert}
              description={t.alertHint}
              isArabic={isArabic}
              label={t.alert}
              onChange={(on) => patch({ freezeExhaustedAlert: on })}
            />
          </div>

          <ul className="space-y-1 rounded-2xl bg-slate-50 p-3 text-xs leading-6 text-slate-600">
            <li>{t.notePackages}</li>
            <li>{t.noteOverride} <a className="font-bold text-slate-900 underline" href="#/system/roles">{t.openRoles}</a></li>
            <li>{t.noteExtraDays} <a className="font-bold text-slate-900 underline" href="#/services">{t.openServices}</a></li>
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
    title: p('التجميد', 'Freezing'),
    subtitle: p('قواعد تجميد الاشتراكات لكل الفروع. كل قاعدة تعمل فقط بعد تشغيلها.', 'Freeze rules for every branch. Each rule works only once it is turned on.'),
    defaultMax: p('أيام التجميد للباقة الجديدة', 'Freeze days for a new package'),
    defaultMaxHint: p('تبدأ بها كل باقة جديدة، ويمكن تغييرها في كل باقة.', 'Every new package starts with this, and each package can change it.'),
    backdate: p('أقصى عدد أيام للتجميد بأثر رجعي', 'Most days a freeze may start in the past'),
    backdateHint: p('لمن لديه صلاحية التجميد بأثر رجعي. صفر يمنعه.', 'For staff allowed to backdate freezes. Zero turns it off.'),
    minDays: p('حد أدنى موحد لمدة التجميد', 'One minimum freeze length for every package'),
    minDaysHint: p('إذا فُك التجميد قبل هذه المدة تُخصم المدة الدنيا من رصيد أيام التجميد، ويُمدَّد الاشتراك بالأيام الفعلية فقط. لا يبدأ تجميد إذا كان الرصيد أقل منها.', 'If a freeze ends sooner, the minimum still comes off the freeze allowance, and the subscription moves by the actual days only. No freeze starts when less than this is left.'),
    minDaysValue: p('الحد الأدنى (أيام)', 'Minimum (days)'),
    maxCount: p('حد لعدد مرات التجميد', 'A limit on how many times'),
    maxCountHint: p('أقصى عدد مرات يُجمَّد فيها الاشتراك الواحد.', 'The most times one subscription may be frozen.'),
    maxCountValue: p('عدد المرات للاشتراك', 'Times per subscription'),
    lastDays: p('منع التجميد في آخر أيام الاشتراك', 'No freeze in the last days of a subscription'),
    lastDaysHint: p('لا يبدأ تجميد خلال هذه الأيام قبل نهاية الاشتراك، ويشمل ذلك التجميد بأثر رجعي.', 'No freeze may start this close to the end, backdated freezes included.'),
    lastDaysValue: p('آخر عدد من الأيام', 'Last number of days'),
    reason: p('سبب التجميد في نافذة التجميد', 'Freeze reason in the freeze form'),
    reasonHint: p('عند الإيقاف يختفي حقل السبب. اختر إلزامي ليُطلب السبب في كل تجميد.', 'When off, the reason field is hidden. Choose required to ask for it on every freeze.'),
    reasons: p('أسباب جاهزة', 'Ready-made reasons'),
    reasonsHint: p('تظهر للاختيار في نافذة التجميد، ويمكن كتابة سبب آخر.', 'Offered in the freeze form; another reason can still be typed.'),
    addReason: p('إضافة سبب', 'Add reason'),
    removeReason: p('حذف السبب', 'Remove reason'),
    backdateReason: p('السبب إلزامي في التجميد بأثر رجعي', 'A backdated freeze always needs a reason'),
    backdateReasonHint: p('يُطلب السبب عند بدء التجميد من يوم سابق، حتى لو كان السبب اختيارياً في غيره.', 'The reason is asked for when a freeze starts on an earlier day, even if it is optional otherwise.'),
    alert: p('تنبيه عند نفاد رصيد التجميد', 'Alert when freeze days run out'),
    alertHint: p('بطاقة في مركز الإشعارات لكل اشتراك ما زال مجمّداً بعد نفاد أيامه، لمن يستلم تنبيهات الاشتراكات.', 'A card in the notification centre for each subscription still frozen after its days ran out, for staff who receive subscription alerts.'),
    notePackages: p('أقصى أيام التجميد يُضبط في كل باقة، والقواعد هنا تُطبَّق على كل الباقات.', 'Each package sets its own most freeze days; the rules here apply to every package.'),
    noteOverride: p('من يملك صلاحية «تجاوز قواعد التجميد» يستطيع التجميد رغم الحد الأدنى وعدد المرات وآخر الأيام، مع كتابة السبب.', 'Staff with "Pass the freeze rules" may freeze past the minimum, the count and the last days, with a written reason.'),
    openRoles: p('الأدوار والصلاحيات', 'Roles'),
    noteExtraDays: p('لزيادة رصيد عضو، بِع له خدمة أيام تجميد إضافية.', 'To give a member more days, sell them an extra freeze days service.'),
    openServices: p('الخدمات', 'Services'),
    save: p('حفظ', 'Save'),
    saved: p('تم الحفظ.', 'Saved.'),
    loading: p('جارٍ التحميل…', 'Loading…'),
    loadFailed: p('تعذر تحميل الإعدادات.', 'Could not load the settings.'),
    saveFailed: p('تعذر الحفظ.', 'Could not save.'),
  };
}
