import { useEffect, useRef, useState } from 'react';
import { BarChart3 } from '../../shared/ui/solidGlyphs';
import { LevelBar } from '../../shared/ui/Shapes';
import { EmptyState, InlineAlert, LoadingState } from '../../shared/ui/Primitives';
import { ApiError, apiRequest } from '../../api/client';
import { formatCurrency } from '../../shared/formatters';
import { useAuth } from '../../auth/AuthProvider';

// SUB-REASONS-02: why money and subscriptions changed in the period, and the fees charged for it.
export type ReasonKind = 'DISCOUNT' | 'REFUND' | 'CANCEL' | 'FREEZE' | 'TRANSFER' | 'CHANGE' | 'POS_CANCEL' | 'SELLER_CHANGE' | 'RESCHEDULE';
export type FeeKind = 'TRANSFER' | 'CHANGE' | 'CANCEL';
export type ReasonRow = { kind: ReasonKind; reason: string | null; count: number; currency: string | null; amount: string | null };
export type FeeRow = { kind: FeeKind; currency: string; count: number; amount: string };
export type ReasonsReport = {
  from: string; to: string;
  branches: { branch: { id: string; code: string; name: string; currency: string }; reasons: ReasonRow[]; fees: FeeRow[] }[];
  total: { reasons: ReasonRow[]; fees: FeeRow[] };
};

export const REASON_ORDER: ReasonKind[] = ['DISCOUNT', 'REFUND', 'CANCEL', 'FREEZE', 'TRANSFER', 'CHANGE', 'POS_CANCEL', 'SELLER_CHANGE', 'RESCHEDULE'];

const KIND_LABEL: Record<ReasonKind, [string, string]> = {
  DISCOUNT: ['الخصومات عند البيع', 'Discounts at sale'],
  REFUND: ['المرتجعات', 'Refunds'],
  CANCEL: ['إلغاء الاشتراكات، والمبلغ المعاد للعضو', 'Cancelled subscriptions, with the credit given back'],
  FREEZE: ['التجميد', 'Freezes'],
  TRANSFER: ['التحويل بين الأعضاء', 'Transfers between members'],
  CHANGE: ['تغيير الباقة', 'Package changes'],
  POS_CANCEL: ['إلغاء مبيعات المتجر', 'Cancelled shop sales'],
  SELLER_CHANGE: ['تغيير البائع', 'Seller changes'],
  RESCHEDULE: ['إعادة جدولة الأقساط', 'Instalment reschedules'],
};
const FEE_LABEL: Record<FeeKind, [string, string]> = {
  TRANSFER: ['رسوم التحويل', 'Transfer fees'],
  CHANGE: ['رسوم تغيير الباقة', 'Package change fees'],
  CANCEL: ['رسوم الإلغاء', 'Cancellation fees'],
};

/** The rows of the report grouped by kind, in the report's order, leaving out kinds with nothing in the period. */
export function groupReasons(rows: ReasonRow[]): Array<{ kind: ReasonKind; rows: ReasonRow[] }> {
  return REASON_ORDER.map((kind) => ({ kind, rows: rows.filter((row) => row.kind === kind) })).filter((group) => group.rows.length > 0);
}

/** An answer that does not look like the report counts as an empty one, so the reports page still stands. */
export function asReasonsReport(value: unknown): ReasonsReport['total'] {
  const total = (value as { total?: { reasons?: unknown; fees?: unknown } } | null)?.total;
  return {
    reasons: Array.isArray(total?.reasons) ? (total.reasons as ReasonRow[]) : [],
    fees: Array.isArray(total?.fees) ? (total.fees as FeeRow[]) : [],
  };
}

// REP-BR-01: everyBranch adds up every branch the staff member may see this report for.
type Props = { isArabic: boolean; from: string; to: string; everyBranch?: boolean };

const failedText = (isArabic: boolean) => (isArabic ? 'تعذر تحميل تقرير الأسباب والرسوم.' : 'Could not load the reasons and fees report.');

export default function ReasonsReportPanel({ isArabic, from, to, everyBranch = false }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const version = useRef(0);
  const [data, setData] = useState<ReasonsReport['total'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const label = (pair: [string, string]) => (isArabic ? pair[0] : pair[1]);
  const t = {
    title: isArabic ? 'الأسباب والرسوم' : 'Reasons and fees',
    note: isArabic
      ? 'لماذا تغيّرت المبالغ والاشتراكات في الفترة المحددة، والرسوم المسجلة. خصومات المبيعات القديمة محسوبة من سعر الباقة.'
      : 'Why amounts and subscriptions changed in the period, and the fees posted. Discounts on older sales are worked out from the package price.',
    fees: isArabic ? 'الرسوم' : 'Fees',
    reason: isArabic ? 'السبب' : 'Reason',
    count: isArabic ? 'العدد' : 'Count',
    amount: isArabic ? 'المبلغ' : 'Amount',
    noReason: isArabic ? 'بدون سبب' : 'No reason',
    empty: isArabic ? 'لا توجد أسباب ولا رسوم في الفترة المحددة.' : 'No reasons or fees in the selected period.',
    loading: isArabic ? 'جارٍ تحميل الأسباب والرسوم…' : 'Loading reasons and fees…',
    retry: isArabic ? 'إعادة المحاولة' : 'Retry',
  };

  useEffect(() => {
    if (!branchId) return;
    const mine = ++version.current;
    setLoading(true);
    setError(null);
    apiRequest<unknown>(`/reports/reasons?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${everyBranch ? '' : `&branchId=${encodeURIComponent(branchId)}`}`)
      .then((answer) => { if (mine === version.current) setData(asReasonsReport(answer)); })
      .catch((e: unknown) => { if (mine === version.current) setError(e instanceof ApiError || e instanceof Error ? e.message : failedText(isArabic)); })
      .finally(() => { if (mine === version.current) setLoading(false); });
  }, [branchId, everyBranch, from, to, round, isArabic]);

  const groups = data ? groupReasons(data.reasons) : [];
  const fees = data?.fees ?? [];

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-reasons-report>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-extrabold">{t.title}</h2>
        <span className="text-xs text-slate-500" dir="ltr">{from} → {to}</span>
      </div>
      <p className="text-xs text-slate-500">{t.note}</p>
      {error && <InlineAlert message={error} action={<button className="font-bold underline" onClick={() => setRound((n) => n + 1)} type="button">{t.retry}</button>} />}
      {loading && !data && <LoadingState label={t.loading} rows={2} />}
      {data && !error && groups.length === 0 && fees.length === 0 && <EmptyState icon={<BarChart3 className="h-6 w-6" />}>{t.empty}</EmptyState>}
      {data && fees.length > 0 && (
        <article className="rounded-xl border border-slate-100 p-4" data-reasons-fees>
          <h3 className="mb-2 text-sm font-bold">{t.fees}</h3>
          <ul className="grid gap-2 text-sm sm:grid-cols-3">
            {fees.map((fee) => (
              <li className="rounded-lg bg-slate-50 p-3" key={`${fee.kind}-${fee.currency}`}>
                <span className="block text-xs text-slate-500">{label(FEE_LABEL[fee.kind])} ({fee.count})</span>
                <strong className="mt-1 block tabular-nums" dir="ltr">{formatCurrency(fee.amount, fee.currency)}</strong>
              </li>
            ))}
          </ul>
        </article>
      )}
      {data && groups.map((group) => {
        const withMoney = group.rows.some((row) => row.amount !== null);
        const most = Math.max(1, ...group.rows.map((row) => row.count));
        return (
          <article className="rounded-xl border border-slate-100 p-4" data-reasons-kind={group.kind} key={group.kind}>
            <h3 className="mb-2 text-sm font-bold">{label(KIND_LABEL[group.kind])}</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[360px] text-start text-sm">
                <thead className="text-xs text-slate-500"><tr><th className="p-2">{t.reason}</th><th className="p-2">{t.count}</th>{withMoney && <th className="p-2">{t.amount}</th>}</tr></thead>
                <tbody>
                  {group.rows.map((row, index) => (
                    <tr className="border-t border-slate-100" key={`${row.reason ?? ''}-${row.currency ?? ''}-${index}`}>
                      <td className="p-2" dir="auto">{row.reason ?? <span className="text-slate-400">{t.noReason}</span>}</td>
                      <td className="p-2"><span className="tabular-nums" dir="ltr">{row.count}</span>{group.rows.length > 1 && <LevelBar kind="compare" max={most} value={row.count} />}</td>
                      {withMoney && <td className="p-2 tabular-nums" dir="ltr">{row.amount !== null ? formatCurrency(row.amount, row.currency ?? '') : '—'}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        );
      })}
    </section>
  );
}
