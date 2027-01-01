import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AppIcon } from '../../shared/ui/AppIcon';
import { LoaderCircle } from 'lucide-react';
import { BackArrow } from '../../shared/ui/DirectionIcons';
import { AlertCircle, ShieldCheck, UserPlus, Users, Camera, IdCard, Briefcase, Wand2 } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { NoPermission } from '../../shared/PermissionNotice';
import MemberPhotoPicker from '../members/MemberPhotoPicker';
import { fromRoleChoice, systemRoleName, type CustomRoleOption } from '../roles/roleNames';
import {
  CLASSIFICATIONS,
  CLASSIFICATION_TEXT,
  GENDER_TEXT,
  classificationsForRole,
  generatePassword,
  pagesFor,
  todayIso,
  type Classification,
} from './staffMeta';
import { newIdempotencyKey } from '../hr/hrShared';
import { takeHire } from '../people/peopleShared';

// HR-STAFF-02: the add-staff screen. One save creates the login account, its role and branch, its classifications,
// photo and home page, and, when the HR switch is on, the employee profile and team, or nothing at all.

type Team = { id: string; branchId: string; name: string; archived: boolean };
type RoleRow = CustomRoleOption & { kind: string };
type Props = { isArabic: boolean };

const STAFF_LIST_HASH = '#/system/users';
const rolesForOwner = ['RECEPTIONIST', 'TRAINER', 'BRANCH_MANAGER', 'ACCOUNTANT', 'KIOSK'];
const rolesForManager = ['RECEPTIONIST', 'TRAINER', 'KIOSK'];
const errorText = (error: unknown, fallback: string) => error instanceof ApiError || error instanceof Error ? error.message : fallback;

export default function StaffCreatePage({ isArabic }: Props) {
  const auth = useAuth();
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const canCreate = auth.hasPermission('staff.create') && auth.hasPermission('staff.manage');
  const canHr = auth.hasPermission('hr.employee.manage');
  const canTeams = auth.hasPermission('hr.teams.manage');
  const canCustomRoles = auth.hasPermission('role.manage');
  const roleOptions = auth.isOwner ? rolesForOwner : rolesForManager;

  // HR-PEOPLE-09: opened from an applicant, the page starts with their details and saving marks them as hired.
  const [hiring] = useState(takeHire);
  const [fullName, setFullName] = useState(hiring?.fullName ?? '');
  const [phone, setPhone] = useState(hiring?.phone ?? '');
  const [email, setEmail] = useState(hiring?.email ?? '');
  const [gender, setGender] = useState<'' | 'MALE' | 'FEMALE'>('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const firstRole = hiring?.classification === 'TRAINER' ? 'TRAINER' : roleOptions[0] ?? 'RECEPTIONIST';
  const [roleValue, setRoleValue] = useState(firstRole);
  const [branchValue, setBranchValue] = useState(hiring?.branchId ?? auth.branchId ?? auth.branches[0]?.id ?? '');
  const [homePage, setHomePage] = useState('home');
  const [classifications, setClassifications] = useState<Classification[]>(hiring?.classification ? [hiring.classification] : classificationsForRole(firstRole));
  const [photo, setPhoto] = useState('');
  const [inHr, setInHr] = useState(canHr);
  const [title, setTitle] = useState(hiring?.title ?? '');
  const [startsOn, setStartsOn] = useState(todayIso());
  const [teamId, setTeamId] = useState('');

  const [customRoles, setCustomRoles] = useState<CustomRoleOption[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [access, setAccess] = useState<string[] | null>(null);
  const [accessLoading, setAccessLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const chosen = fromRoleChoice(roleValue, customRoles);
  const isKiosk = chosen.role === 'KIOSK';
  const branchId = branchValue === 'ALL' ? null : branchValue;
  const hrBranchId = branchId ?? auth.branchId ?? null;
  const branchTeams = teams.filter((team) => !team.archived && team.branchId === hrBranchId);
  const availablePages = useMemo(() => (access ? pagesFor(access) : pagesFor([])), [access]);

  useEffect(() => {
    if (!canCreate) return;
    let alive = true;
    const noRoles: RoleRow[] = [];
    const noTeams: Team[] = [];
    void Promise.all([
      canCustomRoles ? apiRequest<RoleRow[]>('/roles').catch(() => noRoles) : Promise.resolve(noRoles),
      canTeams ? apiRequest<Team[]>('/hr/teams').catch(() => noTeams) : Promise.resolve(noTeams),
    ]).then(([roles, teamRows]) => {
      if (!alive) return;
      setCustomRoles(roles.filter((r) => r.kind === 'CUSTOM').map(({ key, name, baseRole }) => ({ key, name, baseRole })));
      setTeams(teamRows);
    });
    return () => { alive = false; };
  }, [canCreate, canCustomRoles, canTeams]);

  // The access preview and the home-page list follow the role and branch picked.
  useEffect(() => {
    if (!canCreate) return;
    let alive = true;
    const params = new URLSearchParams({ role: chosen.role });
    if (chosen.customRoleId) params.set('customRoleId', chosen.customRoleId);
    if (branchId) params.set('branchId', branchId);
    setAccessLoading(true);
    apiRequest<{ permissions: string[] }>(`/staff/role-access?${params.toString()}`)
      .then((result) => { if (alive) setAccess(result.permissions); })
      .catch(() => { if (alive) setAccess(null); })
      .finally(() => { if (alive) setAccessLoading(false); });
    return () => { alive = false; };
  }, [canCreate, chosen.role, chosen.customRoleId, branchId]);

  useEffect(() => {
    if (!availablePages.some((page) => page.key === homePage)) setHomePage('home');
  }, [availablePages, homePage]);

  useEffect(() => {
    if (!branchTeams.some((team) => team.id === teamId)) setTeamId('');
  }, [branchTeams, teamId]);

  if (!canCreate) return <NoPermission isArabic={isArabic} />;

  function changeRole(next: string) {
    setRoleValue(next);
    const role = fromRoleChoice(next, customRoles).role;
    // Picking a role suggests its classifications; they stay editable.
    setClassifications(classificationsForRole(role));
    if (role === 'KIOSK') setInHr(false);
  }

  function toggleClassification(value: Classification) {
    setClassifications((current) => (current.includes(value) ? current.filter((item) => item !== value) : [...current, value]));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null); setNotice(null);
    if (!/^\+[1-9]\d{7,14}$/.test(phone.replace(/[\s\-()]/g, ''))) { setError(pick('اكتب الهاتف مع رمز الدولة، مثل +249912345678.', 'Write the phone with its country code, like +249912345678.')); return; }
    if (password.length < 12) { setError(pick('كلمة المرور يجب أن تكون 12 حرفاً على الأقل.', 'The password must be at least 12 characters.')); return; }
    if (inHr && !isKiosk && title.trim().length < 2) { setError(pick('اكتب المسمى الوظيفي في قسم الموارد البشرية.', 'Write the job title in the HR section.')); return; }
    const hrOn = inHr && !isKiosk && canHr;
    const body = {
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email.trim() || undefined,
      password,
      assignments: [{ role: chosen.role, branchId, customRoleId: chosen.customRoleId }],
      gender: gender || undefined,
      classifications: isKiosk ? [] : classifications,
      defaultHomePage: homePage,
      photo: photo || undefined,
      employee: hrOn ? { title: title.trim(), startsOn, ...(branchId ? {} : hrBranchId ? { branchId: hrBranchId } : {}) } : undefined,
      teamId: hrOn && teamId ? teamId : undefined,
    };
    setBusy(true);
    try {
      const created = await apiRequest<{ id: string }>('/staff', { method: 'POST', body });
      if (hiring) {
        try {
          await apiRequest(`/hr/applicants/${encodeURIComponent(hiring.applicantId)}/hire`, { method: 'POST', body: hrOn ? { userId: created.id } : {}, headers: { 'Idempotency-Key': newIdempotencyKey() } });
        } catch {
          // The account is saved; only the applicant's stage is not, so say that and stay on this page.
          setError(pick('أُضيف الموظف، لكن تعذر تسجيل تعيين المتقدم. سجّله من صفحة شؤون الموظفين.', 'The staff member was added, but the applicant could not be marked as hired. Do it on the staff affairs page.'));
          setSaved(true);
          return;
        }
      }
      setNotice(pick('تمت إضافة الموظف. يغيّر كلمة المرور المؤقتة عند أول دخول.', 'Staff member added. They change the temporary password at first sign-in.'));
      window.location.hash = hiring ? '#/hr/people' : STAFF_LIST_HASH;
    } catch (e) {
      setError(errorText(e, pick('تعذر حفظ الموظف.', 'Could not save the staff member.')));
    } finally {
      setBusy(false);
    }
  }

  const sectionLinks = [
    { id: 'staff-account', label: pick('معلومات الحساب', 'Account details'), icon: IdCard },
    { id: 'staff-roles', label: pick('الدور والمهام', 'Role and tasks'), icon: ShieldCheck },
    { id: 'staff-hr', label: pick('الموارد البشرية', 'Human resources'), icon: Briefcase },
    { id: 'staff-photo', label: pick('صورة الملف الشخصي', 'Profile photo'), icon: Camera },
  ];

  return (
    <form className="space-y-6" onSubmit={(event) => void submit(event)}>
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <AppIcon className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600" iconClassName="h-6 w-6" name="staffCreate" variant="badge" />
          <div>
            <h1 className="text-2xl font-black">{pick('إضافة موظف', 'Add staff member')}</h1>
            <p className="mt-1 text-sm text-slate-500">{pick('معلومات الحساب · الدور والمهام · الموارد البشرية', 'Account details · Role and tasks · Human resources')}</p>
          </div>
        </div>
        <a className="secondary-button" href={STAFF_LIST_HASH}><BackArrow />{pick('العودة إلى الموظفين', 'Back to staff')}</a>
      </header>

      {error && <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800" role="alert"><AlertCircle className="me-2 inline h-4 w-4" />{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800" role="status">{notice}</p>}

      {hiring && !error && <p className="rounded-xl bg-sky-50 p-4 text-sm text-sky-900" role="status">{pick(`تعيين ${hiring.fullName} من المتقدمين. راجع البيانات واختر الدور، ثم احفظ.`, `Hiring ${hiring.fullName} from the applicants. Check the details, choose the role, then save.`)}</p>}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" id="staff-account">
            <h2 className="flex items-center gap-2 text-lg font-extrabold"><IdCard className="h-5 w-5 text-indigo-500" />{pick('معلومات الحساب', 'Account details')}</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="space-y-1 text-sm"><span>{pick('الاسم', 'Name')} *</span><input className="form-control" maxLength={100} minLength={2} name="fullName" onChange={(e) => setFullName(e.target.value)} placeholder={pick('أدخل الاسم الكامل', 'Full name')} required value={fullName} /></label>
              <label className="space-y-1 text-sm"><span>{pick('الهاتف', 'Phone')} *</span><input className="form-control" dir="ltr" name="phone" onChange={(e) => setPhone(e.target.value)} placeholder="+249…" required value={phone} /></label>
              <label className="space-y-1 text-sm"><span>{pick('البريد الإلكتروني', 'Email')}</span><input className="form-control" name="email" onChange={(e) => setEmail(e.target.value)} type="email" value={email} /></label>
              <label className="space-y-1 text-sm"><span>{pick('الجنس', 'Gender')}</span>
                <select className="form-control" name="gender" onChange={(e) => setGender(e.target.value as '' | 'MALE' | 'FEMALE')} value={gender}>
                  <option value="">{pick('غير محدد', 'Not set')}</option>
                  <option value="MALE">{GENDER_TEXT.MALE[isArabic ? 0 : 1]}</option>
                  <option value="FEMALE">{GENDER_TEXT.FEMALE[isArabic ? 0 : 1]}</option>
                </select>
              </label>
              <label className="space-y-1 text-sm sm:col-span-2"><span>{pick('كلمة المرور المؤقتة', 'Temporary password')} *</span>
                <span className="flex gap-2">
                  <input autoCapitalize="none" autoComplete="new-password" autoCorrect="off" className="form-control" dir="ltr" minLength={12} name="password" spellCheck={false} onChange={(e) => setPassword(e.target.value)} required type={showPassword ? 'text' : 'password'} value={password} />
                  <button className="secondary-button shrink-0" onClick={() => { setPassword(generatePassword()); setShowPassword(true); }} type="button"><Wand2 className="h-4 w-4" />{pick('إنشاء تلقائي', 'Generate')}</button>
                </span>
              </label>
            </div>
            <p className="text-xs text-slate-500">{pick('استخدم 12 حرفاً على الأقل. شاركها مع الموظف بشكل خاص، وسيُطلب منه تغييرها بعد أول دخول.', 'Use at least 12 characters. Share it privately; they must change it after the first sign-in.')}</p>
          </section>

          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" id="staff-roles">
            <h2 className="flex items-center gap-2 text-lg font-extrabold"><ShieldCheck className="h-5 w-5 text-indigo-500" />{pick('الدور والمهام', 'Role and tasks')}</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="space-y-1 text-sm"><span>{pick('الدور', 'Role')} *</span>
                <select className="form-control" name="role" onChange={(e) => changeRole(e.target.value)} value={roleValue}>
                  {roleOptions.map((role) => <option key={role} value={role}>{systemRoleName(role, isArabic)}</option>)}
                  {customRoles.length > 0 && <optgroup label={pick('أدوار مخصصة', 'Custom roles')}>
                    {customRoles.map((r) => <option key={r.key} value={`custom:${r.key}`}>{`${r.name} (${systemRoleName(r.baseRole, isArabic)})`}</option>)}
                  </optgroup>}
                </select>
              </label>
              <label className="space-y-1 text-sm"><span>{pick('الفرع', 'Branch')} *</span>
                <select className="form-control" name="branchId" onChange={(e) => setBranchValue(e.target.value)} value={branchValue}>
                  {auth.isOwner && <option value="ALL">{pick('كل الفروع', 'All branches')}</option>}
                  {auth.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-sm"><span>{pick('الصفحة الرئيسية الافتراضية', 'Default home page')} *</span>
                <select className="form-control" name="defaultHomePage" onChange={(e) => setHomePage(e.target.value)} value={homePage}>
                  {availablePages.map((page) => <option key={page.key} value={page.key}>{page.name[isArabic ? 0 : 1]}</option>)}
                </select>
              </label>
            </div>

            {!isKiosk && <fieldset className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <legend className="px-1 font-bold">{pick('تصنيف الموظف داخل النظام', 'Where this person appears')}</legend>
              <p className="text-xs text-slate-500">{pick('حدد القوائم التي يظهر فيها هذا الموظف. يمكنك اختيار أكثر من تصنيف، ولا يمنح التصنيف أي صلاحية.', 'Choose the lists this person appears in. Pick more than one if needed; classifications grant no permission.')}</p>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {CLASSIFICATIONS.map((value) => (
                  <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm" key={value}>
                    <span><span className="block font-bold">{CLASSIFICATION_TEXT[value].name[isArabic ? 0 : 1]}</span><span className="text-xs text-slate-500">{CLASSIFICATION_TEXT[value].hint[isArabic ? 0 : 1]}</span></span>
                    <input aria-label={CLASSIFICATION_TEXT[value].name[isArabic ? 0 : 1]} checked={classifications.includes(value)} className="mt-1 h-5 w-5" onChange={() => toggleClassification(value)} role="switch" type="checkbox" />
                  </label>
                ))}
              </div>
              <p className="text-xs text-slate-500">{pick('مثال: اختر «المدرب» و«المبيعات» للمدرب الذي يبيع أيضاً، ليظهر في القائمتين.', 'Example: pick Trainer and Sales for a trainer who also sells, to appear in both lists.')}</p>
            </fieldset>}

            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="font-bold">{pick('ما الذي سيفتحه هذا الدور', 'What this role opens')}</h3>
              {accessLoading && <p className="mt-2 flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{pick('جارٍ التحميل…', 'Loading…')}</p>}
              {!accessLoading && access === null && <p className="mt-2 text-sm text-slate-500">{pick('تعذر عرض صلاحيات هذا الدور الآن.', 'The role\'s access could not be shown right now.')}</p>}
              {!accessLoading && access !== null && <>
                <p className="mt-1 text-xs text-slate-500">{pick(`الصفحات المتاحة، و${access.length} صلاحية. تُضبط الصلاحيات من شاشة الأدوار.`, `Pages it opens, and ${access.length} permissions. Permissions are set on the Roles screen.`)}</p>
                <ul className="mt-2 flex flex-wrap gap-2">{availablePages.map((page) => <li className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700" key={page.key}>{page.name[isArabic ? 0 : 1]}</li>)}</ul>
              </>}
            </div>
          </section>

          {!isKiosk && canHr && inHr && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" id="staff-hr">
            <h2 className="flex items-center gap-2 text-lg font-extrabold"><Briefcase className="h-5 w-5 text-indigo-500" />{pick('الموارد البشرية', 'Human resources')}</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="space-y-1 text-sm"><span>{pick('المسمى الوظيفي', 'Job title')} *</span><input className="form-control" maxLength={120} name="title" onChange={(e) => setTitle(e.target.value)} placeholder={pick('مثال: مدرب لياقة', 'e.g. Fitness coach')} value={title} /></label>
              <label className="space-y-1 text-sm"><span>{pick('تاريخ بدء العمل', 'Start date')} *</span><input className="form-control" name="startsOn" onChange={(e) => setStartsOn(e.target.value)} type="date" value={startsOn} /></label>
              {canTeams && <label className="space-y-1 text-sm"><span>{pick('الفريق', 'Team')}</span>
                <select className="form-control" name="teamId" onChange={(e) => setTeamId(e.target.value)} value={teamId}>
                  <option value="">{pick('بدون فريق', 'No team')}</option>
                  {branchTeams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                </select>
              </label>}
            </div>
            {canTeams && teamId && classifications.includes('TEAM_LEAD') && <p className="text-xs text-slate-500">{pick('سيكون قائداً لهذا الفريق لأنه مصنّف قائد فريق.', 'They will lead this team because they are classified as team lead.')}</p>}
            {canTeams && branchTeams.length === 0 && <p className="text-xs text-slate-500">{pick('لا توجد فرق في هذا الفرع بعد. أنشئها من قائمة الموظفين.', 'This branch has no teams yet. Create them from the staff list.')}</p>}
          </section>}
        </div>

        <aside className="space-y-6">
          <nav aria-label={pick('أقسام الحساب', 'Account sections')} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 font-extrabold">{pick('أقسام الحساب', 'Account sections')}</h2>
            <ul className="space-y-2 text-sm">{sectionLinks.map(({ id, label, icon: Icon }) => <li key={id}><a className="flex items-center gap-2 text-indigo-700 hover:underline" href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); }}><Icon className="h-4 w-4" />{label}</a></li>)}</ul>
          </nav>

          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" id="staff-photo">
            <h2 className="flex items-center gap-2 font-extrabold"><Camera className="h-5 w-5 text-indigo-500" />{pick('صورة الملف الشخصي', 'Profile photo')}</h2>
            <MemberPhotoPicker busy={busy} isArabic={isArabic} title={pick('صورة الموظف', 'Staff photo')} note={pick('اختيارية. تظهر في قائمة الموظفين وملف الموظف.', 'Optional. It shows in the staff list and the employee file.')} onChange={setPhoto} value={photo} />
          </section>

          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 font-extrabold"><Users className="h-5 w-5 text-indigo-500" />{pick('الموارد البشرية', 'Human resources')}</h2>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-sm font-semibold">
              <span>{pick('إضافة إلى نظام الموارد البشرية', 'Add to human resources')}</span>
              <input aria-label={pick('إضافة إلى نظام الموارد البشرية', 'Add to human resources')} checked={inHr && !isKiosk && canHr} className="h-5 w-5" disabled={isKiosk || !canHr} onChange={(e) => setInHr(e.target.checked)} role="switch" type="checkbox" />
            </label>
            <p className="text-xs text-slate-500">{
              isKiosk ? pick('جهاز الكشك ليس موظفاً، فلا يُضاف إلى الموارد البشرية.', 'A kiosk is not an employee, so it is not added to HR.')
                : !canHr ? pick('إضافته إلى الموارد البشرية تحتاج صلاحية إدارة ملفات الموظفين.', 'Adding to HR needs the permission to manage employee profiles.')
                  : pick('يسجّل الموظف في وحدة الموارد البشرية بملف وظيفي وتاريخ بدء العمل، في نفس الحفظ.', 'Records the person in HR with a job profile and start date, in the same save.')
            }</p>
          </section>
        </aside>
      </div>

      <div className="flex flex-wrap justify-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <a className="secondary-button" href={STAFF_LIST_HASH}>{pick('إلغاء', 'Cancel')}</a>
        <button className="primary-button" disabled={busy || saved || !auth.branches.length} type="submit">
          {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}{pick('حفظ الموظف', 'Save staff member')}
        </button>
      </div>
    </form>
  );
}
