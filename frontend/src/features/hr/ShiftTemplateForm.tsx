import { Stepper } from '../../shared/ui/Stepper';
import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { Save } from '../../shared/ui/solidGlyphs';
import { clockToMinute, minuteToClock, orderedWeekdays, SHIFT_COLORS, weekdayName, type ShiftKind, type ShiftTemplate } from './hrShared';

// HR-SHIFTS-03: the fields of one shift template. Times are the branch's local clock; an end at or before the start
// ends the next day (a night shift).

export type ShiftTemplateDraft = {
  name: string;
  color: string;
  startMinute: number;
  endMinute: number;
  breakMinutes: number;
  kind: ShiftKind;
  overtimeAllowed: boolean;
  weekdays: number[];
};

type Props = {
  isArabic: boolean;
  initial: ShiftTemplate | null;
  weekStartsOn: number;
  busy: boolean;
  onSave: (draft: ShiftTemplateDraft) => void;
  onCancel: () => void;
};

const fromTemplate = (t: ShiftTemplate | null): ShiftTemplateDraft => ({
  name: t?.name ?? '',
  color: t?.color ?? SHIFT_COLORS[0],
  startMinute: t?.startMinute ?? 8 * 60,
  endMinute: t?.endMinute ?? 16 * 60,
  breakMinutes: t?.breakMinutes ?? 0,
  kind: t?.kind ?? 'STRICT',
  overtimeAllowed: t?.overtimeAllowed ?? false,
  weekdays: t?.weekdays ?? [],
});

export default function ShiftTemplateForm({ isArabic, initial, weekStartsOn, busy, onSave, onCancel }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [draft, setDraft] = useState<ShiftTemplateDraft>(() => fromTemplate(initial));
  const [start, setStart] = useState(minuteToClock(draft.startMinute));
  const [end, setEnd] = useState(minuteToClock(draft.endMinute));
  const [fieldError, setFieldError] = useState<string | null>(null);
  const startMinute = clockToMinute(start);
  const endMinute = clockToMinute(end);
  const overnight = startMinute !== null && endMinute !== null && endMinute <= startMinute;

  function toggleDay(day: number) {
    setDraft((current) => ({ ...current, weekdays: current.weekdays.includes(day) ? current.weekdays.filter((d) => d !== day) : [...current.weekdays, day].sort((a, b) => a - b) }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (startMinute === null || endMinute === null) { setFieldError(pick('اكتب الوقت بصيغة 08:00.', 'Write the time as 08:00.')); return; }
    if (startMinute === endMinute) { setFieldError(pick('البداية والنهاية لا تكونان في الدقيقة نفسها.', 'Start and end cannot be the same minute.')); return; }
    setFieldError(null);
    onSave({ ...draft, name: draft.name.trim(), startMinute, endMinute });
  }

  return (
    <form className="space-y-4 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-5" onSubmit={submit}>
      <h2 className="text-lg font-extrabold">{initial ? pick('تعديل الوردية', 'Edit shift') : pick('وردية جديدة', 'New shift')}</h2>
      {initial && <p className="text-xs text-slate-500">{pick('الورديات المخططة من قبل تبقى بأوقاتها؛ التعديل يسري على ما يُخطَّط بعده.', 'Shifts already planned keep their times; the change applies to what you plan next.')}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-sm sm:col-span-2"><span>{pick('اسم الوردية', 'Shift name')}</span>
          <input className="form-control" maxLength={80} minLength={2} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required value={draft.name} />
        </label>
        <label className="space-y-1 text-sm"><span>{pick('تبدأ', 'Starts')}</span>
          <input className="form-control" onChange={(e) => setStart(e.target.value)} required type="time" value={start} />
        </label>
        <label className="space-y-1 text-sm"><span>{pick('تنتهي', 'Ends')}</span>
          <input className="form-control" onChange={(e) => setEnd(e.target.value)} required type="time" value={end} />
        </label>
        <label className="space-y-1 text-sm"><span>{pick('الاستراحة (دقيقة)', 'Break (minutes)')}</span>
          <Stepper><input className="form-control" max={240} min={0} onChange={(e) => setDraft({ ...draft, breakMinutes: Math.max(0, Math.min(240, Number(e.target.value) || 0)) })} type="number" value={draft.breakMinutes} /></Stepper>
        </label>
        <label className="space-y-1 text-sm"><span>{pick('نوع الوردية', 'Shift type')}</span>
          <select className="form-control" onChange={(e) => setDraft({ ...draft, kind: e.target.value as ShiftKind })} value={draft.kind}>
            <option value="STRICT">{pick('صارمة (يُحسب التأخير والخروج المبكر)', 'Strict (late and early leave count)')}</option>
            <option value="FLEXIBLE">{pick('مرنة (تُحسب الساعات فقط)', 'Flexible (only hours count)')}</option>
          </select>
        </label>
        <label className="flex items-center gap-2 self-end text-sm"><input checked={draft.overtimeAllowed} onChange={(e) => setDraft({ ...draft, overtimeAllowed: e.target.checked })} role="switch" type="checkbox" />{pick('يُحسب العمل الإضافي', 'Overtime counts')}</label>
      </div>
      {overnight && <p className="text-xs font-semibold text-indigo-700">{pick('وردية ليلية: تنتهي في اليوم التالي.', 'Night shift: it ends the next day.')}</p>}
      <fieldset className="space-y-2">
        <legend className="text-sm">{pick('أيام العمل المعتادة (لتقدير الساعات الأسبوعية)', 'Usual days (for the weekly hours estimate)')}</legend>
        <div className="flex flex-wrap gap-2">
          {orderedWeekdays(weekStartsOn).map((day) => (
            <button aria-pressed={draft.weekdays.includes(day)} className={`rounded-full px-3 py-1 text-xs font-bold ${draft.weekdays.includes(day) ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`} key={day} onClick={() => toggleDay(day)} type="button">{weekdayName(day, isArabic)}</button>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm">{pick('اللون في المخطط', 'Colour in the planner')}</legend>
        <div className="flex flex-wrap gap-2">
          {SHIFT_COLORS.map((color) => (
            <button aria-label={color} aria-pressed={draft.color === color} className={`h-7 w-7 rounded-full ring-offset-2 ${draft.color === color ? 'ring-2 ring-slate-900' : ''}`} key={color} onClick={() => setDraft({ ...draft, color })} style={{ backgroundColor: color }} type="button" />
          ))}
        </div>
      </fieldset>
      {fieldError && <p className="text-sm text-rose-700" role="alert">{fieldError}</p>}
      <div className="flex gap-2">
        <button className="primary-button" disabled={busy} type="submit"><Save className="h-4 w-4" />{pick('حفظ', 'Save')}</button>
        <button className="secondary-button" disabled={busy} onClick={onCancel} type="button"><X className="h-4 w-4" />{pick('إلغاء', 'Cancel')}</button>
      </div>
    </form>
  );
}
