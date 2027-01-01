import { EmptyState } from '../../shared/ui/Primitives';
import { PageIcon } from '../../shared/ui/PageIcon';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { LoaderCircle, Plus } from 'lucide-react';
import { AlertCircle, UserPlus, Users, BarChart3, UserCheck, Dumbbell, UserX, Pencil } from '../../shared/ui/solidGlyphs';
import { clearLoadError } from '../../shared/liveSync/loadError';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { ApiError, apiRequest } from '../../api/client';
import { isShown, useScreenLayout } from '../../shared/screenLayout/screenLayouts';
import { useAuth } from '../../auth/AuthProvider';
import { NoPermission } from '../../shared/PermissionNotice';
import MemberPhotoPicker from '../members/MemberPhotoPicker';
import { fromRoleChoice, roleChoice, systemRoleName, type CustomRoleOption } from '../roles/roleNames';
import StaffNotificationExceptions from '../administration/StaffNotificationExceptions';
import StaffAvatar from './StaffAvatar';
import StaffTeamsPanel, { type TeamRow } from './StaffTeamsPanel';
import { CLASSIFICATIONS, GENDER_TEXT, HOME_PAGES, classificationName, type Classification } from './staffMeta';
import { employeeFileHash } from '../hr/staffScreensShared';

// HR-STAFF-02: the staff list. Counts at the top, filters (team, role, staff type, status, branch), one row per staff
// member and the employee file, which edits the account, its classifications, photo, roles, password and status.

type Assignment = { role: string; branchId: string | null; branch: { code: string; name: string } | null; customRoleId: string | null; customRole: { name: string } | null };
type Staff = {
  id: string;
  fullName: string | null;
  phone: string;
  email: string | null;
  status: string;
  createdAt: string;
  gender: 'MALE' | 'FEMALE' | null;
  classifications: Classification[];
  defaultHomePage: string | null;
  hasPhoto: boolean;
  teams: { id: string; name: string; branchId: string; isLead: boolean }[];
  employee: { id: string; employeeNo: number; title: string | null } | null;
  staffAssignments: Assignment[];
};
type AssignmentDraft = { role: string; branchId: string; customRoleId: string | null; customRoleName?: string | null };
type Props = { isArabic: boolean };

const CREATE_HASH = '#/system/users/new';
const rolesForOwner = ['RECEPTIONIST', 'TRAINER', 'KIOSK', 'BRANCH_MANAGER', 'ACCOUNTANT'];
const rolesForManager = ['RECEPTIONIST', 'TRAINER', 'KIOSK'];
const ROLE_FILTERS = ['OWNER', 'BRANCH_MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'TRAINER', 'KIOSK'];
const errorText = (error: unknown, fallback: string) => error instanceof ApiError || error instanceof Error ? error.message : fallback;
const isTrainer = (s: Staff) => s.classifications.includes('TRAINER') || s.staffAssignments.some((a) => a.role === 'TRAINER');

export default function StaffDirectoryPage({ isArabic }: Props) {
  const auth = useAuth();
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const canRead = auth.hasPermission('staff.read');
  const canStaff = auth.hasPermission('staff.manage');
  const canCreate = canStaff && auth.hasPermission('staff.create');
  const canUpdate = canStaff && auth.hasPermission('staff.update');
  const canSelfUpdate = auth.hasPermission('staff.self.update');
  const canReset = canStaff && auth.hasPermission('staff.password.reset');
  const canStatus = canStaff && auth.hasPermission('staff.status');
  // HR-SCREENS-06: the full employee file (employment, contract, attendance, shifts, leave, payslips, change log).
  const canOpenEmployeeFile = auth.hasPermission('hr.employee.read');
  // HR-ENROLL-07: put an existing account into HR (profile, first employment period and main workplace in one save).
  // The button follows the Roles switch for "manage employee profiles", so the owner turns it on or off per role.
  const canEnroll = auth.hasPermission('hr.employee.manage');
  // SET-LAYOUT-02: what the club shows on this screen (Settings → Staff screens). Hiding never grants a permission.
  const layout = useScreenLayout('staff');
  const show = (group: 'buttons' | 'columns', key: string) => isShown(layout, group, key);
  const canReadTeams = auth.hasPermission('hr.teams.read');
  const canManageTeams = auth.hasPermission('hr.teams.manage');
  const canCustomRoles = auth.hasPermission('role.manage');
  const roleOptions = auth.isOwner ? rolesForOwner : rolesForManager;
  const branchId = auth.branchId;
  const requestVersion = useRef(0);
  const loadError = useRef<string | null>(null);

  const [staff, setStaff] = useState<Staff[]>([]);
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [customRoles, setCustomRoles] = useState<CustomRoleOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searchMethodsEnabled, setSearchMethodsEnabled] = useState(false);
  const [teamFilter, setTeamFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ACTIVE');
  const [branchFilter, setBranchFilter] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [assignmentDrafts, setAssignmentDrafts] = useState<AssignmentDraft[]>([]);
  const [classificationDraft, setClassificationDraft] = useState<Classification[]>([]);
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [photoVersions, setPhotoVersions] = useState<Record<string, number>>({});

  // A quiet reload (LIVE-SYNC-01) keeps the list on screen and never cancels a reload the staff member started.
  const load = useCallback(async (quiet = false) => {
    if (!canRead) { setLoading(false); return; }
    const version = quiet ? requestVersion.current : ++requestVersion.current;
    if (!quiet) { setLoading(true); setError(null); }
    try {
      const [staffRows, teamRows, roleRows] = await Promise.all([
        apiRequest<Staff[]>('/staff'),
        canReadTeams ? apiRequest<TeamRow[]>('/hr/teams') : Promise.resolve([]),
        canCustomRoles && canStaff ? apiRequest<(CustomRoleOption & { kind: string })[]>('/roles') : Promise.resolve([]),
      ]);
      if (version !== requestVersion.current) return;
      setStaff(staffRows); setTeams(teamRows);
      setCustomRoles(roleRows.filter((r) => r.kind === 'CUSTOM').map(({ key, name, baseRole }) => ({ key, name, baseRole })));
      if (quiet) clearLoadError(setError, loadError);
    } catch (e) {
      if (quiet) throw e;
      if (version === requestVersion.current) setError(loadError.current = errorText(e, pick('تعذر تحميل قائمة الموظفين.', 'Could not load the staff list.')));
    } finally {
      if (!quiet && version === requestVersion.current) setLoading(false);
    }
    // pick only reads isArabic; branchId reloads the list when the branch changes.
  }, [canRead, canReadTeams, canCustomRoles, canStaff, isArabic, branchId]);

  useEffect(() => {
    setOpenId(null);
    void load();
    return () => { requestVersion.current += 1; };
  }, [load]);

  // Refreshes itself, but not while a staff member's details are open for editing or a change is saving.
  useAutoRefresh(() => load(true), { enabled: !loading && !busy && openId === null });

  const stats = useMemo(() => ({
    total: staff.length,
    active: staff.filter((s) => s.status === 'ACTIVE').length,
    trainers: staff.filter(isTrainer).length,
    sales: staff.filter((s) => s.classifications.includes('SALES')).length,
    inactive: staff.filter((s) => s.status !== 'ACTIVE').length,
  }), [staff]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return staff.filter((s) => {
      if (searchMethodsEnabled && q && ![s.fullName ?? '', s.phone, s.email ?? ''].some((value) => value.toLowerCase().includes(q))) return false;
      if (teamFilter && !s.teams.some((t) => t.id === teamFilter)) return false;
      if (roleFilter && !s.staffAssignments.some((a) => a.role === roleFilter)) return false;
      if (typeFilter && !(typeFilter === 'TRAINER' ? isTrainer(s) : s.classifications.includes(typeFilter as Classification))) return false;
      if (statusFilter && s.status !== statusFilter) return false;
      if (branchFilter && !s.staffAssignments.some((a) => a.branchId === null || a.branchId === branchFilter)) return false;
      return true;
    });
  }, [staff, query, searchMethodsEnabled, teamFilter, roleFilter, typeFilter, statusFilter, branchFilter]);

  const filterCount = [searchMethodsEnabled ? query.trim() : '', teamFilter, roleFilter, typeFilter, statusFilter, branchFilter].filter(Boolean).length;

  if (!canRead) return <NoPermission isArabic={isArabic} />;

  const roleLabel = (a: Assignment) => (a.customRole ? `${a.customRole.name} (${systemRoleName(a.role, isArabic)})` : systemRoleName(a.role, isArabic));
  const dateText = (iso: string) => new Date(iso).toLocaleDateString(isArabic ? 'ar' : 'en', { day: '2-digit', month: 'long', year: 'numeric' });

  function resetFilters() {
    setQuery(''); setSearchMethodsEnabled(false); setTeamFilter(''); setRoleFilter(''); setTypeFilter(''); setStatusFilter(''); setBranchFilter('');
  }

  function toggleSearchMethods() {
    const nextEnabled = !searchMethodsEnabled;
    setSearchMethodsEnabled(nextEnabled);
    if (!nextEnabled) setQuery('');
  }

  function openFile(member: Staff) {
    if (openId === member.id) { setOpenId(null); return; }
    setOpenId(member.id);
    setAssignmentDrafts(member.staffAssignments.map((a) => ({ role: a.role, branchId: a.branchId ?? 'ALL', customRoleId: a.customRoleId, customRoleName: a.customRole?.name ?? null })));
    setClassificationDraft(member.classifications);
    setTemporaryPassword('');
  }

  async function action(work: () => Promise<void>, done: string) {
    setBusy(true); setError(null); setNotice(null);
    try { await work(); setNotice(done); await load(); }
    catch (e) { setError(errorText(e, pick('تعذر تنفيذ العملية.', 'The operation failed.'))); }
    finally { setBusy(false); }
  }

  async function saveDetails(event: FormEvent<HTMLFormElement>, member: Staff) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const self = member.id === auth.user?.id;
    const gender = String(form.get('gender') ?? '');
    const body: Record<string, unknown> = {
      fullName: String(form.get('fullName') ?? '').trim(),
      phone: String(form.get('phone') ?? '').trim(),
      email: String(form.get('email') ?? '').trim() || null,
      gender: gender === 'MALE' || gender === 'FEMALE' ? gender : null,
      defaultHomePage: String(form.get('defaultHomePage') ?? 'home'),
    };
    if (!self) body.classifications = classificationDraft;
    await action(async () => {
      await apiRequest(self ? '/staff/me' : `/staff/${member.id}`, { method: 'PATCH', body });
    }, pick('تم حفظ بيانات الموظف.', 'Staff details saved.'));
  }

  async function savePhoto(member: Staff, image: string) {
    const self = member.id === auth.user?.id;
    await action(async () => {
      if (image) await apiRequest(self ? '/staff/me/photo' : `/staff/${member.id}/photo`, { method: 'PUT', body: { image } });
      else if (!self) await apiRequest(`/staff/${member.id}/photo`, { method: 'DELETE' });
      setPhotoVersions((current) => ({ ...current, [member.id]: (current[member.id] ?? 0) + 1 }));
    }, image ? pick('تم حفظ الصورة.', 'Photo saved.') : pick('تم حذف الصورة.', 'Photo removed.'));
  }

  async function saveAssignments(member: Staff) {
    const keys = assignmentDrafts.map((item) => `${roleChoice(item)}:${item.branchId}`);
    if (!assignmentDrafts.length || new Set(keys).size !== keys.length) {
      setError(pick('أضف تعييناً واحداً على الأقل دون تكرار الدور والفرع.', 'Add at least one unique role and branch.')); return;
    }
    if (!(await askConfirm({ title: pick('استبدال أدوار الموظف وفروعه؟', 'Replace the staff member\'s roles and branches?'), message: pick('تحل محل الأدوار والفروع الحالية، وتنتهي جلساته.', 'They take the place of the current ones, and the sessions end.'), tone: 'danger', confirmLabel: pick('استبدال', 'Replace') }))) return;
    await action(async () => {
      await apiRequest(`/staff/${member.id}/assignments`, { method: 'PUT', body: { assignments: assignmentDrafts.map((item) => ({ role: item.role, branchId: item.branchId === 'ALL' ? null : item.branchId, customRoleId: item.customRoleId })) } });
    }, pick('تم حفظ الأدوار والفروع.', 'Roles and branches saved.'));
  }

  // The branches where this account works (not as a kiosk) and the reader can act; an all-branches role allows every branch.
  function enrollBranches(member: Staff) {
    const working = member.staffAssignments.filter((a) => a.role !== 'KIOSK');
    if (working.some((a) => a.branchId === null)) return auth.branches;
    return auth.branches.filter((b) => working.some((a) => a.branchId === b.id));
  }

  async function enroll(event: FormEvent<HTMLFormElement>, member: Staff) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      userId: member.id,
      fullName: (member.fullName ?? '').trim() || member.phone,
      branchId: String(form.get('branchId') ?? ''),
      title: String(form.get('title') ?? '').trim(),
      startsOn: String(form.get('startsOn') ?? ''),
    };
    await action(async () => {
      await apiRequest('/hr/employees', { method: 'POST', body });
    }, pick('أُضيف إلى الموارد البشرية، ويظهر الآن في الحضور والورديات والإجازات والرواتب.', 'Added to HR. They now appear in attendance, shifts, leave and payroll.'));
  }

  async function resetPassword(member: Staff) {
    if (temporaryPassword.length < 12) { setError(pick('كلمة المرور المؤقتة يجب أن تكون 12 حرفاً على الأقل.', 'The temporary password must be at least 12 characters.')); return; }
    if (!(await askConfirm({ title: pick('إعادة تعيين كلمة المرور؟', 'Reset the password?'), message: pick('تنتهي جلسات الموظف، ويُطلب منه تغيير كلمة المرور عند الدخول.', 'This ends their sessions and asks for a new password at next sign-in.'), tone: 'danger', confirmLabel: pick('إعادة التعيين', 'Reset') }))) return;
    await action(async () => {
      await apiRequest(`/staff/${member.id}/password`, { method: 'POST', body: { password: temporaryPassword } });
      setTemporaryPassword('');
    }, pick('تم تعيين كلمة مرور مؤقتة وإنهاء الجلسات.', 'Temporary password set; sessions ended.'));
  }

  async function toggleStatus(member: Staff) {
    const enabling = member.status !== 'ACTIVE';
    if (!(await askConfirm(enabling ? { title: pick('تفعيل هذا الموظف؟', 'Enable this staff member?'), confirmLabel: pick('تفعيل', 'Enable') } : { title: pick('تعطيل هذا الموظف؟', 'Disable this staff member?'), message: pick('تنتهي جلساته ولا يستطيع الدخول حتى يُفعَّل.', 'Their sessions end and they cannot sign in until enabled.'), tone: 'danger', confirmLabel: pick('تعطيل', 'Disable') }))) return;
    await action(async () => {
      await apiRequest(`/staff/${member.id}/${enabling ? 'enable' : 'disable'}`, { method: 'POST' });
    }, enabling ? pick('تم تفعيل الموظف.', 'Staff member enabled.') : pick('تم تعطيل الموظف وإنهاء جلساته.', 'Staff member disabled and sessions ended.'));
  }

  const statCards = [
    { label: pick('إجمالي الموظفين', 'All staff'), value: stats.total, icon: Users },
    { label: pick('الحسابات النشطة', 'Active accounts'), value: stats.active, icon: UserCheck },
    { label: pick('المدربون', 'Trainers'), value: stats.trainers, icon: Dumbbell },
    { label: pick('موظفو المبيعات', 'Sales staff'), value: stats.sales, icon: BarChart3 },
    { label: pick('الحسابات غير النشطة', 'Inactive accounts'), value: stats.inactive, icon: UserX },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <p className="text-xs font-bold text-slate-400">{pick('الفريق والصلاحيات', 'Team and access')}</p>
          <h1 className="mt-1 text-2xl font-black"><PageIcon name="staffUsers" />{pick('الموظفون', 'Staff')}</h1>
          <p className="mt-1 text-sm text-slate-500">{pick('أدر حسابات الموظفين وأدوارهم وفروعهم وحالتهم وفرقهم من مكان واحد.', 'Manage staff accounts, roles, branches, status and teams in one place.')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCreate && <a className="primary-button" href={CREATE_HASH}><UserPlus className="h-4 w-4" />{pick('إضافة موظف', 'Add staff member')}</a>}
        </div>
      </header>

      {error && <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800" role="alert"><AlertCircle className="me-2 inline h-4 w-4" />{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800" role="status">{notice}</p>}

      <section aria-label={pick('أرقام الموظفين', 'Staff counts')} className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {statCards.map(({ label, value, icon: Icon }) => (
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" key={label}>
            <div><p className="text-2xl font-black">{value}</p><p className="text-xs text-slate-500">{label}</p></div>
            <Icon className="h-6 w-6 text-indigo-400" />
          </div>
        ))}
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex items-center justify-between gap-3"><h2 className="text-sm font-extrabold">{pick('طرق البحث', 'Search methods')}</h2><div className="flex items-center gap-3"><button className="text-xs text-indigo-700 hover:underline" onClick={resetFilters} type="button">{pick('مسح التصفية', 'Clear filters')}</button><button aria-pressed={searchMethodsEnabled} className={searchMethodsEnabled ? 'secondary-button' : 'primary-button'} onClick={toggleSearchMethods} type="button">{searchMethodsEnabled ? pick('إيقاف', 'Disable') : pick('تفعيل', 'Enable')}</button></div></div>
        {searchMethodsEnabled && <label className="block space-y-1 text-sm"><span>{pick('بحث', 'Search')}</span><input autoFocus className="form-control" onChange={(e) => setQuery(e.target.value)} placeholder={pick('الاسم أو الهاتف أو البريد', 'Name, phone or email')} value={query} /></label>}
        <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {canReadTeams && <label className="space-y-1 text-sm"><span>{pick('الفريق', 'Team')}</span><select className="form-control" onChange={(e) => setTeamFilter(e.target.value)} value={teamFilter}><option value="">{pick('كل الفرق', 'All teams')}</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
          <label className="space-y-1 text-sm"><span>{pick('الدور', 'Role')}</span><select className="form-control" onChange={(e) => setRoleFilter(e.target.value)} value={roleFilter}><option value="">{pick('جميع الأدوار', 'All roles')}</option>{ROLE_FILTERS.map((r) => <option key={r} value={r}>{systemRoleName(r, isArabic)}</option>)}</select></label>
          <label className="space-y-1 text-sm"><span>{pick('نوع الموظف', 'Staff type')}</span><select className="form-control" onChange={(e) => setTypeFilter(e.target.value)} value={typeFilter}><option value="">{pick('كل الأنواع', 'All types')}</option>{CLASSIFICATIONS.map((c) => <option key={c} value={c}>{classificationName(c, isArabic)}</option>)}</select></label>
          <label className="space-y-1 text-sm"><span>{pick('الحالة', 'Status')}</span><select className="form-control" onChange={(e) => setStatusFilter(e.target.value)} value={statusFilter}><option value="">{pick('كل الحالات', 'Any status')}</option><option value="ACTIVE">{pick('نشط', 'Active')}</option><option value="DISABLED">{pick('غير نشط', 'Inactive')}</option></select></label>
          <label className="space-y-1 text-sm"><span>{pick('الفرع', 'Branch')}</span><select className="form-control" onChange={(e) => setBranchFilter(e.target.value)} value={branchFilter}><option value="">{pick('كل الفروع', 'All branches')}</option>{auth.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        </div>
        <p className="text-xs text-slate-500">{pick(`${filterCount} فلاتر`, `${filterCount} filters`)}</p>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between"><h2 className="text-lg font-extrabold">{pick('دليل الموظفين', 'Staff directory')}</h2><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{pick(`${filtered.length} نتيجة`, `${filtered.length} results`)}</span></div>
        {loading && <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ التحميل…', 'Loading…')}</p>}
        {!loading && filtered.length === 0 && <EmptyState icon={<Users className="h-6 w-6" />}>{pick('لا يوجد موظفون بهذه التصفية.', 'No staff match these filters.')}</EmptyState>}
        <ul className="divide-y divide-slate-100">
          {filtered.map((member) => {
            const self = member.id === auth.user?.id;
            const isOwnerRow = member.staffAssignments.some((a) => a.role === 'OWNER' && !a.customRoleId);
            const name = member.fullName || member.phone;
            return (
              <li className="py-3" key={member.id}>
                <article className="flex flex-wrap items-center gap-4">
                  <StaffAvatar hasPhoto={member.hasPhoto} name={name} userId={member.id} version={photoVersions[member.id]} />
                  <div className="min-w-48 flex-1"><h3 className="font-bold">{name}</h3><p className="text-xs text-slate-500" dir="ltr">{member.phone}{member.email ? ` · ${member.email}` : ''}</p></div>
                  <div className="min-w-48 flex-1 space-y-1">
                    <div className="flex flex-wrap gap-1">{member.staffAssignments.map((a, i) => <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700" key={i}>{roleLabel(a)} · {a.branch?.code ?? pick('كل الفروع', 'All branches')}</span>)}</div>
                    {show('columns', 'staffType') && <div className="flex flex-wrap gap-1">{member.classifications.map((c) => <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800" key={c}>{classificationName(c, isArabic)}</span>)}</div>}
                  </div>
                  {show('columns', 'jobAndTeams') && <div className="min-w-40 flex-1 text-xs text-slate-600">
                    {member.employee?.title && <p>{member.employee.title}</p>}
                    {member.teams.map((t) => <p key={t.id}>{pick('فريق ', 'Team ')}{t.name}{t.isLead ? pick(' · قائد', ' · lead') : ''}</p>)}
                  </div>}
                  {show('columns', 'status') && <StatusBadge tone={member.status === 'ACTIVE' ? 'success' : 'neutral'}>{member.status === 'ACTIVE' ? pick('نشط', 'Active') : pick('غير نشط', 'Inactive')}</StatusBadge>}
                  {show('columns', 'joined') && <span className="text-xs text-slate-500">{dateText(member.createdAt)}</span>}
                  {/* HR-EDIT-08: one clear Edit button per user. It opens the panel that edits the account, photo, roles and
                      branches, password and status; readers without an edit permission get a Details button instead. */}
                  <button aria-label={`${(self ? canSelfUpdate : canUpdate) ? pick('تعديل', 'Edit') : pick('التفاصيل', 'Details')}: ${name}`} className="secondary-button" onClick={() => openFile(member)} type="button">
                    {openId === member.id ? pick('إغلاق', 'Close') : (self ? canSelfUpdate : canUpdate) ? <><Pencil className="h-4 w-4" />{pick('تعديل', 'Edit')}</> : pick('التفاصيل', 'Details')}
                  </button>
                </article>

                {openId === member.id && <div className="mt-3 space-y-4 rounded-xl bg-slate-50 p-4">
                  {member.employee && <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500">{pick(`في الموارد البشرية برقم ${member.employee.employeeNo}`, `In HR as employee ${member.employee.employeeNo}`)}{canOpenEmployeeFile && <a className="font-semibold text-indigo-700 underline" href={employeeFileHash(member.employee.id)}>{pick('الملف الكامل: التوظيف والحضور والإجازات والرواتب', 'Full file: employment, attendance, leave and pay')}</a>}</p>}
                  {!member.employee && canEnroll && show('buttons', 'addToHr') && member.status === 'ACTIVE' && enrollBranches(member).length > 0 && <form aria-label={pick('إضافة إلى الموارد البشرية', 'Add to HR')} className="grid gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-3 sm:grid-cols-4" onSubmit={(event) => void enroll(event, member)}>
                    <p className="text-sm font-bold sm:col-span-4">{pick('ليس في الموارد البشرية بعد. أضِفه ليظهر في الحضور والورديات والإجازات والرواتب.', 'Not in HR yet. Add them to show in attendance, shifts, leave and payroll.')}</p>
                    <label className="space-y-1 text-sm"><span>{pick('المسمى الوظيفي', 'Job title')}</span><input className="form-control" maxLength={120} minLength={2} name="title" placeholder={pick('مثال: مدرب لياقة', 'e.g. Fitness coach')} required /></label>
                    <label className="space-y-1 text-sm"><span>{pick('تاريخ بدء العمل', 'Start date')}</span><input className="form-control" defaultValue={new Date().toLocaleDateString('en-CA')} name="startsOn" required type="date" /></label>
                    <label className="space-y-1 text-sm"><span>{pick('الفرع', 'Branch')}</span><select className="form-control" defaultValue={enrollBranches(member)[0]?.id} name="branchId" required>{enrollBranches(member).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
                    <button className="primary-button self-end" disabled={busy} type="submit"><UserPlus className="h-4 w-4" />{pick('إضافة إلى الموارد البشرية', 'Add to HR')}</button>
                  </form>}
                  {(self ? canSelfUpdate : canUpdate) && <form className="grid gap-3 sm:grid-cols-3" onSubmit={(event) => void saveDetails(event, member)}>
                    <label className="space-y-1 text-sm"><span>{pick('الاسم', 'Name')}</span><input className="form-control" defaultValue={member.fullName ?? ''} name="fullName" required /></label>
                    <label className="space-y-1 text-sm"><span>{pick('الهاتف', 'Phone')}</span><input className="form-control" defaultValue={member.phone} dir="ltr" name="phone" required /></label>
                    <label className="space-y-1 text-sm"><span>{pick('البريد', 'Email')}</span><input className="form-control" defaultValue={member.email ?? ''} name="email" type="email" /></label>
                    <label className="space-y-1 text-sm"><span>{pick('الجنس', 'Gender')}</span><select className="form-control" defaultValue={member.gender ?? ''} name="gender"><option value="">{pick('غير محدد', 'Not set')}</option><option value="MALE">{GENDER_TEXT.MALE[isArabic ? 0 : 1]}</option><option value="FEMALE">{GENDER_TEXT.FEMALE[isArabic ? 0 : 1]}</option></select></label>
                    <label className="space-y-1 text-sm"><span>{pick('الصفحة الرئيسية الافتراضية', 'Default home page')}</span><select className="form-control" defaultValue={member.defaultHomePage ?? 'home'} name="defaultHomePage">{HOME_PAGES.map((p) => <option key={p.key} value={p.key}>{p.name[isArabic ? 0 : 1]}</option>)}</select></label>
                    <p className="self-end text-xs text-slate-500">{pick('تُفتح بعد الدخول إن كان دوره يسمح بها، وإلا تُفتح لوحة التحكم.', 'Opens after sign-in when their role allows it; otherwise the dashboard opens.')}</p>
                    {!self && <fieldset className="space-y-2 sm:col-span-3"><legend className="text-sm font-bold">{pick('تصنيف الموظف', 'Classifications')}</legend><div className="flex flex-wrap gap-3">{CLASSIFICATIONS.map((c) => <label className="flex items-center gap-2 text-sm" key={c}><input checked={classificationDraft.includes(c)} onChange={() => setClassificationDraft((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]))} type="checkbox" />{classificationName(c, isArabic)}</label>)}</div></fieldset>}
                    <button className="primary-button sm:col-span-3" disabled={busy} type="submit">{pick('حفظ البيانات', 'Save details')}</button>
                  </form>}

                  {(self ? canSelfUpdate : canUpdate) && <div className="max-w-sm space-y-2 border-t border-slate-200 pt-3">
                    <h4 className="font-bold">{pick('صورة الملف الشخصي', 'Profile photo')}</h4>
                    <MemberPhotoPicker busy={busy} isArabic={isArabic} title={pick('صورة الموظف', 'Staff photo')} note={pick('تظهر في قائمة الموظفين.', 'It shows in the staff list.')} onChange={(image) => void savePhoto(member, image)} value="" />
                  </div>}

                  {/* NOTIF-RBAC-01: which alerts reach this employee's bell, beside the rest of their file. */}
                  {canUpdate && !self && !isOwnerRow && (auth.isOwner || member.staffAssignments.every((a) => a.branchId !== null)) && <StaffNotificationExceptions isArabic={isArabic} userId={member.id} />}

                  {canStaff && !self && !isOwnerRow && <div className="space-y-2 border-t border-slate-200 pt-3">
                    <h4 className="font-bold">{pick('الأدوار والفروع', 'Roles and branches')}</h4>
                    {assignmentDrafts.map((assignment, index) => <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]" key={index}>
                      <select aria-label={pick('دور الموظف', 'Staff role')} className="form-control" onChange={(e) => setAssignmentDrafts((items) => items.map((item, i) => (i === index ? { ...item, ...fromRoleChoice(e.target.value, customRoles) } : item)))} value={roleChoice(assignment)}>
                        {assignment.customRoleId && !customRoles.some((r) => r.key === assignment.customRoleId) && <option value={roleChoice(assignment)}>{assignment.customRoleName ?? '?'}</option>}
                        {!assignment.customRoleId && !roleOptions.includes(assignment.role) && <option value={assignment.role}>{systemRoleName(assignment.role, isArabic)}</option>}
                        {roleOptions.map((role) => <option key={role} value={role}>{systemRoleName(role, isArabic)}</option>)}
                        {customRoles.map((r) => <option key={r.key} value={`custom:${r.key}`}>{`${r.name} (${systemRoleName(r.baseRole, isArabic)})`}</option>)}
                      </select>
                      <select aria-label={pick('فرع التعيين', 'Assignment branch')} className="form-control" onChange={(e) => setAssignmentDrafts((items) => items.map((item, i) => (i === index ? { ...item, branchId: e.target.value } : item)))} value={assignment.branchId}>
                        {auth.isOwner && <option value="ALL">{pick('كل الفروع', 'All branches')}</option>}
                        {auth.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                      </select>
                      <button className="secondary-button" disabled={assignmentDrafts.length === 1} onClick={() => setAssignmentDrafts((items) => items.filter((_, i) => i !== index))} type="button">{pick('حذف', 'Remove')}</button>
                    </div>)}
                    <div className="flex flex-wrap gap-2">
                      <button className="secondary-button" onClick={() => setAssignmentDrafts((items) => [...items, { role: roleOptions[0] ?? 'RECEPTIONIST', branchId: branchId ?? auth.branches[0]?.id ?? '', customRoleId: null }])} type="button"><Plus className="h-4 w-4" />{pick('إضافة تعيين', 'Add assignment')}</button>
                      <button className="primary-button" disabled={busy} onClick={() => void saveAssignments(member)} type="button">{pick('حفظ الأدوار', 'Save roles')}</button>
                    </div>
                  </div>}

                  {canReset && !self && show('buttons', 'resetPassword') && <form className="grid gap-2 border-t border-slate-200 pt-3 sm:grid-cols-[1fr_auto]" onSubmit={(event) => { event.preventDefault(); void resetPassword(member); }}>
                    <label className="space-y-1 text-sm"><span>{pick('كلمة مرور مؤقتة (12 حرفاً على الأقل)', 'Temporary password (12+ characters)')}</span><input autoComplete="new-password" className="form-control" minLength={12} onChange={(e) => setTemporaryPassword(e.target.value)} type="password" value={temporaryPassword} /></label>
                    <button className="secondary-button self-end" disabled={busy || temporaryPassword.length < 12} type="submit">{pick('إعادة تعيين كلمة المرور', 'Reset password')}</button>
                  </form>}

                  {canStatus && !self && show('buttons', 'toggleStatus') && <div className="border-t border-slate-200 pt-3"><button className="secondary-button" disabled={busy} onClick={() => void toggleStatus(member)} type="button">{member.status === 'ACTIVE' ? pick('تعطيل الحساب', 'Disable account') : pick('تفعيل الحساب', 'Enable account')}</button></div>}
                </div>}
              </li>
            );
          })}
        </ul>
      </section>

      {canReadTeams && <StaffTeamsPanel
        branches={auth.branches}
        canManage={canManageTeams}
        defaultBranchId={branchId}
        isArabic={isArabic}
        onChanged={() => load()}
        staff={staff.map((s) => ({ id: s.id, name: s.fullName || s.phone, branchIds: s.staffAssignments.filter((a) => a.role !== 'KIOSK').map((a) => a.branchId), classifications: s.classifications }))}
        teams={teams}
      />}
    </div>
  );
}
