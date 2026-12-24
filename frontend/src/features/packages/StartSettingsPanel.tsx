import { useEffect, useState } from 'react';
import { Stepper } from '../../shared/ui/Stepper';
import { LoaderCircle } from 'lucide-react';
import { AlertCircle, CheckCircle2, Info, Save } from '../../shared/ui/solidGlyphs';
import { AppIcon } from '../../shared/ui/AppIcon';
import { SettingToggleRow } from '../../shared/ui/SettingToggleRow';
import { ApiError, apiRequest } from '../../api/client';

// SUB-START-01: Subscription settings → 8. Start and first attendance (owner asked on 2026-12-24 to finish every
// section, and sent the reference "سياسة بدء الاشتراك بأول حضور"). The defaults keep selling as it was: a start any
// number of days ahead and up to 31 days back, no package starting on the first attendance, no no-show follow-up.
// Each package follows this policy, or turns it on or off for itself, in the package form. Only these fields are
// sent, so the other sections keep what they have.

export type FirstVisitLapse = 'KEEP_ORIGINAL' | 'START_LAST_DAY';

export type StartSettings = {
  startFutureMaxDays: number | null;
  startPastMaxDays: number;
  firstVisitStart: boolean;
  firstVisitWaitDays: number;
  firstVisitLapse: FirstVisitLapse;
  noShowFollowUp: boolean;
  noShowDays: number;
};

const KEYS: (keyof StartSettings)[] = ['startFutureMaxDays', 'startPastMaxDays', 'firstVisitStart', 'firstVisitWaitDays', 'firstVisitLapse', 'noShowFollowUp', 'noShowDays'];

export function pickStartSettings(s: StartSettings): StartSettings {
  return Object.fromEntries(KEYS.map((key) => [key, s[key]])) as StartSettings;
}

const clamp = (value: string, min: number, max: number) => Math.max(min, Math.min(max, Math.trunc(Number(value) || 0)));

export default function StartSettingsPanel({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const [settings, setSettings] = useState<StartSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<StartSettings>('/subscription-settings')
      .then((loaded) => { if (active) setSettings(pickStartSettings(loaded)); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : t.loadFailed); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t.loadFailed]);

  function patch(change: Partial<StartSettings>) {
    setSaved(false);
    setSettings((current) => (current ? { ...current, ...change } : current));
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      const loaded = await apiRequest<StartSettings>('/subscription-settings', { method: 'PUT', body: settings });
      setSettings(pickStartSettings(loaded));
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  const limited = settings?.startFutureMaxDays !== null && settings?.startFutureMaxDays !== undefined;

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="start-settings">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="startSettings" variant="badge" />
        <div>
          <h2 className="text-lg font-black text-slate-950" id="start-settings">{t.title}</h2>
          <p className="text-sm text-slate-500">{t.subtitle}</p>
        </div>
      </header>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{t.loading}</p>
      ) : !settings ? (
        <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>
      ) : (
        <>
          <fieldset className="rounded-2xl border border-slate-200 px-4 pt-3" id="start-limits">
            <legend className="px-1 text-sm font-black text-slate-900">{t.limitsTitle}</legend>
            <SettingToggleRow
              checked={limited}
              description={t.futureLimitHint}
              isArabic={isArabic}
              label={t.futureLimit}
              onChange={(on) => patch({ startFutureMaxDays: on ? 30 : null })}
            />
            {limited && (
              <label className="grid max-w-xs gap-1 border-b border-slate-100 py-3 text-sm font-bold text-slate-700">{t.futureDays}
                <Stepper><input className="form-control" inputMode="numeric" max={365} min={0} name="startFutureMaxDays" onChange={(e) => patch({ startFutureMaxDays: clamp(e.target.value, 0, 365) })} type="number" value={settings.startFutureMaxDays ?? 0} /></Stepper>
              </label>
            )}
            <div className="grid gap-1 py-3 text-sm font-bold text-slate-700">
              <label className="grid max-w-xs gap-1">{t.pastDays}
                <Stepper><input className="form-control" inputMode="numeric" max={31} min={0} name="startPastMaxDays" onChange={(e) => patch({ startPastMaxDays: clamp(e.target.value, 0, 31) })} type="number" value={settings.startPastMaxDays} /></Stepper>
              </label>
              <span className="text-xs font-normal text-slate-500">{t.pastHint}</span>
            </div>
          </fieldset>

          <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4">
            <legend className="px-1 text-sm font-black text-slate-900">{t.firstVisitTitle}</legend>
            <p className="text-xs leading-6 text-slate-500">{t.firstVisitIntro} <a className="font-bold text-slate-900 underline" href="#start-limits">{t.limitsLink}</a></p>
            <SettingToggleRow checked={settings.firstVisitStart} description={t.firstVisitHint} isArabic={isArabic} label={t.firstVisit} onChange={(on) => patch({ firstVisitStart: on })} />
            <div className="grid gap-1 text-sm font-bold text-slate-700">
              <label className="grid max-w-xs gap-1">{t.waitDays}
                <Stepper><input className="form-control" inputMode="numeric" max={90} min={1} name="firstVisitWaitDays" onChange={(e) => patch({ firstVisitWaitDays: clamp(e.target.value, 1, 90) })} type="number" value={settings.firstVisitWaitDays} /></Stepper>
              </label>
              <span className="text-xs font-normal text-slate-500">{t.waitDaysHint}</span>
            </div>
            <label className="grid max-w-md gap-1 text-sm font-bold text-slate-700">{t.lapse}
              <select className="form-control" name="firstVisitLapse" onChange={(e) => patch({ firstVisitLapse: e.target.value === 'START_LAST_DAY' ? 'START_LAST_DAY' : 'KEEP_ORIGINAL' })} value={settings.firstVisitLapse}>
                <option value="KEEP_ORIGINAL">{t.lapseKeep}</option>
                <option value="START_LAST_DAY">{t.lapseLastDay}</option>
              </select>
            </label>
            <p className="flex items-start gap-2 rounded-2xl bg-slate-50 p-3 text-xs leading-6 text-slate-600"><Info className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />{t.copyNote}</p>
          </fieldset>

          <fieldset className="rounded-2xl border border-slate-200 px-4 pt-3">
            <legend className="px-1 text-sm font-black text-slate-900">{t.noShowTitle}</legend>
            <SettingToggleRow checked={settings.noShowFollowUp} description={t.noShowHint} isArabic={isArabic} label={t.noShow} onChange={(on) => patch({ noShowFollowUp: on })} />
            <label className="grid max-w-xs gap-1 py-3 text-sm font-bold text-slate-700">{t.noShowDays}
              <Stepper><input className="form-control" disabled={!settings.noShowFollowUp} inputMode="numeric" max={60} min={1} name="noShowDays" onChange={(e) => patch({ noShowDays: clamp(e.target.value, 1, 60) })} type="number" value={settings.noShowDays} /></Stepper>
            </label>
          </fieldset>

          <ul className="space-y-1 rounded-2xl bg-slate-50 p-3 text-xs leading-6 text-slate-600">
            <li>{t.notePackages} <a className="font-bold text-slate-900 underline" href="#/plans">{t.openPlans}</a></li>
            <li>{t.noteWaiting}</li>
            <li>{t.noteFollowUps} <a className="font-bold text-slate-900 underline" href="#/club/follow-ups">{t.openFollowUps}</a></li>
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
    title: p('البداية وأول حضور', 'Start and first attendance'),
    subtitle: p('متى يمكن أن يبدأ الاشتراك عند البيع، وبدايته بأول حضور، ومتابعة من لم يحضر، لكل الفروع.', 'When a subscription may start at sale, starting it on the first attendance, and following up members who have not come, in every branch.'),
    limitsTitle: p('سياسة بدء الاشتراك', 'Subscription start policy'),
    futureLimit: p('تحديد أبعد يوم للبداية في المستقبل', 'Limit how far ahead a subscription may start'),
    futureLimitHint: p('متوقف يعني أن الموظف يختار أي يوم قادم كما هو الآن. التجديد الذي يُحجز تلقائياً بعد الاشتراك الحالي لا يتأثر.', 'Off lets staff pick any day ahead, as now. A renewal queued after the current subscription is not affected.'),
    futureDays: p('أقصى عدد أيام للبداية في المستقبل', 'Most days ahead for the start'),
    pastDays: p('أقصى عدد أيام للبداية في الماضي', 'Most days back for the start'),
    pastHint: p('من 0 إلى 31 يوماً، والحالي 31. صفر يعني أن الاشتراك لا يبدأ قبل يوم البيع.', '0 to 31 days; now 31. 0 means a subscription never starts before the sale day.'),
    firstVisitTitle: p('سياسة بدء الاشتراك بأول حضور', 'Start on the first attendance'),
    firstVisitIntro: p('سياسة الحضور تخص أنواع العضويات. باقات التدريب الشخصي تبقى على البداية المجدولة، إلا إذا فُعّلت السياسة في الباقة نفسها.', 'This policy is for membership types. Personal training packages keep their scheduled start unless the policy is turned on in the package itself.'),
    limitsLink: p('سياسة بدء الاشتراك', 'Subscription start policy'),
    firstVisit: p('بدء الاشتراكات عند أول حضور افتراضياً', 'Start subscriptions on the first attendance by default'),
    firstVisitHint: p('يبقى تاريخ البداية المحدد كتاريخ مخطط حتى أول حضور للعميل، ويتحرك تاريخ النهاية بنفس مدة التأخير. يمكن لكل باقة وراثة السياسة أو تفعيلها أو تعطيلها.', 'The chosen start stays a planned date until the member first comes, and the end moves by the same delay. Each package can follow this policy, or turn it on or off for itself.'),
    waitDays: p('الحد الأقصى لانتظار أول حضور (بالأيام)', 'Most days to wait for the first attendance'),
    waitDaysHint: p('يشمل الحد آخر يوم مسموح، ويمكن للعميل تفعيل الاشتراك بالحضور فيه.', 'The limit includes the last allowed day; the member can still start the subscription by coming on it.'),
    lapse: p('إذا لم يحضر العميل في الوقت المحدد', 'If the member does not come in time'),
    lapseKeep: p('الاحتفاظ بتاريخي البداية والنهاية الأصليين', 'Keep the original start and end dates'),
    lapseLastDay: p('بدء الاشتراك من آخر يوم مسموح', 'Start the subscription on the last allowed day'),
    copyNote: p('هذه الميزة معطلة افتراضياً وتؤثر فقط على الاشتراكات المنشأة بعد تفعيلها. يحتفظ كل اشتراك بنسخة من سياسته.', 'This feature is off by default and affects only subscriptions created after it is turned on. Each subscription keeps a copy of its policy.'),
    noShowTitle: p('متابعة من لم يحضر', 'Follow up members who have not come'),
    noShow: p('فتح متابعة اتصال للبائع', 'Open a call follow-up for the seller'),
    noShowHint: p('إن لم يحضر العضو بعد بداية اشتراكه بهذه الأيام، تُفتح متابعة اتصال واحدة في ملفه وتُسند للبائع. يعمل الفحص كل ساعة.', 'If the member has not come this many days after the start, one call follow-up opens on their file, assigned to the seller. The check runs every hour.'),
    noShowDays: p('بعد كم يوم من البداية', 'Days after the start'),
    notePackages: p('لكل باقة في نموذجها اختيار: تتبع السياسة، أو مفعّلة، أو معطّلة. ويمكن للبائع تغيير الاختيار عند البيع.', 'Each package form has a choice: follow the policy, on, or off. The seller can change it at sale.'),
    openPlans: p('فتح الباقات', 'Open packages'),
    noteWaiting: p('الاشتراك الذي ينتظر أول حضور يمكن إلغاؤه بكامل قيمته، ولا يمكن تجميده أو تحويله أو تغيير باقته قبل أن يبدأ.', 'A subscription waiting for the first attendance can be cancelled at full value; it cannot be frozen, transferred or changed before it starts.'),
    noteFollowUps: p('المتابعات المفتوحة تظهر في:', 'Open follow-ups show in:'),
    openFollowUps: p('المتابعات', 'Follow-ups'),
    noteRoles: p('البيع بعد حدود البداية يحتاج صلاحية «تجاوز حدود بداية الاشتراك»، وهي للمالك فقط حتى تمنحها لدور آخر.', 'Selling past the start limits needs “Override the subscription start limits”, which only the owner holds until you give it to another role.'),
    loading: p('جارٍ التحميل...', 'Loading...'),
    loadFailed: p('تعذر تحميل إعدادات البداية.', 'Could not load the start settings.'),
    saveFailed: p('تعذر حفظ إعدادات البداية.', 'Could not save the start settings.'),
    saved: p('حُفظت إعدادات البداية.', 'Start settings saved.'),
    save: p('حفظ', 'Save'),
  };
}
