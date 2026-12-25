import { Stepper } from '../../shared/ui/Stepper';
import { useEffect, useState } from 'react';
import { LoaderCircle, Plus, X } from 'lucide-react';
import { AlertCircle, CheckCircle2, Save } from '../../shared/ui/solidGlyphs';
import { AppIcon } from '../../shared/ui/AppIcon';
import { SettingToggleRow } from '../../shared/ui/SettingToggleRow';
import { ApiError, apiRequest } from '../../api/client';

// SUB-CANCEL-01: Subscription settings → 5. Refunds and cancellations (owner approved on 2026-12-23). The release
// defaults keep cancelling as it was: the whole price back, no fee, no time limit or visit rule, a reason required and
// no refund offer. Staff cancel with "إلغاء الاشتراكات" (subscription.cancel); "تجاوز قواعد الإلغاء"
// (subscription.cancel.override) passes the time window and the visit rule with a written reason. Only the cancel
// fields are sent, so the other sections keep what they have.

type ReasonMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';

export type CancelSettings = {
  cancelCreditMode: 'FULL' | 'UNUSED' | 'NONE';
  cancelFeeType: 'FIXED' | 'PERCENT';
  cancelFeeValue: string;
  cancelWindowEnabled: boolean;
  cancelWindowDays: number;
  cancelBlockAfterVisit: boolean;
  cancelRefundNow: boolean;
  cancelReasonMode: ReasonMode;
  cancelReasons: string[];
  // SUB-CANCEL-02
  cancelApprovalRequired: boolean;
  cancelApprovalFirstStep: boolean;
};

const KEYS: (keyof CancelSettings)[] = [
  'cancelCreditMode', 'cancelFeeType', 'cancelFeeValue', 'cancelWindowEnabled', 'cancelWindowDays', 'cancelBlockAfterVisit',
  'cancelRefundNow', 'cancelReasonMode', 'cancelReasons', 'cancelApprovalRequired', 'cancelApprovalFirstStep',
];

export function pickCancelSettings(s: CancelSettings): CancelSettings {
  return Object.fromEntries(KEYS.map((key) => [key, s[key]])) as CancelSettings;
}

const clamp = (value: string, min: number, max: number) => Math.max(min, Math.min(max, Math.trunc(Number(value) || 0)));

// The fee as the server takes it: two decimals, never below 0, and at most 100 for a percent.
export function feeValue(value: string, type: 'FIXED' | 'PERCENT'): string {
  const n = Math.max(0, Number(value) || 0);
  return Math.min(type === 'PERCENT' ? 100 : 9_999_999_999, n).toFixed(2);
}

export default function CancelSettingsPanel({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const [settings, setSettings] = useState<CancelSettings | null>(null);
  const [feeInput, setFeeInput] = useState('0');
  const [newReason, setNewReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<CancelSettings>('/subscription-settings')
      .then((loaded) => {
        if (!active) return;
        setSettings(pickCancelSettings(loaded));
        setFeeInput(loaded.cancelFeeValue);
      })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : t.loadFailed); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t.loadFailed]);

  function patch(change: Partial<CancelSettings>) {
    setSaved(false);
    setSettings((current) => (current ? { ...current, ...change } : current));
  }

  function addReason() {
    const value = newReason.trim().slice(0, 60);
    if (!settings || !value || settings.cancelReasons.includes(value) || settings.cancelReasons.length >= 20) return;
    patch({ cancelReasons: [...settings.cancelReasons, value] });
    setNewReason('');
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      const body = { ...settings, cancelFeeValue: feeValue(feeInput, settings.cancelFeeType) };
      const loaded = await apiRequest<CancelSettings>('/subscription-settings', { method: 'PUT', body });
      setSettings(pickCancelSettings(loaded));
      setFeeInput(loaded.cancelFeeValue);
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="cancel-settings">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="cancelSettings" variant="badge" />
        <div>
          <h2 className="text-lg font-black text-slate-950" id="cancel-settings">{t.title}</h2>
          <p className="text-sm text-slate-500">{t.subtitle}</p>
        </div>
      </header>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{t.loading}</p>
      ) : !settings ? (
        <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>
      ) : (
        <>
          <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4">
            <legend className="px-1 text-sm font-black text-slate-900">{t.moneyTitle}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.credit}
                <select className="form-control" name="cancelCreditMode" onChange={(e) => patch({ cancelCreditMode: e.target.value === 'UNUSED' ? 'UNUSED' : e.target.value === 'NONE' ? 'NONE' : 'FULL' })} value={settings.cancelCreditMode}>
                  <option value="FULL">{t.creditFull}</option>
                  <option value="UNUSED">{t.creditUnused}</option>
                  <option value="NONE">{t.creditNone}</option>
                </select>
                <span className="text-xs font-normal text-slate-500">{t.creditHint}</span>
              </label>
              <div className="grid gap-1 text-sm font-bold text-slate-700">
                <span>{t.fee}</span>
                <div className="flex gap-2">
                  <select aria-label={t.feeType} className="form-control max-w-36" name="cancelFeeType" onChange={(e) => patch({ cancelFeeType: e.target.value === 'PERCENT' ? 'PERCENT' : 'FIXED' })} value={settings.cancelFeeType}>
                    <option value="FIXED">{t.feeFixed}</option>
                    <option value="PERCENT">{t.feePercent}</option>
                  </select>
                  <input aria-label={t.fee} className="form-control" inputMode="decimal" max={settings.cancelFeeType === 'PERCENT' ? 100 : undefined} min={0} name="cancelFeeValue" onChange={(e) => { setSaved(false); setFeeInput(e.target.value); }} step="0.01" type="number" value={feeInput} />
                </div>
                <span className="text-xs font-normal text-slate-500">{t.feeHint}</span>
              </div>
            </div>
          </fieldset>

          <fieldset className="rounded-2xl border border-slate-200 px-4 pt-3">
            <legend className="px-1 text-sm font-black text-slate-900">{t.rulesTitle}</legend>
            <SettingToggleRow checked={settings.cancelWindowEnabled} description={t.windowHint} isArabic={isArabic} label={t.window} onChange={(on) => patch({ cancelWindowEnabled: on })}>
              <label className="grid max-w-xs gap-1 text-sm font-bold text-slate-700">{t.windowDays}
                <Stepper><input className="form-control" inputMode="numeric" max={3650} min={0} name="cancelWindowDays" onChange={(e) => patch({ cancelWindowDays: clamp(e.target.value, 0, 3650) })} type="number" value={settings.cancelWindowDays} /></Stepper>
              </label>
            </SettingToggleRow>
            <SettingToggleRow checked={settings.cancelBlockAfterVisit} description={t.visitHint} isArabic={isArabic} label={t.visit} onChange={(on) => patch({ cancelBlockAfterVisit: on })} />
            <SettingToggleRow checked={settings.cancelRefundNow} description={t.refundHint} isArabic={isArabic} label={t.refund} onChange={(on) => patch({ cancelRefundNow: on })} />
            <SettingToggleRow
              checked={settings.cancelReasonMode !== 'HIDDEN'}
              description={t.reasonHint}
              isArabic={isArabic}
              label={t.reason}
              onChange={(on) => patch({ cancelReasonMode: on ? 'OPTIONAL' : 'HIDDEN' })}
              onRequirementChange={(value) => patch({ cancelReasonMode: value === 'required' ? 'REQUIRED' : 'OPTIONAL' })}
              requirement={settings.cancelReasonMode === 'REQUIRED' ? 'required' : 'optional'}
            >
              <fieldset className="space-y-2">
                <legend className="text-sm font-bold text-slate-700">{t.reasons}</legend>
                <ul className="flex flex-wrap gap-2">
                  {settings.cancelReasons.map((item) => (
                    <li className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-1 pe-1 ps-3 text-sm" key={item}>
                      {item}
                      <button aria-label={`${t.removeReason}: ${item}`} className="icon-button h-7 w-7 p-1" onClick={() => patch({ cancelReasons: settings.cancelReasons.filter((r) => r !== item) })} type="button"><X className="h-4 w-4" aria-hidden="true" /></button>
                    </li>
                  ))}
                </ul>
                <div className="flex max-w-md gap-2">
                  <input aria-label={t.addReason} className="form-control" maxLength={60} onChange={(e) => setNewReason(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addReason(); } }} value={newReason} />
                  <button className="shrink-0 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" disabled={!newReason.trim() || settings.cancelReasons.length >= 20} onClick={addReason} type="button"><Plus className="inline h-4 w-4" aria-hidden="true" /> {t.addReason}</button>
                </div>
              </fieldset>
            </SettingToggleRow>
          </fieldset>

          {/* SUB-CANCEL-02: cancellations that need approval; the requests also show in the approvals center. */}
          <div className="rounded-2xl border border-slate-200 px-4">
            <SettingToggleRow
              checked={settings.cancelApprovalRequired}
              description={t.approvalHint}
              isArabic={isArabic}
              label={t.approval}
              onChange={(on) => patch(on ? { cancelApprovalRequired: true } : { cancelApprovalRequired: false, cancelApprovalFirstStep: false })}
            >
              <SettingToggleRow checked={settings.cancelApprovalFirstStep} description={t.firstStepHint} isArabic={isArabic} label={t.firstStep} onChange={(on) => patch({ cancelApprovalFirstStep: on })} />
            </SettingToggleRow>
            <p className="pb-3 text-xs text-slate-500">{t.approvalCenter} <a className="font-bold text-slate-900 underline" href="#/system/approvals">{t.openApprovals}</a></p>
          </div>

          <ul className="space-y-1 rounded-2xl bg-slate-50 p-3 text-xs leading-6 text-slate-600">
            <li>{t.noteWhatsapp} <a className="font-bold text-slate-900 underline" href="#/marketing/whatsapp/automations">{t.openWhatsapp}</a></li>
            <li>{t.noteRoles} <a className="font-bold text-slate-900 underline" href="#/system/roles">{t.openRoles}</a></li>
            <li>{t.noteMoney}</li>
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
    title: p('الاسترداد والإلغاء', 'Refunds and cancellations'),
    subtitle: p('ما يُرد للعضو عند إلغاء اشتراكه، والرسوم، ومتى يُسمح بالإلغاء، لكل الفروع.', 'What a member gets back when a subscription is cancelled, the fee, and when cancelling is allowed, in every branch.'),
    moneyTitle: p('المبلغ المسترد والرسوم', 'Credit back and fee'),
    credit: p('ما يُرد عند الإلغاء', 'Credited back on cancel'),
    creditFull: p('كامل سعر الاشتراك (الحالي)', 'The whole price (as today)'),
    creditUnused: p('الأيام أو الحصص غير المستخدمة فقط', 'Only the unused days or sessions'),
    creditNone: p('لا شيء', 'Nothing'),
    creditHint: p('يُحسب الجزء غير المستخدم بنفس طريقة رصيد الترقية: الأقل بين الأيام والحصص الباقية.', 'The unused part is worked out as for upgrades: the smaller of the days and the sessions left.'),
    fee: p('رسوم الإلغاء', 'Cancellation fee'),
    feeType: p('نوع الرسوم', 'Fee type'),
    feeFixed: p('مبلغ ثابت', 'Fixed amount'),
    feePercent: p('نسبة من السعر', 'Percent of price'),
    feeHint: p('تُضاف إلى حساب العضو وتُخصم من المبلغ المسترد. صفر يعني بلا رسوم.', 'Charged to the member\'s account, so it comes off what is credited back. Zero means no fee.'),
    rulesTitle: p('متى يُسمح بالإلغاء', 'When cancelling is allowed'),
    window: p('مهلة الإلغاء من تاريخ الدفع', 'Cancel window from the payment date'),
    windowHint: p('بعد المهلة يُرفض الإلغاء، ومن يملك «تجاوز قواعد الإلغاء» يكمل مع كتابة السبب.', 'After the window, cancelling is refused; staff with "Pass the cancel rules" may go on with a written reason.'),
    windowDays: p('عدد الأيام', 'Days'),
    visit: p('منع الإلغاء بعد أول زيارة', 'No cancelling after the first visit'),
    visitHint: p('يُرفض الإلغاء إذا دخل العضو بهذا الاشتراك مرة واحدة على الأقل، إلا مع صلاحية التجاوز.', 'Cancelling is refused once the member has entered on this subscription, unless the staff member may pass the rules.'),
    refund: p('عرض استرداد المبلغ فوراً', 'Offer the refund right away'),
    approval: p('الإلغاء يحتاج موافقة', 'Cancellations need approval'),
    approvalHint: p('من لا يملك «الموافقة النهائية على الإلغاء» يرسل طلباً، ويبقى الاشتراك قائماً حتى الموافقة النهائية، ثم يُلغى بإعدادات يوم الموافقة. لا يوافق أحد على طلبه، ويظهر الطلب في الإشعارات لمن يوافق.', 'Staff without "Final cancel approval" send a request; the subscription stays until the final approval, which cancels it with that day\'s settings. Nobody approves their own request, and approvers see it in the notifications.'),
    firstStep: p('موافقة أولى قبل النهائية', 'A first approval before the final one'),
    firstStepHint: p('يوافق أولاً من يملك «الموافقة الأولى على الإلغاء» (مثل مدير الفرع)، ثم شخص آخر بالموافقة النهائية. امنح الموافقة الأولى لموظف من الأدوار قبل التشغيل.', 'Someone with "First cancel approval" (a branch manager, say) approves first, then someone else gives the final approval. Give the first approval to a staff role in Roles before turning this on.'),
    approvalCenter: p('كل طلبات الموافقة في النظام في مكان واحد:', 'Every approval request in the system, in one place:'),
    openApprovals: p('مركز الموافقات', 'Approvals center'),
    refundHint: p('بعد الإلغاء يظهر زر يرد المبلغ لطريقة الدفع الأصلية، بحد أقصى ما دفعه العضو. يحتاج الموظف صلاحية «استرداد المدفوعات». إن لم يُرد يبقى رصيداً للعضو.', 'After the cancel, a button returns the money to the original payment method, up to what the member paid. Staff need "Refund payments". Otherwise it stays as member credit.'),
    reason: p('سبب الإلغاء في نافذة الإلغاء', 'Cancel reason in the cancel form'),
    reasonHint: p('عند الإيقاف يختفي حقل السبب. اختر إلزامي ليُطلب السبب في كل إلغاء.', 'When off, the reason field is hidden. Choose required to ask for it on every cancel.'),
    reasons: p('أسباب جاهزة', 'Ready-made reasons'),
    addReason: p('إضافة سبب', 'Add reason'),
    removeReason: p('حذف السبب', 'Remove reason'),
    noteWhatsapp: p('رسالة واتساب التلقائية للعضو عند الإلغاء تُختار قالبها وتُشغَّل من أتمتة واتساب.', 'The automatic WhatsApp message to the member on a cancel gets its template and is turned on in WhatsApp automations.'),
    openWhatsapp: p('أتمتة واتساب', 'WhatsApp automations'),
    noteRoles: p('يحتاج الموظف صلاحية «إلغاء الاشتراكات»، ومن يملك «تجاوز قواعد الإلغاء» يتجاوز المهلة وقاعدة الزيارة مع كتابة السبب.', 'Staff need "Cancel subscriptions"; staff with "Pass the cancel rules" may pass the window and the visit rule with a written reason.'),
    openRoles: p('الأدوار والصلاحيات', 'Roles'),
    noteMoney: p('يُسجَّل المبلغ المسترد إشعاراً دائناً على الفاتورة، والرسوم قيداً على حساب العضو، فتبقى الخزينة والقيود متطابقة.', 'The credit back is a credit note on the invoice and the fee a charge on the member\'s account, so the cash and the ledger stay matched.'),
    save: p('حفظ', 'Save'),
    saved: p('تم الحفظ.', 'Saved.'),
    loading: p('جارٍ التحميل…', 'Loading…'),
    loadFailed: p('تعذر تحميل الإعدادات.', 'Could not load the settings.'),
    saveFailed: p('تعذر الحفظ.', 'Could not save.'),
  };
}
