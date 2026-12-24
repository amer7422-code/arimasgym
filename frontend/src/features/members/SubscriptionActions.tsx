import { ReasonChips } from '../../shared/financialReasons';
import { useState, type FormEvent } from 'react';
import { PlayCircle, UserCheck, Ban, Pencil } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';

// MEM-ADD-003: per-subscription actions beyond freeze and cancel. Each button shows only with its permission;
// the server checks again.
type Mode = 'edit' | 'seller' | 'suspend' | null;
type Person = { id: string; name: string };
type Options = { sellers: Person[]; trainers: (Person & { activeMembers: number; capacity: number })[]; settings: { sources: string[] } };
export type SubscriptionDetail = { startDate: string; trainerId: string | null; sellerId: string | null; source: string | null; preferredTime: string | null; trainerNote: string | null };

type Props = {
  subscriptionId: string;
  state: string;
  // From the member profile (member.read), so opening the edit needs no finance permission.
  detail: SubscriptionDetail;
  branchId: string | null;
  isArabic: boolean;
  canEdit: boolean;
  canChangeSeller: boolean;
  canActivate: boolean;
  disabled: boolean;
  onDone: () => Promise<void>;
};

const small = 'rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold';

function messageOf(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

export default function SubscriptionActions(props: Props) {
  const { subscriptionId, state, branchId, isArabic, canEdit, canChangeSeller, canActivate, disabled, onDone, detail } = props;
  const [mode, setMode] = useState<Mode>(null);
  const [options, setOptions] = useState<Options | null>(null);
  const [form, setForm] = useState({ trainerId: '', source: '', preferredTime: '', trainerNote: '', startDate: '', sellerId: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = {
    edit: isArabic ? 'تعديل' : 'Edit',
    seller: isArabic ? 'تغيير البائع' : 'Change seller',
    suspend: isArabic ? 'إيقاف' : 'Suspend',
    resume: isArabic ? 'إعادة التفعيل' : 'Reactivate',
    trainer: isArabic ? 'المدرب' : 'Trainer',
    noTrainer: isArabic ? 'بدون مدرب' : 'No trainer',
    source: isArabic ? 'المصدر' : 'Source',
    time: isArabic ? 'الوقت المفضل' : 'Preferred time',
    times: { '': isArabic ? 'غير محدد' : 'Not set', MORNING: isArabic ? 'صباحاً' : 'Morning', AFTERNOON: isArabic ? 'ظهراً' : 'Afternoon', EVENING: isArabic ? 'مساءً' : 'Evening' } as Record<string, string>,
    note: isArabic ? 'ملاحظة للمدرب' : 'Note for the trainer',
    startDate: isArabic ? 'تاريخ البداية' : 'Start date',
    startHint: isArabic ? 'يتغير قبل أول حضور أو تجميد فقط، وتبقى المدة كما هي.' : 'Changes only before the first entry or freeze; the length stays.',
    reason: isArabic ? 'السبب' : 'Reason',
    reasonRequired: isArabic ? 'السبب (مطلوب)' : 'Reason (required)',
    suspendHint: isArabic ? 'الاشتراك الموقوف لا يسمح بالدخول، ولا تُضاف أيامه عند إعادة التفعيل.' : 'A suspended subscription gives no entry, and its days are not added back on reactivation.',
    save: isArabic ? 'حفظ' : 'Save',
    back: isArabic ? 'رجوع' : 'Back',
    loading: isArabic ? 'جارٍ التحميل…' : 'Loading…',
    failed: isArabic ? 'تعذر تنفيذ الإجراء.' : 'Could not complete the action.',
  };

  async function open(next: Mode) {
    setError(null);
    setMode(next);
    setForm((current) => ({ ...current, reason: '' }));
    if (next === 'suspend' || !branchId) return;
    setForm({ trainerId: detail.trainerId ?? '', source: detail.source ?? '', preferredTime: detail.preferredTime ?? '', trainerNote: detail.trainerNote ?? '', startDate: detail.startDate, sellerId: detail.sellerId ?? '', reason: '' });
    try {
      if (!options) setOptions(await apiRequest<Options>(`/enrollments/options?branchId=${encodeURIComponent(branchId)}`));
    } catch (reason) {
      setError(messageOf(reason, t.failed));
    }
  }

  async function run(path: string, method: 'PATCH' | 'POST', body: object) {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(path, { method, body });
      setMode(null);
      await onDone();
    } catch (reason) {
      setError(messageOf(reason, t.failed));
    } finally {
      setBusy(false);
    }
  }

  function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body: Record<string, string | null> = {};
    if (form.trainerId !== (detail.trainerId ?? '')) body.trainerId = form.trainerId || null;
    if (form.source !== (detail.source ?? '')) body.source = form.source;
    if (form.preferredTime !== (detail.preferredTime ?? '')) body.preferredTime = form.preferredTime || null;
    if (form.trainerNote !== (detail.trainerNote ?? '')) body.trainerNote = form.trainerNote;
    if (form.startDate && form.startDate !== detail.startDate) {
      body.startDate = form.startDate;
      body.reason = form.reason.trim();
    }
    if (Object.keys(body).length === 0) {
      setMode(null);
      return;
    }
    void run(`/subscriptions/${subscriptionId}`, 'PATCH', body);
  }

  const live = state !== 'CANCELLED' && state !== 'EXPIRED';
  const datesMovable = state === 'UPCOMING' || state === 'ACTIVE';
  const startChanged = form.startDate !== '' && form.startDate !== detail.startDate;
  const patch = (next: Partial<typeof form>) => setForm((current) => ({ ...current, ...next }));

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {canEdit && live && <button className={small} disabled={disabled || busy} onClick={() => void open('edit')} type="button"><Pencil className="me-1 inline h-4 w-4" />{t.edit}</button>}
        {canChangeSeller && state !== 'CANCELLED' && <button className={small} disabled={disabled || busy} onClick={() => void open('seller')} type="button"><UserCheck className="me-1 inline h-4 w-4" />{t.seller}</button>}
        {canActivate && (state === 'ACTIVE' || state === 'UPCOMING') && <button className={`${small} text-amber-800`} disabled={disabled || busy} onClick={() => void open('suspend')} type="button"><Ban className="me-1 inline h-4 w-4" />{t.suspend}</button>}
        {canActivate && state === 'SUSPENDED' && <button className={small} disabled={disabled || busy} onClick={() => void run(`/subscriptions/${subscriptionId}/resume`, 'POST', {})} type="button"><PlayCircle className="me-1 inline h-4 w-4" />{t.resume}</button>}
      </div>

      {mode === 'edit' && (
        !options ? <p className="mt-3 text-xs text-slate-500">{error ? null : t.loading}</p> : (
          <form className="mt-3 grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-2" onSubmit={saveEdit}>
            <label className="space-y-1"><span className="block text-xs font-bold">{t.trainer}</span>
              <select className="form-control" onChange={(e) => patch({ trainerId: e.target.value })} value={form.trainerId}>
                <option value="">{t.noTrainer}</option>
                {options.trainers.map((tr) => <option key={tr.id} value={tr.id}>{tr.name} ({tr.activeMembers}/{tr.capacity})</option>)}
              </select>
            </label>
            <label className="space-y-1"><span className="block text-xs font-bold">{t.source}</span>
              <select className="form-control" onChange={(e) => patch({ source: e.target.value })} value={form.source}>
                <option value="">—</option>
                {[...new Set([...(form.source ? [form.source] : []), ...options.settings.sources])].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="space-y-1"><span className="block text-xs font-bold">{t.time}</span>
              <select className="form-control" onChange={(e) => patch({ preferredTime: e.target.value })} value={form.preferredTime}>
                {Object.entries(t.times).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            {datesMovable && (
              <label className="space-y-1"><span className="block text-xs font-bold">{t.startDate}</span>
                <input className="form-control" onChange={(e) => patch({ startDate: e.target.value })} type="date" value={form.startDate} />
                <span className="block text-xs text-slate-500">{t.startHint}</span>
              </label>
            )}
            <label className="space-y-1 sm:col-span-2"><span className="block text-xs font-bold">{t.note}</span>
              <textarea className="form-control min-h-16" maxLength={500} onChange={(e) => patch({ trainerNote: e.target.value })} value={form.trainerNote} />
            </label>
            {startChanged && (
              <label className="space-y-1 sm:col-span-2"><span className="block text-xs font-bold">{t.reasonRequired}</span>
                <input className="form-control" maxLength={300} minLength={3} onChange={(e) => patch({ reason: e.target.value })} required value={form.reason} />
              </label>
            )}
            <div className="flex gap-2 sm:col-span-2"><button className="primary-button" disabled={busy} type="submit">{t.save}</button><button className={small} onClick={() => setMode(null)} type="button">{t.back}</button></div>
          </form>
        )
      )}

      {mode === 'seller' && (
        !options ? <p className="mt-3 text-xs text-slate-500">{error ? null : t.loading}</p> : (
          <form className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3" onSubmit={(e) => { e.preventDefault(); void run(`/subscriptions/${subscriptionId}/seller`, 'POST', { sellerId: form.sellerId, reason: form.reason.trim() }); }}>
            <label className="block space-y-1"><span className="text-xs font-bold">{t.seller}</span>
              <select className="form-control" onChange={(e) => patch({ sellerId: e.target.value })} required value={form.sellerId}>
                <option value="">—</option>
                {options.sellers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1"><span className="text-xs font-bold">{t.reasonRequired}</span><input className="form-control" maxLength={300} minLength={3} onChange={(e) => patch({ reason: e.target.value })} required value={form.reason} /></label>
            <ReasonChips disabled={busy} isArabic={isArabic} list="sellerChangeReasons" onPick={(reason) => patch({ reason })} />
            <div className="flex gap-2"><button className="primary-button" disabled={busy || !form.sellerId || form.sellerId === detail.sellerId || form.reason.trim().length < 3} type="submit">{t.save}</button><button className={small} onClick={() => setMode(null)} type="button">{t.back}</button></div>
          </form>
        )
      )}

      {mode === 'suspend' && (
        <form className="mt-3 space-y-2 rounded-xl bg-amber-50 p-3" onSubmit={(e) => { e.preventDefault(); void run(`/subscriptions/${subscriptionId}/suspend`, 'POST', { reason: form.reason.trim() }); }}>
          <p className="text-xs text-amber-900">{t.suspendHint}</p>
          <label className="block space-y-1"><span className="text-xs font-bold">{t.reasonRequired}</span><input className="form-control" maxLength={300} minLength={3} onChange={(e) => patch({ reason: e.target.value })} required value={form.reason} /></label>
          <div className="flex gap-2"><button className="rounded-xl bg-amber-700 px-4 py-2 text-xs font-bold text-white" disabled={busy || form.reason.trim().length < 3} type="submit">{t.suspend}</button><button className={`${small} bg-white`} onClick={() => setMode(null)} type="button">{t.back}</button></div>
        </form>
      )}

      {error && <p className="mt-2 text-xs text-rose-700" role="alert">{error}</p>}
    </>
  );
}
