import { StatusBadge } from '../../shared/ui/StatusBadge';
import { ContactChannelMark, DateTile } from '../../shared/ui/Shapes';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LoaderCircle, Plus, RotateCcw, X } from 'lucide-react';
import { CheckCircle2, CalendarClock, PhoneCall, Printer, QrCode, HeartPulse, Download } from '../../shared/ui/solidGlyphs';
import { isShown, useScreenLayout } from '../../shared/screenLayout/screenLayouts';
import { askText } from '../../shared/ui/ConfirmDialog';
import MemberContactDialog from '../followUp/MemberContactDialog';
import PersonSteps from '../followUp/PersonSteps';
import { RESULTS, say, type ContactResult } from '../followUp/followUpShared';
import { ApiError, apiRequest } from '../../api/client';
import { formatDate, formatTime } from '../../shared/formatters';
import { CHANNELS, extrasText, GOALS, LEVELS, TIMES } from './EnrollmentExtras';
import { HEALTH_QUESTIONS } from './enrollmentForm';

// MEM-ADD-002: what the member profile shows besides subscriptions and payments: the permanent member code
// (QR and barcode), follow-ups and the sport and health profile. Each part shows only with its permission.

export type FollowUp = {
  id: string; memberId: string; memberNo: number; memberName: string; branchId: string; dueAt: string; channel: string;
  note: string | null; assignedTo: { id: string; name: string } | null; status: 'OPEN' | 'DONE' | 'CANCELLED';
  outcome: string | null; doneAt: string | null; doneBy: { id: string; name: string } | null; createdBy: { id: string; name: string }; createdAt: string;
  // FOLLOW-UP-01: what came of it, whether it was planned, and the steps that opened it.
  result?: string | null; planned?: boolean; memberPhone?: string | null; step?: { name: string; number: number; of: number; templateId: string | null } | null;
};

type Health = {
  goal: string | null; fitnessLevel: string | null; preferredTime: string | null; daysPerWeek: number | null; heightCm: number | null;
  weightKg: string | null; injuries: string | null; medicalConditions: string | null; medications: string | null; allergies: string | null;
  doctorClearance: boolean | null; answered: number; total: number; healthQuestionsAnswered: boolean; updatedAt: string | null;
};

const panel = 'space-y-3 border-t border-slate-100 pt-4';
const smallButton = 'inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50';

function errorOf(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function texts(ar: boolean) {
  const pick = (a: string, e: string) => (ar ? a : e);
  return {
    code: pick('كود العضو (QR وباركود)', 'Member code (QR and barcode)'),
    codeHint: pick('رقم ثابت لا يتكرر ولا يتغيّر. يُمسح عند الاستقبال لتسجيل الحضور، وهو نفس الكود المرسل في رسالة الترحيب على واتساب.', 'A fixed number that never repeats or changes. Reception scans it to check the member in; it is the same code sent in the WhatsApp welcome.'),
    show: pick('عرض الكود', 'Show code'),
    download: pick('تنزيل', 'Download'),
    print: pick('طباعة', 'Print'),
    failed: pick('تعذر التحميل.', 'Could not load.'),
    followUps: pick('المتابعات', 'Follow-ups'),
    noFollowUps: pick('لا توجد متابعات.', 'No follow-ups.'),
    add: pick('متابعة جديدة', 'New follow-up'),
    save: pick('حفظ', 'Save'),
    done: pick('تمت', 'Done'),
    cancel: pick('إلغاء المتابعة', 'Cancel follow-up'),
    reopen: pick('إعادة فتح', 'Reopen'),
    record: pick('تسجيل التواصل', 'Record the contact'),
    unplanned: pick('تواصل دون موعد سابق', 'Nobody had planned it'),
    step: (name: string, number: number, of: number) => pick(`الخطوة ${number} من ${of} · ${name}`, `Step ${number} of ${of} · ${name}`),
    cancelTitle: pick('إلغاء هذه المتابعة؟', 'Cancel this follow-up?'),
    reason: pick('السبب (اختياري)', 'Reason (optional)'),
    back: pick('رجوع', 'Go back'),
    status: { OPEN: pick('مفتوحة', 'Open'), DONE: pick('تمت', 'Done'), CANCELLED: pick('ملغاة', 'Cancelled') } as Record<string, string>,
    overdue: pick('متأخرة', 'Overdue'),
    by: pick('المسؤول', 'Assigned to'),
    health: pick('الملف الرياضي والصحي', 'Sport and health profile'),
    edit: pick('تعديل', 'Edit'),
    close: pick('إغلاق', 'Close'),
    notAnswered: pick('لم يُجب', 'Not answered'),
  };
}

export function MemberCodeCard({ memberId, isArabic, startOpen = false }: { memberId: string; isArabic: boolean; startOpen?: boolean }) {
  const t = texts(isArabic);
  const [open, setOpen] = useState(startOpen);
  const [card, setCard] = useState<{ memberNo: number; code: string; imageDataUrl: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || card) return;
    let active = true;
    apiRequest<{ memberNo: number; code: string; imageDataUrl: string }>(`/members/${encodeURIComponent(memberId)}/member-code`)
      .then((loaded) => { if (active) setCard(loaded); })
      .catch((reason) => { if (active) setError(errorOf(reason, t.failed)); });
    return () => { active = false; };
  }, [open, card, memberId, t.failed]);

  function print() {
    if (!card) return;
    const w = window.open('', '_blank', 'width=420,height=520');
    if (!w) return;
    const img = w.document.createElement('img');
    img.src = card.imageDataUrl;
    img.alt = card.code;
    img.style.maxWidth = '100%';
    const caption = w.document.createElement('p');
    caption.textContent = card.code;
    caption.style.cssText = 'font:700 20px sans-serif;text-align:center;letter-spacing:2px';
    w.document.body.append(img, caption);
    img.onload = () => w.print();
  }

  return (
    <div className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold text-slate-800"><QrCode className="me-1 inline h-4 w-4 text-teal-700" />{t.code}</p>
        {!open && <button className={smallButton} onClick={() => setOpen(true)} type="button">{t.show}</button>}
      </div>
      {open && (
        <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-slate-50 p-3">
          {card ? <img alt={card.code} className="h-40 w-auto rounded-xl bg-white p-1" src={card.imageDataUrl} /> : error ? null : <LoaderCircle className="h-5 w-5 animate-spin text-slate-400" />}
          <div className="min-w-0 flex-1 space-y-2">
            {card && <p className="text-2xl font-black tabular-nums tracking-widest" dir="ltr">{card.code}</p>}
            <p className="text-xs leading-6 text-slate-500">{t.codeHint}</p>
            {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
            {card && (
              <div className="flex flex-wrap gap-2">
                <a className={smallButton} download={`member-${card.code}.png`} href={card.imageDataUrl}><Download className="h-3.5 w-3.5" />{t.download}</a>
                <button className={smallButton} onClick={print} type="button"><Printer className="h-3.5 w-3.5" />{t.print}</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function FollowUpRow({ item, isArabic, onChange }: { item: FollowUp; isArabic: boolean; onChange: (updated: FollowUp) => void }) {
  const t = texts(isArabic);
  const x = extrasText(isArabic);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const layout = useScreenLayout('followUp');
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result = item.result ? RESULTS[item.result as ContactResult] : undefined;
  const overdue = item.status === 'OPEN' && new Date(item.dueAt).getTime() < Date.now();

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      onChange(await apiRequest<FollowUp>(`/member-follow-ups/${encodeURIComponent(item.id)}`, { method: 'PATCH', body }));
    } catch (reason) {
      setError(errorOf(reason, t.failed));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    const reason = await askText({ title: t.cancelTitle, label: t.reason, maxLength: 500, tone: 'danger', confirmLabel: t.cancel, cancelLabel: t.back });
    if (reason === null) return;
    await patch({ status: 'CANCELLED', ...(reason.trim() ? { outcome: reason.trim() } : {}) });
  }

  return (
    <li className={`space-y-2 rounded-2xl border p-3 text-sm ${overdue ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="person-name font-bold">
          <DateTile date={item.dueAt} locale={locale} tone={overdue ? 'warning' : 'neutral'} />
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{formatDate(item.dueAt, locale)} · {formatTime(item.dueAt, locale)}</span>
            <ContactChannelMark channel={item.channel} name={x.channels[item.channel] ?? item.channel} />
            {overdue && <StatusBadge status="OVERDUE" tone="warning">{t.overdue}</StatusBadge>}
          </span>
        </p>
        <StatusBadge status={item.status} tone={item.status === 'DONE' ? 'success' : item.status === 'OPEN' ? 'info' : 'neutral'}>{t.status[item.status]}</StatusBadge>
      </div>
      {(result || item.step || item.planned === false) && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          {result && <StatusBadge status={result.status} tone={result.tone}>{say(result, isArabic)}</StatusBadge>}
          {item.step && <span>{t.step(item.step.name, item.step.number, item.step.of)}</span>}
          {item.planned === false && <span>{t.unplanned}</span>}
        </p>
      )}
      {item.note && <p className="text-slate-600">{item.note}</p>}
      <p className="text-xs text-slate-500">{t.by}: {item.assignedTo?.name ?? '—'}{item.outcome ? ` · ${item.outcome}` : ''}</p>
      {item.status === 'OPEN' ? (
        <div className="flex flex-wrap gap-2">
          {isShown(layout, 'buttons', 'recordContact')
            ? <button className={smallButton} disabled={busy} onClick={() => setRecording(true)} type="button"><PhoneCall className="h-3.5 w-3.5" />{t.record}<span className="sr-only">{item.memberName}</span></button>
            : <button className={smallButton} disabled={busy} onClick={() => void patch({ status: 'DONE' })} type="button"><CheckCircle2 className="h-3.5 w-3.5" />{t.done}</button>}
          <button className={smallButton} disabled={busy} onClick={() => void cancel()} type="button"><X className="h-3.5 w-3.5" />{t.cancel}</button>
        </div>
      ) : item.planned === false ? null : (
        <button className={smallButton} disabled={busy} onClick={() => void patch({ status: 'OPEN' })} type="button"><RotateCcw className="h-3.5 w-3.5" />{t.reopen}</button>
      )}
      {error && <p className="text-xs text-rose-700" role="alert">{error}</p>}
      {recording && (
        <MemberContactDialog<FollowUp>
          followUp={item}
          inSteps={Boolean(item.step && item.step.number < item.step.of)}
          isArabic={isArabic}
          member={{ id: item.memberId, name: item.memberName, phone: item.memberPhone ?? null }}
          onClose={() => setRecording(false)}
          onSaved={(saved) => { setRecording(false); onChange(saved); }}
        />
      )}
    </li>
  );
}

export function MemberFollowUpsPanel({ member, isArabic }: { member: { id: string; name: string; phone: string | null; branchId: string }; isArabic: boolean }) {
  const memberId = member.id;
  const layout = useScreenLayout('followUp');
  const [recording, setRecording] = useState(false);
  // Goes up when a contact was recorded, which can open the next of the member's steps.
  const [version, setVersion] = useState(0);
  const t = texts(isArabic);
  const x = extrasText(isArabic);
  const [items, setItems] = useState<FollowUp[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ date: '', time: '10:00', channel: 'CALL', note: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await apiRequest<FollowUp[]>(`/members/${encodeURIComponent(memberId)}/follow-ups`));
      setError(null);
    } catch (reason) {
      setError(errorOf(reason, t.failed));
    }
  }, [memberId, t.failed]);

  useEffect(() => { void load(); }, [load]);

  // A contact can open another follow-up, so the whole list is read again.
  const recorded = () => {
    setVersion((current) => current + 1);
    void load();
  };

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!draft.date) return;
    setBusy(true);
    try {
      const dueAt = new Date(`${draft.date}T${draft.time || '10:00'}:00`).toISOString();
      await apiRequest(`/members/${encodeURIComponent(memberId)}/follow-ups`, {
        method: 'POST',
        body: { dueAt, channel: draft.channel, ...(draft.note.trim() ? { note: draft.note.trim() } : {}) },
      });
      setAdding(false);
      setDraft({ date: '', time: '10:00', channel: 'CALL', note: '' });
      await load();
    } catch (reason) {
      setError(errorOf(reason, t.failed));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold text-slate-800"><CalendarClock className="me-1 inline h-4 w-4 text-teal-700" />{t.followUps}</p>
        <span className="flex flex-wrap gap-2">
          {isShown(layout, 'buttons', 'recordContact') && <button className={smallButton} onClick={() => setRecording(true)} type="button"><PhoneCall className="h-3.5 w-3.5" />{t.record}</button>}
          {!adding && <button className={smallButton} onClick={() => setAdding(true)} type="button"><Plus className="h-3.5 w-3.5" />{t.add}</button>}
        </span>
      </div>
      {recording && (
        <MemberContactDialog<FollowUp>
          isArabic={isArabic}
          member={member}
          onClose={() => setRecording(false)}
          onSaved={() => { setRecording(false); recorded(); }}
        />
      )}
      <PersonSteps branchId={member.branchId} isArabic={isArabic} onChanged={() => void load()} person={{ kind: 'MEMBER', id: memberId, name: member.name }} version={version} />
      {adding && (
        <form className="grid gap-2 rounded-2xl bg-slate-50 p-3 sm:grid-cols-4" onSubmit={add}>
          <input aria-label={x.date} className="form-control" onChange={(e) => setDraft({ ...draft, date: e.target.value })} required type="date" value={draft.date} />
          <input aria-label={x.hour} className="form-control" onChange={(e) => setDraft({ ...draft, time: e.target.value })} type="time" value={draft.time} />
          <select aria-label={x.channel} className="form-control" onChange={(e) => setDraft({ ...draft, channel: e.target.value })} value={draft.channel}>
            {CHANNELS.map((c) => <option key={c} value={c}>{x.channels[c]}</option>)}
          </select>
          <input aria-label={x.note} className="form-control" maxLength={500} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder={x.note} value={draft.note} />
          <div className="flex gap-2 sm:col-span-4">
            <button className="primary-button" disabled={busy} type="submit">{t.save}</button>
            <button className={smallButton} onClick={() => setAdding(false)} type="button">{t.close}</button>
          </div>
        </form>
      )}
      {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
      {items === null ? <LoaderCircle className="h-5 w-5 animate-spin text-slate-400" /> : items.length === 0 ? (
        <p className="text-sm text-slate-500">{t.noFollowUps}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => <FollowUpRow isArabic={isArabic} item={item} key={item.id} onChange={recorded} />)}
        </ul>
      )}
    </div>
  );
}

export function MemberHealthPanel({ memberId, isArabic, canWrite }: { memberId: string; isArabic: boolean; canWrite: boolean }) {
  const t = texts(isArabic);
  const x = extrasText(isArabic);
  const [profile, setProfile] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<Health>(`/members/${encodeURIComponent(memberId)}/health-profile`)
      .then((loaded) => { if (active) setProfile(loaded); })
      .catch((reason) => { if (active) setError(errorOf(reason, t.failed)); });
    return () => { active = false; };
  }, [memberId, t.failed]);

  function startEdit() {
    if (!profile) return;
    const value = (v: unknown) => (v === null || v === undefined ? '' : String(v));
    setDraft({
      goal: value(profile.goal), fitnessLevel: value(profile.fitnessLevel), preferredTime: value(profile.preferredTime),
      daysPerWeek: value(profile.daysPerWeek), heightCm: value(profile.heightCm), weightKg: value(profile.weightKg),
      injuries: value(profile.injuries), medicalConditions: value(profile.medicalConditions), medications: value(profile.medications),
      allergies: value(profile.allergies), doctorClearance: profile.doctorClearance === null ? '' : profile.doctorClearance ? 'yes' : 'no',
    });
    setEditing(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const num = (v: string | undefined) => (v && v.trim() ? Number(v) : null);
    const str = (v: string | undefined) => (v && v.trim() ? v.trim() : null);
    try {
      setProfile(await apiRequest<Health>(`/members/${encodeURIComponent(memberId)}/health-profile`, {
        method: 'PUT',
        body: {
          goal: str(draft.goal), fitnessLevel: str(draft.fitnessLevel), preferredTime: str(draft.preferredTime),
          daysPerWeek: num(draft.daysPerWeek), heightCm: num(draft.heightCm), weightKg: str(draft.weightKg),
          injuries: str(draft.injuries), medicalConditions: str(draft.medicalConditions), medications: str(draft.medications),
          allergies: str(draft.allergies), doctorClearance: draft.doctorClearance ? draft.doctorClearance === 'yes' : null,
        },
      }));
      setEditing(false);
    } catch (reason) {
      setError(errorOf(reason, t.failed));
    } finally {
      setBusy(false);
    }
  }

  const rows: [string, string | null][] = profile ? [
    [x.goal, profile.goal ? x.goals[profile.goal] ?? profile.goal : null],
    [x.level, profile.fitnessLevel ? x.levels[profile.fitnessLevel] ?? profile.fitnessLevel : null],
    [x.preferredTime, profile.preferredTime ? x.time[profile.preferredTime] ?? profile.preferredTime : null],
    [x.days, profile.daysPerWeek === null ? null : String(profile.daysPerWeek)],
    [x.height, profile.heightCm === null ? null : String(profile.heightCm)],
    [x.weight, profile.weightKg],
    [x.injuries, profile.injuries],
    [x.conditions, profile.medicalConditions],
    [x.medications, profile.medications],
    [x.allergies, profile.allergies],
    [x.clearance, profile.doctorClearance === null ? null : profile.doctorClearance ? x.yes : x.no],
  ] : [];
  const select = (key: string, values: readonly string[], labels: Record<string, string>, caption: string) => (
    <label className="block space-y-1 text-xs font-semibold text-slate-600">{caption}
      <select className="form-control" onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} value={draft[key] ?? ''}>
        <option value="">—</option>
        {values.map((v) => <option key={v} value={v}>{labels[v]}</option>)}
      </select>
    </label>
  );
  const input = (key: string, caption: string, extra: Record<string, unknown> = {}) => (
    <label className="block space-y-1 text-xs font-semibold text-slate-600">{caption}{(HEALTH_QUESTIONS as string[]).includes(key) ? ' *' : ''}
      <input className="form-control" maxLength={500} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} value={draft[key] ?? ''} {...extra} />
    </label>
  );

  return (
    <div className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold text-slate-800"><HeartPulse className="me-1 inline h-4 w-4 text-rose-600" />{t.health}</p>
        <div className="flex items-center gap-2">
          {profile && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold tabular-nums text-slate-600">{x.progress(profile.answered, profile.total, profile.answered === profile.total)}</span>}
          {canWrite && profile && !editing && <button className={smallButton} onClick={startEdit} type="button">{t.edit}</button>}
        </div>
      </div>
      <p className="text-xs text-slate-500">{x.sensitive}</p>
      {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
      {!profile && !error && <LoaderCircle className="h-5 w-5 animate-spin text-slate-400" />}
      {profile && !editing && (
        <dl className="grid gap-2 sm:grid-cols-2">
          {rows.map(([caption, value]) => (
            <div className="rounded-xl bg-slate-50 p-2" key={caption}><dt className="text-xs text-slate-500">{caption}</dt><dd className="text-sm font-semibold">{value ?? <span className="font-normal text-slate-400">{t.notAnswered}</span>}</dd></div>
          ))}
        </dl>
      )}
      {editing && (
        <form className="grid gap-3 rounded-2xl bg-slate-50 p-3 sm:grid-cols-2" onSubmit={save}>
          {select('goal', GOALS, x.goals, x.goal)}
          {select('fitnessLevel', LEVELS, x.levels, x.level)}
          {select('preferredTime', TIMES, x.time, x.preferredTime)}
          {input('daysPerWeek', x.days, { inputMode: 'numeric', type: 'number', min: 1, max: 7 })}
          {input('heightCm', x.height, { inputMode: 'numeric', type: 'number', min: 50, max: 260 })}
          {input('weightKg', x.weight, { inputMode: 'decimal' })}
          {input('injuries', x.injuries)}
          {input('medicalConditions', x.conditions)}
          {input('medications', x.medications)}
          {input('allergies', x.allergies)}
          {select('doctorClearance', ['yes', 'no'], { yes: x.yes, no: x.no }, x.clearance)}
          <div className="flex gap-2 sm:col-span-2">
            <button className="primary-button" disabled={busy} type="submit">{t.save}</button>
            <button className={smallButton} onClick={() => setEditing(false)} type="button">{t.close}</button>
          </div>
        </form>
      )}
    </div>
  );
}
