import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  BarChart3,
  FileText,
  FileUp,
  ArrowLeft,
  Handshake,
  Building2,
  Globe2,
  LayoutDashboard,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  Menu,
  ShieldCheck,
  ScanLine,
  Settings,
  ScrollText,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  AuthProvider,
  useAuth,
} from './auth/AuthProvider';
import ReceptionPage from './features/reception/ReceptionPage';
import MembersPage from './features/members/MembersPage';
import LeadsPage from './features/leads/LeadsPage';
import CashPage from './features/cash/CashPage';
import InvoicesPage from './features/invoices/InvoicesPage';
import AuditPage from './features/audit/AuditPage';
import ReportsPage from './features/reports/ReportsPage';
import ImportPage from './features/imports/ImportPage';
import AdministrationPage from './features/administration/AdministrationPage';

function App() {
  return (
    <AuthProvider>
      <Application />
    </AuthProvider>
  );
}

function Application() {
  const auth = useAuth();

  if (auth.status === 'checking') {
    return <FullPageStatus label="جارٍ التحقق من الجلسة…" />;
  }

  if (auth.status === 'anonymous') {
    return <LoginScreen />;
  }

  if (auth.status === 'password-change') {
    return <PasswordChangeScreen />;
  }

  if (auth.status === 'select-branch') {
    return <BranchSelectionScreen />;
  }

  return <DashboardShell />;
}

function FullPageStatus({ label }: { label: string }) {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4" dir="rtl">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-5 text-slate-700 shadow-sm">
        <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
        <span>{label}</span>
      </div>
    </main>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-slate-900 text-white">
        <Activity className="h-6 w-6" aria-hidden="true" />
      </div>
      {!compact && (
        <div className="min-w-0">
          <p className="truncate text-sm font-extrabold tracking-[0.12em] text-slate-950">ARIMAS GYM</p>
          <p className="mt-0.5 text-xs text-slate-500">نظام إدارة النادي</p>
        </div>
      )}
    </div>
  );
}

function LoginScreen() {
  const { login, message, status } = useAuth();
  const [loginName, setLoginName] = useState('');
  const [password, setPassword] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await login({ login: loginName.trim(), password });
  }

  return (
    <main className="grid min-h-screen bg-slate-50 lg:grid-cols-[1fr_1fr]" dir="rtl">
      <section className="hidden flex-col justify-between bg-slate-950 p-12 text-white lg:flex">
        <Brand />
        <div className="max-w-xl">
          <p className="mb-4 text-sm font-semibold text-slate-300">ARIMAS GYM · ADMINISTRATION</p>
          <h1 className="text-4xl font-black leading-tight">إدارة أكثر وضوحًا. تشغيل أكثر انضباطًا.</h1>
          <p className="mt-5 max-w-lg leading-8 text-slate-300">
            واجهة الإدارة الجديدة تعمل بالتوازي مع النظام الحالي، مع الحفاظ على صلاحيات المستخدمين ونطاق الفروع من الخادم.
          </p>
        </div>
        <p className="text-xs text-slate-400">واجهة معاينة مستقلة — لا تستبدل لوحة /admin/ الحالية</p>
      </section>

      <section className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-md">
          <div className="mb-10 lg:hidden"><Brand /></div>
          <div className="mb-8">
            <div className="mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-white text-slate-800 shadow-sm ring-1 ring-slate-200">
              <LockKeyhole className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="text-2xl font-extrabold text-slate-950">تسجيل الدخول</h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">استخدم بيانات حساب الموظف للوصول إلى لوحة الإدارة.</p>
          </div>

          <form className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm" onSubmit={submit}>
            <label className="block space-y-2">
              <span className="text-sm font-semibold text-slate-700">رقم الهاتف أو اسم المستخدم</span>
              <input
                autoComplete="username"
                className="form-control"
                dir="auto"
                name="login"
                onChange={(event) => setLoginName(event.target.value)}
                required
                value={loginName}
              />
            </label>
            <label className="block space-y-2">
              <span className="text-sm font-semibold text-slate-700">كلمة المرور</span>
              <input
                autoComplete="current-password"
                className="form-control"
                name="password"
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </label>
            {message && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-700" role="alert">{message}</p>}
            <button className="primary-button w-full" disabled={status === 'checking'} type="submit">
              {status === 'checking' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ArrowLeft className="h-4 w-4" />}
              دخول إلى النظام
            </button>
          </form>
          <p className="mt-6 text-center text-xs leading-6 text-slate-500">
            ما زالت لوحة الإدارة الحالية متاحة عبر <a className="font-bold text-slate-800 underline underline-offset-4" href="/admin/">/admin/</a>.
          </p>
        </div>
      </section>
    </main>
  );
}

function BranchSelectionScreen() {
  const { branches, message, selectBranch, logout } = useAuth();
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4 py-10" dir="rtl">
      <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-7 shadow-sm">
        <Brand />
        <div className="mb-7 mt-9">
          <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-800">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-950">اختر فرع العمل</h1>
          <p className="mt-2 text-sm leading-7 text-slate-500">اختر أحد الفروع المصرح بها لحسابك. سيظل اختيارك ثابتًا خلال هذه الجلسة.</p>
        </div>
        {branches.length > 0 ? (
          <>
            <label className="block space-y-2">
              <span className="text-sm font-semibold text-slate-700">الفرع</span>
              <select className="form-control" onChange={(event) => setBranchId(event.target.value)} value={branchId}>
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.code} — {branch.name}</option>)}
              </select>
            </label>
            {message && <p className="mt-4 text-sm text-rose-700" role="alert">{message}</p>}
            <button className="primary-button mt-6 w-full" disabled={!branchId} onClick={() => selectBranch(branchId)} type="button">
              متابعة إلى النظام <ArrowLeft className="h-4 w-4" />
            </button>
          </>
        ) : (
          <p className="rounded-xl bg-rose-50 p-4 text-sm leading-7 text-rose-700" role="alert">
            لا يوجد فرع متاح لهذا الحساب. تواصل مع مالك النظام لتفعيل تعيينك إلى فرع.
          </p>
        )}
        <button className="mt-4 w-full rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50" onClick={logout} type="button">
          تسجيل الخروج
        </button>
      </section>
    </main>
  );
}

function PasswordChangeScreen() {
  const { changePassword, message } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword !== confirmation) return;
    await changePassword({ currentPassword, newPassword });
  }

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4 py-10" dir="rtl">
      <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-7 shadow-sm">
        <Brand />
        <div className="mb-7 mt-9">
          <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-amber-50 text-amber-700">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-950">تغيير كلمة المرور</h1>
          <p className="mt-2 text-sm leading-7 text-slate-500">يجب استبدال كلمة المرور المؤقتة قبل المتابعة.</p>
        </div>
        <form className="space-y-4" onSubmit={submit}>
          <label className="block space-y-2">
            <span className="text-sm font-semibold text-slate-700">كلمة المرور الحالية</span>
            <input className="form-control" onChange={(event) => setCurrentPassword(event.target.value)} required type="password" value={currentPassword} />
          </label>
          <label className="block space-y-2">
            <span className="text-sm font-semibold text-slate-700">كلمة المرور الجديدة</span>
            <input className="form-control" minLength={12} onChange={(event) => setNewPassword(event.target.value)} required type="password" value={newPassword} />
          </label>
          <label className="block space-y-2">
            <span className="text-sm font-semibold text-slate-700">تأكيد كلمة المرور الجديدة</span>
            <input className="form-control" minLength={12} onChange={(event) => setConfirmation(event.target.value)} required type="password" value={confirmation} />
          </label>
          {newPassword && confirmation && newPassword !== confirmation && <p className="text-sm text-rose-700" role="alert">كلمتا المرور غير متطابقتين.</p>}
          {message && <p className="text-sm text-rose-700" role="alert">{message}</p>}
          <button className="primary-button w-full" type="submit">حفظ كلمة المرور</button>
        </form>
      </section>
    </main>
  );
}

function DashboardShell() {
  const auth = useAuth();
  const [locale, setLocale] = useState<'ar' | 'en'>(() => localStorage.getItem('arimas.locale') === 'en' ? 'en' : 'ar');
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<'home' | 'reception' | 'members' | 'leads' | 'cash' | 'invoices' | 'audit' | 'reports' | 'import' | 'administration'>('home');
  const isArabic = locale === 'ar';
  const activeBranch = auth.branches.find((branch) => branch.id === auth.branchId);
  const canOpenReception = auth.hasPermission('checkin.record');
  const canOpenMembers = auth.hasPermission('member.read');
  const canOpenLeads = auth.hasPermission('lead.manage');
  const canOpenCash = auth.hasPermission('cash.session') || auth.hasPermission('payment.collect');
  const canOpenInvoices = auth.hasPermission('invoice.read');
  const canOpenAudit = auth.hasPermission('audit.read');
  const canOpenReports = auth.hasPermission('report.view');
  const canOpenImport = auth.hasPermission('import.run');
  const canOpenAdministration = auth.hasPermission('branch.manage') || auth.hasPermission('plan.manage') || auth.hasPermission('staff.manage');
  const showingReception = activeSection === 'reception' && canOpenReception;
  const showingMembers = activeSection === 'members' && canOpenMembers;
  const showingLeads = activeSection === 'leads' && canOpenLeads;
  const showingCash = activeSection === 'cash' && canOpenCash;
  const showingInvoices = activeSection === 'invoices' && canOpenInvoices;
  const showingAudit = activeSection === 'audit' && canOpenAudit;
  const showingReports = activeSection === 'reports' && canOpenReports;
  const showingImport = activeSection === 'import' && canOpenImport;
  const showingAdministration = activeSection === 'administration' && canOpenAdministration;

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = isArabic ? 'rtl' : 'ltr';
    localStorage.setItem('arimas.locale', locale);
  }, [isArabic, locale]);

  useEffect(() => {
    if (activeSection === 'reception' && !canOpenReception) setActiveSection('home');
    if (activeSection === 'members' && !canOpenMembers) setActiveSection('home');
    if (activeSection === 'leads' && !canOpenLeads) setActiveSection('home');
    if (activeSection === 'cash' && !canOpenCash) setActiveSection('home');
    if (activeSection === 'invoices' && !canOpenInvoices) setActiveSection('home');
    if (activeSection === 'audit' && !canOpenAudit) setActiveSection('home');
    if (activeSection === 'reports' && !canOpenReports) setActiveSection('home');
    if (activeSection === 'import' && !canOpenImport) setActiveSection('home');
    if (activeSection === 'administration' && !canOpenAdministration) setActiveSection('home');
  }, [activeSection, canOpenReception, canOpenMembers, canOpenLeads, canOpenCash, canOpenInvoices, canOpenAudit, canOpenReports, canOpenImport, canOpenAdministration]);

  function changeLocale() {
    setLocale((current) => current === 'ar' ? 'en' : 'ar');
  }

  function navigate(section: 'home' | 'reception' | 'members' | 'leads' | 'cash' | 'invoices' | 'audit' | 'reports' | 'import' | 'administration') {
    setActiveSection(section);
    setMobileNavigationOpen(false);
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900" dir={isArabic ? 'rtl' : 'ltr'}>
      {mobileNavigationOpen && <button aria-label={isArabic ? 'إغلاق القائمة' : 'Close navigation'} className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden" onClick={() => setMobileNavigationOpen(false)} type="button" />}
      <aside className={`fixed inset-y-0 start-0 z-40 flex w-72 flex-col border-e border-slate-200 bg-white p-5 transition-transform duration-200 lg:translate-x-0 ${mobileNavigationOpen ? 'translate-x-0' : 'max-lg:ltr:-translate-x-full max-lg:rtl:translate-x-full'}`}>
        <div className="flex items-center justify-between">
          <Brand />
          <button aria-label={isArabic ? 'إغلاق القائمة' : 'Close navigation'} className="icon-button lg:hidden" onClick={() => setMobileNavigationOpen(false)} type="button"><X className="h-5 w-5" /></button>
        </div>
        <div className="mt-10">
          <p className="px-3 text-xs font-bold text-slate-400">{isArabic ? 'مساحة العمل' : 'WORKSPACE'}</p>
          <nav aria-label={isArabic ? 'التنقل الرئيسي' : 'Main navigation'} className="mt-3 space-y-1">
            <button aria-current={activeSection === 'home' ? 'page' : undefined} className={`nav-item w-full text-start ${activeSection === 'home' ? 'nav-item-active' : ''}`} onClick={() => navigate('home')} type="button">
              <LayoutDashboard className="h-5 w-5" aria-hidden="true" />
              {isArabic ? 'الرئيسية' : 'Overview'}
            </button>
            {canOpenReception && (
              <button aria-current={activeSection === 'reception' ? 'page' : undefined} className={`nav-item w-full text-start ${activeSection === 'reception' ? 'nav-item-active' : ''}`} onClick={() => navigate('reception')} type="button">
                <ScanLine className="h-5 w-5" aria-hidden="true" />
                {isArabic ? 'الاستقبال والحضور' : 'Reception & attendance'}
              </button>
            )}
            {canOpenMembers && (
              <button aria-current={activeSection === 'members' ? 'page' : undefined} className={`nav-item w-full text-start ${activeSection === 'members' ? 'nav-item-active' : ''}`} onClick={() => navigate('members')} type="button">
                <Users className="h-5 w-5" aria-hidden="true" />
                {isArabic ? 'الأعضاء' : 'Members'}
              </button>
            )}
            {canOpenAdministration && (
              <button aria-current={activeSection === 'administration' ? 'page' : undefined} className={`nav-item w-full text-start ${activeSection === 'administration' ? 'nav-item-active' : ''}`} onClick={() => navigate('administration')} type="button">
                <Settings className="h-5 w-5" aria-hidden="true" />
                {isArabic ? 'الإدارة والإعدادات' : 'Administration'}
              </button>
            )}
            {canOpenImport && (
              <button aria-current={activeSection === 'import' ? 'page' : undefined} className={`nav-item w-full text-start ${activeSection === 'import' ? 'nav-item-active' : ''}`} onClick={() => navigate('import')} type="button">
                <FileUp className="h-5 w-5" aria-hidden="true" />
                {isArabic ? 'استيراد الأعضاء' : 'Import members'}
              </button>
            )}
            {canOpenReports && (
              <button aria-current={activeSection === 'reports' ? 'page' : undefined} className={`nav-item w-full text-start ${activeSection === 'reports' ? 'nav-item-active' : ''}`} onClick={() => navigate('reports')} type="button">
                <BarChart3 className="h-5 w-5" aria-hidden="true" />
                {isArabic ? 'التقارير' : 'Reports'}
              </button>
            )}
            {canOpenAudit && (
              <button aria-current={activeSection === 'audit' ? 'page' : undefined} className={`nav-item w-full text-start ${activeSection === 'audit' ? 'nav-item-active' : ''}`} onClick={() => navigate('audit')} type="button">
                <ScrollText className="h-5 w-5" aria-hidden="true" />
                {isArabic ? 'سجل التدقيق' : 'Audit log'}
              </button>
            )}
            {canOpenInvoices && (
              <button aria-current={activeSection === 'invoices' ? 'page' : undefined} className={`nav-item w-full text-start ${activeSection === 'invoices' ? 'nav-item-active' : ''}`} onClick={() => navigate('invoices')} type="button">
                <FileText className="h-5 w-5" aria-hidden="true" />
                {isArabic ? 'الفواتير' : 'Invoices'}
              </button>
            )}
            {canOpenCash && (
              <button aria-current={activeSection === 'cash' ? 'page' : undefined} className={`nav-item w-full text-start ${activeSection === 'cash' ? 'nav-item-active' : ''}`} onClick={() => navigate('cash')} type="button">
                <Wallet className="h-5 w-5" aria-hidden="true" />
                {isArabic ? 'الصندوق والمدفوعات' : 'Cash & payments'}
              </button>
            )}
            {canOpenLeads && (
              <button aria-current={activeSection === 'leads' ? 'page' : undefined} className={`nav-item w-full text-start ${activeSection === 'leads' ? 'nav-item-active' : ''}`} onClick={() => navigate('leads')} type="button">
                <Handshake className="h-5 w-5" aria-hidden="true" />
                {isArabic ? 'العملاء المحتملون' : 'Leads'}
              </button>
            )}
          </nav>
        </div>
        <div className="mt-auto rounded-2xl bg-slate-50 p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-600"><ShieldCheck className="h-4 w-4" /> {isArabic ? 'بيئة تشغيل آمنة' : 'Protected workspace'}</div>
          <p className="mt-2 text-xs leading-6 text-slate-500">{isArabic ? 'الصلاحيات ونطاق الفروع يظلان خاضعين للتحقق من الخادم.' : 'Permissions and branch scope remain server-enforced.'}</p>
        </div>
      </aside>

      <div className="min-h-screen lg:ps-72">
        <header className="sticky top-0 z-20 flex min-h-18 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button aria-label={isArabic ? 'فتح القائمة' : 'Open navigation'} className="icon-button lg:hidden" onClick={() => setMobileNavigationOpen(true)} type="button"><Menu className="h-5 w-5" /></button>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold">{showingReception ? (isArabic ? 'الاستقبال' : 'Reception') : showingMembers ? (isArabic ? 'الأعضاء' : 'Members') : showingLeads ? (isArabic ? 'العملاء المحتملون' : 'Leads') : showingCash ? (isArabic ? 'الصندوق والمدفوعات' : 'Cash & payments') : showingInvoices ? (isArabic ? 'الفواتير' : 'Invoices') : showingAudit ? (isArabic ? 'سجل التدقيق' : 'Audit log') : showingReports ? (isArabic ? 'التقارير' : 'Reports') : showingImport ? (isArabic ? 'استيراد الأعضاء' : 'Import members') : showingAdministration ? (isArabic ? 'الإدارة والإعدادات' : 'Administration') : (isArabic ? 'لوحة الإدارة' : 'Administration')}</p>
              <p className="mt-0.5 truncate text-xs text-slate-500">{isArabic ? 'واجهة React الجديدة' : 'New React interface'}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {auth.isOwner && (
              <label className="flex items-center gap-1 text-xs text-slate-500">
                <Building2 className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">{isArabic ? 'تغيير الفرع' : 'Change branch'}</span>
                <select aria-label={isArabic ? 'تغيير الفرع' : 'Change branch'} className="max-w-32 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs text-slate-800 sm:max-w-44 sm:px-3 sm:text-sm" onChange={(event) => auth.switchBranch(event.target.value)} value={auth.branchId ?? ''}>
                  {auth.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </select>
              </label>
            )}
            {!auth.isOwner && activeBranch && <span className="hidden max-w-40 truncate rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 sm:inline">{activeBranch.name}</span>}
            <button aria-label={isArabic ? 'تغيير اللغة' : 'Change language'} className="icon-button" onClick={changeLocale} type="button"><Globe2 className="h-5 w-5" /></button>
            <button className="icon-button" onClick={auth.logout} title={isArabic ? 'تسجيل الخروج' : 'Log out'} type="button"><LogOut className="h-5 w-5" /><span className="sr-only">{isArabic ? 'تسجيل الخروج' : 'Log out'}</span></button>
          </div>
        </header>

        <main className="mx-auto max-w-7xl p-4 sm:p-7">
          {showingReception ? (
            <ReceptionPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingMembers ? (
            <MembersPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingLeads ? (
            <LeadsPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingCash ? (
            <CashPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingInvoices ? (
            <InvoicesPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingAudit ? (
            <AuditPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingReports ? (
            <ReportsPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingImport ? (
            <ImportPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingAdministration ? (
            <AdministrationPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : (
            <>
              <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{isArabic ? 'نظرة عامة' : 'Overview'}</p>
                  <h1 className="mt-2 text-2xl font-black text-slate-950">{isArabic ? 'مرحبًا، ' + (auth.user?.fullName || auth.user?.phone || '') : 'Welcome, ' + (auth.user?.fullName || auth.user?.phone || '')}</h1>
                  <p className="mt-2 text-sm text-slate-500">{activeBranch ? (isArabic ? 'الفرع النشط: ' : 'Active branch: ') + activeBranch.name : (isArabic ? 'لا يوجد فرع محدد' : 'No branch selected')}</p>
                </div>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">{isArabic ? 'UI-04 · الاستقبال متاح' : 'UI-04 · Reception available'}</span>
              </div>

              <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
                <div className="flex items-start gap-4">
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-slate-100 text-slate-700"><Activity className="h-6 w-6" /></div>
                  <div className="max-w-3xl">
                    <h2 className="text-lg font-extrabold text-slate-950">{isArabic ? 'أول سير عمل تشغيلي نُقل إلى React' : 'The first operational workflow is now in React'}</h2>
                    <p className="mt-3 text-sm leading-7 text-slate-600">
                      {isArabic
                        ? 'تم نقل الاستقبال وتسجيل الحضور مع استخدام واجهات API الحالية وقرار الدخول الصادر من الخادم. تبقى بقية الوظائف التشغيلية في /admin/ حتى اجتياز مراجعة التكافؤ الخاصة بها.'
                        : 'Reception and check-in now use the existing API and server-issued access decisions. Other operational workflows remain in /admin/ until their own parity reviews pass.'}
                    </p>
                    {canOpenReception && <button className="primary-button mt-5" onClick={() => navigate('reception')} type="button">{isArabic ? 'فتح الاستقبال' : 'Open reception'} <ArrowLeft className="h-4 w-4" /></button>}
                    <a className="mt-5 inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-800 transition-colors hover:bg-slate-50" href="/admin/">
                      {isArabic ? 'فتح لوحة الإدارة الحالية' : 'Open current admin console'} <ArrowLeft className="h-4 w-4" />
                    </a>
                  </div>
                </div>
              </section>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;