import { ModeReasonField } from '../../shared/financialReasons';
import { useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { AlertCircle, CheckCircle2 } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { formatCurrency, formatDate, formatNumber } from '../../shared/formatters';
import { ProgressRing, ringShare } from '../../shared/ui/Shapes';
import { StatusBadge, type BadgeTone } from '../../shared/ui/StatusBadge';
import { fromCents, toCents, type InstalmentRow } from './instalmentPlan';

// SUB-INST-01: the instalments of a subscription sold on instalments, on the member's profile: each one's due date,
// amount, what is paid and its state. Staff with "إعادة جدولة الأقساط" change the dates and amounts of the unpaid
// ones; paid instalments stay as they are.

type State = 'PAID' | 'PARTIAL' | 'DUE' | 'OVERDUE' | 'UPCOMING';
type Schedule = {
  subscriptionId: string;
  currency: string;
  total: string;
  paid: string;
  remaining: string;
  dueNow: string;
  closed: boolean;
  earlyPay: boolean;
  canReschedule: boolean;
  today: string;
  rows: { seq: number; dueDate: string; amount: string; paid: string; remaining: string; state: State }[];
};

const STATE_TONE: Record<State, BadgeTone> = { PAID: 'success', PARTIAL: 'info', DUE: 'warning', OVERDUE: 'danger', UPCOMING: 'neutral' };

export default function InstalmentSchedule({ subscriptionId, isArabic, locale }: { subscriptionId: string; isArabic: boolean; locale: string }) {
  const t = text(isArabic);
  const [open, setOpen] = useState(false);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<InstalmentRow[] | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setSchedule(await apiRequest<Schedule>(`/subscriptions/${subscriptionId}/instalments`));
    } catch (reasonError) {
      setError(reasonError instanceof ApiError ? reasonError.message : t.loadFailed);
    } finally {
      setLoading(false);
    }
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    setSaved(false);
    if (next) void load();
  }

  const paidShare = schedule ? ringShare(Number(schedule.paid), Number(schedule.total)) : 0;
  const unpaid = schedule?.rows.filter((row) => row.state !== 'PAID') ?? [];
  const owedCents = unpaid.reduce((sum, row) => sum + (toCents(row.amount) ?? 0), 0);
  const editCents = editing?.reduce((sum, row) => sum + (toCents(row.amount) ?? 0), 0) ?? 0;
  const editValid = editing !== null && editing.length > 0 && editCents === owedCents
    && editing.every((row, i) => row.dueDate && (toCents(row.amount) ?? 0) > 0 && (i === 0 ? row.dueDate >= (schedule?.today ?? '') : row.dueDate > editing[i - 1]!.dueDate));

  async function saveReschedule() {
    if (!editing || !editValid) return;
    setSaving(true);
    setError(null);
    try {
      const body = { rows: editing.map((row) => ({ dueDate: row.dueDate, amount: fromCents(toCents(row.amount) ?? 0) })), ...(reason.trim() ? { reason: reason.trim() } : {}) };
      setSchedule(await apiRequest<Schedule>(`/subscriptions/${subscriptionId}/instalments`, { method: 'PUT', body, headers: { 'Idempotency-Key': crypto.randomUUID() } }));
      setEditing(null);
      setReason('');
      setSaved(true);
    } catch (reasonError) {
      setError(reasonError instanceof ApiError ? reasonError.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-2" data-testid={`instalments-${subscriptionId}`}>
      <button aria-expanded={open} className="text-xs font-bold text-slate-700 underline" onClick={toggle} type="button">{open ? t.hide : t.show}</button>
      {open && (
        <div className="mt-2 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
          {loading && <p className="flex items-center gap-2 text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{t.loading}</p>}
          {error && <p className="flex items-center gap-2 text-rose-700" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>}
          {schedule && (
            <>
              <div className="flex items-center gap-3">
                <ProgressRing
                  centre={`${formatNumber(paidShare, locale)}%`}
                  label={`${t.paid}: ${formatCurrency(schedule.paid, schedule.currency, locale)} / ${formatCurrency(schedule.total, schedule.currency, locale)}`}
                  max={Number(schedule.total)}
                  tone={Number(schedule.dueNow) > 0 ? 'warning' : 'success'}
                  value={Number(schedule.paid)}
                />
                <p className="text-xs text-slate-600">
                  {t.paid}: {formatCurrency(schedule.paid, schedule.currency, locale)} · {t.remaining}: {formatCurrency(schedule.remaining, schedule.currency, locale)}
                  {Number(schedule.dueNow) > 0 && <> · <span className="font-bold text-rose-700">{t.dueNow}: {formatCurrency(schedule.dueNow, schedule.currency, locale)}</span></>}
                </p>
              </div>
              {schedule.closed && <p className="text-xs text-slate-500">{t.closed}</p>}
              <table className="w-full text-sm">
                <thead><tr className="text-xs text-slate-500"><th className="py-1 text-start">#</th><th className="py-1 text-start">{t.dueDate}</th><th className="py-1 text-start">{t.amount}</th><th className="py-1 text-start">{t.paid}</th><th className="py-1 text-start">{t.state}</th></tr></thead>
                <tbody>
                  {schedule.rows.map((row) => (
                    <tr key={row.seq}>
                      <td className="py-1 tabular-nums">{formatNumber(row.seq, locale)}</td>
                      <td className="py-1">{formatDate(row.dueDate, locale)}</td>
                      <td className="py-1 tabular-nums">{formatCurrency(row.amount, schedule.currency, locale)}</td>
                      <td className="py-1 tabular-nums">{formatCurrency(row.paid, schedule.currency, locale)}</td>
                      <td className="py-1"><StatusBadge status={row.state} tone={STATE_TONE[row.state]}>{t.states[row.state]}</StatusBadge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!schedule.earlyPay && <p className="text-xs text-slate-500">{t.noEarly}</p>}
              {saved && <p className="flex items-center gap-2 text-xs text-emerald-700" role="status"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />{t.saved}</p>}
              {schedule.canReschedule && !editing && (
                <button className="rounded-xl border border-slate-300 bg-white px-3 py-1 text-xs font-bold" onClick={() => { setSaved(false); setEditing(unpaid.map((row) => ({ dueDate: row.dueDate < schedule.today ? schedule.today : row.dueDate, amount: row.amount }))); }} type="button">{t.reschedule}</button>
              )}
              {editing && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3" data-testid="instalments-reschedule">
                  <p className="text-xs text-slate-600">{t.rescheduleHint(formatCurrency(fromCents(owedCents), schedule.currency, locale))}</p>
                  {editing.map((row, index) => (
                    <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-2" key={index}>
                      <input aria-label={`${t.dueDate} ${index + 1}`} className="form-control" min={schedule.today} onChange={(event) => setEditing((rows) => rows!.map((r, i) => (i === index ? { ...r, dueDate: event.target.value } : r)))} type="date" value={row.dueDate} />
                      <input aria-label={`${t.amount} ${index + 1}`} className="form-control" dir="ltr" inputMode="decimal" onChange={(event) => setEditing((rows) => rows!.map((r, i) => (i === index ? { ...r, amount: event.target.value.trim() } : r)))} value={row.amount} />
                      <button aria-label={t.removeRow} className="text-xs font-bold text-rose-700" disabled={editing.length === 1} onClick={() => setEditing((rows) => rows!.filter((_, i) => i !== index))} type="button">×</button>
                    </div>
                  ))}
                  <button className="text-xs font-bold text-slate-700 underline" disabled={editing.length >= 24} onClick={() => setEditing((rows) => [...rows!, { dueDate: '', amount: '' }])} type="button">{t.addRow}</button>
                  <ModeReasonField fallback="OPTIONAL" isArabic={isArabic} label={t.reason} list="rescheduleReasons" mode="rescheduleReasonMode" name="rescheduleReason" onChange={setReason} value={reason} />
                  <p className="text-xs text-slate-600">{t.total}: {formatCurrency(fromCents(editCents), schedule.currency, locale)} / {formatCurrency(fromCents(owedCents), schedule.currency, locale)}</p>
                  {!editValid && <p className="text-xs font-bold text-rose-700" role="alert">{t.invalid}</p>}
                  <div className="flex gap-2">
                    <button className="primary-button" disabled={saving || !editValid} onClick={() => void saveReschedule()} type="button">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}{t.save}</button>
                    <button className="rounded-xl border border-slate-300 px-3 py-1 text-xs font-bold" disabled={saving} onClick={() => setEditing(null)} type="button">{t.cancel}</button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function text(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    show: p('عرض الأقساط', 'Show instalments'),
    hide: p('إخفاء الأقساط', 'Hide instalments'),
    loading: p('جارٍ تحميل الأقساط...', 'Loading instalments...'),
    loadFailed: p('تعذر تحميل الأقساط.', 'Could not load the instalments.'),
    saveFailed: p('تعذر حفظ إعادة الجدولة.', 'Could not save the new schedule.'),
    saved: p('حُفظت الأقساط الجديدة.', 'The new instalments are saved.'),
    paid: p('المدفوع', 'Paid'),
    remaining: p('المتبقي', 'Left'),
    dueNow: p('مستحق الآن', 'Due now'),
    closed: p('الاشتراك ملغى، ولا شيء مستحق عليه.', 'The subscription is cancelled; nothing is due on it.'),
    dueDate: p('تاريخ الاستحقاق', 'Due date'),
    amount: p('المبلغ', 'Amount'),
    state: p('الحالة', 'State'),
    states: {
      PAID: p('مدفوع', 'Paid'),
      PARTIAL: p('مدفوع جزئياً', 'Part paid'),
      DUE: p('مستحق اليوم', 'Due today'),
      OVERDUE: p('متأخر', 'Overdue'),
      UPCOMING: p('قادم', 'Upcoming'),
    } as Record<State, string>,
    noEarly: p('الدفع المبكر متوقف في إعدادات الاشتراكات: الدفعة لا تسدد إلا ما استحق حتى اليوم.', 'Early payment is off in the subscription settings: a payment settles only what is due by today.'),
    reschedule: p('إعادة جدولة الأقساط غير المدفوعة', 'Reschedule the unpaid instalments'),
    rescheduleHint: (owed: string) => (ar ? `الأقساط الجديدة تحل محل غير المدفوعة، ومجموعها ${owed}. المدفوع يبقى كما هو.` : `The new instalments replace the unpaid ones and add up to ${owed}. Paid ones stay as they are.`),
    addRow: p('إضافة قسط', 'Add an instalment'),
    removeRow: p('حذف القسط', 'Remove the instalment'),
    reason: p('السبب', 'Reason'),
    total: p('المجموع', 'Total'),
    invalid: p('المجموع يجب أن يساوي المتبقي، والتواريخ من اليوم فصاعداً وكل قسط بعد الذي قبله.', 'The total must equal what is left, with dates from today on, each after the one before.'),
    save: p('حفظ الأقساط الجديدة', 'Save the new instalments'),
    cancel: p('إلغاء', 'Cancel'),
  };
}
