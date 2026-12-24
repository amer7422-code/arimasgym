import { useEffect, useState } from 'react';
import { AppIcon } from '../../shared/ui/AppIcon';
import { LoaderCircle, RotateCcw } from 'lucide-react';
import { AlertCircle, CheckCircle2, Save } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import {
  BUTTONS, DEFAULT_LAYOUT, FIELD_MODES, layoutOf, RULES,
  type AddMemberButton, type AddMemberField, type AddMemberLayout, type ButtonMode, type FieldMode,
} from '../members/addMemberLayout';

// MEM-ADD-005: Settings → Customers and registration → Customise the add-member screen. Every field can be hidden,
// optional or required, every button shown or hidden. Owner's rule: every button is customisable, and a feature added
// later lists its field or button here by adding it to addMemberLayout.ts (and the server's copy). Only the layout is
// sent, so the other registration settings are left as they are; photo, gender, birth date, identity and emergency
// contact "required" are the same switches as on the registration and identity page.

const FIELD_ORDER: AddMemberField[] = ['phone', 'email', 'photo', 'gender', 'birthDate', 'identity', 'emergencyContact', 'notes', 'inviteCode', 'seller', 'trainer', 'source'];

export default function AddMemberLayoutPanel({ isArabic }: { isArabic: boolean }) {
  const t = text(isArabic);
  const [layout, setLayout] = useState<AddMemberLayout | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<{ addMemberLayout?: Partial<AddMemberLayout> | null }>('/subscription-settings')
      .then((loaded) => { if (active) setLayout(layoutOf(loaded)); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : t.loadFailed); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t.loadFailed]);

  function change(next: AddMemberLayout) {
    setSaved(false);
    setLayout(next);
  }
  const setField = (key: AddMemberField, mode: FieldMode) => layout && change({ ...layout, fields: { ...layout.fields, [key]: mode } });
  const setButton = (key: AddMemberButton, mode: ButtonMode) => layout && change({ ...layout, buttons: { ...layout.buttons, [key]: mode } });

  async function save() {
    if (!layout) return;
    setSaving(true);
    setError(null);
    try {
      const result = await apiRequest<{ addMemberLayout?: Partial<AddMemberLayout> | null }>('/subscription-settings', { method: 'PUT', body: { addMemberLayout: layout } });
      setLayout(layoutOf(result));
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  const segment = 'px-3 py-1.5 text-xs font-bold transition';

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="add-member-layout">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="addMemberLayout" variant="badge" />
        <div>
          <h2 className="text-lg font-black text-slate-950" id="add-member-layout">{t.title}</h2>
          <p className="text-sm text-slate-500">{t.subtitle}</p>
        </div>
      </header>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{t.loading}</p>
      ) : !layout ? (
        <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>
      ) : (
        <>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-black text-slate-800">{t.fieldsTitle}</legend>
            {FIELD_ORDER.map((key) => (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 px-4 py-3" key={key}>
                <span>
                  <span className="block text-sm font-bold text-slate-800">{t.field[key]}</span>
                  {t.fieldHint[key] && <span className="block text-xs text-slate-500">{t.fieldHint[key]}</span>}
                </span>
                <div className="flex overflow-hidden rounded-xl border border-slate-200" role="radiogroup" aria-label={t.field[key]}>
                  {FIELD_MODES[key].map((mode) => (
                    <button
                      aria-checked={layout.fields[key] === mode}
                      className={`${segment} ${layout.fields[key] === mode ? 'bg-teal-700 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                      data-field={key}
                      key={mode}
                      onClick={() => setField(key, mode)}
                      role="radio"
                      type="button"
                    >
                      {t.mode[mode]}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-black text-slate-800">{t.buttonsTitle}</legend>
            {BUTTONS.map((key) => (
              <label className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200 px-4 py-3" key={key}>
                <span>
                  <span className="block text-sm font-bold text-slate-800">{t.button[key]}</span>
                  {t.buttonHint[key] && <span className="block text-xs text-slate-500">{t.buttonHint[key]}</span>}
                </span>
                <input
                  checked={layout.buttons[key] === 'SHOWN'}
                  className="mt-1 h-5 w-5"
                  name={`button-${key}`}
                  onChange={(e) => setButton(key, e.target.checked ? 'SHOWN' : 'HIDDEN')}
                  role="switch"
                  type="checkbox"
                />
              </label>
            ))}
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-black text-slate-800">{t.rulesTitle}</legend>
            {RULES.map((key) => (
              <label className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200 px-4 py-3" key={key}>
                <span>
                  <span className="block text-sm font-bold text-slate-800">{t.rule[key]}</span>
                  <span className="block text-xs text-slate-500">{t.ruleHint[key]}</span>
                </span>
                <input
                  checked={layout.rules[key]}
                  className="mt-1 h-5 w-5"
                  name={`rule-${key}`}
                  onChange={(e) => change({ ...layout, rules: { ...layout.rules, [key]: e.target.checked } })}
                  role="switch"
                  type="checkbox"
                />
              </label>
            ))}
          </fieldset>

          <p className="rounded-2xl bg-slate-50 p-3 text-xs leading-6 text-slate-600">{t.note}</p>
          {error && <p className="flex items-center gap-2 text-sm text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>}
          {saved && <p className="flex items-center gap-2 text-sm text-emerald-700" role="status"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />{t.saved}</p>}
          <div className="flex flex-wrap gap-2">
            <button className="primary-button" disabled={saving} onClick={() => void save()} type="button">
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}{t.save}
            </button>
            <button className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" disabled={saving} onClick={() => change(DEFAULT_LAYOUT)} type="button">
              <RotateCcw className="h-4 w-4" aria-hidden="true" />{t.reset}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function text(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    title: p('تخصيص شاشة إضافة العضو', 'Customise the add-member screen'),
    subtitle: p('اختر الحقول والأزرار التي تظهر للموظفين، وما هو إلزامي منها.', 'Choose which fields and buttons staff see, and which fields must be filled.'),
    loading: p('جار التحميل…', 'Loading…'),
    loadFailed: p('تعذر تحميل الإعدادات.', 'Could not load the settings.'),
    saveFailed: p('تعذر حفظ الإعدادات.', 'Could not save the settings.'),
    saved: p('حُفظ التخصيص. يظهر في شاشة الإضافة من الآن.', 'Saved. The add-member screen uses it from now on.'),
    save: p('حفظ', 'Save'),
    reset: p('الرجوع للوضع الأصلي', 'Back to the default'),
    fieldsTitle: p('الحقول', 'Fields'),
    buttonsTitle: p('الأزرار', 'Buttons'),
    rulesTitle: p('قواعد إضافية', 'Extra rules'),
    mode: { HIDDEN: p('مخفي', 'Hidden'), OPTIONAL: p('اختياري', 'Optional'), REQUIRED: p('إلزامي', 'Required') } as Record<FieldMode, string>,
    field: {
      phone: p('الهاتف', 'Phone'),
      email: p('البريد الإلكتروني', 'Email'),
      photo: p('صورة العميل', 'Member photo'),
      gender: p('الجنس', 'Gender'),
      birthDate: p('تاريخ الميلاد', 'Birth date'),
      identity: p('وثيقة الهوية', 'Identity document'),
      emergencyContact: p('جهة اتصال الطوارئ', 'Emergency contact'),
      notes: p('ملاحظات العضو', 'Member notes'),
      inviteCode: p('كود الدعوة', 'Invite code'),
      seller: p('البائع', 'Seller'),
      trainer: p('المدرب', 'Trainer'),
      source: p('مصدر الاشتراك', 'Subscription source'),
    } as Record<AddMemberField, string>,
    fieldHint: {
      phone: p('عند جعله اختيارياً يمكن حفظ العضو بلا هاتف، ولا تصله رسائل واتساب.', 'When optional, a member can be saved without a phone and gets no WhatsApp messages.'),
      inviteCode: p('يربط العضو الجديد بمن دعاه، ويحصل الداعي على مكافأة دعوة صديق عند أول اشتراك مدفوع.', 'Links the new member to the inviter, who gets the invite a friend reward on the first paid subscription.'),
      identity: p('الإلزامي هنا هو نفس مفتاح «التسجيل والهوية».', 'Required here is the same switch as on Registration and identity.'),
      seller: p('يُطبق عند بيع اشتراك مع الإضافة.', 'Applies when a subscription is sold with the new member.'),
      trainer: p('يُطبق عند بيع اشتراك مع الإضافة.', 'Applies when a subscription is sold with the new member.'),
      source: p('يُطبق عند بيع اشتراك مع الإضافة.', 'Applies when a subscription is sold with the new member.'),
    } as Partial<Record<AddMemberField, string>>,
    button: {
      camera: p('التقاط الصورة بالكاميرا', 'Take the photo with the camera'),
      saveDraft: p('حفظ كمسودة والمسودات', 'Save draft and drafts list'),
      helpVideo: p('فيديو الشرح', 'Walkthrough video'),
      suggestedTrainer: p('ترشيح المدرب', 'Suggested trainer'),
      discount: p('الخصم', 'Discount'),
      installment: p('خطة التقسيط', 'Installment plan'),
      splitPayment: p('الدفع المقسّم على أكثر من طريقة', 'Split payment'),
      paymentNotes: p('ملاحظات الدفع', 'Payment notes'),
    } as Record<AddMemberButton, string>,
    buttonHint: {
      discount: p('عند إخفائه يرفض النظام أي خصم من هذه الشاشة.', 'When hidden, the system refuses any discount from this screen.'),
      installment: p('عند إخفائه يجب دفع السعر كاملاً من هذه الشاشة.', 'When hidden, the full price must be paid from this screen.'),
      splitPayment: p('عند إخفائه تُقبل طريقة دفع واحدة فقط.', 'When hidden, only one payment method is accepted.'),
    } as Partial<Record<AddMemberButton, string>>,
    rule: { threeWordName: p('الاسم الثلاثي', 'Three-word name') },
    ruleHint: { threeWordName: p('يشترط أن يكون اسم العضو من ثلاث كلمات على الأقل.', "The member's name must have at least three words.") },
    note: p('الحقل الإلزامي الناقص يمكن تجاوزه بصلاحية «تجاوز شروط التسجيل» مع كتابة السبب، مثل باقي الشروط. لا يتغير شيء في الشاشة حتى تحفظ.', 'A missing required field can be passed with the "override registration rules" permission and a reason, like the other rules. Nothing changes on the screen until you save.'),
  };
}
