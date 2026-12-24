import { LevelBar } from '../../shared/ui/Shapes';
import { useCallback, useEffect, useState } from 'react';
import { LoaderCircle, RotateCcw } from 'lucide-react';
import { Gift } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { newIdempotencyKey } from '../hr/hrShared';
import { BLOCK_LABELS, errorText, query, type MemberServiceBalances, type ServiceUse } from './servicesShared';

// SRV-01: the member file's free services: what each live subscription includes, what is left, and the recent uses.
// "Record a use" is shown to service.redeem (reception and the branch manager) when the Settings button is on; it is
// refused by the server when the subscription is frozen, ended, at another branch or used up. A branch manager may
// undo a use once, with a reason. Nothing shows while services are off or the member has no included services.

type Props = { isArabic: boolean; memberId: string; branchId: string | null; onChanged?: () => void };

export default function ServiceBalancesPanel({ isArabic, memberId, branchId, onChanged }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [data, setData] = useState<MemberServiceBalances | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [reversing, setReversing] = useState<ServiceUse | null>(null);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!branchId) return;
    try {
      setData(await apiRequest<MemberServiceBalances>(`/members/${memberId}/service-balances${query({ branchId })}`));
      setError(null);
    } catch (reason) {
      setError(errorText(reason, pick('تعذر تحميل أرصدة الخدمات.', 'Could not load service balances.')));
    }
  }, [memberId, branchId]);

  useEffect(() => { void load(); }, [load]);

  async function redeem(subscriptionId: string, serviceId: string, name: string) {
    if (!branchId) return;
    setBusy(`${subscriptionId}:${serviceId}`);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/subscriptions/${subscriptionId}/service-uses`, {
        method: 'POST',
        body: { serviceId, branchId, ...(note.trim() ? { note: note.trim() } : {}) },
        headers: { 'Idempotency-Key': newIdempotencyKey() },
      });
      setNote('');
      setNotice(pick(`سُجّل استخدام ${name}.`, `${name} use recorded.`));
      await load();
      onChanged?.();
    } catch (reason) {
      setError(errorText(reason, pick('تعذر تسجيل الاستخدام.', 'Could not record the use.')));
    } finally {
      setBusy(null);
    }
  }

  async function reverse() {
    if (!reversing) return;
    setBusy(reversing.id);
    setError(null);
    try {
      await apiRequest(`/service-uses/${reversing.id}/reverse`, { method: 'POST', body: { reason: reason.trim() } });
      setNotice(pick(`أُلغي استخدام ${reversing.serviceName} وعاد الرصيد.`, `${reversing.serviceName} use undone; the unit is back.`));
      setReversing(null);
      setReason('');
      await load();
      onChanged?.();
    } catch (reason) {
      setError(errorText(reason, pick('تعذر إلغاء الاستخدام.', 'Could not undo the use.')));
    } finally {
      setBusy(null);
    }
  }

  if (!data || !data.enabled || data.subscriptions.length === 0) {
    return error ? <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p> : null;
  }

  const canRedeem = data.can.redeem && data.redeemOnProfile;
  const blockText = (code: string) => (BLOCK_LABELS[code] ? (isArabic ? BLOCK_LABELS[code].ar : BLOCK_LABELS[code].en) : code);
  const time = (iso: string) => new Date(iso).toLocaleString(isArabic ? 'ar' : 'en', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <section aria-label={pick('الخدمات المشمولة', 'Included services')} className="space-y-3 rounded-2xl border border-slate-200 p-4">
      <h3 className="flex items-center gap-2 font-extrabold"><Gift aria-hidden="true" className="h-4 w-4 text-slate-500" />{pick('الخدمات المشمولة', 'Included services')}</h3>
      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}
      {canRedeem && (
        <label className="grid gap-1 text-sm font-bold text-slate-700">{data.useNoteRequired ? pick('ملاحظة الاستخدام (إلزامية)', 'Use note (required)') : pick('ملاحظة الاستخدام (اختيارية)', 'Use note (optional)')}
          <input className="form-control" maxLength={300} onChange={(e) => setNote(e.target.value)} value={note} />
        </label>
      )}
      {data.subscriptions.map((sub) => (
        <div className="space-y-2" key={sub.subscriptionId}>
          <p className="text-sm font-bold text-slate-600">{sub.planName}</p>
          <ul className="grid gap-2">
            {sub.services.map((s) => (
              <li className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3" key={s.serviceId}>
                <span className="flex-1 font-bold">{s.name}</span>
                <span className="text-sm tabular-nums">{pick(`المتبقي ${s.remaining} من ${s.total}`, `${s.remaining} of ${s.total} left`)}{s.reserved ? pick(` · محجوز ${s.reserved}`, ` · ${s.reserved} held for bookings`) : ''}<LevelBar kind="left" max={s.total} value={s.remaining} /></span>
                {s.blockedReason && <span className="text-xs text-amber-700">{blockText(s.blockedReason)}</span>}
                {canRedeem && (
                  <button
                    className="secondary-button"
                    disabled={busy !== null || s.blockedReason !== null || (data.useNoteRequired && !note.trim())}
                    onClick={() => void redeem(sub.subscriptionId, s.serviceId, s.name)}
                    type="button"
                  >
                    {busy === `${sub.subscriptionId}:${s.serviceId}` && <LoaderCircle className="h-4 w-4 animate-spin" />}{pick('تسجيل استخدام', 'Record a use')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {data.recentUses.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-bold text-slate-600">{pick('آخر الاستخدامات', 'Recent uses')}</summary>
          <ul className="mt-2 grid gap-2">
            {data.recentUses.map((u) => (
              <li className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 p-2" key={u.id}>
                <span className={`flex-1 ${u.reversedAt ? 'text-slate-400 line-through' : ''}`}>{u.serviceName} · {time(u.usedAt)}{u.recordedByName ? ` · ${u.recordedByName}` : ''}{u.note ? ` · ${u.note}` : ''}</span>
                {u.reversedAt && <span className="text-xs text-slate-500">{pick('أُلغي', 'Undone')}{u.reversalReason ? `: ${u.reversalReason}` : ''}</span>}
                {!u.reversedAt && data.can.reverse && <button className="secondary-button" disabled={busy !== null} onClick={() => { setReversing(u); setReason(''); }} type="button"><RotateCcw className="h-4 w-4" />{pick('إلغاء', 'Undo')}</button>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {reversing && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
          <label className="grid gap-1 text-sm font-bold">{pick(`سبب إلغاء استخدام ${reversing.serviceName}`, `Why undo this ${reversing.serviceName} use`)}
            <input className="form-control" maxLength={300} minLength={3} onChange={(e) => setReason(e.target.value)} value={reason} />
          </label>
          <div className="flex gap-2">
            <button className="primary-button" disabled={busy !== null || reason.trim().length < 3} onClick={() => void reverse()} type="button">{pick('إلغاء الاستخدام وإرجاع الرصيد', 'Undo and return the unit')}</button>
            <button className="secondary-button" onClick={() => setReversing(null)} type="button">{pick('رجوع', 'Back')}</button>
          </div>
        </div>
      )}
    </section>
  );
}
