import { useEffect, useState } from 'react';
import { AppIcon } from '../../shared/ui/AppIcon';
import { LoaderCircle } from 'lucide-react';
import { AlertCircle, CheckCircle2, Save } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import type { PayrollSettings } from '../hr/payrollShared';

// HR-PAYROLL-05: Settings → Staff and access → Payroll (hr.payroll.manage). The owner's choices of 2026-12-17 are
// the starting values: salary / 30 and cash salaries paid outside the cash drawer. Changes apply to the next
// calculation; an approved month keeps what it was approved with.

type Editable = Omit<PayrollSettings, 'updatedAt'>;

export default function PayrollSettingsPanel({ isArabic }: { isArabic: boolean }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [draft, setDraft] = useState<Editable | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<PayrollSettings>('/hr/payroll/settings')
      .then((loaded) => { if (active) setDraft(strip(loaded)); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof ApiError ? reason.message : pick('تعذر تحميل إعدادات الرواتب.', 'Could not load the payroll settings.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function change<K extends keyof Editable>(key: K, value: Editable[K]) {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
    setSaved(false);
  }

  async function save() {
    if (!draft) return;
    setSaving(true); setError(null);
    try {
      setDraft(strip(await apiRequest<PayrollSettings>('/hr/payroll/settings', { method: 'PUT', body: draft })));
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : pick('تعذر حفظ إعدادات الرواتب.', 'Could not save the payroll settings.'));
    } finally {
      setSaving(false);
    }
  }

  const toggles: { key: keyof Omit<Editable, 'dayDivisor' | 'cashSource'>; ar: [string, string]; en: [string, string] }[] = [
    { key: 'deductUnpaidLeave', ar: ['خصم الإجازة بدون أجر تلقائيا', 'أيام الإجازة المعتمدة من نوع «بدون أجر» تُخصم بقيمة اليوم.'], en: ['Deduct unpaid leave automatically', 'Approved days of an unpaid leave type are deducted at the day rate.'] },
    { key: 'deductAbsence', ar: ['خصم الغياب تلقائيا', 'كل وردية انتهت بلا بصمة دخول ولا إجازة معتمدة تُخصم بقيمة اليوم.'], en: ['Deduct absences automatically', 'Each ended shift with no clock-in and no approved leave is deducted at the day rate.'] },
    { key: 'staffSeePayslips', ar: ['يرى الموظف قسيمته', 'تظهر القسائم المعتمدة للموظف في «حضوري».'], en: ['Staff see their payslips', 'Approved payslips show to the employee in "My attendance".'] },
    { key: 'referenceRequired', ar: ['رقم المرجع إلزامي للتحويل والمحفظة', 'لا يُقبل صرف بتحويل بنكي أو محفظة دون رقم مرجع.'], en: ['Reference number required for transfers and wallets', 'A bank or wallet payment is refused without a reference number.'] },
    { key: 'reviewerMayApprove', ar: ['يجوز للمراجع أن يعتمد', 'مغلق: يعتمد الشهر شخص غير الذي راجعه. الحساب يبقى دائما لشخص آخر.'], en: ['The reviewer may approve', 'Off: someone other than the reviewer approves. The calculator never approves.'] },
  ];

  return (
    <section aria-labelledby="payroll-settings" className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl" iconClassName="h-5 w-5" name="payroll" variant="badge" />
        <div>
          <h2 className="text-lg font-black" id="payroll-settings">{pick('الرواتب', 'Payroll')}</h2>
          <p className="text-sm text-slate-500">{pick('تُطبق التغييرات على الحساب التالي؛ الشهر المعتمد يبقى كما اعتُمد.', 'Changes apply to the next calculation; an approved month stays as approved.')}</p>
        </div>
      </header>
      {loading && <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ التحميل…', 'Loading…')}</p>}
      {error && <p className="flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert"><AlertCircle className="h-4 w-4" />{error}</p>}
      {draft && <div className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-sm font-bold">{pick('قيمة يوم الخصم', 'Value of one day')}</legend>
          {(['THIRTY', 'MONTH_DAYS'] as const).map((v) => <label className="flex items-center gap-2 text-sm" key={v}><input checked={draft.dayDivisor === v} name="dayDivisor" onChange={() => change('dayDivisor', v)} type="radio" />{v === 'THIRTY' ? pick('الراتب ÷ 30 دائما', 'Salary ÷ 30 every month') : pick('الراتب ÷ عدد أيام الشهر (28 إلى 31)', 'Salary ÷ the days in the month (28 to 31)')}</label>)}
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-sm font-bold">{pick('الرواتب النقدية', 'Cash salaries')}</legend>
          {(['OUTSIDE_DRAWER', 'OPEN_DRAWER'] as const).map((v) => <label className="flex items-center gap-2 text-sm" key={v}><input checked={draft.cashSource === v} name="cashSource" onChange={() => change('cashSource', v)} type="radio" />{v === 'OUTSIDE_DRAWER' ? pick('تُصرف من خارج درج الكاشير', 'Paid outside the cash drawer') : pick('تُسحب من درج الكاشير المفتوح في فرع الصرف، وتنقص المتوقع فيه', 'Taken from the paying branch\'s open cash drawer, lowering what it should hold')}</label>)}
        </fieldset>
        {toggles.map((t) => (
          <label className="flex items-start gap-3 text-sm" key={t.key}>
            <input checked={draft[t.key]} className="mt-1" onChange={(e) => change(t.key, e.target.checked)} role="switch" type="checkbox" />
            <span><span className="block font-bold">{isArabic ? t.ar[0] : t.en[0]}</span><span className="block text-xs text-slate-500">{isArabic ? t.ar[1] : t.en[1]}</span></span>
          </label>
        ))}
        <div className="flex items-center gap-3">
          <button className="primary-button" disabled={saving} onClick={() => void save()} type="button">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{pick('حفظ', 'Save')}</button>
          {saved && <span className="flex items-center gap-1 text-sm text-emerald-700" role="status"><CheckCircle2 className="h-4 w-4" />{pick('حُفظت الإعدادات.', 'Settings saved.')}</span>}
        </div>
      </div>}
    </section>
  );
}

function strip(s: PayrollSettings): Editable {
  return {
    dayDivisor: s.dayDivisor, cashSource: s.cashSource, deductUnpaidLeave: s.deductUnpaidLeave, deductAbsence: s.deductAbsence,
    staffSeePayslips: s.staffSeePayslips, referenceRequired: s.referenceRequired, reviewerMayApprove: s.reviewerMayApprove,
  };
}
