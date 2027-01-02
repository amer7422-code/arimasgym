import { Monogram } from '../../shared/ui/Shapes';
import { activitySection, activityText } from '../../shared/activityWords';
import IconFrame from '../../shared/ui/IconFrame';
import { EmptyState } from '../../shared/ui/Primitives';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowRightLeft, Check, LoaderCircle } from 'lucide-react';
import { FileText, Send } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { durationText, errorText, isoDay, LEAVE_STATUS_LABELS, STATUS_LABELS } from './hrShared';
import { PAYROLL_STATUS_LABELS, monthName, moneyText } from './payrollShared';
import {
  CLASSIFICATION_LABELS, CONTRACT_VERSION_LABELS, words,
  type EmployeeFile, type FileContract,
} from './staffScreensShared';
import { FileDocuments, FileTraining, FileWarnings } from '../people/EmployeeFileRecords';
import PermitMarks from '../shiftRequests/PermitMarks';
import EmployeeTarget from '../targets/EmployeeTarget';
import EmployeeReviews from '../reviews/EmployeeReviews';
import PointsCard from '../staffPoints/PointsCard';

// HR-SCREENS-06: one page per employee. The overview, then each tab the club shows (Settings > staff screens) and the
// reader may read in the employee's branches; the server decides both, so a tab missing here is missing there too.
// Moves between branches, ending employment and contract steps call the existing HR routes, which check again.
type TabId = 'overview' | 'employment' | 'contracts' | 'attendance' | 'shifts' | 'leaves' | 'payslips' | 'documents' | 'warnings' | 'training' | 'changeLog';
type Props = { employeeId: string; isArabic: boolean };

const TAB_LABELS: Record<TabId, { ar: string; en: string }> = {
  overview: { ar: 'نظرة عامة', en: 'Overview' },
  employment: { ar: 'التوظيف والتنقل', en: 'Employment' },
  contracts: { ar: 'العقد والراتب', en: 'Contract' },
  attendance: { ar: 'الحضور', en: 'Attendance' },
  shifts: { ar: 'الورديات', en: 'Shifts' },
  leaves: { ar: 'الإجازات', en: 'Leave' },
  payslips: { ar: 'قسائم الراتب', en: 'Payslips' },
  documents: { ar: 'المستندات', en: 'Documents' },
  warnings: { ar: 'الإنذارات', en: 'Warnings' },
  training: { ar: 'التدريب', en: 'Training' },
  changeLog: { ar: 'سجل التعديلات', en: 'Change log' },
};

function clock(iso: string | null): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
}

export default function EmployeeFilePage({ employeeId, isArabic }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [file, setFile] = useState<EmployeeFile | null>(null);
  const [tab, setTab] = useState<TabId>('overview');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setFile(await apiRequest<EmployeeFile>(`/hr/employees/${encodeURIComponent(employeeId)}/file`));
    } catch (err) {
      setFile(null);
      setError(errorText(err, pick('تعذر فتح ملف الموظف.', 'Could not open the employee file.')));
    } finally {
      setLoading(false);
    }
  }, [employeeId, isArabic]);

  useEffect(() => { void load(); }, [load]);

  const tabs = useMemo<TabId[]>(() => {
    if (!file) return ['overview'];
    const sections: TabId[] = ['employment', 'contracts', 'attendance', 'shifts', 'leaves', 'payslips', 'documents', 'warnings', 'training', 'changeLog'];
    return ['overview', ...sections.filter((id) => (file[id as Exclude<TabId, 'overview'>]?.data ?? null) !== null)];
  }, [file]);

  async function act(run: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await run();
      setNotice(done);
      await load();
    } catch (err) {
      setError(errorText(err, pick('تعذر الحفظ.', 'Could not save.')));
    } finally {
      setBusy(false);
    }
  }

  if (loading && !file) return <p className="flex items-center gap-2 p-6 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ فتح الملف…', 'Opening the file…')}</p>;
  if (!file) return <div className="space-y-3 p-6"><p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p><a className="secondary-button inline-flex" href="#/system/users">{pick('قائمة الموظفين', 'Staff list')}</a></div>;

  const e = file.employee;
  const primary = e.current.find((c) => c.isPrimary) ?? null;

  return (
    <div className="space-y-4" dir={isArabic ? 'rtl' : 'ltr'}>
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <Monogram name={e.fullName} size="md" />
          <div>
            <h1 className="text-xl font-black">{e.fullName}</h1>
            <p className="text-sm text-slate-500">{pick(`رقم ${e.employeeNo}`, `No. ${e.employeeNo}`)}{primary && ` · ${primary.title ?? ''} · ${primary.branchName}`}</p>
          </div>
        </div>
        <a className="secondary-button" href="#/system/users">{pick('قائمة الموظفين', 'Staff list')}</a>
      </header>

      <nav aria-label={pick('أقسام الملف', 'File sections')} className="flex flex-wrap gap-2">
        {tabs.map((id) => <button aria-pressed={tab === id} className={tab === id ? 'primary-button' : 'secondary-button'} key={id} onClick={() => setTab(id)} type="button">{isArabic ? TAB_LABELS[id].ar : TAB_LABELS[id].en}</button>)}
      </nav>

      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        {tab === 'overview' && <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-slate-500">{pick('مكان العمل الحالي', 'Current workplace')}</dt><dd className="font-semibold">{e.current.length === 0 ? '—' : e.current.map((c) => `${c.branchName}${c.title ? ` (${c.title})` : ''}${c.isPrimary ? pick(' · رئيسي', ' · main') : ''}`).join('، ')}</dd></div>
          <div><dt className="text-slate-500">{pick('بداية العمل', 'Started')}</dt><dd className="font-semibold" dir="ltr">{e.startedOn ?? '—'}</dd></div>
          <div><dt className="text-slate-500">{pick('الفرق', 'Teams')}</dt><dd className="font-semibold">{e.teams.length === 0 ? '—' : e.teams.map((t) => `${t.name}${t.isLead ? pick(' (قائد)', ' (lead)') : ''}`).join('، ')}</dd></div>
          <div><dt className="text-slate-500">{pick('حساب الدخول', 'Login account')}</dt><dd className="font-semibold">{e.account ? <><bdi dir="ltr">{e.account.phone}</bdi> · {e.account.status === 'ACTIVE' ? pick('مفعّل', 'active') : pick('معطّل', 'disabled')}</> : pick('بلا حساب دخول', 'No login account')}</dd></div>
          {e.account && <div className="sm:col-span-2"><dt className="text-slate-500">{pick('التصنيف', 'Classifications')}</dt><dd className="font-semibold">{e.account.classifications.length === 0 ? '—' : e.account.classifications.map((c) => words(CLASSIFICATION_LABELS[c], isArabic, c)).join('، ')}</dd></div>}
          {file.can.editAccount && <p className="text-xs text-slate-500 sm:col-span-2">{pick('تعديل الاسم والهاتف والصورة والأدوار وكلمة المرور من قائمة الموظفين.', 'Name, phone, photo, roles and password are edited from the staff list.')}</p>}
        </dl>}
        {/* TARGETS-01: what they sold, beside their targets. */}
        {tab === 'overview' && <EmployeeTarget isArabic={isArabic} userId={e.userId} />}
        {/* REVIEWS-01: their monthly reviews. */}
        {tab === 'overview' && <EmployeeReviews employeeProfileId={e.id} isArabic={isArabic} />}
        {/* POINTS-01: their points and badges. */}
        {tab === 'overview' && <PointsCard employeeProfileId={e.id} isArabic={isArabic} />}

        {tab === 'employment' && file.employment.data && <EmploymentTab
          busy={busy} canManage={file.can.manageEmployment} employeeId={e.id} isArabic={isArabic} onAct={act}
          periods={file.employment.data.periods} primaryBranchId={primary?.branchId ?? null}
          branches={auth.branches.filter((b) => b.id !== primary?.branchId)}
        />}

        {tab === 'contracts' && file.contracts.data && <ContractsTab busy={busy} can={file.can} contracts={file.contracts.data.contracts} isArabic={isArabic} onAct={act} />}

        {tab === 'attendance' && file.attendance.data && <div className="space-y-3">
          <p className="text-sm text-slate-500" dir="ltr">{file.attendance.data.from} → {file.attendance.data.to}</p>
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <div><dt className="text-slate-500">{pick('حاضر', 'Present')}</dt><dd className="text-lg font-black">{file.attendance.data.summary.present}</dd></div>
            <div><dt className="text-slate-500">{pick('غائب', 'Absent')}</dt><dd className="text-lg font-black">{file.attendance.data.summary.absent}</dd></div>
            <div><dt className="text-slate-500">{pick('تأخير', 'Late')}</dt><dd className="text-lg font-black">{file.attendance.data.summary.lateDays}</dd></div>
            <div><dt className="text-slate-500">{pick('ساعات العمل', 'Worked')}</dt><dd className="text-lg font-black">{durationText(file.attendance.data.summary.workedMinutes, isArabic)}</dd></div>
          </dl>
          <ul className="divide-y divide-slate-100 text-sm">
            {file.attendance.data.rows.length === 0 && <li className="py-3 text-slate-500">{pick('لا ورديات ولا حضور في آخر 30 يوماً.', 'No shifts or attendance in the last 30 days.')}</li>}
            {file.attendance.data.rows.map((r) => <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={`${r.branchId}-${r.workDate}`}>
              <span dir="ltr">{r.workDate}</span>
              <StatusBadge status={r.status} tone={STATUS_LABELS[r.status].tone}>{isArabic ? STATUS_LABELS[r.status].ar : STATUS_LABELS[r.status].en}</StatusBadge>
              <span dir="ltr">{clock(r.firstIn)} – {clock(r.lastOut)}</span>
              {r.lateMinutes > 0 && <span className="text-amber-700">{pick(`تأخير ${r.lateMinutes} د`, `${r.lateMinutes} min late`)}</span>}
              <PermitMarks isArabic={isArabic} permits={r.permits} />
            </li>)}
          </ul>
        </div>}

        {tab === 'shifts' && file.shifts.data && <ul className="divide-y divide-slate-100 text-sm">
          {file.shifts.data.shifts.length === 0 && <li className="py-3 text-slate-500">{pick('لا ورديات في الأسبوعين القادمين.', 'No shifts in the next two weeks.')}</li>}
          {file.shifts.data.shifts.map((s) => <li className="flex items-center justify-between gap-2 py-2" key={s.id}>
            <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ backgroundColor: s.color }} />{s.name}</span>
            <span dir="ltr">{s.workDate} · {clock(s.startsAt)} – {clock(s.endsAt)}</span>
          </li>)}
        </ul>}

        {tab === 'leaves' && file.leaves.data && <div className="space-y-3 text-sm">
          <ul className="grid gap-2 sm:grid-cols-2">
            {file.leaves.data.types.map((t) => {
              const b = file.leaves.data?.balances.find((x) => x.leaveTypeId === t.id);
              return <li className="rounded-xl border border-slate-100 p-3" key={t.id}>
                <p className="font-semibold">{t.name}</p>
                <p className="text-slate-500">{pick(`مستخدم ${b?.used ?? 0}`, `Used ${b?.used ?? 0}`)}{b?.remaining !== null && b?.remaining !== undefined ? pick(` · متبقٍ ${b.remaining}`, ` · ${b.remaining} left`) : ''}{b && b.pending > 0 ? pick(` · بانتظار ${b.pending}`, ` · ${b.pending} waiting`) : ''}</p>
              </li>;
            })}
          </ul>
          <ul className="divide-y divide-slate-100">
            {file.leaves.data.requests.length === 0 && <li className="py-3 text-slate-500">{pick('لا طلبات إجازة هذا العام.', 'No leave requests this year.')}</li>}
            {file.leaves.data.requests.map((r) => <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={r.id}>
              <span>{r.typeName} · <span dir="ltr">{r.startsOn} → {r.endsOn}</span> ({r.days})</span>
              <StatusBadge status={r.status} tone={LEAVE_STATUS_LABELS[r.status].tone}>{isArabic ? LEAVE_STATUS_LABELS[r.status].ar : LEAVE_STATUS_LABELS[r.status].en}</StatusBadge>
            </li>)}
          </ul>
        </div>}

        {tab === 'payslips' && file.payslips.data && <ul className="divide-y divide-slate-100 text-sm">
          {file.payslips.data.slips.length === 0 && <li className="py-3 text-slate-500">{pick('لا قسائم معتمدة بعد.', 'No approved payslips yet.')}</li>}
          {file.payslips.data.slips.map((s) => <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={s.id}>
            <span>{monthName(s.month, isArabic)} {s.year} · {s.branchName}</span>
            <StatusBadge tone={PAYROLL_STATUS_LABELS[s.status].tone}>{s.paid ? pick('مصروفة', 'Paid') : pick('لم تُصرف', 'Not paid')}</StatusBadge>
            <span className="font-black" dir="ltr">{moneyText(s.net, s.currency)}</span>
          </li>)}
        </ul>}

        {tab === 'documents' && file.documents.data && <FileDocuments documents={file.documents.data.documents} employeeProfileId={e.id} isArabic={isArabic} onChanged={() => void load()} />}
        {tab === 'warnings' && file.warnings.data && <FileWarnings isArabic={isArabic} onChanged={() => void load()} warnings={file.warnings.data.warnings} />}
        {tab === 'training' && file.training.data && <FileTraining isArabic={isArabic} training={file.training.data.training} />}

        {tab === 'changeLog' && file.changeLog.data && <ul className="divide-y divide-slate-100 text-sm">
          {file.changeLog.data.entries.length === 0 && <li className="py-3 text-slate-500">{pick('لا تعديلات مسجلة.', 'No changes recorded.')}</li>}
          {file.changeLog.data.entries.map((entry) => <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={entry.id}>
            <span className="inline-flex items-center gap-2.5"><IconFrame className="shrink-0" name={activitySection(entry.action)} size="sm" variant="white-surface" />{activityText(entry.action, isArabic)}</span>
            <span className="text-slate-500">{entry.actorName ?? pick('النظام', 'System')} · <span dir="ltr">{entry.at.slice(0, 16).replace('T', ' ')}</span></span>
          </li>)}
        </ul>}
      </section>
    </div>
  );
}

type ActFn = (run: () => Promise<unknown>, done: string) => Promise<void>;

function EmploymentTab({ periods, canManage, employeeId, primaryBranchId, branches, busy, isArabic, onAct }: {
  periods: NonNullable<EmployeeFile['employment']['data']>['periods'];
  canManage: boolean; employeeId: string; primaryBranchId: string | null; branches: { id: string; name: string }[];
  busy: boolean; isArabic: boolean; onAct: ActFn;
}) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const today = isoDay(new Date());
  const [toBranch, setToBranch] = useState(branches[0]?.id ?? '');
  const [startsOn, setStartsOn] = useState(today);
  const [title, setTitle] = useState('');
  const [endsOn, setEndsOn] = useState(today);
  const openPeriod = periods.find((p) => p.endsOn === null) ?? null;

  function transfer(event: FormEvent) {
    event.preventDefault();
    void onAct(
      () => apiRequest('/hr/placements/transfer', { method: 'POST', body: { employeeProfileId: employeeId, branchId: toBranch, startsOn, ...(title.trim() ? { title: title.trim() } : {}) } }),
      pick('نُقل الموظف، وبقي مكان العمل السابق في السجل.', 'The employee was moved; the old workplace stays in the history.'),
    );
  }

  async function endEmployment(event: FormEvent) {
    event.preventDefault();
    if (!openPeriod) return;
    if (!(await askConfirm({ title: pick('إنهاء التوظيف؟', 'End employment?'), message: pick('يبقى الحساب والسجل كما هما.', 'The account and the history are kept.'), tone: 'danger', confirmLabel: pick('إنهاء التوظيف', 'End employment') }))) return;
    void onAct(
      () => apiRequest(`/hr/employment-periods/${openPeriod.id}/close`, { method: 'PATCH', body: { endsOn } }),
      pick('انتهى التوظيف في هذا التاريخ.', 'Employment ends on that date.'),
    );
  }

  return (
    <div className="space-y-4 text-sm">
      {periods.map((p) => <div className="rounded-xl border border-slate-100 p-3" key={p.id}>
        <p className="font-semibold" dir="ltr">{p.startsOn} → {p.endsOn ?? pick('مستمر', 'ongoing')}</p>
        <ul className="mt-2 space-y-1">
          {p.placements.map((pl) => <li className="flex flex-wrap justify-between gap-2" key={pl.id}>
            <span>{pl.branchName}{pl.title ? ` · ${pl.title}` : ''}{pl.isPrimary ? pick(' · رئيسي', ' · main') : ''}</span>
            <span className="text-slate-500" dir="ltr">{pl.startsOn} → {pl.endsOn ?? '…'}</span>
          </li>)}
        </ul>
      </div>)}

      {canManage && primaryBranchId && branches.length > 0 && <form className="grid gap-2 border-t border-slate-200 pt-3 sm:grid-cols-4" onSubmit={transfer}>
        <h3 className="font-bold sm:col-span-4">{pick('نقل إلى فرع آخر', 'Move to another branch')}</h3>
        <label className="space-y-1"><span>{pick('الفرع', 'Branch')}</span><select className="form-control" onChange={(ev) => setToBranch(ev.target.value)} value={toBranch}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label className="space-y-1"><span>{pick('من تاريخ', 'From')}</span><input className="form-control" onChange={(ev) => setStartsOn(ev.target.value)} required type="date" value={startsOn} /></label>
        <label className="space-y-1"><span>{pick('المسمى (اختياري)', 'Title (optional)')}</span><input className="form-control" maxLength={120} onChange={(ev) => setTitle(ev.target.value)} value={title} /></label>
        <button className="primary-button self-end" disabled={busy || !toBranch} type="submit"><ArrowRightLeft className="h-4 w-4" />{pick('نقل', 'Move')}</button>
      </form>}

      {canManage && openPeriod && <form className="grid gap-2 border-t border-slate-200 pt-3 sm:grid-cols-[1fr_auto]" onSubmit={endEmployment}>
        <label className="space-y-1"><span>{pick('إنهاء التوظيف في', 'End employment on')}</span><input className="form-control" onChange={(ev) => setEndsOn(ev.target.value)} required type="date" value={endsOn} /></label>
        <button className="secondary-button self-end" disabled={busy} type="submit">{pick('إنهاء التوظيف', 'End employment')}</button>
      </form>}
    </div>
  );
}

function ContractsTab({ contracts, can, busy, isArabic, onAct }: { contracts: FileContract[]; can: EmployeeFile['can']; busy: boolean; isArabic: boolean; onAct: ActFn }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  if (contracts.length === 0) return <EmptyState icon={<FileText className="h-6 w-6" />}>{pick('لا عقود لهذا الموظف. يمكن إضافة راتب شهري من صفحة الرواتب.', 'No contracts yet. A monthly salary can be added from the payroll page.')}</EmptyState>;
  return (
    <ul className="space-y-3 text-sm">
      {contracts.map((c) => <li className="rounded-xl border border-slate-100 p-3" key={c.id}>
        <p className="font-semibold">{c.contractNumber} · {c.contractType}</p>
        <ul className="mt-2 space-y-2">
          {c.versions.map((v) => <li className="flex flex-wrap items-center justify-between gap-2" key={v.id}>
            <span>{pick(`الإصدار ${v.version}`, `Version ${v.version}`)} · <span dir="ltr">{v.startsOn}</span>{can.readCompensation && v.compensationAmount ? <span dir="ltr"> · {moneyText(v.compensationAmount, v.compensationCurrency ?? '')} / {v.compensationFrequency}</span> : null}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">{words(CONTRACT_VERSION_LABELS[v.status], isArabic, v.status)}</span>
            {v.status === 'DRAFT' && can.submitContracts && <button className="secondary-button" disabled={busy} onClick={() => void onAct(() => apiRequest(`/hr/contracts/${c.id}/versions/${v.id}/submit`, { method: 'POST' }), pick('أُرسل الإصدار للاعتماد.', 'Sent for approval.'))} type="button"><Send className="h-4 w-4" />{pick('إرسال للاعتماد', 'Send for approval')}</button>}
            {v.status === 'UNDER_REVIEW' && can.approveContracts && <button className="primary-button" disabled={busy} onClick={() => void onAct(() => apiRequest(`/hr/contracts/${c.id}/versions/${v.id}/approve`, { method: 'POST' }), pick('اعتُمد الإصدار.', 'The version was approved.'))} type="button"><Check className="h-4 w-4" />{pick('اعتماد', 'Approve')}</button>}
          </li>)}
        </ul>
      </li>)}
    </ul>
  );
}

