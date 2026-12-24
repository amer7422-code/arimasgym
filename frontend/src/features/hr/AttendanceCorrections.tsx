import { Monogram } from '../../shared/ui/Shapes';
import { useState, type FormEvent } from 'react';
import { Check, X } from 'lucide-react';
import { Send } from '../../shared/ui/solidGlyphs';
import { askText } from '../../shared/ui/ConfirmDialog';
import { apiRequest } from '../../api/client';
import { formatDate, formatTime } from '../../shared/formatters';
import { errorText, type AttendanceCorrection, type AttendanceEvent, type CorrectionAction } from './hrShared';

// HR-SHIFTS-03: anything about the past is a correction. A request about one's own record, or one made by someone
// who may only record, waits for a decision by someone else with "correct attendance"; the server enforces both.

type FormProps = {
  isArabic: boolean;
  branchId: string;
  employeeProfileId: string;
  employeeName: string;
  workDate: string;
  events: AttendanceEvent[];
  timeZone: string;
  onDone: (message: string) => void;
  onCancel: () => void;
};

/** "2026-12-17T09:05" typed in the browser, read as the device's own clock. */
function localInputToIso(value: string): string | null {
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

export function AttendanceCorrectionForm({ isArabic, branchId, employeeProfileId, employeeName, workDate, events, timeZone, onDone, onCancel }: FormProps) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [action, setAction] = useState<CorrectionAction>(events.length ? 'MOVE' : 'ADD');
  const [type, setType] = useState<'IN' | 'OUT'>('IN');
  const [eventId, setEventId] = useState(events[0]?.id ?? '');
  const [when, setWhen] = useState(`${workDate}T09:00`);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const occurredAt = action === 'VOID' ? undefined : localInputToIso(when);
    if (action !== 'VOID' && !occurredAt) { setError(pick('اختر الوقت.', 'Choose the time.')); return; }
    setBusy(true); setError(null);
    try {
      const saved = await apiRequest<AttendanceCorrection>('/hr/attendance/corrections', {
        method: 'POST',
        body: {
          branchId, employeeProfileId, action, reason: reason.trim(),
          ...(action === 'ADD' ? { type, occurredAt } : {}),
          ...(action === 'MOVE' ? { eventId, occurredAt } : {}),
          ...(action === 'VOID' ? { eventId } : {}),
        },
      });
      onDone(saved.status === 'APPROVED'
        ? pick('طُبّق التصحيح على السجل.', 'The correction is applied.')
        : pick('أُرسل طلب التصحيح وينتظر قرار مدير آخر.', 'The correction request is waiting for another manager to decide.'));
    } catch (e) {
      setError(errorText(e, pick('تعذر إرسال التصحيح.', 'Could not send the correction.')));
    } finally {
      setBusy(false);
    }
  }

  const eventLabel = (e: AttendanceEvent) => `${e.type === 'IN' ? pick('حضور', 'In') : pick('انصراف', 'Out')} ${formatTime(e.occurredAt, locale, timeZone)}`;

  return (
    <form className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-sm" onSubmit={(e) => void submit(e)}>
      <p className="font-bold">{pick(`تصحيح سجل ${employeeName} ليوم ${workDate}`, `Correct ${employeeName}'s record for ${workDate}`)}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1"><span>{pick('نوع التصحيح', 'Correction')}</span>
          <select className="form-control" onChange={(e) => setAction(e.target.value as CorrectionAction)} value={action}>
            <option value="ADD">{pick('إضافة بصمة ناقصة', 'Add a missing punch')}</option>
            {events.length > 0 && <option value="MOVE">{pick('تغيير وقت بصمة', 'Change a punch time')}</option>}
            {events.length > 0 && <option value="VOID">{pick('إلغاء بصمة خاطئة', 'Cancel a wrong punch')}</option>}
          </select>
        </label>
        {action === 'ADD' && <label className="space-y-1"><span>{pick('البصمة', 'Punch')}</span>
          <select className="form-control" onChange={(e) => setType(e.target.value as 'IN' | 'OUT')} value={type}><option value="IN">{pick('حضور', 'Clock-in')}</option><option value="OUT">{pick('انصراف', 'Clock-out')}</option></select>
        </label>}
        {action !== 'ADD' && <label className="space-y-1"><span>{pick('البصمة', 'Punch')}</span>
          <select className="form-control" onChange={(e) => setEventId(e.target.value)} value={eventId}>{events.map((e) => <option key={e.id} value={e.id}>{eventLabel(e)}</option>)}</select>
        </label>}
        {action !== 'VOID' && <label className="space-y-1"><span>{pick('الوقت الصحيح (بتوقيت جهازك)', 'Right time (your device clock)')}</span>
          <input className="form-control" onChange={(e) => setWhen(e.target.value)} required type="datetime-local" value={when} />
        </label>}
      </div>
      <label className="block space-y-1"><span>{pick('السبب', 'Reason')}</span>
        <input className="form-control" maxLength={300} minLength={3} onChange={(e) => setReason(e.target.value)} required value={reason} />
      </label>
      {error && <p className="text-rose-700" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button className="primary-button" disabled={busy} type="submit"><Send className="h-4 w-4" />{pick('إرسال', 'Send')}</button>
        <button className="secondary-button" disabled={busy} onClick={onCancel} type="button">{pick('إلغاء', 'Cancel')}</button>
      </div>
    </form>
  );
}

type ListProps = {
  isArabic: boolean;
  corrections: AttendanceCorrection[];
  timeZone: string;
  canDecide: boolean;
  currentUserId: string | null;
  onChanged: (message: string) => Promise<void>;
};

export function PendingCorrections({ isArabic, corrections, timeZone, canDecide, currentUserId, onChanged }: ListProps) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(c: AttendanceCorrection, decision: 'approve' | 'reject') {
    const note = decision === 'reject' ? await askText({ title: pick('رفض طلب التصحيح؟', 'Reject this correction?'), label: pick('سبب الرفض (اختياري)', 'Reason (optional)'), tone: 'danger', confirmLabel: pick('رفض', 'Reject') }) : '';
    if (note === null) return;
    setBusyId(c.id); setError(null);
    try {
      await apiRequest(`/hr/attendance/corrections/${c.id}/${decision}`, { method: 'POST', body: note ? { note } : {} });
      await onChanged(decision === 'approve' ? pick('اعتُمد التصحيح.', 'Correction approved.') : pick('رُفض التصحيح.', 'Correction rejected.'));
    } catch (e) {
      setError(errorText(e, pick('تعذر حفظ القرار.', 'Could not save the decision.')));
    } finally {
      setBusyId(null);
    }
  }

  const describe = (c: AttendanceCorrection) => {
    const at = (iso: string | null) => (iso ? `${formatDate(iso, locale, { dateStyle: 'short', timeZone })} ${formatTime(iso, locale, timeZone)}` : '');
    const punch = (t: 'IN' | 'OUT' | null) => (t === 'OUT' ? pick('انصراف', 'clock-out') : pick('حضور', 'clock-in'));
    if (c.action === 'ADD') return pick(`إضافة ${punch(c.type)} في ${at(c.occurredAt)}`, `Add a ${punch(c.type)} at ${at(c.occurredAt)}`);
    if (c.action === 'MOVE') return pick(`نقل ${punch(c.eventType)} من ${at(c.eventAt)} إلى ${at(c.occurredAt)}`, `Move a ${punch(c.eventType)} from ${at(c.eventAt)} to ${at(c.occurredAt)}`);
    return pick(`إلغاء ${punch(c.eventType)} ${at(c.eventAt)}`, `Cancel the ${punch(c.eventType)} at ${at(c.eventAt)}`);
  };

  if (corrections.length === 0) return null;
  return (
    <section className="space-y-3 rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-extrabold">{pick(`طلبات تصحيح تنتظر القرار (${corrections.length})`, `Corrections waiting for a decision (${corrections.length})`)}</h2>
      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      <ul className="space-y-2">
        {corrections.map((c) => {
          const own = c.requestedById === currentUserId;
          return (
            <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 text-sm" key={c.id}>
              <div>
                <p className="person-name font-bold"><Monogram name={c.employeeName} /><span>{c.employeeName}: {describe(c)}</span></p>
                <p className="text-xs text-slate-500">{pick('السبب', 'Reason')}: {c.reason} · {pick('طلبه', 'Asked by')} {c.requestedByName ?? '—'}</p>
              </div>
              {canDecide && !own && <div className="flex gap-2">
                <button className="primary-button" disabled={busyId === c.id} onClick={() => void decide(c, 'approve')} type="button"><Check className="h-4 w-4" />{pick('اعتماد', 'Approve')}</button>
                <button className="secondary-button" disabled={busyId === c.id} onClick={() => void decide(c, 'reject')} type="button"><X className="h-4 w-4" />{pick('رفض', 'Reject')}</button>
              </div>}
              {canDecide && own && <span className="text-xs text-slate-500">{pick('طلبك ينتظر مديراً آخر.', 'Your request waits for another manager.')}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
