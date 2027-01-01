import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Trash2 } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { formatAmount, formatCurrency } from '../../shared/formatters';
import { missingReferenceText, referenceLabel, usePaymentWays, type PaymentWays } from '../../shared/paymentWays';
import { useAuth } from '../../auth/AuthProvider';
import Modal from '../../shared/ui/Modal';
import { InlineAlert, LoadingState } from '../../shared/ui/Primitives';
import { newIdempotencyKey } from '../hr/hrShared';
import {
  BLOCK_LABELS, errorText, METHOD_LABELS, query, SLOT_REASON_LABELS, sumMoney,
  type Availability, type Booking, type MemberServiceBalances, type PaymentMethod, type Service, type ServiceLayout,
} from './servicesShared';

// SRV-02: the new-booking form. Every optional part follows Settings > الخدمات والحجوزات: walk-ins, the specialist,
// the note, the discount, split payment, the package's free unit, and whether payment is taken now or at arrival.

export type PaymentRow = { method: PaymentMethod; amount: string; reference: string };
type MemberHit = { id: string; memberNo: number; fullName: string; phone?: string | null };
type Props = {
  isArabic: boolean;
  branchId: string;
  date: string;
  services: Service[];
  layout: ServiceLayout;
  onClose: () => void;
  onSaved: (booking: Booking) => void;
};

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

export function PaymentRows({ isArabic, rows, onChange, due, split, ways }: { isArabic: boolean; rows: PaymentRow[]; onChange: (rows: PaymentRow[]) => void; due: string; split: boolean; ways: PaymentWays }) {
  // SMALL-01: a way the branch switched off gives its place to the first one that is on.
  useEffect(() => {
    const allowed = ways.keepAllowed(rows);
    if (allowed) onChange(allowed);
  }, [ways, rows, onChange]);
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const set = (i: number, patch: Partial<PaymentRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const total = sumMoney(rows.map((r) => r.amount));
  return (
    <div className="grid gap-2">
      {rows.map((row, i) => (
        <div className="flex flex-wrap items-end gap-2" key={i}>
          <label className="grid gap-1 text-xs font-bold text-slate-600">{pick('طريقة الدفع', 'Method')}
            <select className="form-control" onChange={(e) => set(i, { method: e.target.value as PaymentMethod })} value={row.method}>
              {ways.on.map((m) => <option key={m} value={m}>{isArabic ? METHOD_LABELS[m].ar : METHOD_LABELS[m].en}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-bold text-slate-600">{pick('المبلغ', 'Amount')}
            <input className="form-control w-32 tabular-nums" dir="ltr" inputMode="decimal" onChange={(e) => set(i, { amount: e.target.value })} value={row.amount} />
          </label>
          {row.method !== 'CASH' && (
            <label className="grid flex-1 gap-1 text-xs font-bold text-slate-600">{referenceLabel(ways.needsReference(row.method), isArabic)}
              <input className="form-control" maxLength={100} onChange={(e) => set(i, { reference: e.target.value })} required={ways.needsReference(row.method)} value={row.reference} />
            </label>
          )}
          {rows.length > 1 && <button aria-label={pick('حذف', 'Remove')} className="secondary-button px-2" onClick={() => onChange(rows.filter((_, j) => j !== i))} type="button"><Trash2 className="h-4 w-4" /></button>}
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {split && rows.length < 5 ? <button className="secondary-button" onClick={() => onChange([...rows, { method: ways.isOn('CARD') ? 'CARD' : ways.first, amount: '', reference: '' }])} type="button"><Plus className="h-4 w-4" />{pick('طريقة أخرى', 'Another method')}</button> : <span />}
        <span className={total === due ? 'font-bold text-emerald-700' : 'font-bold text-amber-700'} dir="ltr">{formatAmount(total)} / {formatAmount(due)}</span>
      </div>
      {ways.missesReference(rows) && <p className="text-xs font-bold text-amber-700" role="status">{missingReferenceText(isArabic)}</p>}
      {rows.some((r) => r.method === 'CASH') && <p className="text-xs text-slate-500">{pick('الدفع النقدي يحتاج درج نقدية مفتوحاً في الفرع.', 'Cash needs an open cash drawer at the branch.')}</p>}
    </div>
  );
}

export default function NewBookingModal({ isArabic, branchId, date: initialDate, services, layout, onClose, onSaved }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const canDiscount = auth.hasPermission('discount.apply') && layout.buttons.bookingDiscount === 'SHOWN';
  const walkInAllowed = layout.buttons.bookingWalkIn === 'SHOWN';
  const specialistMode = layout.fields.bookingSpecialist;
  const noteMode = layout.fields.bookingNote;
  const payNowRequired = layout.rules.paymentAtBooking;

  const [who, setWho] = useState<'member' | 'walkIn'>('member');
  const [search, setSearch] = useState('');
  const [hits, setHits] = useState<MemberHit[]>([]);
  const [member, setMember] = useState<MemberHit | null>(null);
  const [walkName, setWalkName] = useState('');
  const [walkPhone, setWalkPhone] = useState('+249');
  const [serviceId, setServiceId] = useState(services[0]?.id ?? '');
  const [date, setDate] = useState(initialDate);
  const [specialists, setSpecialists] = useState<{ id: string; fullName: string | null }[]>([]);
  const [specialistId, setSpecialistId] = useState('');
  const [day, setDay] = useState<Availability | null>(null);
  const [start, setStart] = useState('');
  const [balances, setBalances] = useState<MemberServiceBalances | null>(null);
  const [freeFrom, setFreeFrom] = useState('');
  const [discount, setDiscount] = useState('');
  const [payNow, setPayNow] = useState(payNowRequired);
  const [rows, setRows] = useState<PaymentRow[]>([{ method: 'CASH', amount: '', reference: '' }]);
  const ways = usePaymentWays(branchId);
  const [note, setNote] = useState('');
  const [key] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const service = services.find((s) => s.id === serviceId) ?? null;
  const price = service?.priceAtBranch?.price ?? null;
  const currency = service?.priceAtBranch?.currency ?? service?.currency ?? '';

  // Member search, as on the other desk screens.
  useEffect(() => {
    if (member || search.trim().length < 2) { setHits([]); return; }
    let cancelled = false;
    const handle = window.setTimeout(() => {
      const params = new URLSearchParams({ branchId, page: '1', pageSize: '8', q: search.trim() });
      apiRequest<{ items: MemberHit[] }>(`/members?${params.toString()}`)
        .then((page) => { if (!cancelled) setHits(page.items); })
        .catch(() => { if (!cancelled) setHits([]); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(handle); };
  }, [search, member, branchId]);

  useEffect(() => {
    setSpecialists([]);
    setSpecialistId('');
    if (!serviceId || specialistMode === 'HIDDEN') return;
    apiRequest<{ id: string; fullName: string | null }[]>(`/services/${serviceId}/specialists${query({ branchId })}`).then(setSpecialists).catch(() => setSpecialists([]));
  }, [serviceId, branchId, specialistMode]);

  useEffect(() => {
    setDay(null);
    setStart('');
    if (!serviceId) return;
    let cancelled = false;
    apiRequest<Availability>(`/service-bookings/availability${query({ branchId, serviceId, date, specialistId: specialistId || undefined })}`)
      .then((loaded) => { if (!cancelled) setDay(loaded); })
      .catch((reason) => { if (!cancelled) setError(errorText(reason, pick('تعذر تحميل المواعيد.', 'Could not load the times.'))); });
    return () => { cancelled = true; };
  }, [serviceId, date, specialistId, branchId]);

  useEffect(() => {
    setBalances(null);
    setFreeFrom('');
    if (!member || layout.buttons.bookingFreeUnit !== 'SHOWN') return;
    apiRequest<MemberServiceBalances>(`/members/${member.id}/service-balances${query({ branchId })}`).then(setBalances).catch(() => setBalances(null));
  }, [member, branchId, layout.buttons.bookingFreeUnit]);

  const freeOptions = useMemo(() => (balances?.subscriptions ?? []).flatMap((sub) => sub.services
    .filter((s) => s.serviceId === serviceId)
    .map((s) => ({ subscriptionId: sub.subscriptionId, planName: sub.planName, remaining: s.remaining, blockedReason: s.blockedReason }))), [balances, serviceId]);

  const free = who === 'member' && freeFrom !== '';
  const total = free || !price ? '0.00' : sumMoney([price, discount ? `-${discount}` : '0']);
  const paying = !free && Number(total) > 0 && (payNow || payNowRequired);
  // The one payment line starts with the whole amount.
  useEffect(() => {
    if (!paying) return;
    setRows((current) => {
      const first = current[0];
      return current.length === 1 && first && first.amount === '' ? [{ ...first, amount: total }] : current;
    });
  }, [paying, total]);

  const problems: string[] = [];
  if (!service) problems.push(pick('اختر خدمة', 'Choose a service'));
  if (who === 'member' && !member) problems.push(pick('اختر العضو', 'Choose the member'));
  if (who === 'walkIn' && (walkName.trim().length < 2 || !/^\+\d{8,15}$/.test(walkPhone.trim()))) problems.push(pick('اكتب اسم الزائر ورقمه بصيغة دولية', "Enter the walk-in's name and phone in international form"));
  if (!start) problems.push(pick('اختر الموعد', 'Choose a time'));
  if (specialistMode === 'REQUIRED' && !specialistId) problems.push(pick('اختر الأخصائي', 'Choose the specialist'));
  if (noteMode === 'REQUIRED' && !note.trim()) problems.push(pick('اكتب ملاحظة الحجز', 'Write the booking note'));
  if (!free && !price) problems.push(pick('لا يوجد سعر لهذه الخدمة في الفرع', 'This service has no price at the branch'));
  if (discount && (!MONEY.test(discount) || (price && Number(discount) > Number(price)))) problems.push(pick('الخصم غير صحيح', 'The discount is not valid'));
  if (paying && ways.missesReference(rows)) problems.push(missingReferenceText(isArabic));
  if (paying && sumMoney(rows.map((r) => r.amount)) !== total) problems.push(pick('مجموع الدفعات يجب أن يساوي المبلغ', 'The payments must add up to the amount'));

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const booking = await apiRequest<Booking>('/service-bookings', {
        method: 'POST',
        headers: { 'Idempotency-Key': key },
        body: {
          branchId, serviceId, date, start,
          ...(who === 'member' ? { memberId: member?.id } : { walkIn: { fullName: walkName.trim(), phone: walkPhone.trim() } }),
          ...(specialistId ? { specialistId } : {}),
          ...(free ? { subscriptionId: freeFrom } : {}),
          ...(!free && discount && Number(discount) > 0 ? { discount } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(paying ? { payments: rows.map((r) => ({ method: r.method, amount: r.amount, reference: r.reference.trim() || undefined })) } : {}),
        },
      });
      onSaved(booking);
    } catch (reason) {
      setError(errorText(reason, pick('تعذر الحجز.', 'Could not book.')));
    } finally {
      setBusy(false);
    }
  }

  const chip = (active: boolean) => (active ? 'primary-button' : 'secondary-button');

  return (
    <Modal closeLabel={pick('إغلاق', 'Close')} onClose={onClose} title={pick('حجز جديد', 'New booking')} wide>
      <div className="grid gap-5">
        {services.length === 0 && <InlineAlert message={pick('لا توجد خدمات بمواعيد نشطة في هذا الفرع. أضفها من صفحة الخدمات.', 'There are no active appointment services at this branch. Add one on the services page.')} />}

        <section className="grid gap-2">
          <h3 className="font-extrabold">{pick('العميل', 'Customer')}</h3>
          {walkInAllowed && (
            <div className="flex gap-2">
              <button aria-pressed={who === 'member'} className={chip(who === 'member')} onClick={() => setWho('member')} type="button">{pick('عضو', 'Member')}</button>
              <button aria-pressed={who === 'walkIn'} className={chip(who === 'walkIn')} onClick={() => setWho('walkIn')} type="button">{pick('زائر غير مشترك', 'Walk-in')}</button>
            </div>
          )}
          {who === 'member' ? (
            member ? (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 p-3">
                <span className="font-bold">{member.fullName} · #{member.memberNo}</span>
                <button className="text-sm font-bold underline" onClick={() => { setMember(null); setSearch(''); }} type="button">{pick('تغيير', 'Change')}</button>
              </div>
            ) : (
              <div className="grid gap-1">
                <input aria-label={pick('بحث عن عضو', 'Find a member')} className="form-control" data-unsaved="ignore" onChange={(e) => setSearch(e.target.value)} placeholder={pick('الاسم أو الرقم أو الهاتف', 'Name, number or phone')} value={search} />
                {hits.length > 0 && (
                  <ul className="grid gap-1 rounded-xl border border-slate-200 p-1">
                    {hits.map((h) => <li key={h.id}><button className="w-full rounded-lg px-3 py-2 text-start hover:bg-slate-50" onClick={() => { setMember(h); setHits([]); }} type="button">{h.fullName} · #{h.memberNo}</button></li>)}
                  </ul>
                )}
              </div>
            )
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('الاسم', 'Name')}<input className="form-control" maxLength={120} onChange={(e) => setWalkName(e.target.value)} value={walkName} /></label>
              <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('رقم الهاتف', 'Phone')}<input className="form-control" dir="ltr" maxLength={30} onChange={(e) => setWalkPhone(e.target.value)} value={walkPhone} /></label>
              <p className="text-xs text-slate-500 sm:col-span-2">{pick('يُسجَّل الزائر عميلاً محتملاً في الفرع ليتابعه الفريق.', 'The walk-in is recorded as a lead at the branch for follow-up.')}</p>
            </div>
          )}
        </section>

        <section className="grid gap-3 sm:grid-cols-3">
          <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('الخدمة', 'Service')}
            <select className="form-control" onChange={(e) => setServiceId(e.target.value)} value={serviceId}>
              {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('اليوم', 'Day')}
            <input className="form-control" onChange={(e) => e.target.value && setDate(e.target.value)} type="date" value={date} />
          </label>
          {specialistMode !== 'HIDDEN' && (
            <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('الأخصائي', 'Specialist')}{specialistMode === 'REQUIRED' ? ' *' : ''}
              <select className="form-control" onChange={(e) => setSpecialistId(e.target.value)} value={specialistId}>
                <option value="">{pick('بدون تحديد', 'Anyone')}</option>
                {specialists.map((u) => <option key={u.id} value={u.id}>{u.fullName ?? u.id.slice(0, 8)}</option>)}
              </select>
            </label>
          )}
        </section>

        <section className="grid gap-2">
          <h3 className="font-extrabold">{pick('الموعد', 'Time')}</h3>
          {!day ? <LoadingState label={pick('جارٍ تحميل المواعيد', 'Loading times')} /> : !day.open ? (
            <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{day.closedReason === 'CLOSURE' ? pick('الفرع مغلق في هذا اليوم.', 'The branch is closed on this day.') : pick('لا توجد ساعات عمل في هذا اليوم.', 'The branch has no opening hours on this day.')}</p>
          ) : day.slots.every((s) => !s.available) ? (
            <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{pick('لا توجد مواعيد متاحة في هذا اليوم.', 'No free times on this day.')}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {day.slots.filter((s) => s.reason !== 'PAST').map((s) => (
                <button
                  aria-pressed={start === s.start}
                  className={`rounded-xl border px-3 py-2 text-sm font-bold tabular-nums ${start === s.start ? 'border-slate-900 bg-slate-900 text-white' : s.available ? 'border-slate-200 bg-white hover:border-slate-400' : 'cursor-not-allowed border-slate-100 bg-slate-50 text-slate-400'}`}
                  disabled={!s.available}
                  dir="ltr"
                  key={s.start}
                  onClick={() => setStart(s.start)}
                  title={s.reason ? (isArabic ? SLOT_REASON_LABELS[s.reason].ar : SLOT_REASON_LABELS[s.reason].en) : pick(`${s.placesLeft} مكان متاح`, `${s.placesLeft} places left`)}
                  type="button"
                >{s.start}</button>
              ))}
            </div>
          )}
        </section>

        <section className="grid gap-3 rounded-2xl border border-slate-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-extrabold">{pick('المبلغ', 'Amount')}</h3>
            <span className="text-lg font-black tabular-nums" dir="ltr">{formatCurrency(total, currency)}</span>
          </div>
          {who === 'member' && freeOptions.length > 0 && (
            <div className="grid gap-1">
              {freeOptions.map((o) => (
                <label className={`flex items-center gap-2 rounded-xl p-2 text-sm ${o.remaining > 0 && !o.blockedReason ? 'bg-emerald-50' : 'bg-slate-50 text-slate-500'}`} key={o.subscriptionId}>
                  <input checked={freeFrom === o.subscriptionId} disabled={o.remaining < 1 || Boolean(o.blockedReason)} onChange={(e) => setFreeFrom(e.target.checked ? o.subscriptionId : '')} type="checkbox" />
                  {pick(`مجاناً من ${o.planName} (المتبقي ${o.remaining})`, `Free from ${o.planName} (${o.remaining} left)`)}
                  {o.blockedReason && <span className="text-xs">· {isArabic ? (BLOCK_LABELS[o.blockedReason]?.ar ?? o.blockedReason) : (BLOCK_LABELS[o.blockedReason]?.en ?? o.blockedReason)}</span>}
                </label>
              ))}
            </div>
          )}
          {!free && price && (
            <>
              <p className="text-sm text-slate-600">{pick('السعر', 'Price')} <span className="tabular-nums" dir="ltr">{formatCurrency(price, currency)}</span></p>
              {canDiscount && (
                <label className="grid max-w-48 gap-1 text-sm font-bold text-slate-700">{pick('خصم', 'Discount')}
                  <input className="form-control tabular-nums" dir="ltr" inputMode="decimal" onChange={(e) => setDiscount(e.target.value)} placeholder="0.00" value={discount} />
                </label>
              )}
              {Number(total) > 0 && (payNowRequired ? (
                <p className="text-sm font-bold text-slate-700">{pick('الدفع عند الحجز', 'Paid when booking')}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button aria-pressed={!payNow} className={chip(!payNow)} onClick={() => setPayNow(false)} type="button">{pick('الدفع عند الحضور', 'Pay at arrival')}</button>
                  <button aria-pressed={payNow} className={chip(payNow)} onClick={() => setPayNow(true)} type="button">{pick('الدفع الآن', 'Pay now')}</button>
                </div>
              ))}
              {paying && <PaymentRows due={total} isArabic={isArabic} onChange={setRows} rows={rows} split={layout.buttons.bookingSplitPayment === 'SHOWN'} ways={ways} />}
            </>
          )}
        </section>

        {noteMode !== 'HIDDEN' && (
          <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('ملاحظة', 'Note')}{noteMode === 'REQUIRED' ? ' *' : ''}
            <textarea className="form-control" maxLength={300} onChange={(e) => setNote(e.target.value)} rows={2} value={note} />
          </label>
        )}

        {error && <InlineAlert message={error} />}
        {problems.length > 0 && <p className="text-xs text-slate-500">{problems.join(' · ')}</p>}
        <div className="flex justify-end gap-2">
          <button className="secondary-button" onClick={onClose} type="button">{pick('رجوع', 'Back')}</button>
          <button className="primary-button" disabled={busy || problems.length > 0} onClick={() => void submit()} type="button">{pick('تأكيد الحجز', 'Book')}</button>
        </div>
      </div>
    </Modal>
  );
}
