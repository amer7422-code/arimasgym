import { Stepper } from '../../shared/ui/Stepper';
import { PageIcon } from '../../shared/ui/PageIcon';
import { CalendarRange, Lock } from '../../shared/ui/solidGlyphs';
import { EmptyState } from '../../shared/ui/Primitives';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { useEffect, useState } from 'react';
import { LoaderCircle, Minus, Plus, Repeat } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { addDaysIso, errorText, isoDay, minuteToClock, orderedWeekdays, query, weekdayName, weekStart, type AttendanceSettings, type PlanEmployee, type ShiftPlan, type ShiftTemplate, type ShiftWriteResult } from './hrShared';

// HR-SHIFTS-03: a repeating pattern of one to four weeks (for example a morning week, then a night week) laid on the
// chosen people for a number of weeks. It writes ordinary planned shifts, which the weekly planner can then adjust;
// shifts already planned on those days at this branch are replaced.

type Props = { isArabic: boolean; onOpenPlanner: () => void };
type Week = (string | null)[]; // index = weekday, 0 = Sunday

const emptyWeek = (): Week => Array.from({ length: 7 }, () => null);

export default function ShiftRotationPage({ isArabic, onOpenPlanner }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const canManage = auth.hasPermission('hr.shifts.manage');
  const [weekStartsOn, setWeekStartsOn] = useState(6);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [employees, setEmployees] = useState<PlanEmployee[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [pattern, setPattern] = useState<Week[]>([emptyWeek()]);
  const [startDate, setStartDate] = useState('');
  const [weeks, setWeeks] = useState(4);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!branchId) return;
    let cancelled = false;
    (async () => {
      try {
        const settings = await apiRequest<AttendanceSettings>(`/hr/shifts/settings${query({ branchId })}`);
        const start = addDaysIso(weekStart(isoDay(new Date()), settings.weekStartsOn), 7);
        const plan = await apiRequest<ShiftPlan>(`/hr/shifts${query({ branchId, from: start, to: addDaysIso(start, 27) })}`);
        if (cancelled) return;
        setWeekStartsOn(settings.weekStartsOn);
        setStartDate(start);
        setTemplates(plan.templates.filter((t) => !t.archived));
        setEmployees(plan.employees);
      } catch (e) {
        if (!cancelled) setError(errorText(e, pick('تعذر تحميل البيانات.', 'Could not load.')));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [branchId]);

  function setDay(weekIndex: number, day: number, templateId: string) {
    setPattern((current) => current.map((week, i) => i === weekIndex ? week.map((value, d) => d === day ? (templateId || null) : value) : week));
  }

  function toggleEmployee(id: string) {
    setChosen((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }

  async function generate() {
    if (!branchId) return;
    const lastDay = addDaysIso(startDate, weeks * 7 - 1);
    if (!(await askConfirm({ title: pick('إنشاء التناوب؟', 'Create the rotation?'), message: pick(
      `سيُخطَّط التناوب لـ ${chosen.size} موظف من ${startDate} إلى ${lastDay}، وتُستبدل أي ورديات مخططة لهم في هذا الفرع في تلك الأيام.`,
      `The rotation will be planned for ${chosen.size} people from ${startDate} to ${lastDay}, replacing any shifts they have planned at this branch on those days.`,
    ), confirmLabel: pick('إنشاء التناوب', 'Create') }))) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const result = await apiRequest<ShiftWriteResult>('/hr/shifts/rotation', {
        method: 'POST',
        body: { branchId, employeeProfileIds: [...chosen], startDate, weeks, pattern: pattern.map((days) => ({ days })) },
      });
      setNotice(pick(`خُطّطت ${result.created} وردية${result.removed ? ` وحلّت محل ${result.removed}` : ''}.`, `${result.created} shifts planned${result.removed ? `, replacing ${result.removed}` : ''}.`));
    } catch (e) {
      setError(errorText(e, pick('تعذر إنشاء التناوب.', 'Could not plan the rotation.')));
    } finally {
      setBusy(false);
    }
  }

  const hasShift = pattern.some((week) => week.some((d) => d !== null));
  const templateLabel = (t: ShiftTemplate) => `${t.name} (${minuteToClock(t.startMinute)}–${minuteToClock(t.endMinute)})`;

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{pick('الورديات والحضور', 'SHIFTS & ATTENDANCE')}</p>
        <h1 className="mt-2 text-2xl font-black text-slate-950"><PageIcon name="shiftRotation" />{pick('تناوب الورديات', 'Shift rotation')}</h1>
        <p className="mt-2 text-sm text-slate-500">{pick('نمط يتكرر كل أسبوع إلى أربعة أسابيع، مثل أسبوع صباحي ثم أسبوع مسائي. يُكتب ورديات عادية يمكنك تعديلها من مخطط الأسبوع.', 'A pattern that repeats every one to four weeks, like a morning week then an evening week. It is written as ordinary shifts you can adjust in the weekly planner.')}</p>
      </header>

      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      {notice && <p className="flex flex-wrap items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}<button className="font-bold underline" onClick={onOpenPlanner} type="button">{pick('افتح مخطط الأسبوع', 'Open the weekly planner')}</button></p>}
      {loading && <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ التحميل…', 'Loading…')}</p>}
      {!loading && !canManage && <EmptyState icon={<Lock className="h-6 w-6" />}>{pick('إنشاء التناوب يحتاج صلاحية «إدارة الورديات».', 'Planning a rotation needs the "manage shifts" permission.')}</EmptyState>}
      {!loading && canManage && templates.length === 0 && <EmptyState icon={<CalendarRange className="h-6 w-6" />}>{pick('لا توجد ورديات مفعّلة بعد. أنشئ قوالب الورديات أولاً.', 'No active shifts yet. Create shift templates first.')}</EmptyState>}

      {!loading && canManage && templates.length > 0 && <>
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-extrabold"><Repeat className="h-5 w-5 text-indigo-500" />{pick('النمط', 'Pattern')}</h2>
            <div className="flex gap-2">
              <button aria-label={pick('أسبوع أقل', 'One week less')} className="icon-button" disabled={pattern.length <= 1} onClick={() => setPattern((p) => p.slice(0, -1))} type="button"><Minus className="h-4 w-4" /></button>
              <button aria-label={pick('أسبوع آخر', 'Add a week')} className="icon-button" disabled={pattern.length >= 4} onClick={() => setPattern((p) => [...p, emptyWeek()])} type="button"><Plus className="h-4 w-4" /></button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-[48rem] w-full text-sm">
              <thead><tr>{[<th className="p-2 text-start" key="w">{pick('الأسبوع', 'Week')}</th>, ...orderedWeekdays(weekStartsOn).map((d) => <th className="p-2" key={d}>{weekdayName(d, isArabic)}</th>)]}</tr></thead>
              <tbody>
                {pattern.map((week, wi) => (
                  <tr className="border-t border-slate-100" key={wi}>
                    <th className="p-2 text-start">{pick(`الأسبوع ${wi + 1}`, `Week ${wi + 1}`)}</th>
                    {orderedWeekdays(weekStartsOn).map((d) => (
                      <td className="p-1" key={d}>
                        <select aria-label={pick(`الأسبوع ${wi + 1}، ${weekdayName(d, true)}`, `Week ${wi + 1}, ${weekdayName(d, false)}`)} className="form-control text-xs" onChange={(e) => setDay(wi, d, e.target.value)} value={week[d] ?? ''}>
                          <option value="">{pick('راحة', 'Off')}</option>
                          {templates.map((t) => <option key={t.id} value={t.id}>{templateLabel(t)}</option>)}
                        </select>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-[1fr_16rem]">
          <fieldset className="space-y-2">
            <legend className="text-sm font-bold">{pick('الموظفون', 'People')}</legend>
            {employees.length === 0 && <p className="text-sm text-slate-500">{pick('لا يوجد موظفون يعملون في هذا الفرع في هذه الفترة.', 'Nobody works at this branch in this period.')}</p>}
            <div className="grid max-h-72 gap-1 overflow-y-auto sm:grid-cols-2">
              {employees.map((e) => <label className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm" key={e.employeeProfileId}><input checked={chosen.has(e.employeeProfileId)} onChange={() => toggleEmployee(e.employeeProfileId)} type="checkbox" />{e.fullName}</label>)}
            </div>
          </fieldset>
          <div className="space-y-3">
            <label className="block space-y-1 text-sm"><span>{pick('يبدأ في', 'Starts on')}</span><input className="form-control" onChange={(e) => setStartDate(e.target.value)} required type="date" value={startDate} /></label>
            <label className="block space-y-1 text-sm"><span>{pick('عدد الأسابيع', 'Number of weeks')}</span><Stepper><input className="form-control" max={12} min={1} onChange={(e) => setWeeks(Math.max(1, Math.min(12, Number(e.target.value) || 1)))} type="number" value={weeks} /></Stepper></label>
            <button className="primary-button w-full" disabled={busy || chosen.size === 0 || !hasShift || !startDate} onClick={() => void generate()} type="button">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Repeat className="h-4 w-4" />}{pick('خطّط التناوب', 'Plan the rotation')}</button>
          </div>
        </section>
      </>}
    </div>
  );
}
