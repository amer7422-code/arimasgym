import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Building2, CalendarClock, Check, LoaderCircle, Plus, RefreshCw, Users } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { useAuth, type Branch } from '../../auth/AuthProvider';

type BranchRow = Branch & { timezone: string; currency: string; address: string | null; phone: string | null; isActive: boolean };
type Plan = {
  id: string; branchId: string | null; name: string; durationDays: number; sessions: number | null;
  price: string; currency: string; access: 'HOME_BRANCH' | 'SELECTED_BRANCHES' | 'ALL_BRANCHES';
  allowedBranchIds: string[]; maxFreezeDays: number; isActive: boolean;
  branchPrices?: { branchId: string; price: string; currency: string }[];
};
type Assignment = { role: string; branchId: string | null; branch: { code: string; name: string } | null };
type Staff = { id: string; fullName: string | null; phone: string; email: string | null; status: string; lastLoginAt: string | null; staffAssignments: Assignment[] };
type Schedule = { branchId: string; timezone: string; openNow: boolean; weeklyHours: { weekday: number; opens: string; closes: string }[]; closures: { id: string; startsOn: string; endsOn: string; reason: string }[] };
type Props = { isArabic: boolean };
const rolesForOwner = ['RECEPTIONIST', 'TRAINER', 'KIOSK', 'BRANCH_MANAGER', 'ACCOUNTANT'];
const rolesForManager = ['RECEPTIONIST', 'TRAINER', 'KIOSK'];
const weekdays = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const errorText = (error: unknown, fallback: string) => error instanceof ApiError || error instanceof Error ? error.message : fallback;

export default function AdministrationPage({ isArabic }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;
  const requestVersion = useRef(0);
  const scheduleRequestVersion = useRef(0);
  const canBranches = auth.hasPermission('branch.manage');
  const canPlans = auth.hasPermission('plan.manage');
  const canStaff = auth.hasPermission('staff.manage');
  const canAdmin = canBranches || canPlans || canStaff;
  const roleOptions = auth.isOwner ? rolesForOwner : rolesForManager;

  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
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
  const [editingPlan, setEditingPlan] = useState<string | null>(null);
  const [planDraft, setPlanDraft] = useState({ name: '', price: '', maxFreezeDays: '30' });
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [expandedStaff, setExpandedStaff] = useState<string | null>(null);
  const [assignmentDrafts, setAssignmentDrafts] = useState<{ role: string; branchId: string }[]>([]);
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [createRole, setCreateRole] = useState(roleOptions[0] ?? 'RECEPTIONIST');
  const [createBranchId, setCreateBranchId] = useState(branchId ?? '');

  const t = {
    title: isArabic ? 'الإدارة والإعدادات' : 'Administration',
    description: isArabic ? 'إدارة الفروع والمواعيد والخطط وأسعارها والموظفين وصلاحياتهم.' : 'Manage branches, schedules, plans, branch prices, staff and assignments.',
    branches: isArabic ? 'الفروع' : 'Branches',
    plans: isArabic ? 'خطط الاشتراك' : 'Subscription plans',
    staff: isArabic ? 'الموظفون والصلاحيات' : 'Staff & access',
    refresh: isArabic ? 'تحديث' : 'Refresh',
    noPermission: isArabic ? 'لا تملك صلاحية لأي من أقسام الإدارة.' : 'You do not have access to administration sections.',
    empty: isArabic ? 'لا توجد بيانات.' : 'No records.',
    save: isArabic ? 'حفظ' : 'Save',
    cancel: isArabic ? 'إلغاء' : 'Cancel',
    edit: isArabic ? 'تعديل' : 'Edit',
    add: isArabic ? 'إضافة' : 'Add',
    active: isArabic ? 'مفعّل' : 'Active',
    inactive: isArabic ? 'معطّل' : 'Inactive',
  };

  const load = useCallback(async () => {
    if (!canAdmin) { setLoading(false); return; }
    const version = ++requestVersion.current;
    setLoading(true); setError(null);
    try {
      const [branchRows, planRows, staffRows] = await Promise.all([
        canBranches ? apiRequest<BranchRow[]>('/branches?includeInactive=true') : Promise.resolve(auth.branches as BranchRow[]),
        canPlans ? apiRequest<Plan[]>('/plans?includeInactive=true') : Promise.resolve([]),
        canStaff ? apiRequest<Staff[]>('/staff') : Promise.resolve([]),
      ]);
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setBranches(branchRows); setPlans(planRows); setStaff(staffRows);
    } catch (e) {
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setError(errorText(e, isArabic ? 'تعذر تحميل بيانات الإدارة.' : 'Could not load administration data.'));
    } finally { if (version === requestVersion.current && activeBranch.current === branchId) setLoading(false); }
  }, [canAdmin, canBranches, canPlans, canStaff, auth.branches, isArabic]);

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
    if (current?.isActive && !isActive && !window.confirm(isArabic ? 'هل تريد تعطيل هذا الفرع؟' : 'Disable this branch?')) return;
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
    if (!schedule || !window.confirm(isArabic ? 'حذف يوم الإغلاق؟' : 'Remove this closure?')) return;
    await action(async () => {
      await apiRequest(`/branches/${schedule.branchId}/closures/${id}`, { method: 'DELETE' });
      setSchedule(await apiRequest<Schedule>(`/branches/${schedule.branchId}/schedule`));
      setNotice(isArabic ? 'تم حذف يوم الإغلاق.' : 'Closure removed.');
    });
  }

  async function createPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const selectedBranch = String(form.get('branchId') ?? '');
    const access = String(form.get('access')) as Plan['access'];
    const allowedBranchIds = form.getAll('allowedBranchIds').map(String);
    const body: Record<string, unknown> = {
      name: String(form.get('name') ?? '').trim(),
      durationDays: Number(form.get('durationDays')),
      price: String(form.get('price') ?? '').trim(),
      currency: String(form.get('currency') ?? '').trim().toUpperCase(),
      access,
      maxFreezeDays: Number(form.get('maxFreezeDays') || 30),
      ...(selectedBranch ? { branchId: selectedBranch } : {}),
      ...(String(form.get('sessions') ?? '').trim() ? { sessions: Number(form.get('sessions')) } : {}),
      ...(access === 'SELECTED_BRANCHES' ? { allowedBranchIds } : {}),
    };
    await action(async () => {
      await apiRequest('/plans', { method: 'POST', body });
      setNotice(isArabic ? 'تم إنشاء الخطة.' : 'Plan created.');
      formElement.reset(); await load();
    });
  }

  async function updatePlan(event: FormEvent<HTMLFormElement>, plan: Plan) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      name: String(form.get('name') ?? '').trim(),
      price: String(form.get('price') ?? '').trim(),
      maxFreezeDays: Number(form.get('maxFreezeDays')),
      isActive: String(form.get('isActive')) === 'true',
    };
    await action(async () => {
      await apiRequest(`/plans/${plan.id}`, { method: 'PATCH', body });
      setEditingPlan(null); setNotice(isArabic ? 'تم تحديث الخطة.' : 'Plan updated.'); await load();
    });
  }

  async function saveBranchPrice(plan: Plan, branch: Branch) {
    const key = `${plan.id}:${branch.id}`;
    const value = (priceDrafts[key] ?? plan.branchPrices?.find((item) => item.branchId === branch.id)?.price ?? '').trim();
    await action(async () => {
      if (value) {
        await apiRequest(`/plans/${plan.id}/branch-prices/${branch.id}`, { method: 'PUT', body: { price: value } });
        setNotice(isArabic ? 'تم حفظ سعر الفرع.' : 'Branch price saved.');
      } else if (plan.branchPrices?.some((item) => item.branchId === branch.id)) {
        await apiRequest(`/plans/${plan.id}/branch-prices/${branch.id}`, { method: 'DELETE' });
        setNotice(isArabic ? 'تم حذف السعر الخاص؛ سيعود الفرع لسعر الخطة.' : 'Branch override removed; branch falls back to plan price.');
      }
      await load();
    });
  }

  async function createStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const selectedBranch = String(form.get('branchId') ?? '');
    const role = String(form.get('role') ?? roleOptions[0]);
    await action(async () => {
      await apiRequest('/staff', { method: 'POST', body: {
        fullName: String(form.get('fullName') ?? '').trim(),
        phone: String(form.get('phone') ?? '').trim(),
        email: String(form.get('email') ?? '').trim() || undefined,
        password: String(form.get('password') ?? ''),
        assignments: [{ role, branchId: selectedBranch === 'ALL' ? null : selectedBranch }],
      } });
      setNotice(isArabic ? 'تم إنشاء حساب الموظف. يجب عليه تغيير كلمة المرور عند أول دخول.' : 'Staff account created. They must change the temporary password at first login.');
      formElement.reset(); await load();
    });
  }

  function openStaff(staffMember: Staff) {
    setExpandedStaff(expandedStaff === staffMember.id ? null : staffMember.id);
    setAssignmentDrafts(staffMember.staffAssignments.map((item) => ({ role: item.role, branchId: item.branchId ?? 'ALL' })));
    setTemporaryPassword('');
  }

  async function saveStaffProfile(event: FormEvent<HTMLFormElement>, staffMember: Staff) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await action(async () => {
      await apiRequest(`/staff/${staffMember.id}`, { method: 'PATCH', body: {
        fullName: String(form.get('fullName') ?? '').trim(),
        phone: String(form.get('phone') ?? '').trim(),
        email: String(form.get('email') ?? '').trim() || null,
      } });
      setNotice(isArabic ? 'تم تحديث بيانات الموظف.' : 'Staff profile updated.'); await load();
    });
  }

  async function saveAssignments(staffMember: Staff) {
    const keys = assignmentDrafts.map((item) => `${item.role}:${item.branchId}`);
    if (!assignmentDrafts.length || new Set(keys).size !== keys.length) {
      setError(isArabic ? 'أضف تعييناً واحداً على الأقل دون تكرار الدور والفرع.' : 'Add at least one unique role/branch assignment.'); return;
    }
    if (!window.confirm(isArabic ? 'سيتم استبدال جميع تعيينات الموظف الحالية. هل تريد المتابعة؟' : 'Replace all current staff assignments?')) return;
    await action(async () => {
      await apiRequest(`/staff/${staffMember.id}/assignments`, { method: 'PUT', body: { assignments: assignmentDrafts.map((item) => ({ role: item.role, branchId: item.branchId === 'ALL' ? null : item.branchId })) } });
      setNotice(isArabic ? 'تم حفظ الأدوار والفروع.' : 'Assignments saved.'); await load();
    });
  }

  async function resetStaffPassword(staffMember: Staff) {
    if (temporaryPassword.length < 12) { setError(isArabic ? 'كلمة المرور المؤقتة يجب أن تكون 12 حرفاً على الأقل.' : 'Temporary password must be at least 12 characters.'); return; }
    if (!window.confirm(isArabic ? 'سيتم إنهاء جلسات الموظف وإجباره على تغيير كلمة المرور بعد الدخول. متابعة؟' : 'This ends all staff sessions and requires a password change at next login. Continue?')) return;
    await action(async () => {
      await apiRequest(`/staff/${staffMember.id}/password`, { method: 'POST', body: { password: temporaryPassword } });
      setTemporaryPassword(''); setNotice(isArabic ? 'تم تعيين كلمة مرور مؤقتة وإنهاء الجلسات.' : 'Temporary password set; sessions revoked.');
    });
  }

  async function toggleStaff(staffMember: Staff) {
    if (staffMember.id === auth.user?.id) return;
    const enabling = staffMember.status !== 'ACTIVE';
    if (!window.confirm(enabling ? (isArabic ? 'تفعيل هذا الموظف؟' : 'Enable this staff member?') : (isArabic ? 'تعطيل هذا الموظف وإنهاء جلساته؟' : 'Disable this staff member and revoke sessions?'))) return;
    await action(async () => {
      await apiRequest(`/staff/${staffMember.id}/${enabling ? 'enable' : 'disable'}`, { method: 'POST' });
      setNotice(enabling ? (isArabic ? 'تم تفعيل الموظف.' : 'Staff enabled.') : (isArabic ? 'تم تعطيل الموظف وإنهاء جلساته.' : 'Staff disabled and sessions revoked.'));
      await load();
    });
  }

  if (!canAdmin) return <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">{t.noPermission}</p>;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-400">ORGANIZATION</p><h1 className="mt-2 text-2xl font-black">{t.title}</h1><p className="mt-1 text-sm text-slate-500">{t.description}</p></div><button className="secondary-button" disabled={loading || busy} onClick={() => void load()} type="button"><RefreshCw className="h-4 w-4" />{t.refresh}</button></header>
      {error && <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800" role="alert"><AlertCircle className="me-2 inline h-4 w-4" />{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800" role="status">{notice}</p>}
      {loading && <div className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{isArabic ? 'جارٍ التحميل…' : 'Loading…'}</div>}

      {canBranches && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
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
        {!branches.length && <p className="text-sm text-slate-500">{t.empty}</p>}
        {auth.isOwner && <form className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2" onSubmit={(event) => void createBranch(event)}><h3 className="font-bold sm:col-span-2">{isArabic ? 'إنشاء فرع جديد' : 'Create branch'}</h3><label className="space-y-1 text-sm"><span>{isArabic ? 'الرمز' : 'Code'}</span><input className="form-control" maxLength={10} minLength={2} name="code" pattern="[A-Za-z0-9]{2,10}" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الاسم' : 'Name'}</span><input className="form-control" maxLength={100} minLength={2} name="name" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'العملة (ISO)' : 'Currency (ISO)'}</span><input className="form-control" defaultValue="SDG" maxLength={3} minLength={3} name="currency" pattern="[A-Za-z]{3}" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'المنطقة الزمنية' : 'Time zone'}</span><input className="form-control" defaultValue="Africa/Khartoum" name="timezone" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'العنوان' : 'Address'}</span><input className="form-control" name="address" /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الهاتف' : 'Phone'}</span><input className="form-control" name="phone" /></label><button className="primary-button sm:col-span-2" disabled={busy} type="submit"><Plus className="h-4 w-4" />{isArabic ? 'إضافة الفرع' : 'Create branch'}</button></form>}
      </section>}

      {canPlans && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2"><Check className="h-5 w-5 text-slate-500" /><h2 className="font-extrabold">{t.plans}</h2></div>
        {plans.map((plan) => <article className="space-y-3 rounded-xl border border-slate-100 p-4" key={plan.id}>
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold">{plan.name}</h3><p className="text-xs text-slate-500">{plan.durationDays} {isArabic ? 'يوم' : 'days'} · {plan.sessions ?? (isArabic ? 'غير محدود' : 'Unlimited')} · {plan.price} {plan.currency} · {plan.access} · {plan.isActive ? t.active : t.inactive}</p></div><div className="flex gap-2">{(auth.isOwner || plan.branchId === branchId) && <button className="secondary-button" onClick={() => { setEditingPlan(editingPlan === plan.id ? null : plan.id); setPlanDraft({ name: plan.name, price: plan.price, maxFreezeDays: String(plan.maxFreezeDays) }); }} type="button">{t.edit}</button>}</div></div>
          {editingPlan === plan.id && <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => void updatePlan(event,plan)}><label className="space-y-1 text-sm"><span>{isArabic ? 'الاسم' : 'Name'}</span><input className="form-control" name="name" required value={planDraft.name} onChange={(event) => setPlanDraft((v) => ({ ...v, name: event.target.value }))} /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'السعر' : 'Price'} ({plan.currency})</span><input className="form-control" inputMode="decimal" name="price" required value={planDraft.price} onChange={(event) => setPlanDraft((v) => ({ ...v, price: event.target.value }))} /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'أقصى أيام تجميد' : 'Maximum freeze days'}</span><input className="form-control" max="365" min="0" name="maxFreezeDays" required type="number" value={planDraft.maxFreezeDays} onChange={(event) => setPlanDraft((v) => ({ ...v, maxFreezeDays: event.target.value }))} /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الحالة' : 'Status'}</span><select className="form-control" defaultValue={String(plan.isActive)} name="isActive"><option value="true">{t.active}</option><option value="false">{t.inactive}</option></select></label><div className="flex gap-2 sm:col-span-2"><button className="primary-button" disabled={busy} type="submit">{t.save}</button><button className="secondary-button" onClick={() => setEditingPlan(null)} type="button">{t.cancel}</button></div></form>}
          {!plan.branchId && <div className="space-y-2 rounded-lg bg-slate-50 p-3"><h4 className="text-sm font-bold">{isArabic ? 'أسعار الخطة حسب الفرع' : 'Branch-specific prices'}</h4><p className="text-xs text-slate-500">{isArabic ? 'كل سعر يُحفظ بعملة الفرع. اترك السعر فارغاً لإزالة السعر الخاص والعودة لسعر الخطة الأساسي.' : 'Each override uses the branch currency. Clear the input to remove an override and fall back to the base plan price.'}</p>{auth.branches.map((branch) => <div className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_auto]" key={branch.id}><span className="text-sm">{branch.name} · {branch.currency}</span><input className="form-control" inputMode="decimal" placeholder={plan.currency === branch.currency ? plan.price : (isArabic ? 'غير متاح دون سعر خاص' : 'No price override')} value={priceDrafts[`${plan.id}:${branch.id}`] ?? plan.branchPrices?.find((item) => item.branchId === branch.id)?.price ?? ''} onChange={(event) => setPriceDrafts((current) => ({ ...current, [`${plan.id}:${branch.id}`]: event.target.value }))} /><button className="secondary-button" disabled={busy} onClick={() => void saveBranchPrice(plan,branch)} type="button">{t.save}</button></div>)}</div>}
        </article>)}
        {!plans.length && <p className="text-sm text-slate-500">{t.empty}</p>}
        <form className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2" onSubmit={(event) => void createPlan(event)}><h3 className="font-bold sm:col-span-2">{isArabic ? 'إنشاء خطة' : 'Create plan'}</h3><label className="space-y-1 text-sm"><span>{isArabic ? 'اسم الخطة' : 'Plan name'}</span><input className="form-control" maxLength={100} minLength={2} name="name" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'المدة بالأيام' : 'Duration in days'}</span><input className="form-control" defaultValue="30" max="3660" min="1" name="durationDays" required type="number" /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'عدد الجلسات (اختياري)' : 'Sessions (optional)'}</span><input className="form-control" max="10000" min="1" name="sessions" type="number" /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'السعر' : 'Price'}</span><input className="form-control" inputMode="decimal" name="price" placeholder="1500.00" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'العملة' : 'Currency'}</span><input className="form-control" defaultValue={auth.branches.find((b) => b.id === branchId)?.currency ?? 'SDG'} maxLength={3} minLength={3} name="currency" pattern="[A-Za-z]{3}" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الخطة خاصة بفرع؟' : 'Branch-specific plan?'}</span><select className="form-control" defaultValue={auth.isOwner ? '' : (branchId ?? auth.branches[0]?.id ?? '')} name="branchId">{auth.isOwner && <option value="">{isArabic ? 'عامة لكل الفروع' : 'Organization-wide'}</option>}{auth.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label><label className="space-y-1 text-sm"><span>{isArabic ? 'نطاق الوصول' : 'Access scope'}</span><select className="form-control" name="access"><option value="HOME_BRANCH">{isArabic ? 'الفرع الأساسي' : 'Home branch'}</option><option value="SELECTED_BRANCHES">{isArabic ? 'فروع محددة' : 'Selected branches'}</option>{auth.isOwner && <option value="ALL_BRANCHES">{isArabic ? 'كل الفروع' : 'All branches'}</option>}</select></label><label className="space-y-1 text-sm"><span>{isArabic ? 'أقصى أيام تجميد' : 'Maximum freeze days'}</span><input className="form-control" defaultValue="30" max="365" min="0" name="maxFreezeDays" type="number" /></label><fieldset className="rounded-lg border border-slate-200 p-3 sm:col-span-2"><legend className="px-1 text-sm font-semibold">{isArabic ? 'الفروع المسموحة عند اختيار فروع محددة' : 'Allowed branches for selected-branch access'}</legend><div className="grid gap-2 sm:grid-cols-2">{auth.branches.map((branch) => <label className="flex items-center gap-2 text-sm" key={branch.id}><input name="allowedBranchIds" type="checkbox" value={branch.id} />{branch.name}</label>)}</div></fieldset><button className="primary-button sm:col-span-2" disabled={busy} type="submit"><Plus className="h-4 w-4" />{isArabic ? 'إنشاء الخطة' : 'Create plan'}</button></form>
      </section>}

      {canStaff && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2"><Users className="h-5 w-5 text-slate-500" /><h2 className="font-extrabold">{t.staff}</h2></div>
        {staff.map((member) => <article className="space-y-3 rounded-xl border border-slate-100 p-4" key={member.id}>
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold">{member.fullName || member.phone}</h3><p className="text-xs text-slate-500" dir="ltr">{member.phone} · {member.staffAssignments.map((item) => `${item.role} (${item.branch?.code ?? (isArabic ? 'كل الفروع' : 'All branches')})`).join('، ')} · {member.status}</p></div><div className="flex gap-2"><button className="secondary-button" onClick={() => openStaff(member)} type="button">{expandedStaff === member.id ? (isArabic ? 'إغلاق' : 'Close') : t.edit}</button>{member.id !== auth.user?.id && <button className="secondary-button" disabled={busy} onClick={() => void toggleStaff(member)} type="button">{member.status === 'ACTIVE' ? (isArabic ? 'تعطيل' : 'Disable') : (isArabic ? 'تفعيل' : 'Enable')}</button>}</div></div>
          {expandedStaff === member.id && <div className="space-y-4 rounded-lg bg-slate-50 p-4">
            <form className="grid gap-2 sm:grid-cols-2" onSubmit={(event) => void saveStaffProfile(event,member)}><label className="space-y-1 text-sm"><span>{isArabic ? 'الاسم' : 'Name'}</span><input className="form-control" defaultValue={member.fullName ?? ''} name="fullName" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الهاتف' : 'Phone'}</span><input className="form-control" defaultValue={member.phone} name="phone" required /></label><label className="space-y-1 text-sm sm:col-span-2"><span>{isArabic ? 'البريد' : 'Email'}</span><input className="form-control" defaultValue={member.email ?? ''} name="email" type="email" /></label><button className="primary-button sm:col-span-2" disabled={busy} type="submit">{t.save}</button></form>
            {member.id !== auth.user?.id && !member.staffAssignments.some((item) => item.role === 'OWNER') && <div className="space-y-2 border-t border-slate-200 pt-3"><h4 className="font-bold">{isArabic ? 'الأدوار والفروع' : 'Roles and branches'}</h4>{assignmentDrafts.map((assignment,index) => <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]" key={index}><select className="form-control" value={assignment.role} onChange={(event) => setAssignmentDrafts((items) => items.map((item,i) => i === index ? { ...item, role: event.target.value } : item))}>{roleOptions.map((role) => <option key={role} value={role}>{role}</option>)}</select><select className="form-control" value={assignment.branchId} onChange={(event) => setAssignmentDrafts((items) => items.map((item,i) => i === index ? { ...item, branchId: event.target.value } : item))}>{auth.isOwner && <option value="ALL">{isArabic ? 'كل الفروع' : 'All branches'}</option>}{auth.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select><button className="secondary-button" disabled={assignmentDrafts.length === 1} onClick={() => setAssignmentDrafts((items) => items.filter((_,i) => i !== index))} type="button">{isArabic ? 'حذف' : 'Remove'}</button></div>)}<div className="flex flex-wrap gap-2"><button className="secondary-button" onClick={() => setAssignmentDrafts((items) => [...items,{ role: roleOptions[0] ?? 'RECEPTIONIST', branchId: branchId ?? auth.branches[0]?.id ?? '' }])} type="button"><Plus className="h-4 w-4" />{isArabic ? 'إضافة تعيين' : 'Add assignment'}</button><button className="primary-button" disabled={busy} onClick={() => void saveAssignments(member)} type="button">{t.save}</button></div></div>}
            {member.id !== auth.user?.id && <form className="grid gap-2 border-t border-slate-200 pt-3 sm:grid-cols-[1fr_auto]" onSubmit={(event) => { event.preventDefault(); void resetStaffPassword(member); }}><label className="space-y-1 text-sm"><span>{isArabic ? 'كلمة مرور مؤقتة (12 حرفاً على الأقل)' : 'Temporary password (12+ characters)'}</span><input className="form-control" minLength={12} type="password" value={temporaryPassword} onChange={(event) => setTemporaryPassword(event.target.value)} /></label><button className="secondary-button self-end" disabled={busy || temporaryPassword.length < 12} type="submit">{isArabic ? 'إعادة تعيين كلمة المرور' : 'Reset password'}</button></form>}
          </div>}
        </article>)}
        {!staff.length && <p className="text-sm text-slate-500">{t.empty}</p>}
        <form className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2" onSubmit={(event) => void createStaff(event)}><h3 className="font-bold sm:col-span-2">{isArabic ? 'إضافة موظف' : 'Add staff member'}</h3><label className="space-y-1 text-sm"><span>{isArabic ? 'الاسم' : 'Name'}</span><input className="form-control" maxLength={100} minLength={2} name="fullName" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الهاتف الدولي' : 'International phone'}</span><input className="form-control" dir="ltr" name="phone" placeholder="+249…" required /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'البريد (اختياري)' : 'Email (optional)'}</span><input className="form-control" name="email" type="email" /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'كلمة مرور مؤقتة' : 'Temporary password'}</span><input className="form-control" minLength={12} name="password" required type="password" /></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الدور' : 'Role'}</span><select className="form-control" name="role" value={createRole} onChange={(event) => setCreateRole(event.target.value)}>{roleOptions.map((role) => <option key={role} value={role}>{role}</option>)}</select></label><label className="space-y-1 text-sm"><span>{isArabic ? 'الفرع' : 'Branch'}</span><select className="form-control" name="branchId" value={createBranchId} onChange={(event) => setCreateBranchId(event.target.value)}>{auth.isOwner && <option value="ALL">{isArabic ? 'كل الفروع' : 'All branches'}</option>}{auth.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label><button className="primary-button sm:col-span-2" disabled={busy || !auth.branches.length} type="submit"><Plus className="h-4 w-4" />{isArabic ? 'إنشاء حساب الموظف' : 'Create staff account'}</button></form>
      </section>}
    </div>
  );
}
