import { EmptyState } from '../../shared/ui/Primitives';
import { PageIcon } from '../../shared/ui/PageIcon';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { LoaderCircle, Plus } from 'lucide-react';
import { Users, Archive, ArchiveRestore, CalendarRange, Clock, Copy, Moon, Pencil, Search, Trash2 } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import ShiftTemplateForm, { type ShiftTemplateDraft } from './ShiftTemplateForm';
import { durationText, errorText, minuteToClock, orderedWeekdays, query, weekdayName, type AttendanceSettings, type ShiftTemplate } from './hrShared';

// HR-SHIFTS-03: the branch's shift templates, as cards. A template is planned onto people in the weekly planner;
// planned shifts keep their own copy, so editing or deleting a template never rewrites the past.

type Props = { isArabic: boolean; onOpenPlanner: (templateId: string) => void };
type StatusFilter = 'active' | 'archived' | 'all';
type KindFilter = 'all' | 'STRICT' | 'FLEXIBLE';

export default function ShiftTemplatesPage({ isArabic, onOpenPlanner }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const canManage = auth.hasPermission('hr.shifts.manage');
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [weekStartsOn, setWeekStartsOn] = useState(6);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<ShiftTemplate | 'new' | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [kind, setKind] = useState<KindFilter>('all');

  const load = useCallback(async () => {
    if (!branchId) return;
    setLoading(true); setError(null);
    try {
      const [rows, settings] = await Promise.all([
        apiRequest<ShiftTemplate[]>(`/hr/shift-templates${query({ branchId, includeArchived: 'true' })}`),
        apiRequest<AttendanceSettings>(`/hr/shifts/settings${query({ branchId })}`),
      ]);
      setTemplates(rows);
      setWeekStartsOn(settings.weekStartsOn);
    } catch (e) {
      setError(errorText(e, pick('تعذر تحميل الورديات.', 'Could not load the shifts.')));
    } finally {
      setLoading(false);
    }
  }, [branchId]);

  useEffect(() => { void load(); }, [load]);

  async function run(work: () => Promise<string | null>) {
    setBusy(true); setError(null); setNotice(null);
    try { const done = await work(); setNotice(done); await load(); }
    catch (e) { setError(errorText(e, pick('تعذر حفظ الوردية.', 'Could not save the shift.'))); }
    finally { setBusy(false); }
  }

  function save(draft: ShiftTemplateDraft) {
    const target = editing;
    void run(async () => {
      if (target === 'new' || target === null) await apiRequest('/hr/shift-templates', { method: 'POST', body: { branchId, ...draft } });
      else await apiRequest(`/hr/shift-templates/${target.id}`, { method: 'PATCH', body: draft });
      setEditing(null);
      return pick('حُفظت الوردية.', 'Shift saved.');
    });
  }

  function duplicate(t: ShiftTemplate) {
    void run(async () => {
      await apiRequest('/hr/shift-templates', { method: 'POST', body: { branchId, name: `${t.name} ${pick('(نسخة)', '(copy)')}`.slice(0, 80), color: t.color, startMinute: t.startMinute, endMinute: t.endMinute, breakMinutes: t.breakMinutes, kind: t.kind, overtimeAllowed: t.overtimeAllowed, weekdays: t.weekdays } });
      return pick(`نُسخت «${t.name}».`, `"${t.name}" duplicated.`);
    });
  }

  function setArchived(t: ShiftTemplate, archived: boolean) {
    void run(async () => {
      await apiRequest(`/hr/shift-templates/${t.id}`, { method: 'PATCH', body: { archived } });
      return archived ? pick('أُوقفت الوردية؛ لا تظهر في المخطط.', 'Shift disabled; it leaves the planner.') : pick('أُعيد تفعيل الوردية.', 'Shift enabled again.');
    });
  }

  async function remove(t: ShiftTemplate) {
    const planned = t.assignedCount > 0
      ? pick(`${t.assignedCount} موظف لديهم هذه الوردية مخططة؛ تبقى أيامهم المخططة كما هي.`, `${t.assignedCount} people have it planned; their planned days stay as they are.`)
      : undefined;
    if (!(await askConfirm({ title: pick(`حذف «${t.name}» نهائياً؟`, `Delete "${t.name}" for good?`), message: planned, tone: 'danger', confirmLabel: pick('حذف', 'Delete') }))) return;
    void run(async () => {
      await apiRequest(`/hr/shift-templates/${t.id}`, { method: 'DELETE' });
      return pick('حُذفت الوردية.', 'Shift deleted.');
    });
  }

  const visible = useMemo(() => templates.filter((t) => {
    if (status === 'active' && t.archived) return false;
    if (status === 'archived' && !t.archived) return false;
    if (kind !== 'all' && t.kind !== kind) return false;
    return !search.trim() || t.name.toLowerCase().includes(search.trim().toLowerCase());
  }), [templates, status, kind, search]);

  const active = templates.filter((t) => !t.archived);
  const stats = [
    { label: pick('إجمالي الورديات', 'Total shifts'), value: String(active.length) },
    { label: pick('مُسندة', 'Assigned'), value: String(active.filter((t) => t.assignedCount > 0).length) },
    { label: pick('غير مُسندة', 'Unassigned'), value: String(active.filter((t) => t.assignedCount === 0).length) },
    { label: pick('متوسط المدة', 'Average length'), value: active.length ? durationText(Math.round(active.reduce((s, t) => s + t.shiftMinutes, 0) / active.length), isArabic) : '—' },
    { label: pick('ليلية', 'Night'), value: String(active.filter((t) => t.overnight).length) },
    { label: pick('مرنة', 'Flexible'), value: String(active.filter((t) => t.kind === 'FLEXIBLE').length) },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{pick('الورديات والحضور', 'SHIFTS & ATTENDANCE')}</p>
          <h1 className="mt-2 text-2xl font-black text-slate-950"><PageIcon name="shiftTemplates" />{pick('قوالب الورديات', 'Shift templates')}</h1>
          <p className="mt-2 text-sm text-slate-500">{pick('أنشئ الورديات مرة واحدة، ثم وزّعها على الموظفين من مخطط الأسبوع أو التناوب.', 'Create shifts once, then plan them on people from the weekly planner or a rotation.')}</p>
        </div>
        {canManage && editing === null && <button className="primary-button" onClick={() => setEditing('new')} type="button"><Plus className="h-4 w-4" />{pick('وردية جديدة', 'New shift')}</button>}
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((s) => <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" key={s.label}><p className="text-xs text-slate-500">{s.label}</p><p className="mt-1 text-xl font-black">{s.value}</p></div>)}
      </section>

      {editing !== null && <ShiftTemplateForm busy={busy} initial={editing === 'new' ? null : editing} isArabic={isArabic} key={editing === 'new' ? 'new' : editing.id} onCancel={() => setEditing(null)} onSave={save} weekStartsOn={weekStartsOn} />}

      <section className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <label className="min-w-48 flex-1 space-y-1 text-sm"><span className="flex items-center gap-1"><Search className="h-4 w-4" />{pick('بحث', 'Search')}</span>
          <input autoComplete="off" className="form-control" enterKeyHint="search" onChange={(e) => setSearch(e.target.value)} placeholder={pick('اسم الوردية', 'Shift name')} type="search" value={search} />
        </label>
        <label className="space-y-1 text-sm"><span>{pick('الحالة', 'Status')}</span>
          <select className="form-control" onChange={(e) => setStatus(e.target.value as StatusFilter)} value={status}>
            <option value="active">{pick('مفعّلة', 'Active')}</option><option value="archived">{pick('موقوفة', 'Disabled')}</option><option value="all">{pick('الكل', 'All')}</option>
          </select>
        </label>
        <label className="space-y-1 text-sm"><span>{pick('النوع', 'Type')}</span>
          <select className="form-control" onChange={(e) => setKind(e.target.value as KindFilter)} value={kind}>
            <option value="all">{pick('الكل', 'All')}</option><option value="STRICT">{pick('صارمة', 'Strict')}</option><option value="FLEXIBLE">{pick('مرنة', 'Flexible')}</option>
          </select>
        </label>
      </section>

      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}
      {loading && <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ التحميل…', 'Loading…')}</p>}
      {!loading && visible.length === 0 && <EmptyState icon={<CalendarRange className="h-6 w-6" />}>{templates.length === 0 ? pick('لا توجد ورديات بعد. أنشئ أول وردية لتبدأ التخطيط.', 'No shifts yet. Create the first one to start planning.') : pick('لا توجد ورديات تطابق البحث.', 'No shifts match.')}</EmptyState>}

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visible.map((t) => (
          <article className={`space-y-3 rounded-2xl border bg-white p-5 shadow-sm ${t.archived ? 'border-slate-200 opacity-70' : 'border-slate-200'}`} key={t.id}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ backgroundColor: t.color }} />
                <h3 className="font-extrabold">{t.name}</h3>
              </div>
              <StatusBadge tone={t.archived ? 'neutral' : 'success'}>{t.archived ? pick('موقوفة', 'Disabled') : pick('مفعّلة', 'Active')}</StatusBadge>
            </div>
            <p className="flex items-center gap-2 text-sm font-semibold" dir="ltr"><Clock className="h-4 w-4 text-slate-400" />{minuteToClock(t.startMinute)} – {minuteToClock(t.endMinute)}{t.overnight && <Moon className="h-4 w-4 text-indigo-500" aria-label={pick('ليلية', 'Night')} />}</p>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-slate-100 px-2 py-0.5">{durationText(t.shiftMinutes, isArabic)}{t.breakMinutes > 0 ? pick(` · استراحة ${t.breakMinutes} د`, ` · ${t.breakMinutes}m break`) : ''}</span>
              <StatusBadge icon={null} tone={t.kind === 'FLEXIBLE' ? 'info' : 'neutral'}>{t.kind === 'FLEXIBLE' ? pick('مرنة', 'Flexible') : pick('صارمة', 'Strict')}</StatusBadge>
              {t.overtimeAllowed && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">{pick('عمل إضافي', 'Overtime')}</span>}
            </div>
            {t.weekdays.length > 0 && <div className="flex flex-wrap gap-1 text-xs">{orderedWeekdays(weekStartsOn).filter((d) => t.weekdays.includes(d)).map((d) => <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-indigo-700" key={d}>{weekdayName(d, isArabic)}</span>)}</div>}
            <div className="flex flex-wrap gap-4 text-xs text-slate-600">
              <span className="flex items-center gap-1"><Users className="h-4 w-4" />{pick(`${t.assignedCount} موظف مخطط`, `${t.assignedCount} planned`)}</span>
              {t.weeklyMinutesPerPerson > 0 && <span>{pick(`~${durationText(t.weeklyMinutesPerPerson, true)} أسبوعياً للفرد`, `~${durationText(t.weeklyMinutesPerPerson, false)}/week per person`)}</span>}
            </div>
            {canManage && <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
              {!t.archived && <button className="secondary-button" disabled={busy} onClick={() => onOpenPlanner(t.id)} type="button"><CalendarRange className="h-4 w-4" />{pick('إسناد', 'Assign')}</button>}
              <button aria-label={pick(`تعديل ${t.name}`, `Edit ${t.name}`)} className="secondary-button" disabled={busy} onClick={() => setEditing(t)} type="button"><Pencil className="h-4 w-4" /></button>
              <button aria-label={pick(`نسخ ${t.name}`, `Duplicate ${t.name}`)} className="secondary-button" disabled={busy} onClick={() => duplicate(t)} type="button"><Copy className="h-4 w-4" /></button>
              <button aria-label={t.archived ? pick(`تفعيل ${t.name}`, `Enable ${t.name}`) : pick(`إيقاف ${t.name}`, `Disable ${t.name}`)} className="secondary-button" disabled={busy} onClick={() => setArchived(t, !t.archived)} type="button">{t.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}</button>
              <button aria-label={pick(`حذف ${t.name}`, `Delete ${t.name}`)} className="secondary-button text-rose-700" disabled={busy} onClick={() => remove(t)} type="button"><Trash2 className="h-4 w-4" /></button>
            </div>}
          </article>
        ))}
      </section>
    </div>
  );
}
