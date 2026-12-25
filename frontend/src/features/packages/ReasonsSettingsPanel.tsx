import { useEffect, useState } from 'react';
import { LoaderCircle, Plus, X } from 'lucide-react';
import { AlertCircle, CheckCircle2, Info, Save } from '../../shared/ui/solidGlyphs';
import { AppIcon } from '../../shared/ui/AppIcon';
import { ApiError, apiRequest } from '../../api/client';
import type { FinancialReasons, ReasonMode } from '../../shared/financialReasons';

// SUB-REASONS-01: Subscription settings → 10. Reasons for financial changes (owner said «نعم» to the proposal on
// 2026-12-24). One list of ready-made reasons per money step; a list only suggests, staff may write another reason.
// The discount and the instalment reschedule have their own mode; refunds, credit notes, cancelled sales and seller
// changes always need a reason. Only these fields are sent, so the other sections keep what they have.

type ListKey = 'discountReasons' | 'refundReasons' | 'creditNoteReasons' | 'saleCancelReasons' | 'sellerChangeReasons' | 'rescheduleReasons';
type ModeKey = 'discountReasonMode' | 'rescheduleReasonMode';

const KEYS: (keyof FinancialReasons)[] = [
  'discountReasonMode', 'discountReasons', 'refundReasons', 'creditNoteReasons', 'saleCancelReasons', 'sellerChangeReasons',
  'rescheduleReasonMode', 'rescheduleReasons',
];

export function pickReasonSettings(s: FinancialReasons): FinancialReasons {
  return Object.fromEntries(KEYS.map((key) => [key, s[key]])) as FinancialReasons;
}

export default function ReasonsSettingsPanel({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const [settings, setSettings] = useState<FinancialReasons | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<ListKey, string>>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<FinancialReasons>('/subscription-settings')
      .then((loaded) => { if (active) setSettings(pickReasonSettings(loaded)); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : t.loadFailed); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t.loadFailed]);

  function patch(change: Partial<FinancialReasons>) {
    setSaved(false);
    setSettings((current) => (current ? { ...current, ...change } : current));
  }

  function add(key: ListKey) {
    const value = (drafts[key] ?? '').trim().slice(0, 60);
    if (!settings || !value || settings[key].includes(value) || settings[key].length >= 20) return;
    patch({ [key]: [...settings[key], value] } as Partial<FinancialReasons>);
    setDrafts((current) => ({ ...current, [key]: '' }));
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      const loaded = await apiRequest<FinancialReasons>('/subscription-settings', { method: 'PUT', body: settings });
      setSettings(pickReasonSettings(loaded));
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  const groups: { key: ListKey; title: string; hint: string; mode?: ModeKey }[] = [
    { key: 'discountReasons', title: t.discount, hint: t.discountHint, mode: 'discountReasonMode' },
    { key: 'refundReasons', title: t.refund, hint: t.refundHint },
    { key: 'creditNoteReasons', title: t.creditNote, hint: t.creditNoteHint },
    { key: 'saleCancelReasons', title: t.saleCancel, hint: t.saleCancelHint },
    { key: 'sellerChangeReasons', title: t.sellerChange, hint: t.sellerChangeHint },
    { key: 'rescheduleReasons', title: t.reschedule, hint: t.rescheduleHint, mode: 'rescheduleReasonMode' },
  ];

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="reasons-settings">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="reasonSettings" variant="badge" />
        <div>
          <h2 className="text-lg font-black text-slate-950" id="reasons-settings">{t.title}</h2>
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

          {groups.map((group) => (
            <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4" key={group.key}>
              <legend className="px-1 text-sm font-black text-slate-900">{group.title}</legend>
              <p className="text-xs leading-6 text-slate-500">{group.hint}</p>
              {group.mode ? (
                <label className="grid max-w-xs gap-1 text-sm font-bold text-slate-700">{t.when}
                  <select className="form-control" name={group.mode} onChange={(e) => patch({ [group.mode as ModeKey]: e.target.value as ReasonMode } as Partial<FinancialReasons>)} value={settings[group.mode]}>
                    <option value="HIDDEN">{t.hidden}</option>
                    <option value="OPTIONAL">{t.optional}</option>
                    <option value="REQUIRED">{t.required}</option>
                  </select>
                </label>
              ) : (
                <p className="text-xs font-bold text-slate-700">{t.always}</p>
              )}
              <ul className="flex flex-wrap gap-2">
                {settings[group.key].map((item) => (
                  <li className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-1 pe-1 ps-3 text-sm" key={item}>
                    {item}
                    <button aria-label={`${t.removeReason}: ${item}`} className="icon-button h-7 w-7 p-1" onClick={() => patch({ [group.key]: settings[group.key].filter((r) => r !== item) } as Partial<FinancialReasons>)} type="button"><X className="h-4 w-4" aria-hidden="true" /></button>
                  </li>
                ))}
              </ul>
              <div className="flex max-w-md gap-2">
                <input aria-label={`${t.addReason}: ${group.title}`} className="form-control" maxLength={60} name={`new-${group.key}`} onChange={(e) => setDrafts((current) => ({ ...current, [group.key]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(group.key); } }} value={drafts[group.key] ?? ''} />
                <button className="shrink-0 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" disabled={!(drafts[group.key] ?? '').trim() || settings[group.key].length >= 20} onClick={() => add(group.key)} type="button"><Plus className="inline h-4 w-4" aria-hidden="true" /> {t.addReason}</button>
              </div>
            </fieldset>
          ))}

          <ul className="space-y-1 rounded-2xl bg-slate-50 p-3 text-xs leading-6 text-slate-600">
            <li>{t.noteOthers}</li>
            <li>{t.noteFree}</li>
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
    title: p('أسباب التغييرات المالية', 'Reasons for financial changes'),
    subtitle: p('الأسباب الجاهزة التي يختار منها الموظف عند كل تغيير في المال، لكل الفروع.', 'The ready-made reasons staff pick from at every money change, in every branch.'),
    intro: p('اختيار سبب جاهز يجعل التقارير أوضح. القائمة اقتراح فقط، ويمكن للموظف كتابة سبب آخر.', 'A ready-made reason makes the reports clearer. The list only suggests; staff can still write another reason.'),
    discount: p('الخصم عند البيع', 'Discount at sale'),
    discountHint: p('يظهر حقل السبب في بيع الاشتراك وإضافة العضو وتغيير الباقة عندما يكون السعر أقل من سعر الباقة.', 'The reason field shows when selling, adding a member or changing package below the package price.'),
    refund: p('الاسترداد', 'Refunds'),
    refundHint: p('عند رد مبلغ دفعة من ملف العضو أو من صفحة الخزينة.', 'When a payment is returned from the member file or the cash page.'),
    creditNote: p('الإشعار الدائن (إلغاء حجز مدفوع)', 'Credit notes (cancelling a paid booking)'),
    creditNoteHint: p('عند إلغاء حجز خدمة مدفوع يصدر إشعار دائن على فاتورته بهذا السبب.', 'Cancelling a paid service booking issues a credit note on its invoice with this reason.'),
    saleCancel: p('إلغاء بيع نقطة البيع', 'Cancelled point-of-sale sales'),
    saleCancelHint: p('عند إلغاء بيع كامل من صفحة الطلبات.', 'When a whole sale is cancelled from the orders page.'),
    sellerChange: p('تغيير البائع', 'Seller changes'),
    sellerChangeHint: p('عند نقل بيع اشتراك إلى موظف آخر، وهو يغيّر عمولة البيع.', 'When a subscription sale moves to another staff member, which changes whose sale it counts as.'),
    reschedule: p('إعادة جدولة الأقساط', 'Instalment reschedules'),
    rescheduleHint: p('عند تغيير مواعيد أو مبالغ الأقساط المتبقية.', 'When the dates or amounts of the remaining instalments change.'),
    when: p('متى يُطلب السبب', 'When a reason is asked'),
    hidden: p('مخفي', 'Hidden'),
    optional: p('اختياري', 'Optional'),
    required: p('إلزامي', 'Required'),
    always: p('السبب إلزامي دائماً لأنه يحرّك المال.', 'A reason is always required, since money moves.'),
    addReason: p('إضافة سبب', 'Add reason'),
    removeReason: p('حذف السبب', 'Remove reason'),
    noteOthers: p('أسباب التجميد والتحويل والترقية والإلغاء تُضبط في أقسامها: 2 و3 و4 و5.', 'Freeze, transfer, package change and cancel reasons are set in their own sections: 2, 3, 4 and 5.'),
    noteFree: p('يظهر السبب في سجل النشاط وسجل التدقيق مع العملية.', 'The reason shows with the step in the activity history and the audit log.'),
    loading: p('جارٍ التحميل...', 'Loading...'),
    loadFailed: p('تعذر تحميل أسباب التغييرات المالية.', 'Could not load the reasons for financial changes.'),
    saveFailed: p('تعذر حفظ أسباب التغييرات المالية.', 'Could not save the reasons for financial changes.'),
    saved: p('حُفظت أسباب التغييرات المالية.', 'Reasons for financial changes saved.'),
    save: p('حفظ', 'Save'),
  };
}
