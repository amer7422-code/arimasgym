import { Stepper } from '../../shared/ui/Stepper';
import { PageIcon } from '../../shared/ui/PageIcon';
import { EmptyState } from '../../shared/ui/Primitives';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, LoaderCircle, Plus, RotateCcw, X } from 'lucide-react';
import { ReceiptText, Banknote, ShieldCheck, Wallet, Calculator, CircleSlash } from '../../shared/ui/solidGlyphs';
import { clearLoadError } from '../../shared/liveSync/loadError';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { EmployeeFileLink } from './EmployeeFileLink';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { ADVANCES_HASH } from '../advances/advancesShared';
import { COMMISSIONS_HASH, COMMISSION_READERS } from '../commissions/commissionsShared';
import { TARGETS_HASH } from '../targets/targetsShared';
import { TRAINER_TARGETS_HASH } from '../trainerTargets/trainerTargetsShared';
import { ALLOWANCES_HASH, PAY_EXTRAS_HASH } from '../payExtras/payExtrasShared';
import { errorText, isoDay, query } from './hrShared';
import {
  AMOUNT_PATTERN, PAYROLL_BLOCKED_LABELS, PAYROLL_EXCLUDED_LABELS, PAYROLL_LINE_LABELS, PAYROLL_METHOD_LABELS, PAYROLL_STATUS_LABELS,
  SIGNED_AMOUNT_PATTERN, monthName, moneyText,
  type PayrollExcluded, type PayrollLine, type PayrollMethod, type PayrollPeriod, type PayrollSettings, type PayrollSlip, type PayrollSummary,
} from './payrollShared';

// HR-PAYROLL-05: monthly payroll of the branch in view. Calculate (hr.payroll.calculate), review by someone else
// (hr.payroll.review), approve after the month ends (hr.payroll.approve, the owner by default), then pay each payslip
// once (hr.payroll.disburse). Unpaid leave and absences from the shift plan are deducted automatically when the
// payroll settings say so; every automatic deduction can be removed with a reason before review. After approval
// nothing changes: a correction is an adjustment in the next month. The salary comes from the employee's approved
// contract; someone without one is listed with a way to add a monthly salary for approval.

type Props = { isArabic: boolean };
type ManualKind = 'ALLOWANCE' | 'BONUS' | 'DEDUCTION' | 'ADJUSTMENT';
// SALES-TEAM-01: one automatic line holds the bonuses of a trainer's target and of a seller's; its label says which.
const bonusFor = ({ label }: { label: string }) => {
  const sales = label.includes('هدف المبيعات');
  const trainer = !sales || label.includes('هدف المدرب');
  const words = !sales ? { ar: 'هدف المدرب', en: "Trainer's target" }
    : trainer ? { ar: 'هدف المدرب وهدف المبيعات', en: "Trainer's and sales targets" }
      : { ar: 'هدف المبيعات', en: 'Sales target' };
  return { sales, trainer, words };
};
type ContractVersion = { id: string; status: string; startsOn: string; compensationAmount: string | null; compensationCurrency: string | null; compensationFrequency: string | null; submittedById: string | null };
type Contract = { id: string; employeeProfileId: string; status: string; versions: ContractVersion[] };

export default function PayrollPage({ isArabic }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const canCalculate = auth.hasPermission('hr.payroll.calculate');
  const canSetSalary = auth.hasPermission('hr.contracts.create') && auth.hasPermission('hr.contracts.update') && auth.hasPermission('hr.contracts.submit') && auth.hasPermission('hr.compensation.manage');
  const canApproveSalary = auth.hasPermission('hr.contracts.read') && auth.hasPermission('hr.contracts.approve') && auth.hasPermission('hr.compensation.read');
  const today = isoDay(new Date());
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [month, setMonth] = useState(Number(today.slice(5, 7)));
  const [months, setMonths] = useState<PayrollSummary[]>([]);
  const [period, setPeriod] = useState<PayrollPeriod | null>(null);
  const [settings, setSettings] = useState<PayrollSettings | null>(null);
  const [pending, setPending] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [returning, setReturning] = useState(false);
  const [returnNote, setReturnNote] = useState('');
  const [paying, setPaying] = useState<string | 'all' | null>(null);
  const loadError = useRef<string | null>(null);

  // A quiet reload (LIVE-SYNC-01) keeps the months on screen, shows no spinner and leaves a change's message alone.
  const loadList = useCallback(async (quiet = false) => {
    if (!branchId) return;
    if (!quiet) { setLoading(true); setError(null); }
    try {
      const [list, loaded] = await Promise.all([
        apiRequest<PayrollSummary[]>(`/hr/payroll/periods${query({ branchId })}`),
        apiRequest<PayrollSettings>('/hr/payroll/settings'),
      ]);
      setMonths(list);
      setSettings(loaded);
      if (canApproveSalary) {
        const contracts = await apiRequest<Contract[]>('/hr/contracts');
        setPending(contracts.filter((c) => c.status !== 'TERMINATED' && c.versions.some((v) => v.status === 'UNDER_REVIEW' && v.compensationAmount !== null)));
      }
      if (quiet) clearLoadError(setError, loadError);
    } catch (e) {
      if (quiet) throw e;
      setError(loadError.current = errorText(e, pick('تعذر تحميل الرواتب.', 'Could not load payroll.')));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [branchId, canApproveSalary]);

  useEffect(() => { void loadList(); }, [loadList]);
  // The month list refreshes itself; never while a month is open, being returned, paid or saved.
  useAutoRefresh(() => loadList(true), { enabled: !loading && !busy && period === null && !returning && paying === null });

  async function openMonth(id: string) {
    setError(null); setNotice(null); setOpen(null); setReturning(false); setPaying(null);
    try {
      setPeriod(await apiRequest<PayrollPeriod>(`/hr/payroll/periods/${id}`));
    } catch (e) {
      setError(errorText(e, pick('تعذر فتح الشهر.', 'Could not open the month.')));
    }
  }

  // Every step returns the month as it now stands.
  async function step(run: () => Promise<PayrollPeriod>, message: string) {
    setBusy(true); setError(null); setNotice(null);
    try {
      const next = await run();
      setPeriod(next);
      setNotice(message);
      setReturning(false); setReturnNote(''); setPaying(null);
      await loadList();
    } catch (e) {
      setError(errorText(e, pick('تعذر تنفيذ الخطوة.', 'Could not do this step.')));
    } finally {
      setBusy(false);
    }
  }

  async function plain(run: () => Promise<unknown>, message: string) {
    setBusy(true); setError(null); setNotice(null);
    try {
      await run();
      setNotice(message);
      await loadList();
    } catch (e) {
      setError(errorText(e, pick('تعذر حفظ التغيير.', 'Could not save the change.')));
    } finally {
      setBusy(false);
    }
  }

  const calculate = (y: number, m: number) => step(
    () => apiRequest<PayrollPeriod>('/hr/payroll/periods/calculate', { method: 'POST', body: { branchId, year: y, month: m } }),
    pick(`حُسبت رواتب ${monthName(m, true)} ${y}.`, `${monthName(m, false)} ${y} was calculated.`),
  );

  const isSelf = (slip: PayrollSlip) => slip.employeeUserId !== null && slip.employeeUserId === auth.user?.id;
  const label = period ? PAYROLL_STATUS_LABELS[period.status] : null;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{pick('الموظفون', 'STAFF')}</p>
          <h1 className="mt-2 text-2xl font-black text-slate-950"><PageIcon name="payroll" />{pick('الرواتب الشهرية', 'Monthly payroll')}</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-500">
            {pick('حساب، ثم مراجعة من شخص آخر، ثم اعتماد بعد انتهاء الشهر، ثم صرف كل قسيمة مرة واحدة. بعد الاعتماد لا تعديل، والتصحيح يكون تسوية في الشهر التالي.',
              'Calculate, then someone else reviews, then approval after the month ends, then each payslip is paid once. After approval nothing changes; a correction is an adjustment in the next month.')}
            {settings && ' '}
            {settings && pick(`قيمة اليوم: الراتب ÷ ${settings.dayDivisor === 'THIRTY' ? '30' : 'أيام الشهر'}. الرواتب النقدية ${settings.cashSource === 'OPEN_DRAWER' ? 'من درج الكاشير المفتوح' : 'من خارج الدرج'}.`,
              `Day rate: salary ÷ ${settings.dayDivisor === 'THIRTY' ? '30' : 'days in the month'}. Cash salaries ${settings.cashSource === 'OPEN_DRAWER' ? 'come out of the open cash drawer' : 'are paid outside the drawer'}.`)}
          </p>
        </div>
      </header>

      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}

      {canCalculate && <section className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <label className="space-y-1 text-sm"><span className="block font-semibold">{pick('الشهر', 'Month')}</span>
          <select className="form-control" onChange={(e) => setMonth(Number(e.target.value))} value={month}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{monthName(m, isArabic)}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm"><span className="block font-semibold">{pick('السنة', 'Year')}</span>
          <Stepper><input className="form-control w-28" max={2100} min={2000} onChange={(e) => setYear(Number(e.target.value) || year)} type="number" value={year} /></Stepper>
        </label>
        <button className="primary-button" disabled={busy || !branchId} onClick={() => void calculate(year, month)} type="button"><Calculator className="h-4 w-4" />{pick('حساب رواتب الشهر', 'Calculate the month')}</button>
        <p className="text-xs text-slate-500">{pick('إعادة الحساب قبل المراجعة تحتفظ بالبنود اليدوية والخصومات الملغاة.', 'Calculating again before review keeps manual lines and removed deductions.')}</p>
      </section>}

      {canApproveSalary && pending.length > 0 && <SalaryApprovals busy={busy} contracts={pending} isArabic={isArabic} onApprove={(c, v) => void plain(
        () => apiRequest(`/hr/contracts/${c.id}/versions/${v.id}/approve`, { method: 'POST' }),
        pick('اعتُمد الراتب. أعد حساب الشهر ليظهر.', 'The salary was approved. Calculate the month again to include it.'),
      )} names={new Map([...(period?.excluded ?? []), ...(period?.slips ?? [])].map((x): [string, string] => [x.employeeProfileId, x.fullName]))} userId={auth.user?.id ?? null} />}

      {loading && <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ التحميل…', 'Loading…')}</p>}
      {!loading && months.length === 0 && <EmptyState icon={<Banknote className="h-6 w-6" />}>{pick('لم تُحسب رواتب أي شهر في هذا الفرع بعد.', 'No payroll month has been calculated at this branch yet.')}</EmptyState>}

      {months.length > 0 && <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-[44rem] w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500"><tr>{[pick('الشهر', 'Month'), pick('الحالة', 'Status'), pick('القسائم', 'Payslips'), pick('الإجمالي', 'Total'), ''].map((h, i) => <th className="p-3 text-start" key={i}>{h}</th>)}</tr></thead>
          <tbody>
            {months.map((m) => {
              const s = PAYROLL_STATUS_LABELS[m.status];
              return (
                <tr className={`border-t border-slate-100 ${period?.id === m.id ? 'bg-violet-50/60' : ''}`} key={m.id}>
                  <td className="p-3 font-semibold">{monthName(m.month, isArabic)} {m.year}</td>
                  <td className="p-3"><StatusBadge tone={s.tone}>{isArabic ? s.ar : s.en}</StatusBadge></td>
                  <td className="p-3">{m.slipCount}{m.status === 'APPROVED' && m.unpaidCount > 0 && <span className="block text-xs text-slate-500">{pick(`${m.unpaidCount} لم تُصرف`, `${m.unpaidCount} unpaid`)}</span>}</td>
                  <td className="p-3 font-bold" dir="ltr">{moneyText(m.total, m.currency)}</td>
                  <td className="p-3"><button className="secondary-button" onClick={() => void openMonth(m.id)} type="button">{pick('فتح', 'Open')}</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>}

      {period && label && <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-xl font-black">{monthName(period.month, isArabic)} {period.year} · {period.branchName}</h2>
            <p className="mt-1"><StatusBadge tone={label.tone}>{isArabic ? label.ar : label.en}</StatusBadge></p>
            <ul className="mt-2 space-y-0.5 text-xs text-slate-500">
              <li>{pick('الحساب: ', 'Calculated by: ')}{period.calculatedByName ?? '—'}</li>
              {period.reviewedByName && <li>{pick('المراجعة: ', 'Reviewed by: ')}{period.reviewedByName}</li>}
              {period.approvedByName && <li>{pick('الاعتماد: ', 'Approved by: ')}{period.approvedByName}</li>}
              <li>{pick(`قيمة اليوم في هذا الشهر: الراتب ÷ ${period.dayDivisor === 'THIRTY' ? '30' : period.monthDays}`, `Day rate this month: salary ÷ ${period.dayDivisor === 'THIRTY' ? '30' : period.monthDays}`)}</li>
            </ul>
            {period.returnNote && <p className="mt-2 rounded-xl bg-amber-50 p-2 text-sm text-amber-900">{pick('أُعيد للتصحيح: ', 'Returned for correction: ')}{period.returnNote}</p>}
          </div>
          <div className="text-end">
            <p className="text-xs text-slate-500">{pick('صافي الإجمالي', 'Net total')}</p>
            <p className="text-2xl font-black" dir="ltr">{moneyText(period.total, period.currency)}</p>
          </div>
        </header>

        <div className="flex flex-wrap gap-2">
          {period.actions.calculate && <button className="secondary-button" disabled={busy} onClick={() => void calculate(period.year, period.month)} type="button"><Calculator className="h-4 w-4" />{pick('إعادة الحساب', 'Calculate again')}</button>}
          {period.actions.review && <button className="primary-button" disabled={busy} onClick={() => void step(() => apiRequest<PayrollPeriod>(`/hr/payroll/periods/${period.id}/review`, { method: 'POST' }), pick('رُوجع الشهر، وينتظر الاعتماد.', 'The month was reviewed and waits for approval.'))} type="button"><Check className="h-4 w-4" />{pick('تمت المراجعة', 'Mark as reviewed')}</button>}
          {period.actions.returnToCalculation && <button className="secondary-button" disabled={busy} onClick={() => setReturning((v) => !v)} type="button"><RotateCcw className="h-4 w-4" />{pick('إعادة للتصحيح', 'Return for correction')}</button>}
          {period.actions.approve && <button className="primary-button" disabled={busy} onClick={() => {
            void askConfirm({ title: pick(`اعتماد رواتب ${monthName(period.month, true)} ${period.year} بإجمالي ${moneyText(period.total, period.currency)}؟`, `Approve ${monthName(period.month, false)} ${period.year} for ${moneyText(period.total, period.currency)}?`), message: pick('بعد الاعتماد لا يمكن تعديلها.', 'It cannot change after approval.'), confirmLabel: pick('اعتماد الرواتب', 'Approve') }).then((ok) => { if (ok) {
              void step(() => apiRequest<PayrollPeriod>(`/hr/payroll/periods/${period.id}/approve`, { method: 'POST' }), pick('اعتُمد الشهر وسُجل في دفتر القيود.', 'The month was approved and posted to the ledger.'));
            } });
          }} type="button"><ShieldCheck className="h-4 w-4" />{pick('اعتماد الشهر', 'Approve the month')}</button>}
          {period.actions.pay && <button className="primary-button" disabled={busy} onClick={() => setPaying(paying === 'all' ? null : 'all')} type="button"><Wallet className="h-4 w-4" />{pick('صرف كل القسائم', 'Pay every payslip')}</button>}
        </div>
        {period.actions.blocked.length > 0 && <ul className="space-y-1 text-xs text-slate-500">{period.actions.blocked.map((b) => <li key={b}>{isArabic ? PAYROLL_BLOCKED_LABELS[b]?.ar ?? b : PAYROLL_BLOCKED_LABELS[b]?.en ?? b}</li>)}</ul>}

        {returning && <div className="flex flex-wrap items-end gap-2 rounded-2xl bg-slate-50 p-3">
          <label className="min-w-64 flex-1 space-y-1 text-sm"><span>{pick('ما الذي يحتاج تصحيحا؟', 'What needs correcting?')}</span><input className="form-control" maxLength={300} onChange={(e) => setReturnNote(e.target.value)} value={returnNote} /></label>
          <button className="primary-button" disabled={busy || returnNote.trim().length < 3} onClick={() => void step(() => apiRequest<PayrollPeriod>(`/hr/payroll/periods/${period.id}/return`, { method: 'POST', body: { note: returnNote.trim() } }), pick('أُعيد الشهر للتصحيح.', 'The month was returned for correction.'))} type="button"><RotateCcw className="h-4 w-4" />{pick('إعادة', 'Return')}</button>
          <button aria-label={pick('إلغاء', 'Cancel')} className="secondary-button" onClick={() => setReturning(false)} type="button"><X className="h-4 w-4" /></button>
        </div>}

        {paying === 'all' && settings && <PayForm busy={busy} isArabic={isArabic} onCancel={() => setPaying(null)} onPay={(body) => void step(
          () => apiRequest<PayrollPeriod>(`/hr/payroll/periods/${period.id}/pay-all`, { method: 'POST', body }),
          pick('صُرفت القسائم.', 'The payslips were paid.'),
        )} settings={settings} title={pick('صرف كل القسائم غير المصروفة (عدا قسيمتك)', 'Pay every unpaid payslip (except your own)')} />}

        {period.slips.length === 0 && <EmptyState icon={<ReceiptText className="h-6 w-6" />}>{pick('لا توجد قسائم في هذا الشهر.', 'This month has no payslips.')}</EmptyState>}
        {period.slips.length > 0 && <div className="overflow-x-auto rounded-2xl border border-slate-200 [container-type:inline-size]">
          <table className="min-w-[60rem] w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500"><tr>{[pick('الموظف', 'Employee'), pick('الراتب الشهري', 'Monthly salary'), pick('أيام العقد', 'Contract days'), pick('الأساسي', 'Base'), pick('الإضافات', 'Additions'), pick('الخصومات', 'Deductions'), pick('الصافي', 'Net'), pick('الصرف', 'Payment'), ''].map((h, i) => <th className="p-3 text-start" key={i}>{h}</th>)}</tr></thead>
            <tbody>
              {period.slips.map((slip) => {
                const self = isSelf(slip);
                const expanded = open === slip.id;
                return (
                  <Fragment key={slip.id}>
                    <tr className="border-t border-slate-100">
                      <td className="p-3 font-semibold"><EmployeeFileLink employeeProfileId={slip.employeeProfileId} name={slip.fullName} note={self && pick('قسيمتك', 'Your payslip')} /></td>
                      <td className="p-3" dir="ltr">{moneyText(slip.monthlySalary, period.currency)}</td>
                      <td className="p-3">{slip.contractDays} / {period.monthDays}</td>
                      <td className="p-3" dir="ltr">{moneyText(slip.basePay, period.currency)}</td>
                      <td className="p-3 text-emerald-700" dir="ltr">{moneyText(slip.additions, period.currency)}</td>
                      <td className="p-3 text-rose-700" dir="ltr">{moneyText(slip.deductions, period.currency)}</td>
                      <td className={`p-3 font-black ${Number(slip.net) < 0 ? 'text-rose-700' : ''}`} dir="ltr">{moneyText(slip.net, period.currency)}</td>
                      <td className="p-3 text-xs">
                        {slip.paid && slip.paymentMethod && <span>{isArabic ? PAYROLL_METHOD_LABELS[slip.paymentMethod].ar : PAYROLL_METHOD_LABELS[slip.paymentMethod].en}{slip.fromDrawer && pick(' من الدرج', ' from the drawer')}{slip.paymentReference && ` · ${slip.paymentReference}`}<span className="block text-slate-500">{slip.paidByName}</span></span>}
                        {!slip.paid && period.actions.pay && !self && Number(slip.net) > 0 && <button className="secondary-button" disabled={busy} onClick={() => setPaying(paying === slip.id ? null : slip.id)} type="button"><Banknote className="h-4 w-4" />{pick('صرف', 'Pay')}</button>}
                        {!slip.paid && (period.status === 'CALCULATED' || period.status === 'REVIEWED') && <span className="text-slate-400">{pick('بعد الاعتماد', 'After approval')}</span>}
                      </td>
                      <td className="p-3"><button aria-expanded={expanded} aria-label={pick(`بنود ${slip.fullName}`, `${slip.fullName}'s lines`)} className="secondary-button" onClick={() => setOpen(expanded ? null : slip.id)} type="button">{expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}{slip.lines.length > 0 && <span className="text-xs">{slip.lines.length}</span>}</button></td>
                    </tr>
                    {paying === slip.id && settings && <tr><td className="p-3" colSpan={9}><div className={IN_VIEW}>
                      <PayForm busy={busy} isArabic={isArabic} onCancel={() => setPaying(null)} onPay={(body) => void step(
                        () => apiRequest<PayrollPeriod>(`/hr/payroll/periods/${period.id}/slips/${slip.id}/pay`, { method: 'POST', body }),
                        pick(`صُرف راتب ${slip.fullName}.`, `${slip.fullName} was paid.`),
                      )} settings={settings} title={pick(`صرف ${moneyText(slip.net, period.currency)} إلى ${slip.fullName}`, `Pay ${moneyText(slip.net, period.currency)} to ${slip.fullName}`)} />
                    </div></td></tr>}
                    {expanded && <tr><td className="bg-slate-50/60 p-3" colSpan={9}><div className={IN_VIEW}>
                      <SlipLines busy={busy} canEdit={period.actions.editLines && !self} currency={period.currency} isArabic={isArabic} lines={slip.lines}
                        onAdd={(body) => void step(() => apiRequest<PayrollPeriod>(`/hr/payroll/periods/${period.id}/lines`, { method: 'POST', body: { ...body, slipId: slip.id } }), pick('أُضيف البند.', 'The line was added.'))}
                        onRemove={(line, reason) => void step(() => apiRequest<PayrollPeriod>(`/hr/payroll/periods/${period.id}/lines/${line.id}/remove`, { method: 'POST', body: { reason } }), line.kind === 'ADVANCE' ? pick('تأجلت السلفة إلى راتب الشهر التالي.', "The advance waits for next month's salary.") : line.kind === 'COMMISSION' ? pick('استُبعدت العمولة من الراتب.', 'The commission was left out of the salary.') : line.auto && line.kind === 'ALLOWANCE' ? pick('استُبعد البدل من راتب هذا الشهر.', "The allowance was left out of this month's salary.") : line.kind === 'OVERTIME' ? pick('استُبعد الإضافي من الراتب.', 'The overtime was left out of the salary.') : line.auto && line.kind === 'BONUS' ? pick('استُبعدت المكافأة من الراتب.', 'The bonus was left out of the salary.') : line.auto ? pick('أُلغي الخصم التلقائي.', 'The automatic deduction was removed.') : pick('حُذف البند.', 'The line was removed.'))}
                        dayRate={Number(slip.dayRate).toFixed(2)} />
                    </div></td></tr>}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>}

        {period.excluded.length > 0 && <section className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
          <h3 className="font-extrabold text-amber-900">{pick('لم يدخلوا رواتب هذا الشهر', 'Not in this month\'s payroll')}</h3>
          <ul className="space-y-2">
            {period.excluded.map((x) => <ExcludedRow busy={busy} canSetSalary={canSetSalary && period.status === 'CALCULATED'} currency={period.currency} isArabic={isArabic} item={x} key={x.employeeProfileId} monthStart={`${period.year}-${String(period.month).padStart(2, '0')}-01`}
              onSave={(run) => void plain(run, pick('أُرسل الراتب للاعتماد. يعتمده شخص آخر من هذه الصفحة، ثم أعد حساب الشهر.', 'The salary was sent for approval. Someone else approves it on this page; then calculate the month again.'))} />)}
          </ul>
        </section>}
      </section>}
    </div>
  );
}

/** The part of the wide table that a phone shows, so what opens under a payslip is not cut in half. */
const IN_VIEW = 'sticky start-3 w-[calc(100cqw-1.5rem)]';

function PayForm({ isArabic, settings, title, busy, onPay, onCancel }: { isArabic: boolean; settings: PayrollSettings; title: string; busy: boolean; onPay: (body: { method: PayrollMethod; reference?: string }) => void; onCancel: () => void }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [method, setMethod] = useState<PayrollMethod>('CASH');
  const [reference, setReference] = useState('');
  const needsReference = method !== 'CASH' && settings.referenceRequired;
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-2xl bg-violet-50 p-3">
      <p className="w-full text-sm font-bold">{title}</p>
      <label className="space-y-1 text-sm"><span className="block">{pick('طريقة الصرف', 'Method')}</span>
        <select className="form-control" onChange={(e) => setMethod(e.target.value as PayrollMethod)} value={method}>
          {(['CASH', 'BANK_TRANSFER', 'MOBILE_WALLET'] as const).map((m) => <option key={m} value={m}>{isArabic ? PAYROLL_METHOD_LABELS[m].ar : PAYROLL_METHOD_LABELS[m].en}</option>)}
        </select>
      </label>
      <label className="min-w-48 flex-1 space-y-1 text-sm"><span className="block">{pick(needsReference ? 'رقم المرجع (مطلوب)' : 'رقم المرجع (اختياري)', needsReference ? 'Reference number (required)' : 'Reference number (optional)')}</span>
        <input className="form-control" maxLength={80} onChange={(e) => setReference(e.target.value)} value={reference} />
      </label>
      {method === 'CASH' && <p className="w-full text-xs text-slate-600">{settings.cashSource === 'OPEN_DRAWER' ? pick('يُخصم المبلغ من درج الكاشير المفتوح في هذا الفرع.', 'The amount comes out of this branch\'s open cash drawer.') : pick('يُصرف من خارج درج الكاشير.', 'Paid outside the cash drawer.')}</p>}
      <button className="primary-button" disabled={busy || (needsReference && reference.trim().length === 0)} onClick={() => onPay({ method, ...(reference.trim() ? { reference: reference.trim() } : {}) })} type="button"><Banknote className="h-4 w-4" />{pick('تأكيد الصرف', 'Confirm payment')}</button>
      <button aria-label={pick('إلغاء', 'Cancel')} className="secondary-button" onClick={onCancel} type="button"><X className="h-4 w-4" /></button>
    </div>
  );
}

function SlipLines({ isArabic, lines, currency, canEdit, busy, dayRate, onAdd, onRemove }: {
  isArabic: boolean; lines: PayrollLine[]; currency: string; canEdit: boolean; busy: boolean; dayRate: string;
  onAdd: (body: { kind: ManualKind; label: string; amount: string; reason: string }) => void; onRemove: (line: PayrollLine, reason: string) => void;
}) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const { hasPermission } = useAuth();
  const canSeeCommissions = COMMISSION_READERS.some((code) => hasPermission(code));
  const [kind, setKind] = useState<ManualKind>('ALLOWANCE');
  const [labelText, setLabelText] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  const [removeReason, setRemoveReason] = useState('');
  const amountOk = (kind === 'ADJUSTMENT' ? SIGNED_AMOUNT_PATTERN : AMOUNT_PATTERN).test(amount) && Number(amount) !== 0;
  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">{pick(`قيمة اليوم: ${moneyText(dayRate, currency)}`, `Day rate: ${moneyText(dayRate, currency)}`)}</p>
      {lines.length === 0 && <p className="text-sm text-slate-500">{pick('لا بنود.', 'No lines.')}</p>}
      {lines.length > 0 && <ul className="space-y-1">
        {lines.map((line) => (
          <li className={`flex flex-wrap items-center gap-2 rounded-xl bg-white p-2 text-sm ${line.waived ? 'opacity-60' : ''}`} key={line.id}>
            <span className="font-bold">{isArabic ? PAYROLL_LINE_LABELS[line.kind].ar : PAYROLL_LINE_LABELS[line.kind].en}</span>
            {(!line.auto || line.kind === 'ALLOWANCE') && <span>{line.label}</span>}
            {line.auto && line.kind === 'BONUS' && <span>{bonusFor(line).words[isArabic ? 'ar' : 'en']}</span>}
            {line.days !== null && <span className="text-xs text-slate-500">{pick(`${line.days} يوم`, `${line.days} days`)}</span>}
            <span className={line.waived ? 'line-through' : ''} dir="ltr">{moneyText(line.amount, currency)}</span>
            {line.reason && <span className="text-xs text-slate-500">{line.reason}</span>}
            {line.kind === 'COMMISSION' && canSeeCommissions && <a className="text-xs font-bold text-brand-primary hover:underline" href={COMMISSIONS_HASH}>{pick('تفاصيل العمولة', 'What it is made of')}</a>}
            {line.kind === 'ADVANCE' && hasPermission('advance.read') && <a className="text-xs font-bold text-brand-primary hover:underline" href={ADVANCES_HASH}>{pick('فتح السلف', 'Open the advances')}</a>}
            {line.kind === 'OVERTIME' && hasPermission('overtime.approve') && <a className="text-xs font-bold text-brand-primary hover:underline" href={PAY_EXTRAS_HASH}>{pick('أيام الإضافي', 'The days')}</a>}
            {line.auto && line.kind === 'BONUS' && bonusFor(line).sales && hasPermission('target.manage') && <a className="text-xs font-bold text-brand-primary hover:underline" href={TARGETS_HASH}>{pick('أهداف المبيعات', 'Sales targets')}</a>}
            {line.auto && line.kind === 'BONUS' && bonusFor(line).trainer && hasPermission('trainer.target.manage') && <a className="text-xs font-bold text-brand-primary hover:underline" href={TRAINER_TARGETS_HASH}>{pick('أهداف المدربين', "Trainers' targets")}</a>}
            {line.auto && line.kind === 'ALLOWANCE' && (hasPermission('allowance.record') || hasPermission('allowance.approve')) && <a className="text-xs font-bold text-brand-primary hover:underline" href={ALLOWANCES_HASH}>{pick('فتح البدلات', 'Open the allowances')}</a>}
            {line.waived && <span className="text-xs text-slate-500">{line.kind === 'ADVANCE' ? pick('تأجلت للشهر التالي: ', 'Left for next month: ') : pick('أُلغي: ', 'Removed: ')}{line.waiveReason}</span>}
            {canEdit && !line.waived && removing !== line.id && <button className="ms-auto text-xs font-bold text-rose-700 hover:underline" onClick={() => { setRemoving(line.id); setRemoveReason(''); }} type="button"><CircleSlash className="inline h-3 w-3" /> {line.kind === 'ADVANCE' ? pick('تأجيل للشهر التالي', 'Leave for next month') : line.kind === 'COMMISSION' ? pick('استبعاد العمولة', 'Leave the commission out') : line.auto && line.kind === 'ALLOWANCE' ? pick('استبعاد البدل هذا الشهر', 'Leave it out this month') : line.kind === 'OVERTIME' ? pick('استبعاد الإضافي', 'Leave the overtime out') : line.auto && line.kind === 'BONUS' ? pick('استبعاد المكافأة', 'Leave the bonus out') : line.auto ? pick('إلغاء الخصم', 'Remove the deduction') : pick('حذف', 'Delete')}</button>}
            {removing === line.id && <span className="ms-auto flex items-center gap-1">
              <input aria-label={pick('السبب', 'Reason')} className="form-control w-56" maxLength={300} onChange={(e) => setRemoveReason(e.target.value)} placeholder={pick('السبب', 'Reason')} value={removeReason} />
              <button className="secondary-button" disabled={busy || removeReason.trim().length < 3} onClick={() => onRemove(line, removeReason.trim())} type="button"><Check className="h-4 w-4" /></button>
              <button aria-label={pick('إلغاء', 'Cancel')} className="secondary-button" onClick={() => setRemoving(null)} type="button"><X className="h-4 w-4" /></button>
            </span>}
          </li>
        ))}
      </ul>}
      {canEdit && <div className="flex flex-wrap items-end gap-2 rounded-xl border border-dashed border-slate-300 p-2">
        <label className="space-y-1 text-xs"><span className="block">{pick('النوع', 'Kind')}</span>
          <select className="form-control" onChange={(e) => setKind(e.target.value as ManualKind)} value={kind}>
            {(['ALLOWANCE', 'BONUS', 'DEDUCTION', 'ADJUSTMENT'] as const).map((k) => <option key={k} value={k}>{isArabic ? PAYROLL_LINE_LABELS[k].ar : PAYROLL_LINE_LABELS[k].en}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-xs"><span className="block">{pick('الوصف', 'Label')}</span><input className="form-control w-40" maxLength={80} onChange={(e) => setLabelText(e.target.value)} value={labelText} /></label>
        <label className="space-y-1 text-xs"><span className="block">{pick(kind === 'ADJUSTMENT' ? 'المبلغ (سالب للاسترداد)' : 'المبلغ', kind === 'ADJUSTMENT' ? 'Amount (negative takes back)' : 'Amount')}</span><input className="form-control w-32" dir="ltr" inputMode="decimal" onChange={(e) => setAmount(e.target.value)} value={amount} /></label>
        <label className="min-w-40 flex-1 space-y-1 text-xs"><span className="block">{pick('السبب', 'Reason')}</span><input className="form-control" maxLength={300} onChange={(e) => setReason(e.target.value)} value={reason} /></label>
        <button className="primary-button" disabled={busy || labelText.trim().length < 2 || !amountOk || reason.trim().length < 3} onClick={() => { onAdd({ kind, label: labelText.trim(), amount, reason: reason.trim() }); setLabelText(''); setAmount(''); setReason(''); }} type="button"><Plus className="h-4 w-4" />{pick('إضافة بند', 'Add line')}</button>
      </div>}
    </div>
  );
}

// Someone the branch would pay but cannot. With the contract permissions, a monthly salary is added here as a new
// contract (or a new version of the open one) and sent for approval; the contract rules still decide who approves.
function ExcludedRow({ isArabic, item, currency, monthStart, canSetSalary, busy, onSave }: {
  isArabic: boolean; item: PayrollExcluded; currency: string; monthStart: string; canSetSalary: boolean; busy: boolean; onSave: (run: () => Promise<unknown>) => void;
}) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState('');
  const startsOn = item.employmentStartsOn > monthStart ? item.employmentStartsOn : monthStart;
  const reason = PAYROLL_EXCLUDED_LABELS[item.reason];

  function save() {
    const version = { startsOn, employmentType: 'FULL_TIME', compensationType: 'SALARY', compensationAmount: amount, compensationCurrency: currency, compensationFrequency: 'MONTHLY' };
    onSave(async () => {
      type Saved = { id: string; versions: { id: string; status: string }[] };
      const contract = item.contractId
        ? await apiRequest<{ id: string; status: string; version: number }>(`/hr/contracts/${item.contractId}/versions`, { method: 'POST', body: version }).then((v) => ({ contractId: item.contractId as string, versionId: v.id }))
        : await apiRequest<Saved>('/hr/contracts', {
          method: 'POST',
          body: { contractNumber: `EMP-${item.employeeNo}-${startsOn.replace(/-/g, '')}`, contractType: 'EMPLOYMENT', employeeProfileId: item.employeeProfileId, employmentPeriodId: item.employmentPeriodId, initialVersion: version },
        }).then((c) => {
          const first = c.versions[0];
          if (!first) throw new Error(isArabic ? 'لم يُنشأ إصدار للعقد.' : 'The contract has no version.');
          return { contractId: c.id, versionId: first.id };
        });
      await apiRequest(`/hr/contracts/${contract.contractId}/versions/${contract.versionId}/submit`, { method: 'POST' });
      setEditing(false); setAmount('');
    });
  }

  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      <span className="font-semibold">{item.fullName}</span>
      <span className="text-amber-900">{isArabic ? reason.ar : reason.en}</span>
      {canSetSalary && !editing && <button className="ms-auto text-xs font-bold text-violet-700 hover:underline" onClick={() => setEditing(true)} type="button">{pick('إضافة راتب شهري للاعتماد', 'Add a monthly salary for approval')}</button>}
      {editing && <span className="ms-auto flex flex-wrap items-center gap-1">
        <input aria-label={pick('الراتب الشهري', 'Monthly salary')} className="form-control w-32" dir="ltr" inputMode="decimal" onChange={(e) => setAmount(e.target.value)} placeholder={currency} value={amount} />
        <span className="text-xs text-slate-500">{pick(`يبدأ ${startsOn}`, `from ${startsOn}`)}</span>
        <button className="primary-button" disabled={busy || !AMOUNT_PATTERN.test(amount) || Number(amount) <= 0} onClick={save} type="button"><Check className="h-4 w-4" />{pick('إرسال للاعتماد', 'Send for approval')}</button>
        <button aria-label={pick('إلغاء', 'Cancel')} className="secondary-button" onClick={() => setEditing(false)} type="button"><X className="h-4 w-4" /></button>
      </span>}
    </li>
  );
}

function SalaryApprovals({ isArabic, contracts, names, userId, busy, onApprove }: { isArabic: boolean; contracts: Contract[]; names: Map<string, string>; userId: string | null; busy: boolean; onApprove: (c: Contract, v: ContractVersion) => void }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  return (
    <section className="space-y-2 rounded-2xl border border-sky-200 bg-sky-50/60 p-4">
      <h2 className="font-extrabold text-sky-900">{pick('رواتب في العقود تنتظر الاعتماد', 'Contract salaries waiting for approval')}</h2>
      <p className="text-xs text-slate-600">{pick('لا يعتمد أحد راتبا أرسله هو أو عقده هو.', 'Nobody approves a salary they sent or their own contract.')}</p>
      <ul className="space-y-1">
        {contracts.flatMap((c) => c.versions.filter((v) => v.status === 'UNDER_REVIEW' && v.compensationAmount !== null).map((v) => (
          <li className="flex flex-wrap items-center gap-2 text-sm" key={v.id}>
            <span className="font-semibold">{names.get(c.employeeProfileId) ?? pick('موظف', 'Employee')}</span>
            <span dir="ltr">{moneyText(v.compensationAmount ?? '0', v.compensationCurrency ?? '')}</span>
            <span className="text-xs text-slate-500">{(v.compensationFrequency ?? '').toUpperCase() === 'MONTHLY' ? pick('شهريا', 'monthly') : v.compensationFrequency}{pick(` من ${v.startsOn.slice(0, 10)}`, ` from ${v.startsOn.slice(0, 10)}`)}</span>
            {v.submittedById === userId
              ? <span className="ms-auto text-xs text-slate-500">{pick('أرسلته أنت: يعتمده غيرك', 'You sent it: someone else approves')}</span>
              : <button className="secondary-button ms-auto" disabled={busy} onClick={() => onApprove(c, v)} type="button"><ShieldCheck className="h-4 w-4" />{pick('اعتماد الراتب', 'Approve the salary')}</button>}
          </li>
        )))}
      </ul>
    </section>
  );
}
