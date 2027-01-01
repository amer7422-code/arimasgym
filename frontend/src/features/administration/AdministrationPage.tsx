import { EmptyState } from '../../shared/ui/Primitives';
import { PageIcon } from '../../shared/ui/PageIcon';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { LoaderCircle, Plus } from 'lucide-react';
import { AlertCircle, Building2, Users, CalendarClock } from '../../shared/ui/solidGlyphs';
import { clearLoadError } from '../../shared/liveSync/loadError';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { ApiError, apiRequest } from '../../api/client';
import { NoPermission } from '../../shared/PermissionNotice';
import { useAuth, type Branch } from '../../auth/AuthProvider';
import { fromRoleChoice, roleChoice, systemRoleName, type CustomRoleOption } from '../roles/roleNames';
import StaffNotificationExceptions from './StaffNotificationExceptions';

type BranchRow = Branch & { timezone: string; currency: string; address: string | null; phone: string | null; isActive: boolean };
type Assignment = { role: string; branchId: string | null; branch: { code: string; name: string } | null; customRoleId?: string | null; customRole?: { name: string } | null };
type AssignmentDraft = { role: string; branchId: string; customRoleId: string | null; customRoleName?: string | null };
type Staff = { id: string; fullName: string | null; phone: string; email: string | null; status: string; lastLoginAt: string | null; staffAssignments: Assignment[] };
type DashboardAccessSettings = { roles: { role: string; enabled: boolean }[]; staffOverrides: { userId: string; enabled: boolean; updatedAt: string }[] };
type Schedule = { branchId: string; timezone: string; openNow: boolean; weeklyHours: { weekday: number; opens: string; closes: string }[]; closures: { id: string; startsOn: string; endsOn: string; reason: string }[] };
// view: inside Settings each part opens on its own ("branches", "dashboard", "staff"); the Users menu opens the
// user list ("users") or the new-user form ("create"); "all" keeps the whole page (default).
type Props = { isArabic: boolean; view?: 'all' | 'branches' | 'dashboard' | 'staff' | 'users' | 'create' };
const rolesForOwner = ['RECEPTIONIST', 'TRAINER', 'KIOSK', 'BRANCH_MANAGER', 'ACCOUNTANT'];
const rolesForManager = ['RECEPTIONIST', 'TRAINER', 'KIOSK'];
const weekdays = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const errorText = (error: unknown, fallback: string) => error instanceof ApiError || error instanceof Error ? error.message : fallback;

export default function AdministrationPage({ isArabic, view = 'all' }: Props) {
  const shows = (part: 'branches' | 'dashboard' | 'staff') => view === 'all' || view === part || (part === 'staff' && (view === 'users' || view === 'create'));
  const auth = useAuth();
  const branchId = auth.branchId;
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;
  const requestVersion = useRef(0);
  const loadError = useRef<string | null>(null);
  const scheduleRequestVersion = useRef(0);
  const canBranches = auth.hasPermission('branch.manage');
  const canStaff = auth.hasPermission('staff.manage');
  // HR-RBAC-01: each staff action has its own permission; the four actions also need staff.manage, as the API does.
  const canReadStaff = auth.hasPermission('staff.read');
  const canCreateStaff = canStaff && auth.hasPermission('staff.create');
  const canUpdateStaff = canStaff && auth.hasPermission('staff.update');
  const canResetStaffPassword = canStaff && auth.hasPermission('staff.password.reset');
  const canChangeStaffStatus = canStaff && auth.hasPermission('staff.status');
  const canStaffSection = canReadStaff || canCreateStaff;
  const canAdmin = view === 'all' ? canBranches || canStaffSection : view === 'branches' ? canBranches : canStaffSection;
  const roleOptions = auth.isOwner ? rolesForOwner : rolesForManager;

  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [dashboardAccess, setDashboardAccess] = useState<DashboardAccessSettings>({ roles: [], staffOverrides: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expandedBranch, setExpandedBranch] = useState<string | null>(null);
  const [branchEditor, setBranchEditor] = useState<string | null>(null);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [hours, setHours] = useState<string[]>(Array(7).fill(''));
  const [closureStart, setClosureStart] = useState('');
  const [closureEnd, setClosureEnd] = useState('');
  const [closureReason, setClosureReason] = useState('');
  const [expandedStaff, setExpandedStaff] = useState<string | null>(null);
  const [assignmentDrafts, setAssignmentDrafts] = useState<AssignmentDraft[]>([]);
  // Custom roles (SEC-RBAC-01): listed for holders of role.manage, who can see and give them.
  const canCustomRoles = auth.hasPermission('role.manage');
  const [customRoles, setCustomRoles] = useState<CustomRoleOption[]>([]);
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [createRole, setCreateRole] = useState(roleOptions[0] ?? 'RECEPTIONIST');
  const [createBranchId, setCreateBranchId] = useState(branchId ?? '');

  // System roles the caller may give, then custom roles. A custom role is sent with its base role.
  // A custom role is always marked as such, with its base role (security review, finding 7).
  const customLabel = (name: string, baseRole: string) => isArabic ? `${name} (دور مخصص، مبني على ${systemRoleName(baseRole, true)})` : `${name} (custom, based on ${systemRoleName(baseRole, false)})`;
  const roleChoicesFor = (current?: { value: string; label: string }) => (
    <>
      {current && !roleOptions.includes(current.value) && !customRoles.some((r) => `custom:${r.key}` === current.value) && (
        <option value={current.value}>{current.label}</option>
      )}
      {roleOptions.map((role) => <option key={role} value={role}>{systemRoleName(role, isArabic)}</option>)}
      {customRoles.length > 0 && (
        <optgroup label={isArabic ? 'أدوار مخصصة' : 'Custom roles'}>
          {customRoles.map((r) => <option key={r.key} value={`custom:${r.key}`}>{customLabel(r.name, r.baseRole)}</option>)}
        </optgroup>
      )}
    </>
  );
  const roleChoices = roleChoicesFor();

  const t = {
    title: view === 'users' ? (isArabic ? 'قائمة المستخدمين' : 'User list') : view === 'create' ? (isArabic ? 'مستخدم جديد' : 'New user') : (isArabic ? 'الإدارة والإعدادات' : 'Administration'),
    description: view === 'users' ? (isArabic ? 'عرض حسابات المستخدمين وإدارة بياناتها وصلاحياتها.' : 'View user accounts and manage their profiles and access.') : view === 'create' ? (isArabic ? 'إنشاء حساب مستخدم جديد وتحديد دوره وفرعه.' : 'Create a user account and assign its role and branch.') : (isArabic ? 'إدارة الفروع ومواعيد العمل والموظفين وصلاحياتهم.' : 'Manage branches, opening hours, staff and assignments.'),
    branches: isArabic ? 'الفروع' : 'Branches',
    staff: isArabic ? 'الموظفون والصلاحيات' : 'Staff & access',
    noPermission: isArabic ? 'لا تملك صلاحية لأي من أقسام الإدارة.' : 'You do not have access to administration sections.',
    empty: isArabic ? 'لا توجد بيانات.' : 'No records.',
    save: isArabic ? 'حفظ' : 'Save',
    cancel: isArabic ? 'إلغاء' : 'Cancel',
    edit: isArabic ? 'تعديل' : 'Edit',
    add: isArabic ? 'إضافة' : 'Add',
    active: isArabic ? 'مفعّل' : 'Active',
    inactive: isArabic ? 'معطّل' : 'Inactive',
  };

  // A quiet reload (LIVE-SYNC-01) keeps everything on screen and never cancels a reload the staff member started.
  const load = useCallback(async (quiet = false) => {
    if (!canAdmin) { setLoading(false); return; }
    const version = quiet ? requestVersion.current : ++requestVersion.current;
    if (!quiet) { setLoading(true); setError(null); }
    try {
      const [branchRows, staffRows, accessSettings, roleRows] = await Promise.all([
        canBranches ? apiRequest<BranchRow[]>('/branches?includeInactive=true') : Promise.resolve(auth.branches as BranchRow[]),
        canReadStaff ? apiRequest<Staff[]>('/staff') : Promise.resolve([]),
        auth.isOwner && canStaff ? apiRequest<DashboardAccessSettings>('/dashboard-customization/settings') : Promise.resolve({ roles: [], staffOverrides: [] }),
        canCustomRoles && canStaff ? apiRequest<(CustomRoleOption & { kind: string })[]>('/roles') : Promise.resolve([]),
      ]);
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setBranches(branchRows); setStaff(staffRows); setDashboardAccess(accessSettings);
      setCustomRoles(roleRows.filter((r) => r.kind === 'CUSTOM').map(({ key, name, baseRole }) => ({ key, name, baseRole })));
      if (quiet) clearLoadError(setError, loadError);
    } catch (e) {
      if (quiet) throw e;
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setError(loadError.current = errorText(e, isArabic ? 'تعذر تحميل بيانات الإدارة.' : 'Could not load administration data.'));
    } finally { if (!quiet && version === requestVersion.current && activeBranch.current === branchId) setLoading(false); }
  }, [branchId, canAdmin, canBranches, canStaff, canReadStaff, canCustomRoles, auth.branches, auth.isOwner, isArabic]);

  // Refreshes itself, but not while a branch, its hours or a staff member are open for editing.
  useAutoRefresh(() => load(true), { enabled: !loading && !busy && expandedBranch === null && branchEditor === null && expandedStaff === null });

  useEffect(() => {
    activeBranch.current = branchId;
    requestVersion.current += 1;
    scheduleRequestVersion.current += 1;
    setExpandedBranch(null); setSchedule(null); setBranchEditor(null); setExpandedStaff(null);
    setCreateBranchId(branchId ?? ''); setAssignmentDrafts([]); setTemporaryPassword('');
    void load();
    return () => { requestVersion.current += 1; };
  }, [branchId, load]);

  async function action(fn: () => Promise<void>) {
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); }
    catch (e) { setError(errorText(e, isArabic ? 'تعذر تنفيذ العملية.' : 'The operation failed.')); }
    finally { setBusy(false); }
  }

  async function createBranch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const body = {
      code: String(form.get('code') ?? '').trim().toUpperCase(),
      name: String(form.get('name') ?? '').trim(),
      currency: String(form.get('currency') ?? '').trim().toUpperCase(),
      timezone: String(form.get('timezone') ?? 'Africa/Khartoum').trim(),
      address: String(form.get('address') ?? '').trim() || undefined,
      phone: String(form.get('phone') ?? '').trim() || undefined,
    };
    await action(async () => {
      await apiRequest('/branches', { method: 'POST', body });
      setNotice(isArabic ? 'تم إنشاء الفرع.' : 'Branch created.');
      formElement.reset();
      await load();
    });
  }

  async function updateBranch(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const isActive = String(form.get('isActive')) === 'true';
    const current = branches.find((item) => item.id === id);
    if (current?.isActive && !isActive && !(await askConfirm({ title: isArabic ? 'تعطيل هذا الفرع؟' : 'Disable this branch?', tone: 'danger', confirmLabel: isArabic ? 'تعطيل' : 'Disable' }))) return;
    const body = {
      name: String(form.get('name') ?? '').trim(),
      address: String(form.get('address') ?? '').trim() || null,
      phone: String(form.get('phone') ?? '').trim() || null,
      isActive,
    };
    await action(async () => {
      await apiRequest(`/branches/${id}`, { method: 'PATCH', body });
      setBranchEditor(null); setNotice(isArabic ? 'تم تحديث بيانات الفرع.' : 'Branch updated.');
      await load();
    });
  }

  async function toggleSchedule(branch: BranchRow) {
    if (expandedBranch === branch.id) { scheduleRequestVersion.current += 1; setExpandedBranch(null); setSchedule(null); return; }
    const version = ++scheduleRequestVersion.current;
    const requestedBranch = branchId;
    await action(async () => {
      const result = await apiRequest<Schedule>(`/branches/${branch.id}/schedule`);
      if (version !== scheduleRequestVersion.current || activeBranch.current !== requestedBranch) return;
      const next = Array.from({ length: 7 }, (_, day) => result.weeklyHours.filter((item) => item.weekday === day).map((item) => `${item.opens}-${item.closes}`).join(', '));
      setExpandedBranch(branch.id); setSchedule(result); setHours(next);
    });
  }

  async function saveHours(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!schedule) return;
    const intervals: { weekday: number; opens: string; closes: string }[] = [];
    for (let day = 0; day < 7; day += 1) {
      for (const part of (hours[day] ?? '').split(',').map((item) => item.trim()).filter(Boolean)) {
        const match = /^(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/.exec(part);
        if (!match) { setError(`${weekdays[day]}: ${isArabic ? 'اكتب الفترة بصيغة 06:00-14:00' : 'Use HH:MM-HH:MM intervals'}`); return; }
        intervals.push({ weekday: day, opens: match[1] ?? '', closes: match[2] ?? '' });
      }
    }
    await action(async () => {
      const result = await apiRequest<Schedule>(`/branches/${schedule.branchId}/hours`, { method: 'PUT', body: { intervals } });
      setSchedule(result);
      setNotice(isArabic ? 'تم حفظ مواعيد الفرع.' : 'Branch hours saved.');
    });
  }

  async function addClosure(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!schedule) return;
    await action(async () => {
      await apiRequest(`/branches/${schedule.branchId}/closures`, { method: 'POST', body: { startsOn: closureStart, endsOn: closureEnd, reason: closureReason } });
      const result = await apiRequest<Schedule>(`/branches/${schedule.branchId}/schedule`);
      setSchedule(result); setClosureStart(''); setClosureEnd(''); setClosureReason('');
      setNotice(isArabic ? 'تمت إضافة يوم الإغلاق.' : 'Closure added.');
    });
  }

  async function removeClosure(id: string) {
    if (!schedule || !(await askConfirm({ title: isArabic ? 'حذف يوم الإغلاق؟' : 'Remove this closure?', tone: 'danger', confirmLabel: isArabic ? 'حذف' : 'Remove' }))) return;
    await action(async () => {
      await apiRequest(`/branches/${schedule.branchId}/closures/${id}`, { method: 'DELETE' });
      setSchedule(await apiRequest<Schedule>(`/branches/${schedule.branchId}/schedule`));
      setNotice(isArabic ? 'تم حذف يوم الإغلاق.' : 'Closure removed.');
    });
  }

  async function saveDashboardAccess(subjectType: 'ROLE' | 'USER', subjectKey: string, enabled: boolean) {
    await action(async () => {
      await apiRequest('/dashboard-customization/settings', { method: 'PUT', body: { subjectType, subjectKey, enabled } });
      setNotice(isArabic ? 'تم حفظ صلاحية تخصيص الداشبورد.' : 'Dashboard customization access saved.');
      await load();
    });
  }

  async function resetStaffDashboardAccess(userId: string) {
    await action(async () => {
      await apiRequest(`/dashboard-customization/settings?subjectType=USER&subjectKey=${encodeURIComponent(userId)}`, { method: 'DELETE' });
      setNotice(isArabic ? 'عاد الموظف إلى إعداد الدور.' : 'Staff member now follows role settings.');
      await load();
    });
  }

  async function createStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const selectedBranch = String(form.get('branchId') ?? '');
    const chosen = fromRoleChoice(String(form.get('role') ?? roleOptions[0]), customRoles);
    await action(async () => {
      await apiRequest('/staff', { method: 'POST', body: {
        fullName: String(form.get('fullName') ?? '').trim(),
        phone: String(form.get('phone') ?? '').trim(),
        email: String(form.get('email') ?? '').trim() || undefined,
        password: String(form.get('password') ?? ''),
        assignments: [{ role: chosen.role, branchId: selectedBranch === 'ALL' ? null : selectedBranch, customRoleId: chosen.customRoleId }],
      } });
      setNotice(isArabic ? 'تم إنشاء حساب الموظف. يجب عليه تغيير كلمة المرور عند أول دخول.' : 'Staff account created. They must change the temporary password at first login.');
      formElement.reset(); await load();
    });
  }

  function openStaff(staffMember: Staff) {
    setExpandedStaff(expandedStaff === staffMember.id ? null : staffMember.id);
    setAssignmentDrafts(staffMember.staffAssignments.map((item) => ({ role: item.role, branchId: item.branchId ?? 'ALL', customRoleId: item.customRoleId ?? null, customRoleName: item.customRole?.name ?? null })));
    setTemporaryPassword('');
  }

  async function saveStaffProfile(event: FormEvent<HTMLFormElement>, staffMember: Staff) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await action(async () => {
      const profilePath = staffMember.id === auth.user?.id ? '/staff/me' : `/staff/${staffMember.id}`;
      await apiRequest(profilePath, { method: 'PATCH', body: {
        fullName: String(form.get('fullName') ?? '').trim(),
        phone: String(form.get('phone') ?? '').trim(),
        email: String(form.get('email') ?? '').trim() || null,
      } });
      setNotice(isArabic ? 'تم تحديث بيانات الموظف.' : 'Staff profile updated.'); await load();
    });
  }

  async function saveAssignments(staffMember: Staff) {
    const keys = assignmentDrafts.map((item) => `${roleChoice(item)}:${item.branchId}`);
    if (!assignmentDrafts.length || new Set(keys).size !== keys.length) {
      setError(isArabic ? 'أضف تعييناً واحداً على الأقل دون تكرار الدور والفرع.' : 'Add at least one unique role/branch assignment.'); return;
    }
    if (!(await askConfirm({ title: isArabic ? 'استبدال تعيينات الموظف؟' : 'Replace the staff member\'s assignments?', message: isArabic ? 'تحل التعيينات الجديدة محل كل تعييناته الحالية.' : 'The new assignments take the place of all current ones.', tone: 'danger', confirmLabel: isArabic ? 'استبدال' : 'Replace' }))) return;
    await action(async () => {
      await apiRequest(`/staff/${staffMember.id}/assignments`, { method: 'PUT', body: { assignments: assignmentDrafts.map((item) => ({ role: item.role, branchId: item.branchId === 'ALL' ? null : item.branchId, customRoleId: item.customRoleId })) } });
      setNotice(isArabic ? 'تم حفظ الأدوار والفروع.' : 'Assignments saved.'); await load();
    });
  }

  async function resetStaffPassword(staffMember: Staff) {
    if (temporaryPassword.length < 12) { setError(isArabic ? 'كلمة المرور المؤقتة يجب أن تكون 12 حرفاً على الأقل.' : 'Temporary password must be at least 12 characters.'); return; }
    if (!(await askConfirm({ title: isArabic ? 'إعادة تعيين كلمة المرور؟' : 'Reset the password?', message: isArabic ? 'تنتهي جلسات الموظف، ويُطلب منه تغيير كلمة المرور عند الدخول.' : 'This ends all staff sessions and asks for a new password at the next sign-in.', tone: 'danger', confirmLabel: isArabic ? 'إعادة التعيين' : 'Reset' }))) return;
    await action(async () => {
      await apiRequest(`/staff/${staffMember.id}/password`, { method: 'POST', body: { password: temporaryPassword } });
      setTemporaryPassword(''); setNotice(isArabic ? 'تم تعيين كلمة مرور مؤقتة وإنهاء الجلسات.' : 'Temporary password set; sessions revoked.');
    });
  }

  async function toggleStaff(staffMember: Staff) {
    if (staffMember.id === auth.user?.id) return;
    const enabling = staffMember.status !== 'ACTIVE';
    if (!(await askConfirm(enabling ? { title: isArabic ? 'تفعيل هذا الموظف؟' : 'Enable this staff member?', confirmLabel: isArabic ? 'تفعيل' : 'Enable' } : { title: isArabic ? 'تعطيل هذا الموظف؟' : 'Disable this staff member?', message: isArabic ? 'تنتهي جلساته ولا يستطيع الدخول حتى يُفعَّل.' : 'Their sessions end and they cannot sign in until enabled.', tone: 'danger', confirmLabel: isArabic ? 'تعطيل' : 'Disable' }))) return;
    await action(async () => {
      await apiRequest(`/staff/${staffMember.id}/${enabling ? 'enable' : 'disable'}`, { method: 'POST' });
      setNotice(enabling ? (isArabic ? 'تم تفعيل الموظف.' : 'Staff enabled.') : (isArabic ? 'تم تعطيل الموظف وإنهاء جلساته.' : 'Staff disabled and sessions revoked.'));
      await load();
    });
  }

  if (!canAdmin) return <NoPermission isArabic={isArabic} />;

  return (
    <div className="space-y-6">
      {(view === 'all' || view === 'users' || view === 'create') && <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-400">{isArabic ? 'المؤسسة' : 'ORGANIZATION'}</p><h1 className="mt-2 text-2xl font-black"><PageIcon name="administration" />{t.title}</h1><p className="mt-1 text-sm text-slate-500">{t.description}</p></div></header>}
      {error && <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800" role="alert"><AlertCircle className="me-2 inline h-4 w-4" />{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800" role="status">{notice}</p>}
      {loading && <div className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{isArabic ? 'جارٍ التحميل…' : 'Loading…'}</div>}

      {canBranches && shows('branches') && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2"><Building2 className="h-5 w-5 text-slate-500" /><h2 className="font-extrabold">{t.branches}</h2></div>
        {branches.map((branch) => <article className="space-y-3 rounded-xl border border-slate-100 p-4" key={branch.id}>
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold">{branch.code} — {branch.name}</h3><p className="text-xs text-slate-500">{branch.currency} · {branch.timezone} · {branch.isActive ? t.active : t.inactive}</p></div><div className="flex gap-2">{auth.isOwner && <button className="secondary-button" onClick={() => setBranchEditor(branchEditor === branch.id ? null : branch.id)} type="button">{t.edit}</button>}<button className="secondary-button" onClick={() => void toggleSchedule(branch)} type="button"><CalendarClock className="h-4 w-4" />{expandedBranch === branch.id ? (isArabic ? 'إخفاء المواعيد' : 'Hide schedule') : (isArabic ? 'المواعيد والإغلاقات' : 'Hours & closures')}</button></div></div>
          {branchEditor === branch.id && <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => void updateBranch(event,branch.id)}><label className="space-y-1 text-sm"><span>{isArabic ? 'اسم الفرع' : 'Branch name'}</span><input className="form-control" defaultValue={branch.name} maxLength={100} minLength={2} name="name" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'العنوان' : 'Address'}</span><input className="form-control" defaultValue={branch.address ?? ''} maxLength={300} name="address" /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الهاتف' : 'Phone'}</span><input className="form-control" defaultValue={branch.phone ?? ''} maxLength={30} name="phone" /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الحالة' : 'Status'}</span><select className="form-control" defaultValue={String(branch.isActive)} name="isActive"><option value="true">{t.active}</option><option value="false">{t.inactive}</option></select></label><div className="flex gap-2 sm:col-span-2"><button className="primary-button" disabled={busy} type="submit">{t.save}</button><button className="secondary-button" onClick={() => setBranchEditor(null)} type="button">{t.cancel}</button></div></form>}
          {expandedBranch === branch.id && schedule && <div className="space-y-4 rounded-xl bg-slate-50 p-4">
            <div><h4 className="font-bold">{isArabic ? 'المواعيد الأسبوعية' : 'Weekly opening hours'}</h4><p className="text-xs text-slate-500">{schedule.timezone} · {schedule.openNow ? (isArabic ? 'مفتوح الآن' : 'Open now') : (isArabic ? 'مغلق الآن' : 'Closed now')}</p></div>
            <form className="grid gap-2 sm:grid-cols-2" onSubmit={(event) => void saveHours(event)}>{weekdays.map((day,index) => <label className="space-y-1 text-sm" key={day}><span>{isArabic ? day : ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][index]}</span><input className="form-control" dir="ltr" placeholder="06:00-14:00, 16:00-23:00" value={hours[index]} onChange={(event) => setHours((current) => current.map((value,i) => i === index ? event.target.value : value))} /></label>)}<p className="text-xs text-slate-500 sm:col-span-2">{isArabic ? 'استخدم فترات مفصولة بفاصلة، واترك اليوم فارغاً لإغلاقه. ترك جميع الأيام فارغة يعني أن الفرع مفتوح دائماً.' : 'Use comma-separated intervals. Empty day means closed; all days empty means always open.'}</p><button className="primary-button sm:col-span-2" disabled={busy} type="submit">{t.save}</button></form>
            <div className="space-y-2"><h4 className="font-bold">{isArabic ? 'أيام الإغلاق' : 'Closures'}</h4>{schedule.closures.length ? schedule.closures.map((closure) => <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-3 text-sm" key={closure.id}><span>{closure.startsOn} — {closure.endsOn} · {closure.reason}</span><button className="secondary-button" disabled={busy} onClick={() => void removeClosure(closure.id)} type="button">{isArabic ? 'حذف' : 'Remove'}</button></div>) : <p className="text-sm text-slate-500">{t.empty}</p>}</div>
            <form className="grid gap-2 sm:grid-cols-2" onSubmit={(event) => void addClosure(event)}><label className="space-y-1 text-sm"><span>{isArabic ? 'من' : 'From'}</span><input className="form-control" required type="date" value={closureStart} onChange={(event) => setClosureStart(event.target.value)} /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'إلى' : 'To'}</span><input className="form-control" min={closureStart} required type="date" value={closureEnd} onChange={(event) => setClosureEnd(event.target.value)} /></label><label className="space-y-1 text-sm sm:col-span-2"><span>{isArabic ? 'السبب' : 'Reason'}</span><input className="form-control" maxLength={200} required value={closureReason} onChange={(event) => setClosureReason(event.target.value)} /></label><button className="secondary-button sm:col-span-2" disabled={busy} type="submit">{isArabic ? 'إضافة إغلاق' : 'Add closure'}</button></form>
          </div>}
        </article>)}
        {!branches.length && <EmptyState icon={<Building2 className="h-6 w-6" />}>{t.empty}</EmptyState>}
        {auth.isOwner && <form className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2" onSubmit={(event) => void createBranch(event)}><h3 className="font-bold sm:col-span-2">{isArabic ? 'إنشاء فرع جديد' : 'Create branch'}</h3><label className="space-y-1 text-sm"><span>{isArabic ? 'الرمز' : 'Code'}</span><input className="form-control" maxLength={10} minLength={2} name="code" pattern="[A-Za-z0-9]{2,10}" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الاسم' : 'Name'}</span><input className="form-control" maxLength={100} minLength={2} name="name" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'العملة (ISO)' : 'Currency (ISO)'}</span><input className="form-control" defaultValue="SDG" maxLength={3} minLength={3} name="currency" pattern="[A-Za-z]{3}" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'المنطقة الزمنية' : 'Time zone'}</span><input className="form-control" defaultValue="Africa/Khartoum" name="timezone" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'العنوان' : 'Address'}</span><input className="form-control" name="address" /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الهاتف' : 'Phone'}</span><input className="form-control" name="phone" /></label><button className="primary-button sm:col-span-2" disabled={busy} type="submit"><Plus className="h-4 w-4" />{isArabic ? 'إضافة الفرع' : 'Create branch'}</button></form>}
      </section>}

      {auth.isOwner && canStaff && shows('dashboard') && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div><h2 className="font-extrabold">{isArabic ? 'السماح بتخصيص الداشبورد' : 'Dashboard customization access'}</h2><p className="mt-1 text-sm text-slate-500">{isArabic ? 'عند التعطيل يختفي زر التخصيص وأدوات التحريك من حسابات الدور. يمكن منح استثناء لموظف بعينه.' : 'When disabled, dashboard edit controls are hidden. Individual staff overrides take precedence over role defaults.'}</p></div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {dashboardAccess.roles.map((item) => <label className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 text-sm font-semibold" key={item.role}>
            <input checked={item.enabled} disabled={busy} onChange={(event) => void saveDashboardAccess('ROLE', item.role, event.target.checked)} role="switch" type="checkbox" />
            <span>{item.role}</span>
            <span className="ms-auto text-xs text-slate-500">{item.enabled ? (isArabic ? 'مسموح' : 'Allowed') : (isArabic ? 'غير مسموح' : 'Not allowed')}</span>
          </label>)}
        </div>
      </section>}

      {canStaffSection && shows('staff') && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2"><Users className="h-5 w-5 text-slate-500" /><h2 className="font-extrabold">{t.staff}</h2></div>
        {view !== 'create' && staff.map((member) => <article className="space-y-3 rounded-xl border border-slate-100 p-4" key={member.id}>
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold">{member.fullName || member.phone}</h3><p className="text-xs text-slate-500" dir="ltr">{member.phone} · {member.staffAssignments.map((item) => `${item.customRole ? customLabel(item.customRole.name, item.role) : systemRoleName(item.role, isArabic)} (${item.branch?.code ?? (isArabic ? 'كل الفروع' : 'All branches')})`).join('، ')} · {member.status}</p></div><div className="flex gap-2">{(canUpdateStaff || canStaff || canResetStaffPassword) && <button className="secondary-button" onClick={() => openStaff(member)} type="button">{expandedStaff === member.id ? (isArabic ? 'إغلاق' : 'Close') : t.edit}</button>}{canChangeStaffStatus && member.id !== auth.user?.id && <button className="secondary-button" disabled={busy} onClick={() => void toggleStaff(member)} type="button">{member.status === 'ACTIVE' ? (isArabic ? 'تعطيل' : 'Disable') : (isArabic ? 'تفعيل' : 'Enable')}</button>}</div></div>
          {expandedStaff === member.id && <div className="space-y-4 rounded-lg bg-slate-50 p-4">
            {canUpdateStaff && <form className="grid gap-2 sm:grid-cols-2" onSubmit={(event) => void saveStaffProfile(event,member)}><label className="space-y-1 text-sm"><span>{isArabic ? 'الاسم' : 'Name'}</span><input className="form-control" defaultValue={member.fullName ?? ''} name="fullName" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الهاتف' : 'Phone'}</span><input className="form-control" defaultValue={member.phone} name="phone" required /></label><label className="space-y-1 text-sm sm:col-span-2"><span>{isArabic ? 'البريد' : 'Email'}</span><input className="form-control" defaultValue={member.email ?? ''} name="email" type="email" /></label><button className="primary-button sm:col-span-2" disabled={busy} type="submit">{t.save}</button></form>}
            {canUpdateStaff && member.id !== auth.user?.id && !member.staffAssignments.some((item) => item.role === 'OWNER') && (auth.isOwner || member.staffAssignments.every((item) => item.branchId !== null)) && <StaffNotificationExceptions isArabic={isArabic} userId={member.id} />}
            {auth.isOwner && <div className="space-y-2 border-t border-slate-200 pt-3">
              <h4 className="font-bold">{isArabic ? 'تخصيص الداشبورد لهذا الموظف' : 'Dashboard customization for this staff member'}</h4>
              <div className="flex flex-wrap items-center gap-2">
                <select aria-label={isArabic ? 'استثناء تخصيص الداشبورد' : 'Dashboard customization override'} className="form-control max-w-xs" disabled={busy} value={dashboardAccess.staffOverrides.some((item) => item.userId === member.id) ? (dashboardAccess.staffOverrides.find((item) => item.userId === member.id)?.enabled ? 'ALLOW' : 'DENY') : 'DEFAULT'} onChange={(event) => event.target.value === 'DEFAULT' ? void resetStaffDashboardAccess(member.id) : void saveDashboardAccess('USER', member.id, event.target.value === 'ALLOW')}>
                  <option value="DEFAULT">{isArabic ? 'حسب إعداد الدور' : 'Use role setting'}</option>
                  <option value="ALLOW">{isArabic ? 'السماح لهذا الموظف' : 'Allow this employee'}</option>
                  <option value="DENY">{isArabic ? 'منع هذا الموظف' : 'Deny this employee'}</option>
                </select>
                <span className="text-xs text-slate-500">{isArabic ? 'إعداد الموظف يتقدم على إعداد الدور.' : 'Employee override takes precedence over role settings.'}</span>
              </div>
            </div>}
            {canStaff && member.id !== auth.user?.id && !member.staffAssignments.some((item) => item.role === 'OWNER') && <div className="space-y-2 border-t border-slate-200 pt-3"><h4 className="font-bold">{isArabic ? 'الأدوار والفروع' : 'Roles and branches'}</h4>{assignmentDrafts.map((assignment,index) => <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]" key={index}><select aria-label={isArabic ? 'دور الموظف' : 'Staff role'} className="form-control" value={roleChoice(assignment)} onChange={(event) => setAssignmentDrafts((items) => items.map((item,i) => i === index ? { ...item, ...fromRoleChoice(event.target.value, customRoles) } : item))}>{roleChoicesFor(assignment.customRoleId ? { value: roleChoice(assignment), label: customLabel(assignment.customRoleName ?? '?', assignment.role) } : undefined)}</select><select className="form-control" value={assignment.branchId} onChange={(event) => setAssignmentDrafts((items) => items.map((item,i) => i === index ? { ...item, branchId: event.target.value } : item))}>{auth.isOwner && <option value="ALL">{isArabic ? 'كل الفروع' : 'All branches'}</option>}{auth.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select><button className="secondary-button" disabled={assignmentDrafts.length === 1} onClick={() => setAssignmentDrafts((items) => items.filter((_,i) => i !== index))} type="button">{isArabic ? 'حذف' : 'Remove'}</button></div>)}<div className="flex flex-wrap gap-2"><button className="secondary-button" onClick={() => setAssignmentDrafts((items) => [...items,{ role: roleOptions[0] ?? 'RECEPTIONIST', branchId: branchId ?? auth.branches[0]?.id ?? '', customRoleId: null }])} type="button"><Plus className="h-4 w-4" />{isArabic ? 'إضافة تعيين' : 'Add assignment'}</button><button className="primary-button" disabled={busy} onClick={() => void saveAssignments(member)} type="button">{t.save}</button></div></div>}
            {canResetStaffPassword && member.id !== auth.user?.id && <form className="grid gap-2 border-t border-slate-200 pt-3 sm:grid-cols-[1fr_auto]" onSubmit={(event) => { event.preventDefault(); void resetStaffPassword(member); }}><label className="space-y-1 text-sm"><span>{isArabic ? 'كلمة مرور مؤقتة (12 حرفاً على الأقل)' : 'Temporary password (12+ characters)'}</span><input autoComplete="new-password" className="form-control" minLength={12} type="password" value={temporaryPassword} onChange={(event) => setTemporaryPassword(event.target.value)} /></label><button className="secondary-button self-end" disabled={busy || temporaryPassword.length < 12} type="submit">{isArabic ? 'إعادة تعيين كلمة المرور' : 'Reset password'}</button></form>}
          </div>}
        </article>)}
        {view !== 'create' && !staff.length && <EmptyState icon={<Users className="h-6 w-6" />}>{t.empty}</EmptyState>}
        {view !== 'users' && canCreateStaff && <form className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2" onSubmit={(event) => void createStaff(event)}><h3 className="font-bold sm:col-span-2">{isArabic ? 'إضافة مستخدم' : 'Add user'}</h3><label className="space-y-1 text-sm"><span>{isArabic ? 'الاسم' : 'Name'}</span><input className="form-control" maxLength={100} minLength={2} name="fullName" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الهاتف الدولي' : 'International phone'}</span><input className="form-control" dir="ltr" name="phone" placeholder="+249…" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'البريد (اختياري)' : 'Email (optional)'}</span><input autoComplete="off" className="form-control" name="email" type="email" /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'كلمة مرور مؤقتة' : 'Temporary password'}</span><input autoComplete="new-password" className="form-control" minLength={12} name="password" required type="password" /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الدور' : 'Role'}</span><select className="form-control" name="role" value={createRole} onChange={(event) => setCreateRole(event.target.value)}>{roleChoices}</select></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الفرع' : 'Branch'}</span><select className="form-control" name="branchId" value={createBranchId} onChange={(event) => setCreateBranchId(event.target.value)}>{auth.isOwner && <option value="ALL">{isArabic ? 'كل الفروع' : 'All branches'}</option>}{auth.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label><button className="primary-button sm:col-span-2" disabled={busy || !auth.branches.length} type="submit"><Plus className="h-4 w-4" />{view === 'all' || view === 'staff' ? (isArabic ? 'إنشاء حساب الموظف' : 'Create staff account') : (isArabic ? 'إنشاء حساب المستخدم' : 'Create user account')}</button></form>}
      </section>}
    </div>
  );
}
