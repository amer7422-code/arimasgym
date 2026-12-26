import { Monogram } from '../../shared/ui/Shapes';
import { PageIcon } from '../../shared/ui/PageIcon';
import { EmptyState } from '../../shared/ui/Primitives';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, LoaderCircle } from 'lucide-react';
import { CalendarRange, Eraser, Handshake, Wand2 } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { formatTime } from '../../shared/formatters';
import { isShown, useScreenLayout } from '../../shared/screenLayout/screenLayouts';
import { REQUESTS_ROUTE } from '../shiftRequests/shiftRequestsShared';
import { addDaysIso, daysFrom, durationText, errorText, isoDay, query, weekdayOfIso, weekdayName, weekStart, type AttendanceSettings, type PlannedShift, type ShiftPlan, type ShiftWriteResult } from './hrShared';

// HR-SHIFTS-03: one week of the branch, people down the side and days across. Pick cells (or whole rows and days),
// then put a shift template on all of them at once, or clear them. The server refuses a person who does not work at
// the branch that day and a shift that overlaps one they already have at another branch.

type Props = { isArabic: boolean; initialTemplateId?: string | null };

const cellKey = (employeeId: string, day: string) => `${employeeId}|${day}`;

export default function ShiftPlannerPage({ isArabic, initialTemplateId = null }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const auth = useAuth();
  const branchId = auth.branchId;
  const canManage = auth.hasPermission('hr.shifts.manage');
  // SHIFT-SWAP-01: the swaps and permits of the branch, for whoever decides them; a switch in Settings hides the button.
  const requestsLayout = useScreenLayout('shiftRequests');
  const showRequests = (auth.hasPermission('hr.swaps.approve') || auth.hasPermission('hr.permits.approve')) && isShown(requestsLayout, 'columns', 'planner');
  const [weekFrom, setWeekFrom] = useState<string | null>(null);
  const [plan, setPlan] = useState<ShiftPlan | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [templateId, setTemplateId] = useState<string>(initialTemplateId ?? '');
  const [replace, setReplace] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!branchId) return;
    let cancelled = false;
    apiRequest<AttendanceSettings>(`/hr/shifts/settings${query({ branchId })}`)
      .then((s) => { if (!cancelled) setWeekFrom(weekStart(isoDay(new Date()), s.weekStartsOn)); })
      .catch((e) => { if (!cancelled) { setError(errorText(e, pick('تعذر تحميل الإعدادات.', 'Could not load the settings.'))); setLoading(false); } });
    return () => { cancelled = true; };
  }, [branchId]);

  const load = useCallback(async () => {
    if (!branchId || !weekFrom) return;
    setLoading(true); setError(null);
    try {
      setPlan(await apiRequest<ShiftPlan>(`/hr/shifts${query({ branchId, from: weekFrom, to: addDaysIso(weekFrom, 6) })}`));
    } catch (e) {
      setError(errorText(e, pick('تعذر تحميل المخطط.', 'Could not load the planner.')));
    } finally {
      setLoading(false);
    }
  }, [branchId, weekFrom]);

  useEffect(() => { void load(); }, [load]);

  const days = weekFrom ? daysFrom(weekFrom, 7) : [];
  const templates = (plan?.templates ?? []).filter((t) => !t.archived);
  const shiftsByCell = useMemo(() => {
    const map = new Map<string, PlannedShift[]>();
    for (const s of plan?.shifts ?? []) {
      const key = cellKey(s.employeeProfileId, s.workDate);
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    return map;
  }, [plan]);
  // HR-LEAVES-04: approved leave stays on the plan; a shift put on a leave day is confirmed first.
  const leaveByCell = useMemo(() => new Map((plan?.leaves ?? []).map((l) => [cellKey(l.employeeProfileId, l.date), l])), [plan]);

  function toggle(keys: string[]) {
    setSelected((current) => {
      const next = new Set(current);
      const allOn = keys.every((k) => next.has(k));
      for (const k of keys) { if (allOn) next.delete(k); else next.add(k); }
      return next;
    });
  }

  // The API takes people × days, so cells are grouped by the set of days each person has picked.
  function groups(): { employeeProfileIds: string[]; dates: string[] }[] {
    const byEmployee = new Map<string, string[]>();
    for (const key of selected) {
      const [employeeId, day] = key.split('|') as [string, string];
      byEmployee.set(employeeId, [...(byEmployee.get(employeeId) ?? []), day]);
    }
    const byDates = new Map<string, { employeeProfileIds: string[]; dates: string[] }>();
    for (const [employeeId, dates] of byEmployee) {
      const sorted = [...dates].sort();
      const key = sorted.join(',');
      const group = byDates.get(key) ?? { employeeProfileIds: [], dates: sorted };
      group.employeeProfileIds.push(employeeId);
      byDates.set(key, group);
    }
    return [...byDates.values()];
  }

  async function write(path: '/hr/shifts/assign' | '/hr/shifts/clear') {
    if (!branchId || selected.size === 0) return;
    setBusy(true); setError(null); setNotice(null);
    let created = 0;
    let removed = 0;
    try {
      for (const group of groups()) {
        const body = path === '/hr/shifts/assign' ? { branchId, templateId, replace, ...group } : { branchId, ...group };
        const result = await apiRequest<ShiftWriteResult>(path, { method: 'POST', body });
        created += result.created;
        removed += result.removed;
      }
      setSelected(new Set());
      setNotice(path === '/hr/shifts/assign'
        ? pick(`أُضيفت ${created} وردية${removed ? ` وحلّت محل ${removed}` : ''}.`, `${created} shifts added${removed ? `, replacing ${removed}` : ''}.`)
        : pick(`أُزيلت ${removed} وردية.`, `${removed} shifts removed.`));
    } catch (e) {
      setError(errorText(e, pick('تعذر حفظ المخطط.', 'Could not save the plan.')));
    } finally {
      setBusy(false);
      await load();
    }
  }

  const employees = plan?.employees ?? [];
  const weeklyMinutes = (employeeId: string) => days.reduce((sum, day) => sum + (shiftsByCell.get(cellKey(employeeId, day)) ?? [])
    .reduce((s, shift) => s + Math.max(0, Math.round((Date.parse(shift.endsAt) - Date.parse(shift.startsAt)) / 60000) - shift.breakMinutes), 0), 0);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{pick('الورديات والحضور', 'SHIFTS & ATTENDANCE')}</p>
          <h1 className="mt-2 text-2xl font-black text-slate-950"><PageIcon name="shiftPlanner" />{pick('مخطط الأسبوع', 'Weekly planner')}</h1>
          <p className="mt-2 text-sm text-slate-500">{pick('اختر خلايا أو صفوفاً أو أياماً كاملة، ثم طبّق عليها وردية.', 'Pick cells, whole rows or whole days, then apply a shift to them.')}</p>
        </div>
        {showRequests && <button className="secondary-button" onClick={() => { window.location.hash = REQUESTS_ROUTE; }} type="button"><Handshake className="h-4 w-4" />{pick('طلبات الورديات', 'Shift requests')}</button>}
        {weekFrom && <div className="flex items-center gap-2">
          <button aria-label={pick('الأسبوع السابق', 'Previous week')} className="icon-button" disabled={loading} onClick={() => { setSelected(new Set()); setWeekFrom(addDaysIso(weekFrom, -7)); }} type="button"><ChevronRight className="h-5 w-5 ltr:rotate-180" /></button>
          <span className="text-sm font-bold" dir="ltr">{weekFrom} → {addDaysIso(weekFrom, 6)}</span>
          <button aria-label={pick('الأسبوع التالي', 'Next week')} className="icon-button" disabled={loading} onClick={() => { setSelected(new Set()); setWeekFrom(addDaysIso(weekFrom, 7)); }} type="button"><ChevronLeft className="h-5 w-5 ltr:rotate-180" /></button>
        </div>}
      </header>

      {canManage && <section className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <label className="min-w-56 flex-1 space-y-1 text-sm"><span>{pick('الوردية', 'Shift')}</span>
          <select className="form-control" onChange={(e) => setTemplateId(e.target.value)} value={templateId}>
            <option value="">{pick('اختر وردية…', 'Choose a shift…')}</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm"><input checked={replace} onChange={(e) => setReplace(e.target.checked)} role="switch" type="checkbox" />{pick('استبدل الوردية الموجودة', 'Replace an existing shift')}</label>
        <button className="primary-button" disabled={busy || !templateId || selected.size === 0} onClick={() => {
          const onLeave = [...selected].filter((k) => leaveByCell.has(k)).length;
          const go = onLeave === 0 ? Promise.resolve(true) : askConfirm({ title: pick('وضع الوردية على أيام إجازة؟', 'Put the shift on leave days?'), message: pick(`${onLeave} من الخلايا المختارة يوم إجازة معتمدة.`, `${onLeave} of the chosen cells are approved leave days.`), confirmLabel: pick('وضع الوردية', 'Put the shift') }); void go.then((ok) => { if (ok) void write('/hr/shifts/assign'); });
        }} type="button"><Wand2 className="h-4 w-4" />{pick(`تطبيق على ${selected.size} خلية`, `Apply to ${selected.size} cells`)}</button>
        <button className="secondary-button" disabled={busy || selected.size === 0} onClick={() => { void askConfirm({ title: pick('إزالة الورديات من الخلايا المختارة؟', 'Remove the shifts from the chosen cells?'), tone: 'danger', confirmLabel: pick('إزالة', 'Remove') }).then((ok) => { if (ok) void write('/hr/shifts/clear'); }); }} type="button"><Eraser className="h-4 w-4" />{pick('مسح', 'Clear')}</button>
      </section>}

      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}
      {loading && <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ التحميل…', 'Loading…')}</p>}
      {!loading && plan && employees.length === 0 && <EmptyState icon={<CalendarRange className="h-6 w-6" />}>{pick('لا يوجد موظفون يعملون في هذا الفرع هذا الأسبوع. أضف لهم مكان عمل من ملف الموظف.', 'Nobody works at this branch this week. Give staff a workplace from their staff file.')}</EmptyState>}

      {plan && employees.length > 0 && <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-[56rem] w-full border-collapse text-sm">
          <thead>
            <tr className="bg-slate-50">
              <th className="sticky start-0 z-10 bg-slate-50 p-3 text-start">{pick('الموظف', 'Employee')}</th>
              {days.map((day) => (
                <th className="p-2 text-center" key={day}>
                  <button className="w-full rounded-lg px-2 py-1 hover:bg-white" disabled={!canManage} onClick={() => toggle(employees.map((e) => cellKey(e.employeeProfileId, day)))} type="button">
                    <span className="block font-bold">{weekdayName(weekdayOfIso(day), isArabic)}</span>
                    <span className="block text-xs text-slate-500" dir="ltr">{day.slice(5)}</span>
                  </button>
                </th>
              ))}
              <th className="p-3 text-center">{pick('الساعات', 'Hours')}</th>
            </tr>
          </thead>
          <tbody>
            {employees.map((employee) => (
              <tr className="border-t border-slate-100" key={employee.employeeProfileId}>
                <th className="sticky start-0 z-10 bg-white p-3 text-start font-semibold">
                  <button className="text-start hover:underline" disabled={!canManage} onClick={() => toggle(days.map((d) => cellKey(employee.employeeProfileId, d)))} type="button">
                    <span className="person-name"><Monogram name={employee.fullName} />{employee.fullName}</span>
                    {employee.title && <span className="block text-xs font-normal text-slate-500">{employee.title}</span>}
                  </button>
                </th>
                {days.map((day) => {
                  const key = cellKey(employee.employeeProfileId, day);
                  const cellShifts = shiftsByCell.get(key) ?? [];
                  const isSelected = selected.has(key);
                  const leave = leaveByCell.get(key);
                  return (
                    <td className="p-1 align-top" key={day}>
                      <button aria-pressed={isSelected} className={`min-h-14 w-full rounded-xl border p-1 text-start text-xs ${isSelected ? 'border-indigo-500 bg-indigo-50' : 'border-transparent hover:border-slate-200'}`} disabled={!canManage} onClick={() => toggle([key])} type="button">
                        {leave && <span className="mb-1 block rounded-lg border px-2 py-0.5 font-bold" style={{ borderColor: leave.color, color: leave.color }}>{pick(`إجازة: ${leave.typeName}`, `Leave: ${leave.typeName}`)}</span>}
                        {cellShifts.length === 0 && !leave && <span className="text-slate-300">—</span>}
                        {cellShifts.map((s) => (
                          <span className="mb-1 block rounded-lg px-2 py-1 text-white" key={s.id} style={{ backgroundColor: s.color }}>
                            <span className="block truncate font-bold">{s.name}</span>
                            <span className="block"><bdi>{formatTime(s.startsAt, locale, plan.timeZone)}</bdi> – <bdi>{formatTime(s.endsAt, locale, plan.timeZone)}</bdi></span>
                          </span>
                        ))}
                      </button>
                    </td>
                  );
                })}
                <td className="p-3 text-center text-xs font-bold">{durationText(weeklyMinutes(employee.employeeProfileId), isArabic)}</td>
              </tr>
            ))}
            <tr className="border-t border-slate-200 bg-slate-50 text-xs">
              <th className="sticky start-0 bg-slate-50 p-3 text-start">{pick('التغطية', 'Coverage')}</th>
              {days.map((day) => {
                const count = employees.filter((e) => (shiftsByCell.get(cellKey(e.employeeProfileId, day)) ?? []).length > 0 && !leaveByCell.has(cellKey(e.employeeProfileId, day))).length;
                return <td className={`p-2 text-center font-bold ${count === 0 ? 'text-rose-600' : 'text-slate-700'}`} key={day}>{pick(`${count} موظف`, `${count} staff`)}</td>;
              })}
              <td />
            </tr>
          </tbody>
        </table>
      </div>}
    </div>
  );
}
