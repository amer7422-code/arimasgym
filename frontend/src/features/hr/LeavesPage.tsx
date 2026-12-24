import { Stepper } from '../../shared/ui/Stepper';
import { PageIcon } from '../../shared/ui/PageIcon';
import { DateTile, LevelBar, Monogram } from '../../shared/ui/Shapes';
import { EmptyState } from '../../shared/ui/Primitives';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { TabPanel, Tabs } from '../../shared/ui/Tabs';
import { notify } from '../../shared/ui/Toast';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Check, LoaderCircle, Plus, RotateCcw, X } from 'lucide-react';
import { Users, CalendarDays, Archive, CalendarPlus, ArchiveRestore, Ban, Pencil, Save } from '../../shared/ui/solidGlyphs';
import { clearLoadError } from '../../shared/liveSync/loadError';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { EmployeeFileLink } from './EmployeeFileLink';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { LeaveRequestForm } from './LeaveRequestForm';
import { errorText, isoDay, LEAVE_STATUS_LABELS, query, SHIFT_COLORS, type LeaveBalances, type LeaveRequest, type LeaveStatus, type LeaveType } from './hrShared';

// HR-LEAVES-04: leave of one branch. Requests wait for someone with hr.leaves.approve other than the employee; a refusal
// says why. Balances count whole calendar days per type and calendar year at every branch of the person. The owner keeps
// the leave types and each employee's own days (hr.leaves.manage). Paid or unpaid is a mark only and changes no pay.

type Props = { isArabic: boolean };
type Tab = 'requests' | 'balances' | 'types';

export default function LeavesPage({ isArabic }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const canApprove = auth.hasPermission('hr.leaves.approve');
  const canManage = auth.hasPermission('hr.leaves.manage');
  const [tab, setTab] = useState<Tab>('requests');
  const [status, setStatus] = useState<LeaveStatus | 'all'>('PENDING');
  const [year, setYear] = useState(Number(isoDay(new Date()).slice(0, 4)));
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [balances, setBalances] = useState<LeaveBalances | null>(null);
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [refusing, setRefusing] = useState<string | null>(null);
  const [refuseNote, setRefuseNote] = useState('');
  const [editingCell, setEditingCell] = useState<string | null>(null);
  const [cellDays, setCellDays] = useState('');
  const loadError = useRef<string | null>(null);

  // A quiet reload (LIVE-SYNC-01) keeps what is on screen, shows no spinner and leaves a change's message alone.
  const load = useCallback(async (quiet = false) => {
    if (!branchId) return;
    if (!quiet) { setLoading(true); setError(null); }
    try {
      const [list, bal, allTypes] = await Promise.all([
        apiRequest<LeaveRequest[]>(`/hr/leaves${query({ branchId, status: status === 'all' ? undefined : status })}`),
        apiRequest<LeaveBalances>(`/hr/leaves/balances${query({ branchId, year: String(year) })}`),
        apiRequest<LeaveType[]>(`/hr/leave-types${query({ includeArchived: canManage ? 'true' : undefined })}`),
      ]);
      setRequests(list);
      setBalances(bal);
      setTypes(allTypes);
      if (quiet) clearLoadError(setError, loadError);
    } catch (e) {
      if (quiet) throw e;
      setError(loadError.current = errorText(e, pick('تعذر تحميل الإجازات.', 'Could not load leave.')));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [branchId, status, year, canManage]);

  useEffect(() => { void load(); }, [load]);
  // Refreshes itself, but not while a leave is being added, refused or a balance edited.
  useAutoRefresh(() => load(true), { enabled: !loading && !busy && !adding && refusing === null && editingCell === null });

  async function act(run: () => Promise<unknown>, message: string) {
    setBusy(true); setError(null);
    try {
      await run();
      notify(message);
      setRefusing(null); setRefuseNote(''); setEditingCell(null);
      await load();
    } catch (e) {
      setError(errorText(e, pick('تعذر حفظ التغيير.', 'Could not save the change.')));
    } finally {
      setBusy(false);
    }
  }

  const isSelf = (r: LeaveRequest) => r.employeeUserId !== null && r.employeeUserId === auth.user?.id;
  const activeTypes = types.filter((t) => !t.archived);
  const branches = branchId ? [{ id: branchId, name: '' }] : [];
  const tabs: { id: Tab; label: string }[] = [
    { id: 'requests', label: pick('الطلبات', 'Requests') },
    { id: 'balances', label: pick('الأرصدة', 'Balances') },
    ...(canManage ? [{ id: 'types' as const, label: pick('أنواع الإجازات', 'Leave types') }] : []),
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{pick('الورديات والحضور', 'SHIFTS & ATTENDANCE')}</p>
          <h1 className="mt-2 text-2xl font-black text-slate-950"><PageIcon name="staffLeaves" />{pick('إجازات الموظفين', 'Staff leave')}</h1>
          <p className="mt-2 text-sm text-slate-500">{pick('أيام تقويمية كاملة. لا يعتمد أحد إجازته بنفسه. أيام الإجازة «بدون أجر» تُخصم من الراتب الشهري عندما تسمح إعدادات الرواتب بذلك.', 'Whole calendar days. Nobody approves their own leave. Unpaid leave days are deducted from the monthly salary when the payroll settings say so.')}</p>
        </div>
        <div className="flex gap-2">
          {canApprove && <button className="primary-button" onClick={() => setAdding((v) => !v)} type="button"><CalendarPlus className="h-4 w-4" />{pick('إضافة إجازة لموظف', 'Add leave for an employee')}</button>}
        </div>
      </header>

      {adding && balances && activeTypes.length > 0 && <LeaveRequestForm branches={branches} employees={balances.rows.map((r) => r.employee).filter((e) => e.userId !== auth.user?.id)} isArabic={isArabic} onCancel={() => setAdding(false)} onDone={(m) => { setAdding(false); notify(m); void load(); }} types={activeTypes} />}

      <Tabs idBase="leaves" items={tabs} label={pick('عروض الإجازات', 'Leave views')} onChange={setTab} value={tab} />

      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      {loading && <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ التحميل…', 'Loading…')}</p>}

      <TabPanel className="space-y-6" idBase="leaves" value={tab}>
      {tab === 'requests' && <section className="space-y-3">
        <label className="inline-flex items-center gap-2 text-sm"><span>{pick('الحالة', 'Status')}</span>
          <select className="form-control" onChange={(e) => setStatus(e.target.value as LeaveStatus | 'all')} value={status}>
            <option value="all">{pick('الكل', 'All')}</option>
            {(Object.keys(LEAVE_STATUS_LABELS) as LeaveStatus[]).map((s) => <option key={s} value={s}>{isArabic ? LEAVE_STATUS_LABELS[s].ar : LEAVE_STATUS_LABELS[s].en}</option>)}
          </select>
        </label>
        {!loading && requests.length === 0 && <EmptyState icon={<CalendarDays className="h-6 w-6" />}>{pick('لا توجد طلبات.', 'No requests.')}</EmptyState>}
        {requests.length > 0 && <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-[60rem] w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500"><tr>{[pick('الموظف', 'Employee'), pick('النوع', 'Type'), pick('الفترة', 'Dates'), pick('الأيام', 'Days'), pick('السبب', 'Reason'), pick('الحالة', 'Status'), ''].map((h, i) => <th className="p-3 text-start" key={i}>{h}</th>)}</tr></thead>
            <tbody>
              {requests.map((r) => {
                const label = LEAVE_STATUS_LABELS[r.status];
                const self = isSelf(r);
                return (
                  <Fragment key={r.id}>
                    <tr className="border-t border-slate-100">
                      <td className="p-3 font-semibold"><EmployeeFileLink employeeProfileId={r.employeeProfileId} name={r.employeeName} /></td>
                      <td className="p-3"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.color }} /> {r.typeName}{!r.paid && <span className="block text-xs text-slate-500">{pick('بدون أجر', 'Unpaid')}</span>}</td>
                      <td className="p-3"><span className="person-name"><DateTile date={r.startsOn} locale={isArabic ? 'ar-EG' : 'en-GB'} /><bdi dir="ltr">{r.startsOn === r.endsOn ? r.startsOn : `${r.startsOn} → ${r.endsOn}`}</bdi></span></td>
                      <td className="p-3 font-bold">{r.days}</td>
                      <td className="p-3 text-xs">{r.reason}{r.decisionNote && <span className="block text-slate-500">{pick('ملاحظة القرار: ', 'Decision note: ')}{r.decisionNote}</span>}</td>
                      <td className="p-3"><StatusBadge status={r.status} tone={label.tone}>{isArabic ? label.ar : label.en}</StatusBadge>
                        {(r.decidedByName || r.cancelledByName) && <span className="block text-xs text-slate-500">{r.cancelledByName ?? r.decidedByName}</span>}</td>
                      <td className="p-3">
                        {canApprove && !self && <div className="flex gap-1">
                          {r.status === 'PENDING' && <button aria-label={pick(`اعتماد إجازة ${r.employeeName}`, `Approve ${r.employeeName}'s leave`)} className="secondary-button" disabled={busy} onClick={() => void act(() => apiRequest(`/hr/leaves/${r.id}/approve`, { method: 'POST', body: {} }), pick(`اعتُمدت إجازة ${r.employeeName}.`, `${r.employeeName}'s leave was approved.`))} type="button"><Check className="h-4 w-4" /></button>}
                          {r.status === 'PENDING' && <button aria-label={pick(`رفض إجازة ${r.employeeName}`, `Refuse ${r.employeeName}'s leave`)} className="secondary-button" disabled={busy} onClick={() => { setRefusing(refusing === r.id ? null : r.id); setRefuseNote(''); }} type="button"><Ban className="h-4 w-4" /></button>}
                          {(r.status === 'PENDING' || r.status === 'APPROVED') && <button aria-label={pick(`إلغاء إجازة ${r.employeeName}`, `Cancel ${r.employeeName}'s leave`)} className="secondary-button" disabled={busy} onClick={() => { void askConfirm({ title: pick(`إلغاء إجازة ${r.employeeName} (${r.days} يوم)؟`, `Cancel ${r.employeeName}'s leave (${r.days} days)?`), tone: 'danger', confirmLabel: pick('إلغاء الإجازة', 'Cancel leave'), cancelLabel: pick('إبقاء الإجازة', 'Keep leave') }).then((ok) => { if (ok) void act(() => apiRequest(`/hr/leaves/${r.id}/cancel`, { method: 'POST' }), pick('أُلغيت الإجازة.', 'The leave was cancelled.')); }); }} type="button"><RotateCcw className="h-4 w-4" /></button>}
                        </div>}
                        {self && r.status === 'PENDING' && <span className="text-xs text-slate-500">{pick('طلبك: يقرره مدير آخر', 'Yours: another manager decides')}</span>}
                      </td>
                    </tr>
                    {refusing === r.id && <tr><td className="p-3" colSpan={7}>
                      <div className="flex flex-wrap items-end gap-2">
                        <label className="min-w-64 flex-1 space-y-1 text-sm"><span>{pick('سبب الرفض', 'Reason for refusing')}</span><input className="form-control" maxLength={300} onChange={(e) => setRefuseNote(e.target.value)} value={refuseNote} /></label>
                        <button className="primary-button" disabled={busy || refuseNote.trim().length < 3} onClick={() => void act(() => apiRequest(`/hr/leaves/${r.id}/reject`, { method: 'POST', body: { note: refuseNote.trim() } }), pick(`رُفض طلب ${r.employeeName}.`, `${r.employeeName}'s request was refused.`))} type="button"><Ban className="h-4 w-4" />{pick('رفض', 'Refuse')}</button>
                        <button className="secondary-button" onClick={() => setRefusing(null)} type="button"><X className="h-4 w-4" /></button>
                      </div>
                    </td></tr>}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>}
      </section>}

      {tab === 'balances' && balances && <section className="space-y-3">
        <label className="inline-flex items-center gap-2 text-sm"><span>{pick('السنة', 'Year')}</span>
          <Stepper><input className="form-control w-28" max={2100} min={2000} onChange={(e) => setYear(Number(e.target.value) || year)} type="number" value={year} /></Stepper>
        </label>
        {balances.rows.length === 0 && <EmptyState icon={<Users className="h-6 w-6" />}>{pick('لا يوجد موظفون في هذا الفرع في هذه السنة.', 'Nobody works at this branch this year.')}</EmptyState>}
        {balances.rows.length > 0 && <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-[48rem] w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-3 text-start">{pick('الموظف', 'Employee')}</th>{balances.types.map((t) => <th className="p-3 text-start" key={t.id}><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: t.color }} /> {t.name}</th>)}</tr></thead>
            <tbody>
              {balances.rows.map((row) => (
                <tr className="border-t border-slate-100" key={row.employee.employeeProfileId}>
                  <td className="p-3 font-semibold"><span className="person-name"><Monogram name={row.employee.fullName} />{row.employee.fullName}</span></td>
                  {balances.types.map((t) => {
                    const b = row.balances.find((x) => x.leaveTypeId === t.id);
                    const cell = `${row.employee.employeeProfileId}|${t.id}`;
                    if (!b) return <td className="p-3" key={t.id}>—</td>;
                    return (
                      <td className="p-3 align-top" key={t.id}>
                        {b.allowance === null
                          ? <span className="font-bold">{pick(`${b.used} يوم`, `${b.used} days`)}</span>
                          : <span className={`font-bold ${b.remaining !== null && b.remaining <= 0 ? 'text-rose-700' : ''}`}>{pick(`متبقي ${b.remaining} من ${b.allowance}`, `${b.remaining} of ${b.allowance} left`)}</span>}
                        {b.allowance !== null && b.remaining !== null && <LevelBar kind="left" max={b.allowance} value={b.remaining} />}
                        <span className="block text-xs text-slate-500">{pick(`معتمد ${b.used}، منتظر ${b.pending}`, `${b.used} approved, ${b.pending} waiting`)}{b.custom && pick(' · رصيد خاص', ' · own allowance')}</span>
                        {canManage && editingCell !== cell && <button className="mt-1 text-xs font-bold text-violet-700 hover:underline" onClick={() => { setEditingCell(cell); setCellDays(b.custom && b.allowance !== null ? String(b.allowance) : ''); }} type="button"><Pencil className="inline h-3 w-3" /> {pick('تعديل الرصيد', 'Edit days')}</button>}
                        {canManage && editingCell === cell && <div className="mt-1 flex items-center gap-1">
                          <input aria-label={pick('أيام هذا الموظف', 'This employee\'s days')} className="form-control w-20" max={366} min={0} onChange={(e) => setCellDays(e.target.value)} placeholder={t.yearlyDays === null ? '∞' : String(t.yearlyDays)} type="number" value={cellDays} />
                          <button aria-label={pick('حفظ', 'Save')} className="secondary-button" disabled={busy} onClick={() => void act(() => apiRequest('/hr/leaves/allowances', { method: 'PUT', body: { employeeProfileId: row.employee.employeeProfileId, leaveTypeId: t.id, year, days: cellDays === '' ? null : Number(cellDays) } }), pick(cellDays === '' ? 'عاد الرصيد إلى الافتراضي.' : 'حُفظ الرصيد الخاص.', cellDays === '' ? 'The default days apply again.' : 'The own allowance was saved.'))} type="button"><Save className="h-4 w-4" /></button>
                          <button aria-label={pick('إلغاء', 'Cancel')} className="secondary-button" onClick={() => setEditingCell(null)} type="button"><X className="h-4 w-4" /></button>
                        </div>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {canManage && <p className="p-3 text-xs text-slate-500">{pick('اترك الخانة فارغة واحفظ للعودة إلى أيام النوع الافتراضية.', 'Leave the box empty and save to go back to the type\'s default days.')}</p>}
        </div>}
      </section>}

      {tab === 'types' && canManage && <LeaveTypesEditor busy={busy} isArabic={isArabic} onSave={act} types={types} />}
      </TabPanel>
    </div>
  );
}

type EditorProps = { isArabic: boolean; types: LeaveType[]; busy: boolean; onSave: (run: () => Promise<unknown>, message: string) => Promise<void> };
type Draft = { name: string; color: string; paid: boolean; yearlyDays: string };

function LeaveTypesEditor({ isArabic, types, busy, onSave }: EditorProps) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({ name: '', color: SHIFT_COLORS[0], paid: true, yearlyDays: '' });

  function open(type: LeaveType | null) {
    setEditing(type?.id ?? 'new');
    setDraft(type ? { name: type.name, color: type.color, paid: type.paid, yearlyDays: type.yearlyDays === null ? '' : String(type.yearlyDays) } : { name: '', color: SHIFT_COLORS[0], paid: true, yearlyDays: '' });
  }

  function save() {
    const body = { name: draft.name.trim(), color: draft.color, paid: draft.paid, yearlyDays: draft.yearlyDays === '' ? null : Number(draft.yearlyDays) };
    const isNew = editing === 'new';
    void onSave(
      () => apiRequest(isNew ? '/hr/leave-types' : `/hr/leave-types/${editing}`, { method: isNew ? 'POST' : 'PATCH', body }),
      pick(isNew ? `أُضيف نوع «${body.name}».` : `حُفظ نوع «${body.name}».`, isNew ? `"${body.name}" was added.` : `"${body.name}" was saved.`),
    ).then(() => setEditing(null));
  }

  const form = <div className="grid gap-3 rounded-2xl border border-violet-200 bg-violet-50/40 p-4 sm:grid-cols-2 lg:grid-cols-4">
    <label className="space-y-1 text-sm"><span>{pick('الاسم', 'Name')}</span><input className="form-control" maxLength={60} onChange={(e) => setDraft({ ...draft, name: e.target.value })} value={draft.name} /></label>
    <label className="space-y-1 text-sm"><span>{pick('أيام السنة (فارغ = بلا حد)', 'Days a year (empty = no limit)')}</span><Stepper><input className="form-control" max={366} min={0} onChange={(e) => setDraft({ ...draft, yearlyDays: e.target.value })} type="number" value={draft.yearlyDays} /></Stepper></label>
    <label className="flex items-center gap-2 text-sm"><input checked={draft.paid} onChange={(e) => setDraft({ ...draft, paid: e.target.checked })} role="switch" type="checkbox" />{pick('مدفوعة (علامة فقط)', 'Paid (a mark only)')}</label>
    <div className="flex flex-wrap items-center gap-1">{SHIFT_COLORS.map((c) => <button aria-label={c} aria-pressed={draft.color === c} className={`h-7 w-7 rounded-full ring-offset-2 ${draft.color === c ? 'ring-2 ring-slate-900' : ''}`} key={c} onClick={() => setDraft({ ...draft, color: c })} style={{ backgroundColor: c }} type="button" />)}</div>
    <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
      <button className="primary-button" disabled={busy || draft.name.trim().length < 2} onClick={save} type="button"><Save className="h-4 w-4" />{pick('حفظ', 'Save')}</button>
      <button className="secondary-button" onClick={() => setEditing(null)} type="button"><X className="h-4 w-4" />{pick('إلغاء', 'Cancel')}</button>
    </div>
  </div>;

  return (
    <section className="space-y-3">
      {editing === null && <button className="primary-button" onClick={() => open(null)} type="button"><Plus className="h-4 w-4" />{pick('نوع إجازة جديد', 'New leave type')}</button>}
      {editing === 'new' && form}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {types.map((t) => (
          <div className={`rounded-2xl border bg-white p-4 shadow-sm ${t.archived ? 'opacity-60' : ''}`} key={t.id} style={{ borderColor: t.color }}>
            <p className="flex items-center gap-2 font-extrabold"><span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: t.color }} />{t.name}</p>
            <p className="mt-1 text-sm text-slate-600">{t.yearlyDays === null ? pick('بلا حد سنوي', 'No yearly limit') : pick(`${t.yearlyDays} يوم في السنة`, `${t.yearlyDays} days a year`)} · {t.paid ? pick('مدفوعة', 'Paid') : pick('بدون أجر', 'Unpaid')}</p>
            {t.archived && <p className="text-xs text-slate-500">{pick('مؤرشف', 'Archived')}</p>}
            <div className="mt-3 flex gap-2">
              <button className="secondary-button" onClick={() => open(t)} type="button"><Pencil className="h-4 w-4" />{pick('تعديل', 'Edit')}</button>
              <button className="secondary-button" disabled={busy} onClick={() => void onSave(() => apiRequest(`/hr/leave-types/${t.id}`, { method: 'PATCH', body: { archived: !t.archived } }), t.archived ? pick('أُعيد النوع.', 'The type is back.') : pick('أُرشف النوع؛ الطلبات السابقة باقية.', 'The type was archived; past requests stay.'))} type="button">{t.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}{t.archived ? pick('إعادة', 'Restore') : pick('أرشفة', 'Archive')}</button>
            </div>
            {editing === t.id && <div className="mt-3">{form}</div>}
          </div>
        ))}
      </div>
    </section>
  );
}
