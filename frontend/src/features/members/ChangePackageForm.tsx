import { ModeReasonField } from '../../shared/financialReasons';
import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { TrendingUp } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { formatCurrency, formatDate } from '../../shared/formatters';
import { newIdempotencyKey } from '../hr/hrShared';

// SUB-CHANGE-01: upgrade or downgrade a subscription to another package, from the member profile. The rules come from
// Subscription settings → 4. Upgrade and change between packages (GET /subscriptions/change-rules). Picking a package
// asks the server what the change would cost (the credit, the new price, the fee and the rules it breaks); the server
// checks it all again when the change is confirmed. One Idempotency-Key is kept while the form stays open.

export type ChangeRules = {
  upgradeEnabled: boolean;
  downgradeEnabled: boolean;
  reasonMode: 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
  reasons: string[];
  startMode: 'TODAY_FULL' | 'KEEP_END';
  fee: string;
};

export type ChangeQuote = {
  direction: 'UPGRADE' | 'DOWNGRADE';
  listPrice: string;
  credit: string;
  newPrice: string;
  fee: string;
  total: string;
  excess: string;
  excessToBalance: boolean;
  currency: string;
  startDate: string;
  endDate: string;
  remainingDays: number;
  breaks: { rule: 'window' | 'maxCount' | 'stage'; message: string }[];
  canOverride: boolean;
};

type Plan = { id: string; name: string; durationDays: number; isActive: boolean; priceAtBranch: { branchId: string; price: string; currency: string } | null };

type Props = {
  subscriptionId: string;
  currentPlanId?: string;
  branchId: string | null;
  rules: ChangeRules;
  canDiscount: boolean;
  disabled: boolean;
  isArabic: boolean;
  onDone: (message: string) => Promise<void>;
};

function messageOf(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

export default function ChangePackageForm({ subscriptionId, currentPlanId, branchId, rules, canDiscount, disabled, isArabic, onDone }: Props) {
  const w = words(isArabic);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [open, setOpen] = useState(false);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [planId, setPlanId] = useState('');
  const [quote, setQuote] = useState<ChangeQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [reason, setReason] = useState('');
  const [price, setPrice] = useState('');
  // SUB-REASONS-01: the reason for a discount, when Subscription settings → 10 asks for one.
  const [discountReason, setDiscountReason] = useState('');
  const [override, setOverride] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !branchId) return;
    let active = true;
    apiRequest<Plan[]>(`/plans?branchId=${encodeURIComponent(branchId)}`)
      .then((result) => { if (active) setPlans(result.filter((p) => p.isActive && p.priceAtBranch?.branchId === branchId && p.id !== currentPlanId)); })
      .catch((loadError: unknown) => { if (active) setError(messageOf(loadError, w.plansFailed)); });
    return () => { active = false; };
  }, [open, branchId, currentPlanId, w.plansFailed]);

  useEffect(() => {
    if (!open || !planId) { setQuote(null); return; }
    let active = true;
    setQuoting(true);
    setError(null);
    apiRequest<ChangeQuote>(`/subscriptions/${subscriptionId}/change-quote?planId=${encodeURIComponent(planId)}`)
      .then((result) => { if (active) setQuote(result); })
      .catch((quoteError: unknown) => { if (active) { setQuote(null); setError(messageOf(quoteError, w.failed)); } })
      .finally(() => { if (active) setQuoting(false); });
    return () => { active = false; };
  }, [open, planId, subscriptionId, w.failed]);

  function start() {
    setOpen(true);
    setPlanId('');
    setQuote(null);
    setReason('');
    setPrice('');
    setOverride('');
    setKey(newIdempotencyKey());
    setError(null);
  }

  async function submit() {
    if (!planId || !quote) return;
    setBusy(true);
    setError(null);
    try {
      const body = {
        planId,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
        ...(canDiscount && price.trim() !== '' ? { price: Math.max(0, Number(price) || 0).toFixed(2) } : {}),
        ...(canDiscount && price.trim() !== '' && discountReason.trim() ? { discountReason: discountReason.trim() } : {}),
        ...(quote.breaks.length > 0 && override.trim() ? { overrideReason: override.trim() } : {}),
      };
      const result = await apiRequest<{ direction: 'UPGRADE' | 'DOWNGRADE'; newPrice: string; fee: string; currency: string; endDate: string }>(
        `/subscriptions/${subscriptionId}/change`,
        { method: 'POST', body, headers: { 'Idempotency-Key': key } },
      );
      setOpen(false);
      await onDone(w.done(result.direction, formatCurrency((Number(result.newPrice) + Number(result.fee)).toFixed(2), result.currency, locale), formatDate(result.endDate, locale, { dateStyle: 'short' })));
    } catch (reasonError) {
      // A refusal is final for this key; a new attempt gets a new one.
      if (reasonError instanceof ApiError && reasonError.status >= 400 && reasonError.status < 500) setKey(newIdempotencyKey());
      setError(messageOf(reasonError, w.failed));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold" disabled={disabled} onClick={start} type="button">
        <TrendingUp className="me-1 inline h-4 w-4" aria-hidden="true" />{w.open}
      </button>
    );
  }

  const reasonRequired = rules.reasonMode === 'REQUIRED';
  const blocked = Boolean(quote && quote.breaks.length > 0 && (!quote.canOverride || override.trim().length < 3));
  const money = (value: string) => (quote ? formatCurrency(value, quote.currency, locale) : value);

  return (
    <form className="mt-3 w-full space-y-2 rounded-xl bg-slate-50 p-3" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <p className="text-sm font-black">{w.title}</p>
      <label className="block space-y-1">
        <span className="text-xs font-bold">{w.plan}</span>
        <select className="form-control" onChange={(event) => setPlanId(event.target.value)} required value={planId}>
          <option value="">{w.choose}</option>
          {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} — {formatCurrency(plan.priceAtBranch!.price, plan.priceAtBranch!.currency, locale)}</option>)}
        </select>
      </label>
      {quoting && <p className="flex items-center gap-2 text-xs text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{w.quoting}</p>}
      {quote && (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl border border-slate-200 bg-white p-3 text-xs" data-testid="change-quote">
          <dt className="text-slate-500">{w.kind}</dt><dd className="font-bold">{quote.direction === 'UPGRADE' ? w.upgrade : w.downgrade}</dd>
          <dt className="text-slate-500">{w.listPrice}</dt><dd className="tabular-nums">{money(quote.listPrice)}</dd>
          <dt className="text-slate-500">{w.credit(quote.remainingDays)}</dt><dd className="tabular-nums">− {money(quote.credit)}</dd>
          {Number(quote.fee) > 0 && <><dt className="text-slate-500">{w.fee}</dt><dd className="tabular-nums">{money(quote.fee)}</dd></>}
          <dt className="font-bold">{w.total}</dt><dd className="font-black tabular-nums">{money(quote.total)}</dd>
          <dt className="text-slate-500">{w.dates}</dt><dd>{formatDate(quote.startDate, locale, { dateStyle: 'short' })} — {formatDate(quote.endDate, locale, { dateStyle: 'short' })}</dd>
          {Number(quote.excess) > 0 && <dd className="col-span-2 text-amber-800">{quote.excessToBalance ? w.excessBalance(money(quote.excess)) : w.excessForfeit(money(quote.excess))}</dd>}
        </dl>
      )}
      {quote && quote.breaks.length > 0 && (
        <div className="space-y-1 rounded-xl bg-amber-50 p-2 text-xs text-amber-900" role="status">
          {quote.breaks.map((item) => <p key={item.rule}>{w.rule(item.rule)}</p>)}
          {!quote.canOverride && <p className="font-bold">{w.cannotOverride}</p>}
        </div>
      )}
      {quote && quote.breaks.length > 0 && quote.canOverride && (
        <label className="block space-y-1">
          <span className="text-xs font-bold">{w.override}</span>
          <input className="form-control" maxLength={500} minLength={3} onChange={(event) => setOverride(event.target.value)} required value={override} />
        </label>
      )}
      {rules.reasonMode !== 'HIDDEN' && (
        <label className="block space-y-1">
          <span className="text-xs font-bold">{reasonRequired ? w.reasonRequired : w.reasonOptional}</span>
          <input className="form-control" list={`change-reasons-${subscriptionId}`} maxLength={500} minLength={reasonRequired ? 2 : undefined} onChange={(event) => setReason(event.target.value)} required={reasonRequired} value={reason} />
          <datalist id={`change-reasons-${subscriptionId}`}>{rules.reasons.map((item) => <option key={item} value={item} />)}</datalist>
        </label>
      )}
      {canDiscount && quote && (
        <label className="block space-y-1">
          <span className="text-xs font-bold">{w.price}</span>
          <input className="form-control" inputMode="decimal" min={0} onChange={(event) => setPrice(event.target.value)} placeholder={quote.newPrice} step="0.01" type="number" value={price} />
        </label>
      )}
      {canDiscount && quote && price.trim() !== '' && Number(price) < Number(quote.newPrice) && (
        <ModeReasonField fallback="HIDDEN" isArabic={isArabic} label={isArabic ? 'سبب الخصم' : 'Discount reason'} list="discountReasons" mode="discountReasonMode" name="discountReason" onChange={setDiscountReason} value={discountReason} />
      )}
      {error && <p className="rounded-xl bg-rose-50 p-2 text-xs text-rose-700" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button className="primary-button" disabled={busy || disabled || !quote || quoting || blocked} type="submit">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}{w.confirm}</button>
        <button className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold" disabled={busy} onClick={() => setOpen(false)} type="button">{w.dismiss}</button>
      </div>
    </form>
  );
}

function words(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    open: p('تغيير الباقة', 'Change package'),
    title: p('ترقية الاشتراك أو تخفيضه إلى باقة أخرى', 'Upgrade or downgrade this subscription to another package'),
    plan: p('الباقة الجديدة', 'New package'),
    choose: p('اختر باقة', 'Choose a package'),
    quoting: p('جارٍ حساب الفرق…', 'Working out the difference…'),
    kind: p('نوع التغيير', 'Change'),
    upgrade: p('ترقية', 'Upgrade'),
    downgrade: p('تخفيض', 'Downgrade'),
    listPrice: p('سعر الباقة الجديدة', 'New package price'),
    credit: (days: number) => (ar ? `رصيد ${days} يوماً غير مستخدمة` : `Credit for ${days} unused days`),
    fee: p('رسوم التغيير', 'Change fee'),
    total: p('المطلوب الآن', 'To pay now'),
    dates: p('مدة الباقة الجديدة', 'New package dates'),
    excessBalance: (amount: string) => (ar ? `يُضاف ${amount} إلى رصيد العضو.` : `${amount} goes to the member's balance.`),
    excessForfeit: (amount: string) => (ar ? `فائض ${amount} لا يُرد حسب الإعدادات.` : `${amount} above the new price is not refunded (settings).`),
    rule: (rule: 'window' | 'maxCount' | 'stage') => ({
      window: p('انتهت المهلة الزمنية للتغيير من تاريخ الدفع.', 'The time window since payment has passed.'),
      maxCount: p('بلغ الاشتراك الحد الأقصى لعدد التغييرات.', 'This subscription reached the most changes allowed.'),
      stage: p('نوع هذه الباقة يتغير داخل النوع نفسه فقط: إلى باقة أطول للترقية وأقصر للتخفيض.', 'This package type changes only within its type: longer to upgrade, shorter to downgrade.'),
    })[rule],
    cannotOverride: p('لا يمكن إتمام التغيير إلا بصلاحية تجاوز قواعد الترقية.', 'Only staff who may pass the change rules can make this change.'),
    override: p('سبب تجاوز قواعد الترقية', 'Reason to pass the change rules'),
    reasonOptional: p('سبب التغيير (اختياري)', 'Reason (optional)'),
    reasonRequired: p('سبب التغيير (مطلوب)', 'Reason (required)'),
    price: p('سعر الباقة الجديدة بعد خصم إضافي (اختياري)', 'New price after an extra discount (optional)'),
    confirm: p('تأكيد تغيير الباقة', 'Confirm package change'),
    dismiss: p('إلغاء', 'Cancel'),
    failed: p('تعذر تغيير الباقة.', 'Could not change the package.'),
    plansFailed: p('تعذر تحميل الباقات.', 'Could not load the packages.'),
    done: (direction: 'UPGRADE' | 'DOWNGRADE', total: string, end: string) => (ar
      ? `تم ${direction === 'UPGRADE' ? 'ترقية' : 'تخفيض'} الاشتراك حتى ${end}. المطلوب الآن ${total}.`
      : `The subscription was ${direction === 'UPGRADE' ? 'upgraded' : 'downgraded'} until ${end}. To pay now: ${total}.`),
  };
}
