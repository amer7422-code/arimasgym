import { Stepper } from '../../shared/ui/Stepper';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LoaderCircle } from 'lucide-react';
import { AppIcon } from '../../shared/ui/AppIcon';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { ApiError, apiRequest } from '../../api/client';
import { formatDate } from '../../shared/formatters';

// SUB-POINTS-01: the points card on the member's file. It shows the balance, the free days it buys, the next points
// to end and the last 50 changes. Swapping points for free days and changing them by hand each show only with their
// permission (the server says which in canRedeem and canAdjust). Nothing shows while rewards and points are off and
// the member has never had any.

export type PointEntry = {
  id: string;
  kind: 'SALE' | 'VISIT' | 'ADJUST' | 'INVITE' | 'RETURN' | 'REDEEM' | 'DISCOUNT' | 'EXPIRE' | 'REVERSE';
  points: number;
  earnedOn: string;
  expiresOn: string | null;
  reason: string | null;
  subscriptionId: string | null;
  createdAt: string;
};

export type MemberPoints = {
  enabled: boolean;
  balance: number;
  pointsPerFreeDay: number;
  expiryDays: number;
  freeDaysAvailable: number;
  nextExpiry: { points: number; on: string } | null;
  canRedeem: boolean;
  canAdjust: boolean;
  /** The active "points = amount" rates, one a currency. */
  discountRates: { currency: string; amount: string; points: number }[];
  entries: PointEntry[];
};

const EMPTY: MemberPoints = {
  enabled: false, balance: 0, pointsPerFreeDay: 100, expiryDays: 365, freeDaysAvailable: 0, nextExpiry: null,
  canRedeem: false, canAdjust: false, discountRates: [], entries: [],
};

/** Reads the points answer; anything without a balance and a list of changes counts as no points, so the file still shows. */
export function asMemberPoints(value: unknown): MemberPoints {
  const v = value as Partial<MemberPoints> | null;
  if (!v || typeof v.balance !== 'number' || !Array.isArray(v.entries)) return EMPTY;
  return { ...EMPTY, ...v, discountRates: Array.isArray(v.discountRates) ? v.discountRates : [] } as MemberPoints;
}

/** What points are worth at a rate, rounded down to the cent, as the server counts it. */
export function pointsWorth(points: number, rate: { amount: string; points: number }): string {
  const cents = Math.round(Number(rate.amount) * 100);
  return (Math.floor((points * cents) / rate.points) / 100).toFixed(2);
}

const panel = 'space-y-3 border-t border-slate-100 pt-4';
const smallButton = 'inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50';

/** What a change line says, in the reader's language. */
export function entryLabel(entry: PointEntry, isArabic: boolean): string {
  const t = texts(isArabic);
  if (entry.kind === 'REDEEM') return t.redeemLine(entry.reason ?? '');
  if (entry.kind === 'ADJUST') return entry.reason ? `${t.kinds.ADJUST}: ${entry.reason}` : t.kinds.ADJUST;
  if (entry.kind === 'DISCOUNT') return entry.reason ? `${t.kinds.DISCOUNT}: ${entry.reason}` : t.kinds.DISCOUNT;
  return t.kinds[entry.kind];
}

export function MemberPointsPanel({ memberId, isArabic, onChanged }: { memberId: string; isArabic: boolean; onChanged?: () => void }) {
  const t = texts(isArabic);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [data, setData] = useState<MemberPoints | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'none' | 'redeem' | 'adjust'>('none');
  const [days, setDays] = useState('1');
  const [points, setPoints] = useState('0');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const base = `/members/${encodeURIComponent(memberId)}/points`;

  const load = useCallback(async () => {
    try {
      setData(asMemberPoints(await apiRequest<unknown>(base)));
      setError(null);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.failed);
    }
  }, [base, t.failed]);

  useEffect(() => { void load(); }, [load]);

  if (data && !data.enabled && data.balance === 0 && data.entries.length === 0) return null;

  async function redeem(event: FormEvent) {
    event.preventDefault();
    if (!data) return;
    const count = Math.max(1, Math.round(Number(days) || 1));
    const cost = count * data.pointsPerFreeDay;
    const ok = await askConfirm({ title: t.redeemAsk(count, cost), message: t.redeemNote, confirmLabel: t.redeemVerb });
    if (!ok) return;
    setBusy(true);
    setDone(null);
    try {
      setData(asMemberPoints(await apiRequest<unknown>(`${base}/redeem`, { method: 'POST', body: { days: count } })));
      setMode('none');
      setDone(t.redeemed(count));
      onChanged?.();
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.failed);
    } finally {
      setBusy(false);
    }
  }

  async function adjust(event: FormEvent) {
    event.preventDefault();
    const change = Math.round(Number(points) || 0);
    if (!change || reason.trim().length < 3) {
      setError(t.adjustNeeds);
      return;
    }
    setBusy(true);
    setDone(null);
    try {
      setData(asMemberPoints(await apiRequest<unknown>(`${base}/adjust`, { method: 'POST', body: { points: change, reason: reason.trim() } })));
      setMode('none');
      setPoints('0');
      setReason('');
      setDone(t.adjusted);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={panel} data-member-points>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1 text-sm font-bold text-slate-800"><AppIcon className="inline-flex" iconClassName="h-4 w-4" name="pointsSettings" />{t.title}</p>
        {data && mode === 'none' && (
          <div className="flex gap-2">
            {data.canRedeem && data.enabled && data.freeDaysAvailable > 0 && <button className={smallButton} onClick={() => { setMode('redeem'); setDays('1'); setError(null); }} type="button">{t.redeem}</button>}
            {data.canAdjust && data.enabled && <button className={smallButton} onClick={() => { setMode('adjust'); setError(null); }} type="button">{t.adjust}</button>}
          </div>
        )}
      </div>

      {data === null && !error ? <LoaderCircle className="h-5 w-5 animate-spin text-slate-400" aria-hidden="true" /> : data && (
        <>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="text-2xl font-black tabular-nums text-slate-950" data-points-balance>{data.balance}</span>
            <span className="text-sm text-slate-600">{t.freeDays(data.freeDaysAvailable)}</span>
            {data.nextExpiry && <span className="text-xs text-amber-700">{t.nextExpiry(data.nextExpiry.points, formatDate(data.nextExpiry.on, locale))}</span>}
          </div>
          {!data.enabled && <p className="text-xs text-slate-500">{t.off}</p>}

          {mode === 'redeem' && (
            <form className="grid gap-2 rounded-2xl bg-slate-50 p-3" onSubmit={redeem}>
              <label className="grid max-w-xs gap-1 text-sm font-bold text-slate-700">{t.days}
                <Stepper><input className="form-control" inputMode="numeric" max={Math.min(365, data.freeDaysAvailable)} min={1} name="redeemDays" onChange={(e) => setDays(e.target.value)} type="number" value={days} /></Stepper>
                <span className="text-xs font-normal text-slate-500">{t.cost(Math.max(1, Math.round(Number(days) || 1)) * data.pointsPerFreeDay)}</span>
              </label>
              <div className="flex gap-2">
                <button className="primary-button" disabled={busy} type="submit">{t.redeemVerb}</button>
                <button className={smallButton} onClick={() => setMode('none')} type="button">{t.close}</button>
              </div>
            </form>
          )}

          {mode === 'adjust' && (
            <form className="grid gap-2 rounded-2xl bg-slate-50 p-3 sm:grid-cols-2" onSubmit={adjust}>
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.change}
                <Stepper><input className="form-control" inputMode="numeric" max={100000} min={-100000} name="adjustPoints" onChange={(e) => setPoints(e.target.value)} type="number" value={points} /></Stepper>
                <span className="text-xs font-normal text-slate-500">{t.changeHint}</span>
              </label>
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.reason}
                <input className="form-control" maxLength={300} name="adjustReason" onChange={(e) => setReason(e.target.value)} value={reason} />
              </label>
              <div className="flex gap-2 sm:col-span-2">
                <button className="primary-button" disabled={busy} type="submit">{t.save}</button>
                <button className={smallButton} onClick={() => setMode('none')} type="button">{t.close}</button>
              </div>
            </form>
          )}

          {data.entries.length === 0 ? <p className="text-sm text-slate-500">{t.none}</p> : (
            <ul className="space-y-1 text-sm">
              {data.entries.slice(0, 8).map((entry) => (
                <li className="flex items-start justify-between gap-3" key={entry.id}>
                  <span className="text-slate-700">{entryLabel(entry, isArabic)}<span className="ms-2 text-xs text-slate-400">{formatDate(entry.createdAt, locale)}</span></span>
                  <span className={`shrink-0 font-bold tabular-nums ${entry.points > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{entry.points > 0 ? `+${entry.points}` : entry.points}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
      {done && <p className="text-sm text-emerald-700" role="status">{done}</p>}
    </div>
  );
}

function texts(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    title: p('نقاط المكافآت', 'Reward points'),
    failed: p('تعذر تحميل النقاط.', 'Could not load the points.'),
    off: p('المكافآت والنقاط مطفأة الآن، فلا يكسب العضو نقاطاً ولا يستبدلها.', 'Rewards and points are off now, so the member earns and swaps nothing.'),
    none: p('لا حركة نقاط بعد.', 'No points yet.'),
    redeem: p('استبدال', 'Swap'),
    adjust: p('تعديل', 'Change'),
    close: p('إغلاق', 'Close'),
    save: p('حفظ', 'Save'),
    days: p('الأيام المجانية', 'Free days'),
    cost: (n: number) => p(`تكلفتها ${n} نقطة`, `They cost ${n} points`),
    freeDays: (n: number) => p(`تكفي لـ ${n} يوم مجاني`, `Enough for ${n} free days`),
    nextExpiry: (n: number, on: string) => p(`تنتهي ${n} نقطة في ${on}`, `${n} points end on ${on}`),
    redeemVerb: p('استبدال', 'Swap'),
    redeemAsk: (days: number, cost: number) => p(`استبدال ${cost} نقطة بـ ${days} يوم مجاني؟`, `Swap ${cost} points for ${days} free days?`),
    redeemNote: p('تُضاف الأيام إلى نهاية الاشتراك الساري الآن.', 'The days are added to the end of the subscription running now.'),
    redeemed: (n: number) => p(`أُضيف ${n} يوم إلى الاشتراك.`, `${n} days were added to the subscription.`),
    change: p('النقاط', 'Points'),
    changeHint: p('موجب للإضافة وسالب للخصم.', 'Positive to add, negative to take away.'),
    reason: p('السبب', 'Reason'),
    adjustNeeds: p('اكتب عدد نقاط غير الصفر وسبباً من 3 أحرف على الأقل.', 'Enter points other than 0 and a reason of at least 3 letters.'),
    adjusted: p('عُدّلت النقاط.', 'Points changed.'),
    redeemLine: (days: string) => p(`استبدال بـ ${days} يوم مجاني`, `Swapped for ${days} free days`),
    kinds: {
      SALE: p('بيع باقة', 'Package sale'),
      VISIT: p('زيارة', 'Visit'),
      ADJUST: p('تعديل يدوي', 'Changed by hand'),
      REDEEM: p('استبدال', 'Swap'),
      EXPIRE: p('انتهاء المدة', 'Ended'),
      REVERSE: p('سحب عند إلغاء الاشتراك', 'Taken back on cancel'),
      INVITE: p('دعوة صديق', 'Invited a friend'),
      RETURN: p('إعادة خصم عند إلغاء الاشتراك', 'Given back on cancel'),
      DISCOUNT: p('خصم من سعر اشتراك', 'Taken off a price'),
    },
  };
}
