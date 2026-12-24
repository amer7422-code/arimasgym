import { Stepper } from '../../shared/ui/Stepper';
import { useEffect, useState, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { AlertCircle, CheckCircle2, Info, Save } from '../../shared/ui/solidGlyphs';
import { AppIcon } from '../../shared/ui/AppIcon';
import { SettingToggleRow } from '../../shared/ui/SettingToggleRow';
import { ApiError, apiRequest } from '../../api/client';

// SUB-INVITES-01: Subscription settings → 11. Invitation policy (owner approved the proposal and his reference
// pictures on 2026-12-24). Every rule starts off or at today's value: the pass stays on, valid 7 days at the inviting
// branch only; no guest or staff limit; a national ID used before is allowed. "Override invitation limits"
// (lead.invite.override) passes the guest and staff limits with a written reason. SUB-INVITES-02: staff without it may
// send an override request to the approvals center (off); the pass and the rating link go on WhatsApp through their
// automatic messages (each off until turned on there, and only to a guest who agreed). Rows that need a part the
// system does not have yet (the customer app, reading ID cards) show as coming, so the page matches the reference.
// Only these fields are sent, so the other sections keep what they have.

export type InvitePolicySettings = {
  invitePassEnabled: boolean;
  inviteValidDays: number;
  inviteValidUnit: 'DAYS' | 'HOURS';
  inviteAnyBranch: boolean;
  guestInviteLimitEnabled: boolean;
  guestInviteMax: number;
  guestInviteReset: 'CALENDAR_MONTH' | 'CALENDAR_YEAR' | 'NEVER';
  staffInviteLimitEnabled: boolean;
  staffInviteMax: number;
  staffInvitePeriod: 'DAY' | 'WEEK' | 'MONTH';
  staffReinviteBlock: boolean;
  inviteNationalIdPolicy: 'ALLOW' | 'WARN' | 'BLOCK';
  inviteOverrideRequestsEnabled: boolean;
};

const KEYS: (keyof InvitePolicySettings)[] = [
  'invitePassEnabled', 'inviteValidDays', 'inviteValidUnit', 'inviteAnyBranch', 'guestInviteLimitEnabled', 'guestInviteMax',
  'guestInviteReset', 'staffInviteLimitEnabled', 'staffInviteMax', 'staffInvitePeriod', 'staffReinviteBlock', 'inviteNationalIdPolicy',
  'inviteOverrideRequestsEnabled',
];

export function pickInvitePolicy(s: InvitePolicySettings): InvitePolicySettings {
  return Object.fromEntries(KEYS.map((key) => [key, s[key]])) as InvitePolicySettings;
}

const clamp = (value: string, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(value) || min)));

export default function InvitePolicySettingsPanel({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const [settings, setSettings] = useState<InvitePolicySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<InvitePolicySettings>('/subscription-settings')
      .then((loaded) => { if (active) setSettings(pickInvitePolicy(loaded)); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : t.loadFailed); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t.loadFailed]);

  function patch(change: Partial<InvitePolicySettings>) {
    setSaved(false);
    setSettings((current) => (current ? { ...current, ...change } : current));
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      const loaded = await apiRequest<InvitePolicySettings>('/subscription-settings', { method: 'PUT', body: settings });
      setSettings(pickInvitePolicy(loaded));
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  const validMax = settings?.inviteValidUnit === 'HOURS' ? 720 : 90;

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="invite-policy-settings">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="invitePolicySettings" variant="badge" />
        <div>
          <h2 className="text-lg font-black text-slate-950" id="invite-policy-settings">{t.title}</h2>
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

          <Card title={t.passTitle}>
            <SettingToggleRow checked={settings.invitePassEnabled} description={t.passHint} isArabic={isArabic} label={t.pass} onChange={(on) => patch({ invitePassEnabled: on })} />
            <div className="grid gap-2 py-3">
              <span className="text-sm font-bold text-slate-700">{t.valid}</span>
              <span className="text-xs leading-6 text-slate-500">{t.validHint}</span>
              <div className="grid max-w-md grid-cols-2 gap-2">
                <Stepper><input aria-label={t.validAmount} className="form-control" disabled={!settings.invitePassEnabled} inputMode="numeric" max={validMax} min={1} name="inviteValidDays" onChange={(e) => patch({ inviteValidDays: clamp(e.target.value, 1, validMax) })} type="number" value={settings.inviteValidDays} /></Stepper>
                <select aria-label={t.validUnit} className="form-control" disabled={!settings.invitePassEnabled} name="inviteValidUnit" onChange={(e) => { const unit = e.target.value as InvitePolicySettings['inviteValidUnit']; patch({ inviteValidUnit: unit, inviteValidDays: Math.min(settings.inviteValidDays, unit === 'HOURS' ? 720 : 90) }); }} value={settings.inviteValidUnit}>
                  <option value="DAYS">{t.days}</option>
                  <option value="HOURS">{t.hours}</option>
                </select>
              </div>
            </div>
            <SettingToggleRow checked={settings.inviteAnyBranch} description={t.anyBranchHint} disabled={!settings.invitePassEnabled} isArabic={isArabic} label={t.anyBranch} onChange={(on) => patch({ inviteAnyBranch: on })} />
            <Automation href={AUTOMATIONS} label={t.sendPass} link={t.openAutomations} note={t.sendPassHint} />
          </Card>

          <Card title={t.ratingTitle}>
            <Automation href={AUTOMATIONS} label={t.rating} link={t.openAutomations} note={t.ratingHint} />
            <Automation href={AUTOMATIONS} label={t.inviterNote} link={t.openAutomations} note={t.inviterNoteHint} />
          </Card>

          <Card title={t.guestTitle}>
            <SettingToggleRow checked={settings.guestInviteLimitEnabled} description={t.guestHint} isArabic={isArabic} label={t.guest} onChange={(on) => patch({ guestInviteLimitEnabled: on })}>
              <div className="grid max-w-md gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-bold text-slate-700">{t.guestMax}
                  <Stepper><input className="form-control" inputMode="numeric" max={50} min={1} name="guestInviteMax" onChange={(e) => patch({ guestInviteMax: clamp(e.target.value, 1, 50) })} type="number" value={settings.guestInviteMax} /></Stepper>
                </label>
                <label className="grid gap-1 text-sm font-bold text-slate-700">{t.reset}
                  <select className="form-control" name="guestInviteReset" onChange={(e) => patch({ guestInviteReset: e.target.value as InvitePolicySettings['guestInviteReset'] })} value={settings.guestInviteReset}>
                    <option value="CALENDAR_MONTH">{t.month}</option>
                    <option value="CALENDAR_YEAR">{t.year}</option>
                    <option value="NEVER">{t.never}</option>
                  </select>
                </label>
              </div>
            </SettingToggleRow>
          </Card>

          <Card title={t.staffTitle}>
            <SettingToggleRow checked={settings.staffInviteLimitEnabled} description={t.staffHint} isArabic={isArabic} label={t.staff} onChange={(on) => patch({ staffInviteLimitEnabled: on })}>
              <div className="grid max-w-md gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-bold text-slate-700">{t.staffMax}
                  <Stepper><input className="form-control" inputMode="numeric" max={1000} min={1} name="staffInviteMax" onChange={(e) => patch({ staffInviteMax: clamp(e.target.value, 1, 1000) })} type="number" value={settings.staffInviteMax} /></Stepper>
                </label>
                <label className="grid gap-1 text-sm font-bold text-slate-700">{t.per}
                  <select className="form-control" name="staffInvitePeriod" onChange={(e) => patch({ staffInvitePeriod: e.target.value as InvitePolicySettings['staffInvitePeriod'] })} value={settings.staffInvitePeriod}>
                    <option value="DAY">{t.day}</option>
                    <option value="WEEK">{t.week}</option>
                    <option value="MONTH">{t.monthShort}</option>
                  </select>
                </label>
              </div>
            </SettingToggleRow>
            <SettingToggleRow checked={settings.staffReinviteBlock} description={t.reinviteHint} isArabic={isArabic} label={t.reinvite} onChange={(on) => patch({ staffReinviteBlock: on })} />
            <SettingToggleRow checked={settings.inviteOverrideRequestsEnabled} description={t.requestsHint} isArabic={isArabic} label={t.requests} onChange={(on) => patch({ inviteOverrideRequestsEnabled: on })} />
            <p className="py-3 text-xs leading-6 text-slate-500">{t.overrideNote}</p>
          </Card>

          <Card title={t.appTitle}>
            <Coming label={t.appOwner} note={t.needsApp} />
            <Coming label={t.appMember} note={t.needsApp} />
            <Coming label={t.appVerify} note={t.needsApp} />
          </Card>

          <Card title={t.identityTitle}>
            <Coming label={t.readId} note={t.needsReader} />
            <Coming label={t.editName} note={t.needsReader} />
            <Coming label={t.editId} note={t.needsReader} />
            <label className="grid max-w-md gap-1 py-3 text-sm font-bold text-slate-700">{t.duplicate}
              <span className="text-xs font-normal leading-6 text-slate-500">{t.duplicateHint}</span>
              <select className="form-control" name="inviteNationalIdPolicy" onChange={(e) => patch({ inviteNationalIdPolicy: e.target.value as InvitePolicySettings['inviteNationalIdPolicy'] })} value={settings.inviteNationalIdPolicy}>
                <option value="ALLOW">{t.allow}</option>
                <option value="WARN">{t.warn}</option>
                <option value="BLOCK">{t.block}</option>
              </select>
            </label>
          </Card>

          <ul className="space-y-1 rounded-2xl bg-slate-50 p-3 text-xs leading-6 text-slate-600">
            <li>{t.noteSwitch}</li>
            <li>{t.notePackages}</li>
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
      {children}
    </fieldset>
  );
}

const AUTOMATIONS = '#/marketing/whatsapp/automations';

// SUB-INVITES-02: a message that is turned on, with its template and delay, on the WhatsApp automatic messages page.
function Automation({ label, note, link, href }: { label: string; note: string; link: string; href: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 py-3 last:border-b-0" data-automation="true">
      <div className="grid gap-0.5">
        <span className="text-sm font-bold text-slate-700">{label}</span>
        <span className="text-xs leading-6 text-slate-500">{note}</span>
      </div>
      <a className="secondary-button shrink-0" href={href}>{link}</a>
    </div>
  );
}

// A row of the reference that needs a part the system does not have yet.
function Coming({ label, note }: { label: string; note: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 py-3 last:border-b-0" data-coming="true">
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
    title: p('سياسة الدعوات', 'Invitation policy'),
    subtitle: p('قواعد دعوة الأعضاء لأصدقائهم: التذكرة، وحدود الضيف والموظف، والهوية، لكل الفروع.', "The rules for members' invitations of friends: the pass, guest and staff limits, and identity, in every branch."),
    intro: p('كل قاعدة هنا تبدأ مطفأة أو على قيمة اليوم. من يملك «تجاوز حدود الدعوات» يدعو رغم الحدود مع كتابة السبب.', 'Every rule here starts off or at today\'s value. Staff with "Override invitation limits" can invite past the limits with a written reason.'),
    passTitle: p('تذكرة الدعوة', 'Invitation pass'),
    pass: p('تفعيل تذكرة حضور لمرة واحدة', 'Turn on a one-visit pass'),
    passHint: p('عند قبول الدعوة يُنشأ رمز QR وباركود لمرة واحدة يمسحه الضيف عند البوابة لتسجيل الحضور مرة واحدة. عند الإيقاف تُسجَّل الدعوة عميلاً محتملاً بلا تذكرة.', 'When an invitation is saved, a one-visit QR code and barcode is made for the guest to scan at the gate. When off, the invitation is saved as a lead with no pass.'),
    valid: p('صلاحية التذكرة', 'Pass validity'),
    validHint: p('تنتهي صلاحية التذكرة تلقائياً بعد هذه المدة، أو بعد أول تسجيل حضور (أيهما أقرب). بالأيام حتى نهاية اليوم الأخير، حتى 90 يوماً أو 720 ساعة.', 'The pass ends after this time, or at its first visit, whichever comes first. In days it lasts through the end of the last day; up to 90 days or 720 hours.'),
    validAmount: p('مدة الصلاحية', 'Validity'),
    validUnit: p('وحدة المدة', 'Unit'),
    days: p('الأيام', 'Days'),
    hours: p('الساعات', 'Hours'),
    anyBranch: p('قبول التذكرة في أي فرع', 'Accept the pass at any branch'),
    anyBranchHint: p('عند الإيقاف تعمل التذكرة في فرع الدعوة فقط، كما هو الآن.', 'When off, the pass works only at the inviting branch, as now.'),
    sendPass: p('إرسال التذكرة عبر واتساب عند القبول', 'Send the pass on WhatsApp when the invitation is saved'),
    nextPhase: p('في المرحلة التالية. اليوم يرسلها الموظف من واتساب على هاتفه.', 'In the next phase. Today staff send it from WhatsApp on their phone.'),
    ratingTitle: p('رسالة تقييم الضيف', 'Guest rating message'),
    openAutomations: p('الرسائل التلقائية', 'Automatic messages'),
    sendPassHint: p('تُرسل صورة التذكرة ورمزها على واتساب فور حفظ الدعوة، للضيف الذي وافق على الرسائل في نافذة الدعوة. تشغيلها وقالبها من «دعوة: تذكرة الضيف» في الرسائل التلقائية.', 'The pass picture and its code go on WhatsApp as soon as the invitation is saved, to a guest who agreed in the invite window. Turn it on and pick its template at "Invitation: guest pass" in the automatic messages.'),
    ratingHint: p('بعد زيارة الضيف بساعتين يصله رابط صفحة قصيرة يقيّم فيها الزيارة من نجمة إلى خمس مع ملاحظة، ويعمل الرابط مرة واحدة. يظهر التقييم في قائمة العملاء المحتملين. تشغيلها من «دعوة: تقييم الزيارة».', 'Two hours after the visit the guest gets a link to a short page to rate it from one to five stars with a note; the link works once. The rating shows in the leads list. Turn it on at "Invitation: visit rating".'),
    inviterNote: p('رسالة للعضو صاحب الدعوة عند زيارة ضيفه', 'A message to the inviting member when the guest visits'),
    inviterNoteHint: p('تشغيلها من «دعوة: زيارة ضيفك» في الرسائل التلقائية.', 'Turn it on at "Invitation: your guest visited" in the automatic messages.'),
    requests: p('إرسال طلب تجاوز للمدير', 'Send an override request to a manager'),
    requestsHint: p('الموظف الذي لا يملك «تجاوز حدود الدعوات» يرسل الدعوة التي أوقفها الحد مع سبب. تظهر في مركز الموافقات، ويوافق عليها من يملك الصلاحية فتُحفظ الدعوة. لا يوافق أحد على طلبه.', 'Staff without "Override invitation limits" send the invitation a limit stopped, with a reason. It shows in the approvals center; someone with the permission approves it and the invitation is saved. Nobody approves their own request.'),
    rating: p('إرسال رسالة تقييم بعد حضور الضيف', 'Send a rating message after the guest visits'),
    nextPhaseRating: p('في المرحلة التالية، مع صفحة التقييم التي يفتحها الضيف من الرابط.', 'In the next phase, with the rating page the guest opens from the link.'),
    guestTitle: p('حد دعوات الضيف', 'Guest invitation limit'),
    guest: p('تحديد عدد مرات دعوة الضيف', 'Limit how often a guest is invited'),
    guestHint: p('يمنع دعوة نفس الشخص (بالمطابقة عبر الهاتف أو الرقم القومي) بشكل متكرر للحصول على دخول مجاني.', 'Stops the same person (matched by phone or national ID) being invited again and again for free entry.'),
    guestMax: p('الحد الأقصى للدعوات لكل ضيف', 'Most invitations per guest'),
    reset: p('إعادة تعيين', 'Resets'),
    month: p('لكل شهر ميلادي', 'Every calendar month'),
    year: p('لكل سنة ميلادية', 'Every calendar year'),
    never: p('بلا إعادة تعيين', 'Never'),
    staffTitle: p('حدود دعوات الموظفين', 'Staff invitation limits'),
    staff: p('تحديد عدد الدعوات لكل موظف', 'Limit invitations per staff member'),
    staffHint: p('يحدد عدد الدعوات التي يمكن لكل موظف تسجيلها في الفترة.', 'How many invitations each staff member can record in the period.'),
    staffMax: p('الحد الأقصى للدعوات', 'Most invitations'),
    per: p('لكل', 'Per'),
    day: p('يوم', 'Day'),
    week: p('أسبوع (يبدأ السبت)', 'Week (from Saturday)'),
    monthShort: p('الشهر', 'Month'),
    reinvite: p('حظر إعادة دعوة نفس الضيف', 'Stop staff re-inviting the same guest'),
    reinviteHint: p('الموظف الذي دعا ضيفاً من قبل لا يمكنه دعوته مرة أخرى.', 'A staff member who invited a guest before cannot invite them again.'),
    overrideNote: p('من يملك صلاحية «تجاوز حدود الدعوات» يدعو رغم هذه الحدود مع كتابة السبب. طلبات التجاوز التي تذهب للمدير ليوافق عليها في المرحلة التالية.', 'Staff with "Override invitation limits" can invite past these limits with a written reason. Override requests that go to a manager for approval come in the next phase.'),
    appTitle: p('دعوات تطبيق العميل', 'Customer app invitations'),
    appOwner: p('المسؤول الافتراضي عن العملاء المحتملين من دعوات التطبيق', 'Default owner of leads from app invitations'),
    appMember: p('دعوة عضو مسجَّل بالفعل (بالرقم القومي)', 'Inviting someone who is already a member (by national ID)'),
    appVerify: p('التحقق من الشخص المدعو عبر رمز واتساب', 'Checking the invited person with a WhatsApp code'),
    needsApp: p('يحتاج شاشات تطبيق العميل، وهي غير مبنية بعد.', 'Needs the customer app screens, which are not built yet.'),
    identityTitle: p('الهوية في الدعوات', 'Identity on invitations'),
    readId: p('إلزام قراءة بطاقة الهوية لدعوات العملاء', 'Require reading the ID card for invitations'),
    editName: p('السماح بتعديل اسم الضيف المقروء', "Allow editing the guest's name read from the card"),
    editId: p('السماح للعملاء المدعوين بتعديل الرقم القومي', 'Allow editing the national ID read from the card'),
    needsReader: p('يحتاج قارئ بطاقات الهوية، وهو غير موجود بعد.', 'Needs an ID card reader, which the system does not have yet.'),
    duplicate: p('سياسة تكرار الرقم القومي في الدعوات', 'A national ID used before'),
    duplicateHint: p('عندما يكتب الموظف رقماً قومياً لعضو أو لضيف دُعي من قبل.', 'When staff enter the national ID of a member or of a guest invited before.'),
    allow: p('سماح', 'Allow'),
    warn: p('تنبيه، ويمكن المتابعة', 'Warn, and let staff go on'),
    block: p('منع', 'Block'),
    noteSwitch: p('مفتاح تفعيل الدعوة وأيام مكافأة الداعي في: العملاء والتسجيل ← دعوة صديق.', 'The invitations switch and the inviter\'s reward days are in Members and registration → Invite a friend.'),
    notePackages: p('عدد دعوات كل عضو يُحدَّد في الباقة («عدد الدعوات الممنوحة»).', 'How many friends each member may invite is set on the package (Invitations granted).'),
    loading: p('جارٍ التحميل...', 'Loading...'),
    loadFailed: p('تعذر تحميل سياسة الدعوات.', 'Could not load the invitation policy.'),
    saveFailed: p('تعذر حفظ سياسة الدعوات.', 'Could not save the invitation policy.'),
    saved: p('حُفظت سياسة الدعوات.', 'Invitation policy saved.'),
    save: p('حفظ', 'Save'),
  };
}
