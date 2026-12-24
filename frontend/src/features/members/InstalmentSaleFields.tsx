import { useEffect, useState } from 'react';
import { formatCurrency, formatNumber } from '../../shared/formatters';
import { evenRows, fromCents, rowsProblem, toCents, type InstalmentOffer, type InstalmentRow, type RowsProblem } from './instalmentPlan';

// SUB-INST-01: "on instalments" in the sell form, while the subscription settings turn instalments on and the staff
// member may sell on instalments. The first part is paid today and at least the minimum first payment; staff can
// change the dates and amounts before selling. The server checks the same rules again.

type Props = {
  isArabic: boolean;
  locale: string;
  offer: InstalmentOffer;
  price: string | null;
  currency: string | null;
  disabled: boolean;
  onChange: (rows: InstalmentRow[] | null, valid: boolean) => void;
};

export default function InstalmentSaleFields({ isArabic, locale, offer, price, currency, disabled, onChange }: Props) {
  const t = text(isArabic);
  const priceCents = price ? toCents(price) : null;
  const [on, setOn] = useState(false);
  const [count, setCount] = useState(Math.min(offer.maxCount, 3));
  const [rows, setRows] = useState<InstalmentRow[]>([]);

  function plan(nextCount: number) {
    if (priceCents === null) return [];
    const min = offer.minFirst ? toCents(offer.minFirst) : null;
    const even = evenRows(priceCents, nextCount, offer.today, offer.intervalDays);
    const first = toCents(even[0]!.amount) ?? 0;
    // A first part below the minimum is raised to it, and the rest split over the other parts.
    return min !== null && first < min ? evenRows(priceCents, nextCount, offer.today, offer.intervalDays, Math.min(min, priceCents)) : even;
  }

  useEffect(() => {
    // The parts are worked out again when the price, the count or the offer changes.
    setRows(on ? plan(count) : []);
  }, [on, count, priceCents, offer.today, offer.intervalDays, offer.minFirst]);

  const problem: RowsProblem = on && priceCents !== null ? rowsProblem(rows, priceCents, offer) : null;
  useEffect(() => {
    onChange(on ? rows : null, !on || (priceCents !== null && problem === null));
  }, [on, rows, priceCents, problem, onChange]);

  const edit = (index: number, change: Partial<InstalmentRow>) => setRows((current) => current.map((row, i) => (i === index ? { ...row, ...change } : row)));
  const sum = rows.reduce((total, row) => total + (toCents(row.amount) ?? 0), 0);

  return (
    <fieldset className="space-y-2 rounded-xl border border-slate-200 bg-white p-3" data-testid="sale-instalments">
      <label className="flex items-center gap-2 text-sm font-bold">
        <input checked={on} disabled={disabled || priceCents === null} onChange={(event) => setOn(event.target.checked)} role="switch" type="checkbox" />
        {t.onInstalments}
      </label>
      {on && priceCents !== null && (
        <>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">{t.count}</span>
            <select className="form-control" disabled={disabled} name="instalmentCount" onChange={(event) => setCount(Number(event.target.value))} value={count}>
              {Array.from({ length: offer.maxCount - 1 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{formatNumber(n, locale)}</option>)}
            </select>
          </label>
          {offer.minFirst && Number(offer.minFirst) > 0 && currency && <p className="text-xs text-slate-600">{t.minFirst}: {formatCurrency(offer.minFirst, currency, locale)}</p>}
          <table className="w-full text-sm">
            <thead><tr className="text-start text-xs text-slate-500"><th className="py-1 text-start">#</th><th className="py-1 text-start">{t.dueDate}</th><th className="py-1 text-start">{t.amount}</th></tr></thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index}>
                  <td className="py-1 pe-2 tabular-nums">{formatNumber(index + 1, locale)}</td>
                  <td className="py-1 pe-2">
                    {index === 0
                      ? <span className="text-xs text-slate-600">{t.today}</span>
                      : <input aria-label={`${t.dueDate} ${index + 1}`} className="form-control" disabled={disabled} onChange={(event) => edit(index, { dueDate: event.target.value })} type="date" value={row.dueDate} />}
                  </td>
                  <td className="py-1">
                    <input aria-label={`${t.amount} ${index + 1}`} className="form-control" dir="ltr" disabled={disabled} inputMode="decimal" onChange={(event) => edit(index, { amount: event.target.value.trim() })} value={row.amount} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {currency && <p className="text-xs text-slate-600">{t.total}: {formatCurrency(fromCents(sum), currency, locale)} / {formatCurrency(fromCents(priceCents), currency, locale)}</p>}
          {problem && <p className="text-xs font-bold text-rose-700" role="alert">{t.problems[problem]}</p>}
          <button className="text-xs font-bold text-slate-700 underline" disabled={disabled} onClick={() => setRows(plan(count))} type="button">{t.reset}</button>
          <p className="text-xs leading-6 text-slate-500">{t.hint}</p>
        </>
      )}
    </fieldset>
  );
}

function text(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    onInstalments: p('بالتقسيط', 'On instalments'),
    count: p('عدد الأقساط مع الدفعة الأولى', 'Instalments, first payment included'),
    minFirst: p('الحد الأدنى للدفعة الأولى', 'Minimum first payment'),
    dueDate: p('تاريخ الاستحقاق', 'Due date'),
    amount: p('المبلغ', 'Amount'),
    today: p('اليوم (الدفعة الأولى)', 'Today (first payment)'),
    total: p('المجموع', 'Total'),
    reset: p('إعادة التوزيع بالتساوي', 'Split equally again'),
    hint: p('تُدفع الدفعة الأولى الآن من قسم الدفعات بعد البيع. الفاتورة بالسعر كاملاً، والأقساط تظهر في ملف العضو.', 'Take the first payment now in Payments after the sale. The invoice carries the full price, and the instalments show on the member\'s profile.'),
    problems: {
      count: p('عدد الأقساط خارج الحد المسموح في الإعدادات.', 'The number of instalments is outside the settings\' limit.'),
      amount: p('كل قسط يجب أن يكون مبلغاً أكبر من صفر.', 'Each instalment must be an amount above zero.'),
      sum: p('مجموع الأقساط يجب أن يساوي سعر الاشتراك.', 'The instalments must add up to the subscription price.'),
      first: p('الدفعة الأولى أقل من الحد الأدنى.', 'The first payment is below the minimum.'),
      firstDay: p('الدفعة الأولى تستحق اليوم.', 'The first payment falls due today.'),
      order: p('كل قسط يجب أن يستحق بعد القسط الذي قبله.', 'Each instalment must fall due after the one before it.'),
    } as Record<Exclude<RowsProblem, null>, string>,
  };
}
