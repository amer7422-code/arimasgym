import { StatusBadge } from '../../shared/ui/StatusBadge';
import { type BadgeTone } from '../../shared/ui/StatusBadge';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LoaderCircle, Minus, Plus } from 'lucide-react';
import { ApiError } from '../../api/client';
import { formatDate } from '../../shared/formatters';
import { InlineAlert } from '../../shared/ui/Primitives';
import { catalogApi, type StockMovement, type StockReason, type StockStatus, type StockSummary } from './catalogApi';

type Props = {
  isArabic: boolean;
  productId: string;
  unitName: string;
  stock: StockSummary | null;
  canAdjust: boolean;
  // The product's branch time zone; movement times are shown in it.
  timeZone?: string;
  onChanged: () => void;
};

type History = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; items: StockMovement[] };

// Movement time in the branch's zone; falls back to the device zone if the zone name is invalid.
export function movementTime(value: string, isArabic: boolean, timeZone?: string): string {
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' };
  try {
    return formatDate(value, locale, timeZone ? { ...options, timeZone } : options);
  } catch {
    return formatDate(value, locale, options);
  }
}

const LABEL = 'grid gap-1.5 text-sm font-bold text-slate-700';
const BUTTON = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60';
const QUANTITY = '\\d{1,10}(\\.\\d{1,3})?';
const ADD_REASONS: StockReason[] = ['RECEIVED', 'RETURNED', 'COUNT_CORRECTION', 'OTHER'];
const REMOVE_REASONS: StockReason[] = ['DAMAGED', 'EXPIRED', 'LOST', 'COUNT_CORRECTION', 'OTHER'];

export const STOCK_BADGE: Record<StockStatus, BadgeTone> = {
  IN_STOCK: 'success',
  LOW: 'warning',
  OUT: 'danger',
};

export function stockLabel(stock: StockSummary, isArabic: boolean): string {
  if (stock.status === 'OUT') return isArabic ? 'نفذت الكمية' : 'Out of stock';
  return isArabic ? `متبقي ${stock.quantity}` : `${stock.quantity} left`;
}

export function reasonLabel(reason: StockReason, isArabic: boolean): string {
  const ar: Record<StockReason, string> = {
    OPENING: 'رصيد افتتاحي', RECEIVED: 'استلام بضاعة', COUNT_CORRECTION: 'تصحيح جرد', DAMAGED: 'تالف',
    EXPIRED: 'منتهي الصلاحية', LOST: 'مفقود', RETURNED: 'مرتجع', OTHER: 'سبب آخر',
    SALE: 'بيع', SALE_CANCELLED: 'إلغاء بيع', PURCHASE_CANCELLED: 'إلغاء شراء', TRANSFER_OUT: 'نقل إلى فرع آخر', TRANSFER_IN: 'استلام من فرع آخر',
  };
  const en: Record<StockReason, string> = {
    OPENING: 'Opening balance', RECEIVED: 'Goods received', COUNT_CORRECTION: 'Count correction', DAMAGED: 'Damaged',
    EXPIRED: 'Expired', LOST: 'Lost', RETURNED: 'Returned', OTHER: 'Other reason',
    SALE: 'Sale', SALE_CANCELLED: 'Sale cancelled', PURCHASE_CANCELLED: 'Purchase cancelled', TRANSFER_OUT: 'Sent to another branch', TRANSFER_IN: 'Received from another branch',
  };
  return (isArabic ? ar : en)[reason];
}

const messageOf = (error: unknown, fallback: string) => (error instanceof ApiError || error instanceof Error ? error.message : fallback);

export default function StockPanel({ isArabic, productId, unitName, stock, canAdjust, timeZone, onChanged }: Props) {
  const [history, setHistory] = useState<History>({ state: 'loading' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState({ quantity: '', threshold: '' });
  const [direction, setDirection] = useState<'add' | 'remove'>('add');
  const [change, setChange] = useState({ quantity: '', reason: 'RECEIVED' as StockReason, note: '' });
  const [threshold, setThreshold] = useState(stock?.lowStockThreshold ?? '');

  const t = {
    title: isArabic ? 'المخزون' : 'Stock',
    notTracked: isArabic ? 'لم يبدأ تتبّع المخزون لهذا المنتج. أدخل الرصيد الافتتاحي لبدء التتبّع.' : 'Stock is not tracked for this product yet. Enter an opening balance to start.',
    notTrackedReadOnly: isArabic ? 'لم يبدأ تتبّع المخزون لهذا المنتج.' : 'Stock is not tracked for this product yet.',
    balance: isArabic ? 'الرصيد الحالي' : 'Current balance',
    lowLevel: isArabic ? 'حد التنبيه' : 'Low-stock level',
    none: isArabic ? 'غير محدد' : 'Not set',
    openingQty: isArabic ? `الرصيد الافتتاحي (${unitName})` : `Opening balance (${unitName})`,
    threshold: isArabic ? `نبّهني عندما يصل إلى (${unitName}) — اختياري` : `Warn me at (${unitName}) — optional`,
    start: isArabic ? 'بدء تتبّع المخزون' : 'Start tracking stock',
    adjust: isArabic ? 'تعديل الرصيد' : 'Adjust balance',
    add: isArabic ? 'إضافة' : 'Add',
    remove: isArabic ? 'خصم' : 'Remove',
    quantity: isArabic ? `الكمية (${unitName})` : `Quantity (${unitName})`,
    reason: isArabic ? 'السبب' : 'Reason',
    note: isArabic ? 'ملاحظة' : 'Note',
    noteRequired: isArabic ? 'ملاحظة (مطلوبة لهذا السبب)' : 'Note (required for this reason)',
    save: isArabic ? 'حفظ التعديل' : 'Save adjustment',
    saveThreshold: isArabic ? 'حفظ حد التنبيه' : 'Save level',
    history: isArabic ? 'سجل الحركات' : 'Movement history',
    noHistory: isArabic ? 'لا توجد حركات بعد.' : 'No movements yet.',
    loadingHistory: isArabic ? 'جاري تحميل السجل…' : 'Loading history…',
    historyFailed: isArabic ? 'تعذر تحميل سجل الحركات.' : 'The movement history could not be loaded.',
    retry: isArabic ? 'إعادة المحاولة' : 'Try again',
    by: isArabic ? 'بواسطة' : 'by',
    failed: isArabic ? 'تعذر تنفيذ العملية.' : 'The operation failed.',
  };

  const loadMovements = useCallback(async () => {
    if (!stock) return;
    setHistory({ state: 'loading' });
    try {
      setHistory({ state: 'ready', items: (await catalogApi.movements(productId)).items });
    } catch {
      setHistory({ state: 'failed' });
    }
  }, [productId, stock]);

  useEffect(() => { void loadMovements(); }, [loadMovements]);

  async function run(operation: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await operation();
      onChanged();
      return true;
    } catch (cause) {
      setError(messageOf(cause, t.failed));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submitOpening(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(() => catalogApi.openStock(productId, { quantity: opening.quantity, lowStockThreshold: opening.threshold || null }));
  }

  async function submitChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const delta = direction === 'add' ? change.quantity : `-${change.quantity}`;
    const ok = await run(() => catalogApi.adjustStock(productId, { delta, reason: change.reason, ...(change.note.trim() ? { note: change.note.trim() } : {}) }));
    if (ok) setChange({ quantity: '', reason: direction === 'add' ? 'RECEIVED' : 'DAMAGED', note: '' });
  }

  const reasons = direction === 'add' ? ADD_REASONS : REMOVE_REASONS;

  return (
    <section aria-label={t.title} className="grid gap-4 rounded-2xl border border-slate-200 p-4">
      <h3 className="text-sm font-extrabold text-slate-900">{t.title}</h3>
      {error && <InlineAlert message={error} />}

      {!stock ? (
        canAdjust ? (
          <form className="grid gap-3" onSubmit={submitOpening}>
            <p className="text-sm text-slate-500">{t.notTracked}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={LABEL}>{t.openingQty}
                <input className="form-control" inputMode="decimal" onChange={(event) => setOpening({ ...opening, quantity: event.target.value.trim() })} pattern={QUANTITY} required value={opening.quantity} />
              </label>
              <label className={LABEL}>{t.threshold}
                <input className="form-control" inputMode="decimal" onChange={(event) => setOpening({ ...opening, threshold: event.target.value.trim() })} pattern={QUANTITY} value={opening.threshold} />
              </label>
            </div>
            <button className="primary-button justify-self-start" disabled={busy} type="submit">{busy && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}{t.start}</button>
          </form>
        ) : <p className="text-sm text-slate-500">{t.notTrackedReadOnly}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge tone={STOCK_BADGE[stock.status]}>{stockLabel(stock, isArabic)}</StatusBadge>
            <span className="text-sm text-slate-600">{t.balance}: <b className="text-slate-900">{stock.quantity} {unitName}</b></span>
            <span className="text-sm text-slate-600">{t.lowLevel}: <b className="text-slate-900">{stock.lowStockThreshold ?? t.none}</b></span>
          </div>

          {canAdjust && (
            <>
              <form className="grid gap-3 rounded-xl bg-slate-50 p-3" onSubmit={submitChange}>
                <p className="text-sm font-bold text-slate-700">{t.adjust}</p>
                <div className="flex gap-2" role="group" aria-label={t.adjust}>
                  {(['add', 'remove'] as const).map((value) => (
                    <button
                      aria-pressed={direction === value}
                      className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-bold ${direction === value ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600'}`}
                      key={value}
                      onClick={() => { setDirection(value); setChange({ ...change, reason: value === 'add' ? 'RECEIVED' : 'DAMAGED' }); }}
                      type="button"
                    >
                      {value === 'add' ? <Plus aria-hidden="true" className="h-4 w-4" /> : <Minus aria-hidden="true" className="h-4 w-4" />}
                      {value === 'add' ? t.add : t.remove}
                    </button>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={LABEL}>{t.quantity}
                    <input className="form-control" inputMode="decimal" onChange={(event) => setChange({ ...change, quantity: event.target.value.trim() })} pattern={QUANTITY} required value={change.quantity} />
                  </label>
                  <label className={LABEL}>{t.reason}
                    <select className="form-control" onChange={(event) => setChange({ ...change, reason: event.target.value as StockReason })} value={change.reason}>
                      {reasons.map((reason) => <option key={reason} value={reason}>{reasonLabel(reason, isArabic)}</option>)}
                    </select>
                  </label>
                </div>
                <label className={LABEL}>{change.reason === 'OTHER' ? t.noteRequired : t.note}
                  <input className="form-control" maxLength={300} onChange={(event) => setChange({ ...change, note: event.target.value })} required={change.reason === 'OTHER'} value={change.note} />
                </label>
                <button className="primary-button justify-self-start" disabled={busy} type="submit">{busy && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}{t.save}</button>
              </form>

              <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void run(() => catalogApi.setThreshold(productId, threshold.trim() || null)); }}>
                <label className={`${LABEL} min-w-48 flex-1`}>{t.threshold}
                  <input className="form-control" inputMode="decimal" onChange={(event) => setThreshold(event.target.value)} pattern={QUANTITY} value={threshold} />
                </label>
                <button className={BUTTON} disabled={busy} type="submit">{t.saveThreshold}</button>
              </form>
            </>
          )}

          <div className="grid gap-2">
            <p className="text-sm font-bold text-slate-700">{t.history}</p>
            {history.state === 'loading' ? (
              <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
                <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin text-slate-400" />{t.loadingHistory}
              </p>
            ) : history.state === 'failed' ? (
              <div className="flex flex-wrap items-center gap-3">
                <InlineAlert message={t.historyFailed} />
                <button className={BUTTON} onClick={() => void loadMovements()} type="button">{t.retry}</button>
              </div>
            ) : history.items.length === 0 ? (
              <p className="text-sm text-slate-500">{t.noHistory}</p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {history.items.map((movement) => (
                  <li className="grid gap-1 px-3 py-2 text-sm sm:grid-cols-[1fr_auto]" key={movement.id}>
                    <span>
                      <b className="text-slate-900">{reasonLabel(movement.reason, isArabic)}</b>
                      {movement.note && <span className="text-slate-500"> — {movement.note}</span>}
                      <span className="block text-xs text-slate-500">
                        {movementTime(movement.createdAt, isArabic, timeZone)}{movement.actor.name ? ` · ${t.by} ${movement.actor.name}` : ''}
                      </span>
                    </span>
                    <span className="font-mono text-slate-700" dir="ltr">
                      {movement.delta.startsWith('-') ? movement.delta : `+${movement.delta}`} → {movement.balanceAfter}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
