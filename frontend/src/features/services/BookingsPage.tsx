import { ReasonChips } from '../../shared/financialReasons';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { type BadgeTone } from '../../shared/ui/StatusBadge';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { CalendarCheck, CalendarDays, Ban, UserX, CircleDollarSign, Flower2 } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { formatAmount, formatCurrency } from '../../shared/formatters';
import { useAuth } from '../../auth/AuthProvider';
import { usePaymentWays } from '../../shared/paymentWays';
import Modal from '../../shared/ui/Modal';
import { EmptyState, InlineAlert, LoadingState, PageHeader, Panel } from '../../shared/ui/Primitives';
import { newIdempotencyKey } from '../hr/hrShared';
import BookingsReportPanel from './BookingsReportPanel';
import NewBookingModal, { PaymentRows, type PaymentRow } from './NewBookingModal';
import {
  errorText, localToday, query, shiftDate, STATUS_LABELS, sumMoney,
  type Booking, type BookingStatus, type Service, type ServiceLayout,
} from './servicesShared';

// SRV-02: the day's bookings at the branch. Reception books (members, or walk-ins recorded as leads), takes payment
// now or at arrival, confirms app bookings, and marks done or no-show; a paid booking is cancelled by the manager
// (credit note and refund). A specialist sees only their own bookings. Every money step is checked again by the server.

type Props = { isArabic: boolean; layout: ServiceLayout; onOpenServices: () => void };

const STATUS_TONE: Record<BookingStatus, BadgeTone> = {
  PENDING: 'warning',
  CONFIRMED: 'info',
  COMPLETED: 'success',
  CANCELLED: 'neutral',
  NO_SHOW: 'danger',
};

export default function BookingsPage({ isArabic, layout, onOpenServices }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const label = (l: { ar: string; en: string }) => (isArabic ? l.ar : l.en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const me = auth.user?.id ?? null;
  const canManage = auth.hasPermission('service.booking.manage');
  const canComplete = auth.hasPermission('service.booking.complete');
  const canOwn = auth.hasPermission('service.booking.own');
  const canRefund = auth.hasPermission('service.booking.refund');
  const canSeeServices = auth.hasPermission('service.read');
  const [date, setDate] = useState(localToday());
  const [serviceId, setServiceId] = useState('');
  const [status, setStatus] = useState<BookingStatus | ''>('');
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState<Booking | null>(null);
  // SRV-04: an app booking confirmed with its payment, when payment is taken at booking.
  const [confirming, setConfirming] = useState<Booking | null>(null);
  const [cancelling, setCancelling] = useState<Booking | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!branchId) return;
    setError(null);
    try {
      setBookings(await apiRequest<Booking[]>(`/service-bookings${query({ branchId, date, serviceId: serviceId || undefined, status: status || undefined })}`));
    } catch (reason) {
      setError(errorText(reason, pick('تعذر تحميل الحجوزات.', 'Could not load bookings.')));
    }
  }, [branchId, date, serviceId, status]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!branchId || !canSeeServices) return;
    apiRequest<Service[]>(`/services${query({ branchId, status: 'active' })}`)
      .then((list) => setServices(list.filter((s) => s.kind === 'SESSION' && s.bookable)))
      .catch(() => setServices([]));
  }, [branchId, canSeeServices]);

  const live = useMemo(() => (bookings ?? []).filter((b) => b.status === 'PENDING' || b.status === 'CONFIRMED'), [bookings]);
  const dueTotal = useMemo(() => sumMoney(live.map((b) => b.due)), [live]);

  async function act(booking: Booking, path: 'confirm' | 'complete', body: object, done: string) {
    setBusy(booking.id);
    setError(null);
    try {
      await apiRequest(`/service-bookings/${booking.id}/${path}`, { method: 'POST', body });
      setNotice(done);
      await load();
    } catch (reason) {
      setError(errorText(reason, pick('تعذر تنفيذ الإجراء.', 'Could not do that.')));
    } finally {
      setBusy(null);
    }
  }

  const isToday = date === localToday();
  const mayComplete = (b: Booking) => b.status === 'CONFIRMED' && (canComplete || (canOwn && b.specialist?.id === me)) && b.date <= localToday();
  const mayCancel = (b: Booking) => (b.status === 'PENDING' || b.status === 'CONFIRMED') && (Number(b.paid) > 0 ? canRefund : canManage);

  return (
    <div className="grid gap-5">
      <PageHeader icon="serviceBookings"
        actions={(
          <div className="flex flex-wrap gap-2">
            {canSeeServices && <button className="secondary-button" onClick={onOpenServices} type="button"><Flower2 className="h-4 w-4" />{pick('الخدمات', 'Services')}</button>}
            {canManage && <button className="primary-button" onClick={() => setCreating(true)} type="button"><Plus className="h-4 w-4" />{pick('حجز جديد', 'New booking')}</button>}
          </div>
        )}
        description={pick('حجوزات الحصص والخدمات في الفرع ليوم واحد، مع الدفع والحضور والإلغاء.', "The branch's session and service bookings for one day, with payment, attendance and cancellation.")}
        eyebrow={pick('الخدمات والحجوزات', 'Services and bookings')}
        title={pick('الحجوزات', 'Bookings')}
      />
      {error && <InlineAlert action={<button className="underline" onClick={() => void load()} type="button">{pick('إعادة المحاولة', 'Retry')}</button>} message={error} />}
      {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}

      <Panel>
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1 text-sm font-bold text-slate-700">
            <span>{pick('اليوم', 'Day')}</span>
            <div className="flex flex-wrap items-center gap-1">
              <button aria-label={pick('اليوم السابق', 'Previous day')} className="secondary-button px-2" onClick={() => setDate(shiftDate(date, -1))} type="button"><ChevronRight className="h-4 w-4 ltr:rotate-180" /></button>
              <input aria-label={pick('التاريخ', 'Date')} className="form-control w-auto min-w-[10rem] flex-1" onChange={(e) => e.target.value && setDate(e.target.value)} type="date" value={date} />
              <button aria-label={pick('اليوم التالي', 'Next day')} className="secondary-button px-2" onClick={() => setDate(shiftDate(date, 1))} type="button"><ChevronLeft className="h-4 w-4 ltr:rotate-180" /></button>
              {!isToday && <button className="secondary-button" onClick={() => setDate(localToday())} type="button"><CalendarDays className="h-4 w-4" />{pick('اليوم', 'Today')}</button>}
            </div>
          </div>
          {services.length > 0 && (
            <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('الخدمة', 'Service')}
              <select className="form-control" onChange={(e) => setServiceId(e.target.value)} value={serviceId}>
                <option value="">{pick('كل الخدمات', 'All services')}</option>
                {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          )}
          <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('الحالة', 'Status')}
            <select className="form-control" onChange={(e) => setStatus(e.target.value as BookingStatus | '')} value={status}>
              <option value="">{pick('كل الحالات', 'All')}</option>
              {(Object.keys(STATUS_LABELS) as BookingStatus[]).map((s) => <option key={s} value={s}>{label(STATUS_LABELS[s])}</option>)}
            </select>
          </label>
        </div>
        {bookings && (
          <p className="mt-3 text-sm text-slate-600">
            {pick(`${live.length} حجز قائم`, `${live.length} open bookings`)}
            {Number(dueTotal) > 0 && <span className="font-bold tabular-nums"> · {pick('غير مدفوع', 'Unpaid')} <bdi dir="ltr">{formatAmount(dueTotal)}</bdi></span>}
          </p>
        )}
        <div className="mt-4">
          {bookings === null ? <LoadingState label={pick('جارٍ التحميل', 'Loading')} /> : bookings.length === 0 ? (
            <EmptyState icon={<CalendarDays className="h-6 w-6" />}>{pick('لا توجد حجوزات في هذا اليوم.', 'No bookings on this day.')}</EmptyState>
          ) : (
            <ul className="grid grid-cols-1 gap-3">
              {bookings.map((b) => (
                <li className="flex min-w-0 flex-wrap items-start gap-4 rounded-2xl border border-slate-200 p-4" key={b.id}>
                  <div className="grid min-w-20 place-items-center rounded-xl bg-slate-50 px-3 py-2 text-center">
                    <span className="text-lg font-black tabular-nums" dir="ltr">{b.start}</span>
                    <span className="text-xs text-slate-500 tabular-nums" dir="ltr">{b.end}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-extrabold">{b.service.name}</p>
                      <StatusBadge status={b.status} tone={STATUS_TONE[b.status]}>{label(STATUS_LABELS[b.status])}</StatusBadge>
                      {b.source === 'MEMBER_APP' && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-bold text-violet-700">{pick('من التطبيق', 'From the app')}</span>}
                      {b.freeUnit && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">{pick(`مجاني من ${b.freeUnit.planName}`, `Free from ${b.freeUnit.planName}`)}</span>}
                    </div>
                    <p className="mt-1 text-sm text-slate-700">
                      {b.member ? `${b.member.fullName} · #${b.member.memberNo}` : b.lead ? <>{b.lead.fullName} <span className="rounded bg-slate-100 px-1.5 text-xs font-bold">{pick('زائر', 'Walk-in')}</span> <span dir="ltr">{b.lead.phone}</span></> : null}
                      {b.specialist && <span className="text-slate-500"> · {pick('مع', 'with')} {b.specialist.fullName ?? '—'}</span>}
                    </p>
                    {!b.freeUnit && (
                      <p className="mt-1 text-sm tabular-nums text-slate-600">
                        <bdi dir="ltr">{formatCurrency(b.total, b.currency)}</bdi>
                        {Number(b.discount) > 0 && <span className="text-slate-400"> ({pick('خصم', 'discount')} <bdi dir="ltr">{formatAmount(b.discount)}</bdi>)</span>}
                        {Number(b.due) > 0 ? <span className="ms-2 font-bold text-amber-700">{pick('متبقٍ', 'Due')} <bdi dir="ltr">{formatAmount(b.due)}</bdi></span> : Number(b.paid) > 0 ? <span className="ms-2 font-bold text-emerald-700">{pick('مدفوع', 'Paid')}</span> : null}
                        {Number(b.credited) > 0 && <span className="ms-2 text-slate-500">{pick('إشعار دائن', 'Credit note')} <bdi dir="ltr">{formatAmount(b.credited)}</bdi></span>}
                      </p>
                    )}
                    {b.note && <p className="mt-1 text-sm text-slate-500">{b.note}</p>}
                    {b.cancelReason && <p className="mt-1 text-sm text-slate-500">{pick('سبب الإلغاء:', 'Reason:')} {b.cancelReason}</p>}
                    <p className="mt-1 text-xs text-slate-400" dir="ltr">{b.bookingNo}{b.invoiceNo ? ` · ${b.invoiceNo}` : ''}</p>
                  </div>
                  <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                    {b.status === 'PENDING' && canManage && <button className="secondary-button" disabled={busy === b.id} onClick={() => (layout.rules.paymentAtBooking && Number(b.total) > 0 && !b.invoiceNo ? setConfirming(b) : void act(b, 'confirm', {}, pick('تم تأكيد الحجز.', 'Booking confirmed.')))} type="button"><CalendarCheck className="h-4 w-4" />{pick('تأكيد', 'Confirm')}</button>}
                    {(b.status === 'PENDING' || b.status === 'CONFIRMED') && Number(b.due) > 0 && canManage && <button className="secondary-button" onClick={() => setPaying(b)} type="button"><CircleDollarSign className="h-4 w-4" />{pick('دفع', 'Pay')}</button>}
                    {mayComplete(b) && Number(b.due) === 0 && <button className="primary-button" disabled={busy === b.id} onClick={() => void act(b, 'complete', {}, pick('سُجّل الحضور.', 'Marked done.'))} type="button"><Check className="h-4 w-4" />{pick('حضر', 'Done')}</button>}
                    {mayComplete(b) && <button className="secondary-button" disabled={busy === b.id} onClick={() => { void askConfirm({ title: pick('تسجيل عدم الحضور؟', 'Mark as no-show?'), message: pick('تُستهلك الوحدة المجانية إن وُجدت، ويُلغى المبلغ غير المدفوع.', 'A free unit is still used, and an unpaid amount is cancelled.'), tone: 'danger', confirmLabel: pick('لم يحضر', 'No-show') }).then((ok) => { if (ok) void act(b, 'complete', { noShow: true }, pick('سُجّل عدم الحضور.', 'Marked as no-show.')); }); }} type="button"><UserX className="h-4 w-4" />{pick('لم يحضر', 'No-show')}</button>}
                    {mayCancel(b) && <button className="secondary-button" onClick={() => setCancelling(b)} type="button"><Ban className="h-4 w-4" />{pick('إلغاء', 'Cancel')}</button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Panel>

      {/* SRV-03: the period report, for report.view with service.booking.read, when its Settings button is shown. */}
      {branchId && layout.buttons.bookingsReport === 'SHOWN' && auth.hasPermission('report.view') && auth.hasPermission('service.booking.read') && <BookingsReportPanel branchId={branchId} isArabic={isArabic} />}

      {creating && branchId && (
        <NewBookingModal
          branchId={branchId}
          date={date}
          isArabic={isArabic}
          layout={layout}
          onClose={() => setCreating(false)}
          onSaved={(booking) => { setCreating(false); setDate(booking.date); setNotice(pick(`تم الحجز ${booking.bookingNo}.`, `Booked ${booking.bookingNo}.`)); void load(); }}
          services={services}
        />
      )}
      {confirming && <PayModal booking={confirming} confirm isArabic={isArabic} layout={layout} onClose={() => setConfirming(null)} onPaid={() => { setConfirming(null); setNotice(pick('تم تأكيد الحجز والدفع.', 'Booking confirmed and paid.')); void load(); }} />}
      {paying && <PayModal booking={paying} isArabic={isArabic} layout={layout} onClose={() => setPaying(null)} onPaid={() => { setPaying(null); setNotice(pick('تم الدفع.', 'Paid.')); void load(); }} />}
      {cancelling && <CancelModal booking={cancelling} isArabic={isArabic} onClose={() => setCancelling(null)} onDone={() => { setCancelling(null); setNotice(pick('أُلغي الحجز.', 'Booking cancelled.')); void load(); }} />}
    </div>
  );
}

function PayModal({ booking, isArabic, layout, onClose, onPaid, confirm = false }: { booking: Booking; isArabic: boolean; layout: ServiceLayout; onClose: () => void; onPaid: () => void; confirm?: boolean }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const due = confirm ? booking.total : booking.due;
  const [rows, setRows] = useState<PaymentRow[]>([{ method: 'CASH', amount: due, reference: '' }]);
  const ways = usePaymentWays(useAuth().branchId);
  const [key] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = sumMoney(rows.map((r) => r.amount));

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/service-bookings/${booking.id}/${confirm ? 'confirm' : 'payments'}`, {
        method: 'POST',
        headers: confirm ? {} : { 'Idempotency-Key': key },
        body: { payments: rows.map((r) => ({ method: r.method, amount: r.amount, reference: r.reference.trim() || undefined })) },
      });
      onPaid();
    } catch (reason) {
      setError(errorText(reason, pick('تعذر تسجيل الدفع.', 'Could not record the payment.')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal closeLabel={pick('إغلاق', 'Close')} onClose={onClose} title={confirm ? pick(`تأكيد ${booking.bookingNo} مع الدفع`, `Confirm ${booking.bookingNo} with payment`) : pick(`دفع ${booking.bookingNo}`, `Pay ${booking.bookingNo}`)}>
      <div className="grid gap-4">
        <p className="text-sm text-slate-600">{pick('المبلغ المتبقي', 'Amount due')} <strong className="tabular-nums" dir="ltr">{formatCurrency(due, booking.currency)}</strong></p>
        <PaymentRows due={due} isArabic={isArabic} onChange={setRows} rows={rows} split={layout.buttons.bookingSplitPayment === 'SHOWN'} ways={ways} />
        {error && <InlineAlert message={error} />}
        <div className="flex justify-end gap-2">
          <button className="secondary-button" onClick={onClose} type="button">{pick('رجوع', 'Back')}</button>
          <button className="primary-button" disabled={busy || total !== booking.due || ways.missesReference(rows)} onClick={() => void submit()} type="button">{pick('تسجيل الدفع', 'Record payment')}</button>
        </div>
      </div>
    </Modal>
  );
}

function CancelModal({ booking, isArabic, onClose, onDone }: { booking: Booking; isArabic: boolean; onClose: () => void; onDone: () => void }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [reason, setReason] = useState('');
  const [refund, setRefund] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const paid = Number(booking.paid) > 0;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/service-bookings/${booking.id}/cancel`, { method: 'POST', body: { reason: reason.trim(), ...(paid && booking.member ? { refund } : {}) } });
      onDone();
    } catch (reason) {
      setError(errorText(reason, pick('تعذر إلغاء الحجز.', 'Could not cancel the booking.')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal closeLabel={pick('إغلاق', 'Close')} onClose={onClose} title={pick(`إلغاء ${booking.bookingNo}`, `Cancel ${booking.bookingNo}`)}>
      <div className="grid gap-4">
        <p className="text-sm text-slate-600">{booking.service.name} · <span dir="ltr">{booking.date} {booking.start}</span></p>
        {booking.freeUnit && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{pick('تعود الوحدة المجانية إلى رصيد الباقة.', 'The free unit goes back to the package balance.')}</p>}
        {paid && (
          booking.member ? (
            <label className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-sm">
              <input checked={refund} onChange={(e) => setRefund(e.target.checked)} role="switch" type="checkbox" />
              <span>{pick(`إرجاع المبلغ المدفوع (${formatCurrency(booking.paid, booking.currency)}) للعضو. بدون هذا يبقى المبلغ رصيداً للعضو.`, `Give the ${formatCurrency(booking.paid, booking.currency)} paid back to the member. Otherwise it stays on the member's balance.`)}</span>
            </label>
          ) : <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{pick(`يُرجَع المبلغ المدفوع (${formatCurrency(booking.paid, booking.currency)}) للزائر.`, `The ${formatCurrency(booking.paid, booking.currency)} paid goes back to the walk-in.`)}</p>
        )}
        <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('سبب الإلغاء', 'Reason')}
          <textarea className="form-control" maxLength={300} onChange={(e) => setReason(e.target.value)} rows={2} value={reason} />
        </label>
        {paid && <ReasonChips isArabic={isArabic} list="creditNoteReasons" onPick={setReason} />}
        {error && <InlineAlert message={error} />}
        <div className="flex justify-end gap-2">
          <button className="secondary-button" onClick={onClose} type="button">{pick('رجوع', 'Back')}</button>
          <button className="primary-button bg-rose-700 hover:bg-rose-800" disabled={busy || reason.trim().length < 3} onClick={() => void submit()} type="button">{pick('إلغاء الحجز', 'Cancel booking')}</button>
        </div>
      </div>
    </Modal>
  );
}
