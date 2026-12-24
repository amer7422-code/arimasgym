import { Stepper } from '../../shared/ui/Stepper';
import { useEffect, useState } from 'react';
import { AppIcon } from '../../shared/ui/AppIcon';
import { LoaderCircle } from 'lucide-react';
import { AlertCircle, CheckCircle2, Save } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';

// REF-001: Settings → Customers and registration → Invite a friend. Off until the owner turns it on. Stored with
// the subscription settings, and only these fields are sent, so the other settings screens are left as they are.
// How many friends a member may invite is set on each package.

type InviteSettings = { inviteFriendEnabled: boolean; inviteValidDays: number; referralRewardDays: number; inviteValidUnit?: 'DAYS' | 'HOURS' };

export default function InviteFriendSettingsPanel({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const [settings, setSettings] = useState<InviteSettings | null>(null);
  const [validDays, setValidDays] = useState('7');
  const [rewardDays, setRewardDays] = useState('7');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function show(loaded: InviteSettings) {
    setSettings(pick(loaded));
    setValidDays(String(loaded.inviteValidDays));
    setRewardDays(String(loaded.referralRewardDays));
  }

  useEffect(() => {
    let active = true;
    apiRequest<InviteSettings>('/subscription-settings')
      .then((loaded) => { if (active) show(loaded); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : t.loadFailed); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t.loadFailed]);

  const valid = Number(validDays);
  const reward = Number(rewardDays);
  // SUB-INVITES-01: a pass set in hours is edited in Subscription settings → 11. Invitation policy.
  const inHours = settings?.inviteValidUnit === 'HOURS';
  const numbersOk = (inHours || (Number.isInteger(valid) && valid >= 1 && valid <= 90)) && Number.isInteger(reward) && reward >= 0 && reward <= 90;

  async function save() {
    if (!settings) return;
    if (!numbersOk) { setError(t.badNumbers); return; }
    setSaving(true);
    setError(null);
    try {
      show(await apiRequest<InviteSettings>('/subscription-settings', {
        method: 'PUT',
        body: { inviteFriendEnabled: settings.inviteFriendEnabled, ...(inHours ? {} : { inviteValidDays: valid }), referralRewardDays: reward },
      }));
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="invite-settings">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="inviteFriend" variant="badge" />
        <div>
          <h2 className="text-lg font-black text-slate-950" id="invite-settings">{t.title}</h2>
          <p className="text-sm text-slate-500">{t.subtitle}</p>
        </div>
      </header>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{t.loading}</p>
      ) : !settings ? (
        <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>
      ) : (
        <>
          <label className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200 px-4 py-3">
            <span>
              <span className="block text-sm font-bold text-slate-800">{t.enabled}</span>
              <span className="block text-xs text-slate-500">{t.enabledHint}</span>
            </span>
            <input
              checked={settings.inviteFriendEnabled}
              className="mt-1 h-5 w-5"
              name="inviteFriendEnabled"
              onChange={(e) => { setSaved(false); setSettings({ ...settings, inviteFriendEnabled: e.target.checked }); }}
              role="switch"
              type="checkbox"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            {inHours ? (
              <p className="text-sm text-slate-600">{t.validInHours(settings.inviteValidDays)}</p>
            ) : (
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.validDays}
                <Stepper><input className="form-control" inputMode="numeric" max={90} min={1} name="inviteValidDays" onChange={(e) => { setSaved(false); setValidDays(e.target.value); }} type="number" value={validDays} /></Stepper>
                <span className="text-xs font-normal text-slate-500">{t.validHint}</span>
              </label>
            )}
            <label className="grid gap-1 text-sm font-bold text-slate-700">{t.rewardDays}
              <Stepper><input className="form-control" inputMode="numeric" max={90} min={0} name="referralRewardDays" onChange={(e) => { setSaved(false); setRewardDays(e.target.value); }} type="number" value={rewardDays} /></Stepper>
              <span className="text-xs font-normal text-slate-500">{t.rewardHint}</span>
            </label>
          </div>
          <p className="rounded-2xl bg-slate-50 p-3 text-xs leading-6 text-slate-600">{t.packagesNote}</p>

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

function pick(s: InviteSettings): InviteSettings {
  return { inviteFriendEnabled: s.inviteFriendEnabled, inviteValidDays: s.inviteValidDays, referralRewardDays: s.referralRewardDays, inviteValidUnit: s.inviteValidUnit };
}

function text(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    title: p('دعوة صديق', 'Invite a friend'),
    subtitle: p('يدعو العضو صديقاً لزيارة واحدة، ويحصل على أيام مجانية إذا اشترك صديقه.', 'A member invites a friend for one visit, and gets free days if the friend subscribes.'),
    enabled: p('تفعيل دعوة صديق', 'Turn on invite a friend'),
    enabledHint: p('عند الإيقاف لا تُقبل دعوات جديدة، ولا تُضاف مكافآت. الدعوات السابقة تبقى صالحة حتى تنتهي.', 'When off, no new invitations are accepted and no rewards are added. Earlier passes stay valid until they end.'),
    validDays: p('صلاحية رمز الصديق (أيام)', "Friend's pass lasts (days)"),
    validHint: p('زيارة واحدة خلال هذه الأيام. من 1 إلى 90. بقية قواعد التذكرة في إعدادات الاشتراكات ← سياسة الدعوات.', 'One visit within these days. 1 to 90. The other pass rules are in Subscription settings → Invitation policy.'),
    validInHours: (hours: number) => p(`صلاحية التذكرة ${hours} ساعة، وتُضبط في إعدادات الاشتراكات ← سياسة الدعوات.`, `The pass lasts ${hours} hours; set it in Subscription settings → Invitation policy.`),
    rewardDays: p('مكافأة العضو الداعي (أيام)', "Inviter's reward (days)"),
    rewardHint: p('تُضاف لاشتراكه عند أول اشتراك مدفوع لصديقه. صفر يعني بلا مكافأة.', "Added to their subscription when the friend's first paid subscription is sold. Zero means no reward."),
    packagesNote: p('عدد الدعوات لكل عضو يُحدَّد في الباقة («عدد الدعوات الممنوحة») ويُحسب من اشتراكه الساري. الباقات تبدأ بصفر دعوات.', "How many friends a member may invite is set on each package (Invitations granted) and counted on their current subscription. Packages start at zero."),
    badNumbers: p('صلاحية الرمز من 1 إلى 90 يوماً، والمكافأة من 0 إلى 90 يوماً.', 'The pass lasts 1 to 90 days, and the reward is 0 to 90 days.'),
    save: p('حفظ', 'Save'),
    saved: p('تم الحفظ.', 'Saved.'),
    loading: p('جارٍ التحميل…', 'Loading…'),
    loadFailed: p('تعذر تحميل الإعدادات.', 'Could not load the settings.'),
    saveFailed: p('تعذر الحفظ.', 'Could not save.'),
  };
}
