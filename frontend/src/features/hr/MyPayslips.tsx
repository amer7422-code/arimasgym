import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { isoDay, query } from './hrShared';
import { PAYROLL_LINE_LABELS, PAYROLL_METHOD_LABELS, monthName, moneyText, type MyPayroll } from './payrollShared';

// HR-PAYROLL-05: the staff member's own payslips of approved months, in "حضوري". Shown only while the owner lets
// staff see their payslips (payroll settings); nothing shows when there is none.
export function MyPayslips({ isArabic }: { isArabic: boolean }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [data, setData] = useState<MyPayroll | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<MyPayroll>(`/hr/payroll/me${query({ year: isoDay(new Date()).slice(0, 4) })}`)
      .then((loaded) => { if (active) setData(loaded); })
      .catch(() => { if (active) setData(null); });
    return () => { active = false; };
  }, []);

  if (!data || !data.visible || data.slips.length === 0) return null;
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="font-extrabold">{pick('قسائمي', 'My payslips')}</h2>
      <ul className="space-y-2">
        {data.slips.map((slip) => {
          const expanded = open === slip.id;
          return (
            <li className="rounded-xl border border-slate-100 p-3" key={slip.id}>
              <button aria-expanded={expanded} className="flex w-full items-center justify-between gap-2 text-start" onClick={() => setOpen(expanded ? null : slip.id)} type="button">
                <span className="font-semibold">{monthName(slip.month, isArabic)} {slip.year}</span>
                <span className="flex items-center gap-2"><span className="font-black" dir="ltr">{moneyText(slip.net, slip.currency)}</span>{expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</span>
              </button>
              <p className="mt-1 text-xs text-slate-500">
                {slip.paid && slip.paymentMethod
                  ? pick(`صُرف ${isArabic ? PAYROLL_METHOD_LABELS[slip.paymentMethod].ar : ''}`, `Paid by ${PAYROLL_METHOD_LABELS[slip.paymentMethod].en.toLowerCase()}`)
                  : pick('معتمد، لم يُصرف بعد', 'Approved, not paid yet')}
              </p>
              {expanded && <dl className="mt-2 grid grid-cols-2 gap-1 text-sm">
                <dt className="text-slate-500">{pick('الراتب الشهري', 'Monthly salary')}</dt><dd dir="ltr">{moneyText(slip.monthlySalary, slip.currency)}</dd>
                <dt className="text-slate-500">{pick('الأساسي', 'Base')}</dt><dd dir="ltr">{moneyText(slip.basePay, slip.currency)}</dd>
                {slip.lines.filter((l) => !l.waived).map((l) => (
                  <div className="contents" key={l.id}>
                    <dt className="text-slate-500">{isArabic ? PAYROLL_LINE_LABELS[l.kind].ar : PAYROLL_LINE_LABELS[l.kind].en}{(!l.auto || l.kind === 'ALLOWANCE') && ` · ${l.label}`}{l.days !== null && pick(` (${l.days} يوم)`, ` (${l.days} days)`)}</dt>
                    <dd dir="ltr">{['DEDUCTION', 'ABSENCE', 'UNPAID_LEAVE', 'ADVANCE'].includes(l.kind) ? '−' : ''}{moneyText(l.amount, slip.currency)}</dd>
                  </div>
                ))}
                <dt className="font-bold">{pick('الصافي', 'Net')}</dt><dd className="font-bold" dir="ltr">{moneyText(slip.net, slip.currency)}</dd>
              </dl>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
