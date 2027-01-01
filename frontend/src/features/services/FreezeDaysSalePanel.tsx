import { useEffect, useMemo, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Snowflake } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { formatCurrency } from '../../shared/formatters';
import { useAuth } from '../../auth/AuthProvider';
import { usePaymentWays } from '../../shared/paymentWays';
import { newIdempotencyKey } from '../hr/hrShared';
import { PaymentRows, type PaymentRow } from './NewBookingModal';
import { errorText, fetchServiceSettings, layoutOf, query, sumMoney, type Service, type ServiceLayout } from './servicesShared';

// SRV-03: sell a freeze-days service on its own (owner's recommendation 4). The sale issues an invoice to service
// revenue, takes the payments in full and raises the subscription's freeze limit by the service's days. Shown to
// service.sell while services are on and the Settings button "sell freeze days" is shown, for a running or frozen
// subscription at this branch. A discount needs the booking discount button and discount.apply, as on a booking.

type Subscription = { id: string; planName: string; state: string };
type SaleResult = { serviceName: string; freezeDaysAdded: number; maxFreezeDays: number; frozenDaysUsed: number; total: string; currency: string; invoiceNo: string | null };
type Props = { isArabic: boolean; branchId: string | null; subscriptions: Subscription[]; onChanged?: () => void };

function cents(value: string): number {
  const [whole, part = ''] = value.trim().split('.');
  return Number(whole || '0') * 100 + Number((part + '00').slice(0, 2));
}

function money(c: number): string {
  return `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;
}

export default function FreezeDaysSalePanel({ isArabic, branchId, subscriptions, onChanged }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [layout, setLayout] = useState<ServiceLayout | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [services, setServices] = useState<Service[]>([]);
  const [open, setOpen] = useState(false);
  const [subscriptionId, setSubscriptionId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [discount, setDiscount] = useState('');
  const [rows, setRows] = useState<PaymentRow[]>([{ method: 'CASH', amount: '', reference: '' }]);
  const ways = usePaymentWays(branchId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<SaleResult | null>(null);

  const eligible = useMemo(() => subscriptions.filter((s) => s.state === 'ACTIVE' || s.state === 'FROZEN'), [subscriptions]);
  const canSell = auth.hasPermission('service.sell');

  useEffect(() => {
    if (!canSell || !branchId || eligible.length === 0) return;
    let live = true;
    fetchServiceSettings()
      .then((s) => { if (live) { setEnabled(s.enabled); setLayout(layoutOf(s.layout)); } })
      .catch(() => { if (live) setEnabled(false); });
    apiRequest<Service[]>(`/services${query({ branchId, status: 'active' })}`)
      .then((list) => { if (live) setServices(list.filter((s) => s.kind === 'FREEZE_DAYS' && s.freezeDays)); })
      .catch(() => { if (live) setServices([]); });
    return () => { live = false; };
  }, [canSell, branchId, eligible.length]);

  if (!canSell || !branchId || !enabled || !layout || layout.buttons.freezeSale !== 'SHOWN' || eligible.length === 0 || services.length === 0) return null;

  const service = services.find((s) => s.id === serviceId) ?? null;
  const price = service ? (service.priceAtBranch?.price ?? service.price) : '0';
  const canDiscount = auth.hasPermission('discount.apply') && layout.buttons.bookingDiscount === 'SHOWN';
  const discountCents = canDiscount && discount.trim() ? cents(discount) : 0;
  const totalCents = Math.max(0, cents(price) - discountCents);
  const total = money(totalCents);
  const paid = sumMoney(rows.map((r) => r.amount));
  const ready = Boolean(subscriptionId && service) && (totalCents === 0 || !ways.missesReference(rows)) && (totalCents === 0 || cents(paid) === totalCents) && discountCents <= cents(price);

  function start() {
    setOpen(true);
    setDone(null);
    setError(null);
    setSubscriptionId(eligible.length === 1 ? eligible[0]!.id : '');
    setServiceId(services.length === 1 ? services[0]!.id : '');
    setDiscount('');
    setRows([{ method: 'CASH', amount: '', reference: '' }]);
  }

  async function sell() {
    if (!branchId || !service || !ready) return;
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<SaleResult>(`/subscriptions/${subscriptionId}/freeze-days`, {
        method: 'POST',
        headers: { 'Idempotency-Key': newIdempotencyKey() },
        body: {
          branchId,
          serviceId: service.id,
          ...(discountCents > 0 ? { discount: money(discountCents) } : {}),
          payments: totalCents === 0 ? [] : rows.filter((r) => r.amount.trim()).map((r) => ({ method: r.method, amount: r.amount, reference: r.reference.trim() || undefined })),
        },
      });
      setDone(result);
      setOpen(false);
      onChanged?.();
    } catch (reason) {
      setError(errorText(reason, pick('تعذر بيع أيام التجميد.', 'Could not sell the freeze days.')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label={pick('بيع أيام تجميد', 'Sell freeze days')} className="space-y-3 rounded-2xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-extrabold"><Snowflake aria-hidden="true" className="h-4 w-4 text-slate-500" />{pick('أيام تجميد إضافية', 'Extra freeze days')}</h3>
        {!open && <button className="secondary-button" onClick={start} type="button">{pick('بيع أيام تجميد', 'Sell freeze days')}</button>}
      </div>
      {done && (
        <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">
          {pick(
            `بيعت ${done.serviceName}: أُضيف ${done.freezeDaysAdded} يوماً، وحد التجميد الآن ${done.maxFreezeDays} يوماً (استُخدم ${done.frozenDaysUsed}).${done.invoiceNo ? ` الفاتورة ${done.invoiceNo}.` : ''}`,
            `${done.serviceName} sold: ${done.freezeDaysAdded} days added; the freeze limit is now ${done.maxFreezeDays} days (${done.frozenDaysUsed} used).${done.invoiceNo ? ` Invoice ${done.invoiceNo}.` : ''}`,
          )}
        </p>
      )}
      {open && (
        <div className="grid gap-3">
          {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
          <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('الاشتراك', 'Subscription')}
            <select className="form-control" onChange={(e) => setSubscriptionId(e.target.value)} value={subscriptionId}>
              <option value="">{pick('اختر الاشتراك', 'Choose the subscription')}</option>
              {eligible.map((s) => <option key={s.id} value={s.id}>{s.planName}{s.state === 'FROZEN' ? pick(' (مجمّد)', ' (frozen)') : ''}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('خدمة أيام التجميد', 'Freeze-days service')}
            <select className="form-control" onChange={(e) => setServiceId(e.target.value)} value={serviceId}>
              <option value="">{pick('اختر الخدمة', 'Choose the service')}</option>
              {services.map((s) => <option key={s.id} value={s.id}>{s.name} · {pick(`${s.freezeDays} يوماً`, `${s.freezeDays} days`)} · {formatCurrency(s.priceAtBranch?.price ?? s.price, s.priceAtBranch?.currency ?? s.currency)}</option>)}
            </select>
          </label>
          {canDiscount && (
            <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('الخصم', 'Discount')}
              <input className="form-control" dir="ltr" inputMode="decimal" onChange={(e) => setDiscount(e.target.value.replace(/[^\d.]/g, ''))} value={discount} />
            </label>
          )}
          {service && <p className="text-sm font-bold">{pick('المبلغ المستحق', 'Amount due')}: <span className="tabular-nums">{formatCurrency(total, service.priceAtBranch?.currency ?? service.currency)}</span></p>}
          {service && totalCents > 0 && <PaymentRows due={total} isArabic={isArabic} onChange={setRows} rows={rows} split={layout.buttons.bookingSplitPayment === 'SHOWN'} ways={ways} />}
          <div className="flex gap-2">
            <button className="primary-button" disabled={busy || !ready} onClick={() => void sell()} type="button">
              {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}{pick('تأكيد البيع', 'Confirm the sale')}
            </button>
            <button className="secondary-button" onClick={() => setOpen(false)} type="button">{pick('رجوع', 'Back')}</button>
          </div>
        </div>
      )}
    </section>
  );
}
