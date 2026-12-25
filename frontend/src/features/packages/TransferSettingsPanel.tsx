import { Stepper } from '../../shared/ui/Stepper';
import { useEffect, useState } from 'react';
import { LoaderCircle, Plus, X } from 'lucide-react';
import { AlertCircle, CheckCircle2, Save } from '../../shared/ui/solidGlyphs';
import { AppIcon } from '../../shared/ui/AppIcon';
import { SettingToggleRow } from '../../shared/ui/SettingToggleRow';
import { ApiError, apiRequest } from '../../api/client';

// SUB-TRANSFER-01: Subscription settings → 3. Transfers between members (owner approved on 2026-12-22). The main
// switch starts off, so no subscription can be transferred until the owner turns it on. Staff need "تحويل الاشتراك"
// (subscription.transfer) in Roles; "تجاوز قواعد التحويل" (subscription.transfer.override) passes the branch,
// remaining-days, debt and no-retransfer rules with a written reason. The two WhatsApp messages are automations, chosen
// and turned on in WhatsApp → Automations. Only the transfer fields are sent, so the other sections keep what they have.

type ReasonMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';

export type TransferSettings = {
  transferEnabled: boolean;
  transferOtherBranch: boolean;
  transferMinRemainingDays: number;
  transferBlockDebt: boolean;
  transferNoRetransfer: boolean;
  transferQueueAfterActive: boolean;
  transferReasonMode: ReasonMode;
  transferReasons: string[];
  transferMoveTrainerSessions: boolean;
  transferMoveGuestPasses: boolean;
  transferMoveFreeze: boolean;
  transferMoveServices: boolean;
  transferKeepTrainer: boolean;
  transferFeeType: 'FIXED' | 'PERCENT';
  transferFeeValue: string;
  transferFeeLocked: boolean;
  transferFeePayer: 'RECEIVER' | 'GIVER';
  transferFeeCredit: 'ORIGINAL_SELLER' | 'TRANSFER_STAFF';
  transferFeeInSalesTotal: boolean;
  transferFeeBySeller: boolean;
  // SUB-TRANSFER-02: transfers need approval, with an optional first approval.
  transferApprovalRequired: boolean;
  transferApprovalFirstStep: boolean;
};

const KEYS: (keyof TransferSettings)[] = [
  'transferEnabled', 'transferOtherBranch', 'transferMinRemainingDays', 'transferBlockDebt', 'transferNoRetransfer',
  'transferQueueAfterActive', 'transferReasonMode', 'transferReasons', 'transferMoveTrainerSessions', 'transferMoveGuestPasses',
  'transferMoveFreeze', 'transferMoveServices', 'transferKeepTrainer', 'transferFeeType', 'transferFeeValue', 'transferFeeLocked',
  'transferFeePayer', 'transferFeeCredit', 'transferFeeInSalesTotal', 'transferFeeBySeller', 'transferApprovalRequired',
  'transferApprovalFirstStep',
];

export function pickTransferSettings(s: TransferSettings): TransferSettings {
  return Object.fromEntries(KEYS.map((key) => [key, s[key]])) as TransferSettings;
}

const DEFAULT_MIN_DAYS = 7;
const clamp = (value: string, min: number, max: number) => Math.max(min, Math.min(max, Math.trunc(Number(value) || 0)));

// The fee as the server takes it: a decimal string with at most two decimals, never negative.
export function feeText(value: string, percent: boolean): string {
  const n = Math.max(0, Number(value) || 0);
  return (percent ? Math.min(100, n) : Math.min(9_999_999_999, n)).toFixed(2);
}

export default function TransferSettingsPanel({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const [settings, setSettings] = useState<TransferSettings | null>(null);
  const [feeInput, setFeeInput] = useState('0');
  const [newReason, setNewReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<TransferSettings>('/subscription-settings')
      .then((loaded) => {
        if (!active) return;
        setSettings(pickTransferSettings(loaded));
        setFeeInput(loaded.transferFeeValue);
      })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : t.loadFailed); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t.loadFailed]);

  function patch(change: Partial<TransferSettings>) {
    setSaved(false);
    setSettings((current) => (current ? { ...current, ...change } : current));
  }

  function addReason() {
    const value = newReason.trim().slice(0, 60);
    if (!settings || !value || settings.transferReasons.includes(value) || settings.transferReasons.length >= 20) return;
    patch({ transferReasons: [...settings.transferReasons, value] });
    setNewReason('');
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      const body = { ...settings, transferFeeValue: feeText(feeInput, settings.transferFeeType === 'PERCENT') };
      const loaded = await apiRequest<TransferSettings>('/subscription-settings', { method: 'PUT', body });
      setSettings(pickTransferSettings(loaded));
      setFeeInput(loaded.transferFeeValue);
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  const percent = settings?.transferFeeType === 'PERCENT';

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="transfer-settings">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="transferSettings" variant="badge" />
        <div>
          <h2 className="text-lg font-black text-slate-950" id="transfer-settings">{t.title}</h2>
          <p className="text-sm text-slate-500">{t.subtitle}</p>
        </div>
      </header>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{t.loading}</p>
      ) : !settings ? (
        <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>
      ) : (
        <>
          <div className="rounded-2xl border border-slate-200 px-4">
            <SettingToggleRow checked={settings.transferEnabled} description={t.enabledHint} isArabic={isArabic} label={t.enabled} onChange={(on) => patch({ transferEnabled: on })} />
          </div>

          <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4">
            <legend className="px-1 text-sm font-black text-slate-900">{t.feeTitle}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.feeType}
                <select className="form-control" name="transferFeeType" onChange={(e) => patch({ transferFeeType: e.target.value === 'PERCENT' ? 'PERCENT' : 'FIXED' })} value={settings.transferFeeType}>
                  <option value="FIXED">{t.feeFixed}</option>
                  <option value="PERCENT">{t.feePercent}</option>
                </select>
              </label>
              <label className="grid gap-1 text-sm font-bold text-slate-700">{percent ? t.feeValuePercent : t.feeValueFixed}
                <input className="form-control" inputMode="decimal" max={percent ? 100 : undefined} min={0} name="transferFeeValue" onChange={(e) => { setSaved(false); setFeeInput(e.target.value); }} step="0.01" type="number" value={feeInput} />
                <span className="text-xs font-normal text-slate-500">{percent ? t.feeValuePercentHint : t.feeValueHint}</span>
              </label>
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.feePayer}
                <select className="form-control" name="transferFeePayer" onChange={(e) => patch({ transferFeePayer: e.target.value === 'GIVER' ? 'GIVER' : 'RECEIVER' })} value={settings.transferFeePayer}>
                  <option value="RECEIVER">{t.payerReceiver}</option>
                  <option value="GIVER">{t.payerGiver}</option>
                </select>
                <span className="text-xs font-normal text-slate-500">{t.feePayerHint}</span>
              </label>
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.feeCredit}
                <select className="form-control" name="transferFeeCredit" onChange={(e) => patch({ transferFeeCredit: e.target.value === 'TRANSFER_STAFF' ? 'TRANSFER_STAFF' : 'ORIGINAL_SELLER' })} value={settings.transferFeeCredit}>
                  <option value="ORIGINAL_SELLER">{t.creditOriginal}</option>
                  <option value="TRANSFER_STAFF">{t.creditStaff}</option>
                </select>
                <span className="text-xs font-normal text-slate-500">{t.feeCreditHint}</span>
              </label>
            </div>
            <div className="rounded-2xl border border-slate-200 px-4">
              <SettingToggleRow checked={settings.transferFeeLocked} description={t.feeLockedHint} isArabic={isArabic} label={t.feeLocked} onChange={(on) => patch({ transferFeeLocked: on })} />
              <SettingToggleRow checked={settings.transferFeeInSalesTotal} description={t.feeTotalHint} isArabic={isArabic} label={t.feeTotal} onChange={(on) => patch({ transferFeeInSalesTotal: on })} />
              <SettingToggleRow checked={settings.transferFeeBySeller} description={t.feeSellerHint} isArabic={isArabic} label={t.feeSeller} onChange={(on) => patch({ transferFeeBySeller: on })} />
            </div>
          </fieldset>

          <div className="rounded-2xl border border-slate-200 px-4">
            <SettingToggleRow
              checked={settings.transferApprovalRequired}
              description={t.approvalHint}
              isArabic={isArabic}
              label={t.approval}
              onChange={(on) => patch(on ? { transferApprovalRequired: true } : { transferApprovalRequired: false, transferApprovalFirstStep: false })}
            >
              <SettingToggleRow checked={settings.transferApprovalFirstStep} description={t.firstStepHint} isArabic={isArabic} label={t.firstStep} onChange={(on) => patch({ transferApprovalFirstStep: on })} />
            </SettingToggleRow>
          </div>

          <div className="rounded-2xl border border-slate-200 px-4">
            <SettingToggleRow checked={settings.transferOtherBranch} description={t.otherBranchHint} isArabic={isArabic} label={t.otherBranch} onChange={(on) => patch({ transferOtherBranch: on })} />
            <SettingToggleRow
              checked={settings.transferMinRemainingDays > 0}
              description={t.minDaysHint}
              isArabic={isArabic}
              label={t.minDays}
              onChange={(on) => patch({ transferMinRemainingDays: on ? DEFAULT_MIN_DAYS : 0 })}
            >
              <label className="grid max-w-xs gap-1 text-sm font-bold text-slate-700">{t.minDaysValue}
                <Stepper><input className="form-control" inputMode="numeric" max={365} min={1} name="transferMinRemainingDays" onChange={(e) => patch({ transferMinRemainingDays: clamp(e.target.value, 1, 365) })} type="number" value={settings.transferMinRemainingDays} /></Stepper>
              </label>
            </SettingToggleRow>
            <SettingToggleRow checked={settings.transferBlockDebt} description={t.debtHint} isArabic={isArabic} label={t.debt} onChange={(on) => patch({ transferBlockDebt: on })} />
            <SettingToggleRow checked={settings.transferNoRetransfer} description={t.retransferHint} isArabic={isArabic} label={t.retransfer} onChange={(on) => patch({ transferNoRetransfer: on })} />
            <SettingToggleRow checked={settings.transferQueueAfterActive} description={t.queueHint} isArabic={isArabic} label={t.queue} onChange={(on) => patch({ transferQueueAfterActive: on })} />
            <SettingToggleRow
              checked={settings.transferReasonMode !== 'HIDDEN'}
              description={t.reasonHint}
              isArabic={isArabic}
              label={t.reason}
              onChange={(on) => patch({ transferReasonMode: on ? 'OPTIONAL' : 'HIDDEN' })}
              onRequirementChange={(value) => patch({ transferReasonMode: value === 'required' ? 'REQUIRED' : 'OPTIONAL' })}
              requirement={settings.transferReasonMode === 'REQUIRED' ? 'required' : 'optional'}
            >
              <fieldset className="space-y-2">
                <legend className="text-sm font-bold text-slate-700">{t.reasons}</legend>
                <ul className="flex flex-wrap gap-2">
                  {settings.transferReasons.map((item) => (
                    <li className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-1 pe-1 ps-3 text-sm" key={item}>
                      {item}
                      <button aria-label={`${t.removeReason}: ${item}`} className="icon-button h-7 w-7 p-1" onClick={() => patch({ transferReasons: settings.transferReasons.filter((r) => r !== item) })} type="button"><X className="h-4 w-4" aria-hidden="true" /></button>
                    </li>
                  ))}
                </ul>
                <div className="flex max-w-md gap-2">
                  <input aria-label={t.addReason} className="form-control" maxLength={60} onChange={(e) => setNewReason(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addReason(); } }} value={newReason} />
                  <button className="shrink-0 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" disabled={!newReason.trim() || settings.transferReasons.length >= 20} onClick={addReason} type="button"><Plus className="inline h-4 w-4" aria-hidden="true" /> {t.addReason}</button>
                </div>
              </fieldset>
            </SettingToggleRow>
          </div>

          <fieldset className="rounded-2xl border border-slate-200 px-4 pt-3">
            <legend className="px-1 text-sm font-black text-slate-900">{t.movesTitle}</legend>
            <p className="text-xs text-slate-500">{t.movesAlways}</p>
            <SettingToggleRow checked={settings.transferMoveTrainerSessions} description={t.moveTrainerHint} isArabic={isArabic} label={t.moveTrainer} onChange={(on) => patch({ transferMoveTrainerSessions: on })} />
            <SettingToggleRow checked={settings.transferMoveGuestPasses} description={t.moveGuestHint} isArabic={isArabic} label={t.moveGuest} onChange={(on) => patch({ transferMoveGuestPasses: on })} />
            <SettingToggleRow checked={settings.transferMoveFreeze} description={t.moveFreezeHint} isArabic={isArabic} label={t.moveFreeze} onChange={(on) => patch({ transferMoveFreeze: on })} />
            <SettingToggleRow checked={settings.transferMoveServices} description={t.moveServicesHint} isArabic={isArabic} label={t.moveServices} onChange={(on) => patch({ transferMoveServices: on })} />
            <SettingToggleRow checked={settings.transferKeepTrainer} description={t.keepTrainerHint} isArabic={isArabic} label={t.keepTrainer} onChange={(on) => patch({ transferKeepTrainer: on })} />
          </fieldset>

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
    title: p('التحويل بين الأعضاء', 'Transfers between members'),
    subtitle: p('نقل ما بقي من اشتراك عضو إلى عضو آخر، لكل الفروع. كل قاعدة تعمل فقط بعد تشغيلها.', 'Moving what is left of a subscription to another member, in every branch. Each rule works only once it is turned on.'),
    enabled: p('السماح بتحويل الاشتراك بين الأعضاء', 'Allow transferring a subscription to another member'),
    enabledHint: p('عند الإيقاف لا يظهر زر التحويل في ملف العضو، ولا يُقبل أي تحويل.', 'When off, the transfer button is hidden in the member profile and no transfer is accepted.'),
    feeTitle: p('رسوم التحويل', 'Transfer fee'),
    feeType: p('نوع الرسوم الافتراضي', 'Default fee type'),
    feeFixed: p('مبلغ ثابت', 'Fixed amount'),
    feePercent: p('نسبة من سعر الاشتراك', 'Percent of the subscription price'),
    feeValueFixed: p('قيمة الرسوم الافتراضية', 'Default fee amount'),
    feeValuePercent: p('نسبة الرسوم الافتراضية (%)', 'Default fee percent (%)'),
    feeValueHint: p('تظهر تلقائياً في نافذة التحويل، بعملة الاشتراك. صفر يعني بلا رسوم.', 'Filled in the transfer form, in the subscription currency. Zero means no fee.'),
    feeValuePercentHint: p('من السعر الذي بيع به الاشتراك، وتظهر تلقائياً في نافذة التحويل.', 'Of the price the subscription was sold for; filled in the transfer form.'),
    feePayer: p('من يدفع الرسوم', 'Who pays the fee'),
    payerReceiver: p('العضو المستلم', 'The member who gets it'),
    payerGiver: p('صاحب الاشتراك', 'The member who gives it'),
    feePayerHint: p('تُسجَّل الرسوم ديناً في حسابه حتى يدفعها من شاشة المدفوعات.', 'The fee is added to their account until they pay it in Payments.'),
    feeCredit: p('تسجيل رسوم التحويل باسم', 'Count the fee for'),
    creditOriginal: p('موظف مبيعات الاشتراك الأصلي', 'The seller of the original subscription'),
    creditStaff: p('الموظف الذي يجري التحويل', 'The staff member doing the transfer'),
    feeCreditHint: p('يُستخدم في تقرير المبيعات لكل موظف.', 'Used for the sales report per seller.'),
    feeLocked: p('تثبيت رسوم التحويل على الإعدادات', 'Lock the fee to these settings'),
    feeLockedHint: p('لا يستطيع الموظف تغيير الرسوم في نافذة التحويل، وتُطبَّق القيمة أعلاه فقط.', 'Staff cannot change the fee in the transfer form; only the value above applies.'),
    feeTotal: p('عرض رسوم التحويل في إجمالي المبيعات', 'Show transfer fees in the sales total'),
    feeTotalHint: p('تُضاف رسوم التحويل إلى إجمالي المبيعات في التقرير الشهري، مع سطر يبيّن قيمتها.', 'Transfer fees are added to the sales total of the monthly report, with a line showing how much.'),
    feeSeller: p('عرض رسوم التحويل لكل موظف مبيعات', 'Show transfer fees per seller'),
    feeSellerHint: p('عمود في جدول المبيعات حسب الموظف.', 'A column in the sales-by-seller table.'),
    otherBranch: p('السماح بالتحويل لعضو من فرع آخر', 'Allow a receiver from another branch'),
    otherBranchHint: p('عند الإيقاف يجب أن يكون المستلم من فرع صاحب الاشتراك نفسه.', 'When off, the receiver must belong to the same branch as the giver.'),
    minDays: p('حد أدنى للأيام المتبقية', 'A minimum of days left'),
    minDaysHint: p('لا يُحوَّل اشتراك بقي له أقل من هذا العدد من الأيام.', 'No transfer when fewer days than this are left.'),
    minDaysValue: p('أقل عدد أيام متبقية', 'Fewest days left'),
    debt: p('منع التحويل عند وجود دين', 'No transfer while money is owed'),
    debtHint: p('لا يُحوَّل اشتراك عضو عليه مبلغ غير مدفوع.', 'A member who owes money cannot transfer their subscription.'),
    retransfer: p('منع إعادة تحويل الاشتراكات المحوَّلة', 'No second transfer of a transferred subscription'),
    retransferHint: p('الاشتراك الذي وصل بالتحويل لا يُحوَّل مرة أخرى.', 'A subscription that came by transfer cannot be transferred again.'),
    queue: p('جدولة الاشتراك المحوَّل بعد الاشتراك الحالي', 'Start the transferred subscription after the current one'),
    queueHint: p('إذا كان للمستلم اشتراك قائم، يبدأ المحوَّل في اليوم التالي لانتهائه ويحتفظ بكامل مدته الباقية. عند الإيقاف يُرفض التحويل إذا تداخلت التواريخ.', 'If the receiver has a subscription now, the transferred one starts the day after it ends and keeps all its days. When off, overlapping dates refuse the transfer.'),
    reason: p('سبب التحويل في نافذة التحويل', 'Transfer reason in the transfer form'),
    reasonHint: p('عند الإيقاف يختفي حقل السبب. اختر إلزامي ليُطلب السبب في كل تحويل.', 'When off, the reason field is hidden. Choose required to ask for it on every transfer.'),
    reasons: p('أسباب جاهزة', 'Ready-made reasons'),
    addReason: p('إضافة سبب', 'Add reason'),
    removeReason: p('حذف السبب', 'Remove reason'),
    movesTitle: p('ما ينتقل للمستلم', 'What the receiver gets'),
    movesAlways: p('الأيام الباقية وحصص الدخول تنتقل دائماً.', 'The days left and entry sessions always move.'),
    moveTrainer: p('حصص المدرب المتبقية', 'Trainer sessions left'),
    moveTrainerHint: p('عند الإيقاف تبدأ حصص المدرب عند المستلم من صفر.', 'When off, the receiver starts with no trainer sessions.'),
    moveGuest: p('الدعوات المتبقية', 'Invitations left'),
    moveGuestHint: p('دعوات الأصدقاء التي لم تُستخدم بعد.', 'Friend invitations not used yet.'),
    moveFreeze: p('رصيد التجميد المتبقي', 'Freeze days left'),
    moveFreezeHint: p('عند الإيقاف لا يستطيع المستلم تجميد الاشتراك.', 'When off, the receiver cannot freeze the subscription.'),
    moveServices: p('أرصدة الخدمات المتبقية', 'Service balances left'),
    moveServicesHint: p('مثل جلسات المساج أو الساونا المشمولة بالباقة. لا يُحوَّل اشتراك له حجوزات خدمات قادمة.', 'Such as massage or sauna sessions in the package. A subscription with upcoming service bookings cannot be transferred.'),
    keepTrainer: p('يبقى المدرب مع الاشتراك', 'The trainer stays with the subscription'),
    keepTrainerHint: p('عند الإيقاف يُحوَّل الاشتراك بلا مدرب، ويُختار مدرب للمستلم من ملفه.', "When off, it moves without a trainer and one is chosen in the receiver's profile."),
    noteWhatsapp: p('رسالتا واتساب التلقائيتان لصاحب الاشتراك وللمستلم تُختار قوالبهما وتُشغَّلان من أتمتة واتساب، وتُرسَلان من رقم واتساب الفرع.', "The two automatic WhatsApp messages, to the giver and to the receiver, get their templates and are turned on in WhatsApp automations, and go from the branch's WhatsApp number."),
    openWhatsapp: p('أتمتة واتساب', 'WhatsApp automations'),
    noteRoles: p('يحتاج الموظف صلاحية «تحويل الاشتراك لعضو آخر»، ومن يملك «تجاوز قواعد التحويل» يستطيع التحويل رغم القواعد مع كتابة السبب.', 'Staff need "Transfer a subscription"; staff with "Pass the transfer rules" may transfer past the rules with a written reason.'),
    openRoles: p('الأدوار والصلاحيات', 'Roles'),
    approval: p('التحويل يحتاج موافقة', 'Transfers need approval'),
    approvalHint: p('من لا يملك «الموافقة النهائية على التحويل» يرسل طلباً، ويتم التحويل عند الموافقة النهائية بعد التحقق من القواعد مرة أخرى. لا يوافق أحد على طلبه، ويظهر الطلب في الإشعارات لمن يوافق.', 'Staff without "Final transfer approval" send a request; the transfer happens on the final approval, with the rules checked again. Nobody approves their own request, and approvers see it in the notifications.'),
    firstStep: p('موافقة أولى قبل النهائية', 'A first approval before the final one'),
    firstStepHint: p('يوافق أولاً من يملك «الموافقة الأولى على التحويل» (مثل مدير الفرع)، ثم شخص آخر بالموافقة النهائية. امنح الموافقة الأولى لموظف من الأدوار قبل التشغيل.', 'Someone with "First transfer approval" (a branch manager, say) approves first, then someone else gives the final approval. Give the first approval to a staff role in Roles before turning this on.'),
    noteMoney: p('لا يُرَد أي مبلغ ولا ينتقل بين الحسابات: يبقى بيع الاشتراك الأصلي كما هو، ويُغلق اشتراك صاحبه، ويحصل المستلم على اشتراك بسعر صفر.', "No money is refunded or moved between accounts: the original sale stays, the giver's subscription closes, and the receiver gets one at price zero."),
    save: p('حفظ', 'Save'),
    saved: p('تم الحفظ.', 'Saved.'),
    loading: p('جارٍ التحميل…', 'Loading…'),
    loadFailed: p('تعذر تحميل الإعدادات.', 'Could not load the settings.'),
    saveFailed: p('تعذر الحفظ.', 'Could not save.'),
  };
}
