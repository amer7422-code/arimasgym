import { Suspense, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { useNotificationSnapshot } from './shared/notificationStore';
import { alertCountText, countSectionAlerts } from './shared/sectionAlerts';
import { choosePhoneTabs, useAlertCountsShown, useIsPhone, usePhoneTabPages, usePhoneTabsShown, type PhonePage } from './shared/phonePreference';
import PhoneTabBar from './shared/PhoneTabBar';
import { ChevronDown, Pin, PinOff, LoaderCircle, Menu } from 'lucide-react';
import { ForwardArrow } from './shared/ui/DirectionIcons';
import { Building2, ShieldCheck, Activity, Globe2, LockKeyhole } from './shared/ui/solidGlyphs';
import {
  AuthProvider,
  useAuth,
} from './auth/AuthProvider';
import MembersPage from './features/members/MembersPage';
import AddMemberPage from './features/members/AddMemberPage';
import FollowUpsPage from './features/members/FollowUpsPage';
import ExpiringSubscriptionsPage from './features/members/ExpiringSubscriptionsPage';
import SubscriptionSettingsPage from './features/packages/SubscriptionSettingsPage';
import SubscriptionsRegisterPage from './features/subscriptions/SubscriptionsRegisterPage';
import PackagesPage from './features/packages/PackagesPage';
import LeadsPage from './features/leads/LeadsPage';
import CashPage from './features/cash/CashPage';
import InvoicesPage from './features/invoices/InvoicesPage';
import AuditPage from './features/audit/AuditPage';
import ReportsPage from './features/reports/ReportsPage';
import ImportPage from './features/imports/ImportPage';
import SettingsPage, { rememberSettingsView, type SettingsLink } from './features/settings/SettingsPage';
import StaffCreatePage from './features/staff/StaffCreatePage';
import StaffDirectoryPage from './features/staff/StaffDirectoryPage';
import DashboardPage from './features/dashboard/DashboardPage';
import MembershipPoliciesPage from './features/membership-policies/MembershipPoliciesPage';
import RolesPage from './features/roles/RolesPage';
import { APPROVAL_PERMISSIONS } from './features/approvals/approvalTypes';
// Store pages load on first use so they stay out of the main bundle.
const ProductsPage = lazyScreen(() => import('./features/store/ProductsPage'));
const CategoriesPage = lazyScreen(() => import('./features/store/CategoriesPage'));
const PosPage = lazyScreen(() => import('./features/store/PosPage'));
const OrdersPage = lazyScreen(() => import('./features/store/OrdersPage'));
const InventoryPage = lazyScreen(() => import('./features/inventory/InventoryPage'));
const AttendanceAnalyticsPage = lazyScreen(() => import('./features/attendance/AttendanceAnalyticsPage'));
const WhatsappTemplatesPage = lazyScreen(() => import('./features/whatsapp/WhatsappTemplatesPage'));
const WhatsappSettingsPage = lazyScreen(() => import('./features/whatsapp/WhatsappSettingsPage'));
const WhatsappAccountsPage = lazyScreen(() => import('./features/whatsapp/WhatsappAccountsPage'));
const WhatsappInboxPage = lazyScreen(() => import('./features/whatsapp/WhatsappInboxPage'));
const WhatsappMessagesPage = lazyScreen(() => import('./features/whatsapp/WhatsappMessagesPage'));
const WhatsappAutomationsPage = lazyScreen(() => import('./features/whatsapp/WhatsappAutomationsPage'));
const ShiftTemplatesPage = lazyScreen(() => import('./features/hr/ShiftTemplatesPage'));
const ShiftPlannerPage = lazyScreen(() => import('./features/hr/ShiftPlannerPage'));
const ShiftRotationPage = lazyScreen(() => import('./features/hr/ShiftRotationPage'));
const AttendancePage = lazyScreen(() => import('./features/hr/AttendancePage'));
const MyAttendancePage = lazyScreen(() => import('./features/hr/MyAttendancePage'));
const LeavesPage = lazyScreen(() => import('./features/hr/LeavesPage'));
const PayrollPage = lazyScreen(() => import('./features/hr/PayrollPage'));
const PeoplePage = lazyScreen(() => import('./features/people/PeoplePage'));
const FitnessPage = lazyScreen(() => import('./features/fitness/FitnessPage'));
const FeedbackPage = lazyScreen(() => import('./features/feedback/FeedbackPage'));
const TasksPage = lazyScreen(() => import('./features/tasks/TasksPage'));
const ShiftRequestsPage = lazyScreen(() => import('./features/shiftRequests/ShiftRequestsPage'));
const TargetsPage = lazyScreen(() => import('./features/targets/TargetsPage'));
const SalesTeamPage = lazyScreen(() => import('./features/salesTeam/SalesTeamPage'));
const CommissionsPage = lazyScreen(() => import('./features/commissions/CommissionsPage'));
const AdvancesPage = lazyScreen(() => import('./features/advances/AdvancesPage'));
const CallsPage = lazyScreen(() => import('./features/followUp/CallsPage'));
const TrainerTargetsPage = lazyScreen(() => import('./features/trainerTargets/TrainerTargetsPage'));
const PayExtrasPage = lazyScreen(() => import('./features/payExtras/PayExtrasPage'));
const ReviewsPage = lazyScreen(() => import('./features/reviews/ReviewsPage'));
const StaffPointsPage = lazyScreen(() => import('./features/staffPoints/StaffPointsPage'));
const ExpensesPage = lazyScreen(() => import('./features/expenses/ExpensesPage'));
const OffersPage = lazyScreen(() => import('./features/offers/OffersPage'));
const DuplicatesPage = lazyScreen(() => import('./features/duplicates/DuplicatesPage'));
const GuidesPage = lazyScreen(() => import('./features/guides/GuidesPage'));
const AccountingPage = lazyScreen(() => import('./features/accounting/AccountingPage'));
const BankPage = lazyScreen(() => import('./features/finance/BankPage'));
const AssetsPage = lazyScreen(() => import('./features/finance/AssetsPage'));
const BudgetsPage = lazyScreen(() => import('./features/finance/BudgetsPage'));
const ReportListsPage = lazyScreen(() => import('./features/reports/ReportListsPage'));
const EmployeeFilePage = lazyScreen(() => import('./features/hr/EmployeeFilePage'));
const StaffReportsPage = lazyScreen(() => import('./features/hr/StaffReportsPage'));
const TrainersPage = lazyScreen(() => import('./features/trainers/TrainersPage'));
const TrainerFilePage = lazyScreen(() => import('./features/trainers/TrainerFilePage'));
const TrainerWorkspacePage = lazyScreen(() => import('./features/hr/TrainerWorkspacePage'));
const ServicesPage = lazyScreen(() => import('./features/services/ServicesPage'));
const BookingsPage = lazyScreen(() => import('./features/services/BookingsPage'));
const ApprovalsPage = lazyScreen(() => import('./features/approvals/ApprovalsPage'));
import { notifyPermissionDenied } from './shared/permissionEvents';
import { trackUiEvent } from './shared/analytics/uiAnalytics';
import { DEFAULT_LAYOUT, fetchServiceSettings, type ServiceSettings } from './features/services/servicesShared';
import { PermissionNoticeHost } from './shared/PermissionNotice';
import { ConfirmHost } from './shared/ui/ConfirmDialog';
import { ToastHost } from './shared/ui/Toast';
import { DEFAULT_ACCENT_MODE, readAccentMode, type AccentMode } from './shared/accentPreference';
import { fetchBranding, readBrandingCache, saveBranding, writeBrandingCache, type ClubBranding } from './shared/clubBranding';
import { ApiError } from './api/client';
import StaffMenu from './shared/StaffMenu';
import NotificationBell from './shared/NotificationBell';
import { lazyScreen, prepareScreens } from './shared/liveSync/lazyScreen';
import { startLayoutMotion } from './shared/liveSync/layoutMotion';
import { activateLiveSyncFor, useLiveSync } from './shared/liveSync/liveSyncPreference';
import { OfflineBanner, SyncIndicator } from './shared/liveSync/LiveSyncStatus';
import MyRecordsBanner from './features/people/MyRecordsBanner';
import { syncOfflineShell } from './shared/liveSync/offlineShell';
import { PageSkeleton } from './shared/liveSync/Skeleton';
import { startConnectionWatch } from './shared/liveSync/syncStore';
import { generateClubPalette, paletteCssVariables, type ClubIdentity } from './shared/clubIdentity';
import {
  effectiveSidebarTheme,
  persistSidebarSide,
  persistSidebarTheme,
  readSidebarSide,
  readSidebarTheme,
  type SidebarSide,
  type SidebarTheme,
} from './shared/sidebarPreference';
import { useColorIcons, useSecondaryIconStyle, useStatusSymbols } from './shared/iconStylePreference';
import { paintBrowserBar } from './shared/appearance';
import { ALLOWANCES_HASH, PAY_EXTRAS_HASH, PAY_EXTRA_READERS } from './features/payExtras/payExtrasShared';
import { TRAINER_TARGETS_HASH, TRAINER_TARGET_READERS } from './features/trainerTargets/trainerTargetsShared';
import { CALLS_HASH, CALLS_READERS } from './features/followUp/followUpShared';
import { SALES_TEAM_HASH, SALES_TEAM_READERS } from './features/salesTeam/salesTeamLinks';
import { INBOX_HASH, INBOX_READER } from './features/whatsapp/inboxLinks';
import { STAFF_POINTS_HASH, STAFF_POINTS_READERS } from './features/staffPoints/staffPointsLinks';
import { APP_NAME, windowTitle } from './shared/windowTitle';
import { AppIcon, type AppIconName } from './shared/ui/AppIcon';

type DashboardSection = 'home' | 'whatsappInbox' | 'staffPoints' | 'salesTeam' | 'calls' | 'trainerTargets' | 'payExtras' | 'advances' | 'commissions' | 'offers' | 'duplicates' | 'guides' | 'reception' | 'members' | 'memberCreate' | 'followUps' | 'expiring' | 'subscriptionSettings' | 'subscriptions' | 'plans' | 'packageCreate' | 'leads' | 'cash' | 'expenses' | 'accounting' | 'bank' | 'assets' | 'budgets' | 'invoices' | 'audit' | 'reports' | 'reportLists' | 'targets' | 'import' | 'administration' | 'staffUsers' | 'staffCreate' | 'roles' | 'policies' | 'products' | 'categories' | 'pos' | 'orders' | 'inventory' | 'whatsappTemplates' | 'whatsappSettings' | 'whatsappAccounts' | 'whatsappMessages' | 'whatsappAutomations' | 'shiftTemplates' | 'shiftPlanner' | 'shiftRotation' | 'staffAttendance' | 'myAttendance' | 'staffLeaves' | 'shiftRequests' | 'reviews' | 'payroll' | 'people' | 'fitness' | 'feedback' | 'tasks' | 'employeeFile' | 'staffReports' | 'trainers' | 'trainerFile' | 'trainerWorkspace' | 'services' | 'serviceBookings' | 'attendanceAnalytics' | 'approvals';
type DashboardGroupId = 'club' | 'packages' | 'operations' | 'store' | 'marketing' | 'finance' | 'insights' | 'users' | 'hr' | 'system';
// UI-ICONS-01: the icon and colour of each page come from the central registry (shared/ui/AppIcon.tsx).
type DashboardNavigationItem = { id: Exclude<DashboardSection, 'home'>; label: string; icon: AppIconName; allowed: boolean };
type DashboardNavigationGroup = { id: DashboardGroupId; label: string; items: DashboardNavigationItem[] };

const DASHBOARD_SECTION_HASHES: Record<DashboardSection, string> = {
  home: '#/',
  reception: '#/reception',
  members: '#/members',
  memberCreate: '#/members/new',
  followUps: '#/club/follow-ups',
  expiring: '#/club/expiring',
  subscriptionSettings: '#/plans/subscription-settings',
  subscriptions: '#/subscriptions',
  plans: '#/plans',
  packageCreate: '#/plans/new',
  // SMALL-01: coupons, members entered twice, and the how-to library.
  offers: '#/plans/offers',
  duplicates: '#/club/duplicates',
  guides: '#/guides',
  leads: '#/leads',
  cash: '#/finance/cash',
  // EXP-01.
  expenses: '#/finance/expenses',
  // ACC-02.
  accounting: '#/finance/accounting',
  bank: '#/finance/bank',
  assets: '#/finance/assets',
  budgets: '#/finance/budgets',
  invoices: '#/finance/invoices',
  audit: '#/system/audit',
  // APPROVALS-01.
  approvals: '#/system/approvals',
  reports: '#/reports',
  // REP-LISTS-01.
  reportLists: '#/reports/lists',
  // TARGETS-01.
  targets: '#/targets',
  // SALES-TEAM-01.
  salesTeam: SALES_TEAM_HASH,
  // COMM-01.
  commissions: '#/commissions',
  // ADV-01.
  advances: '#/advances',
  // PAY-EXTRAS-01: it opens on overtime; ALLOWANCES_HASH opens the same page on the allowances.
  payExtras: PAY_EXTRAS_HASH,
  // TRN-TARGETS-01.
  trainerTargets: TRAINER_TARGETS_HASH,
  // FOLLOW-UP-01.
  calls: CALLS_HASH,
  attendanceAnalytics: '#/attendance/analytics',
  import: '#/club/import',
  administration: '#/system/administration',
  staffUsers: '#/system/users',
  staffCreate: '#/system/users/new',
  roles: '#/system/roles',
  policies: '#/system/membership-policies',
  products: '#/store/products',
  categories: '#/store/categories',
  pos: '#/store/pos',
  orders: '#/store/orders',
  // INV-01.
  inventory: '#/store/inventory',
  // WA-010.
  whatsappInbox: INBOX_HASH,
  whatsappTemplates: '#/marketing/whatsapp/templates',
  whatsappSettings: '#/marketing/whatsapp/settings',
  whatsappAccounts: '#/marketing/whatsapp/accounts',
  whatsappMessages: '#/marketing/whatsapp/messages',
  whatsappAutomations: '#/marketing/whatsapp/automations',
  shiftTemplates: '#/hr/shifts',
  shiftPlanner: '#/hr/shifts/planner',
  shiftRotation: '#/hr/shifts/rotation',
  staffAttendance: '#/hr/attendance',
  myAttendance: '#/hr/attendance/me',
  staffLeaves: '#/hr/leaves',
  payroll: '#/hr/payroll',
  // HR-PEOPLE-09.
  people: '#/hr/people',
  // FIT-PLANS-01.
  fitness: '#/fitness',
  // CARE-01: complaints and suggestions.
  feedback: '#/feedback',
  // TASKS-01: team tasks.
  tasks: '#/hr/tasks',
  // SHIFT-SWAP-01: shift swaps and time permits.
  shiftRequests: '#/hr/requests',
  // REVIEWS-01.
  reviews: '#/hr/reviews',
  // POINTS-01.
  staffPoints: STAFF_POINTS_HASH,
  // HR-SCREENS-06. The employee file opens only with an employee id after this prefix (employeeIdFromHash).
  employeeFile: '#/hr/employees/',
  staffReports: '#/hr/reports',
  // TRN-TEAM-01.
  trainers: '#/hr/trainers',
  // TRN-FILE-01. A trainer's file opens only with their account id after this prefix (trainerIdFromHash).
  trainerFile: '#/hr/trainers/',
  trainerWorkspace: '#/hr/trainer',
  // SRV-01: the services catalogue. SRV-02: the day's bookings. Both open from their dashboard cards only (owner,
  // Dec 18: not in the sidebar).
  services: '#/services',
  serviceBookings: '#/services/bookings',
};

const MEMBER_ID_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function memberIdFromHash(hash: string): string | null {
  const prefix = '#/members/';
  if (!hash.startsWith(prefix)) return null;
  const encodedId = hash.slice(prefix.length).split('?')[0];
  if (!encodedId || encodedId.includes('/')) return null;
  try {
    const memberId = decodeURIComponent(encodedId);
    return MEMBER_ID_UUID_PATTERN.test(memberId) ? memberId : null;
  } catch {
    return null;
  }
}

// HR-SCREENS-06: #/hr/employees/<employee profile id> opens that employee's file.
function employeeIdFromHash(hash: string): string | null {
  return idAfter('#/hr/employees/', hash);
}

// TRN-FILE-01: #/hr/trainers/<user id> opens that trainer's file.
function trainerIdFromHash(hash: string): string | null {
  return idAfter('#/hr/trainers/', hash);
}

function idAfter(prefix: string, hash: string): string | null {
  if (!hash.startsWith(prefix)) return null;
  const encodedId = hash.slice(prefix.length);
  if (!encodedId || encodedId.includes('/')) return null;
  try {
    const id = decodeURIComponent(encodedId);
    return MEMBER_ID_UUID_PATTERN.test(id) ? id : null;
  } catch {
    return null;
  }
}

function memberActionFromHash(hash: string): 'edit' | 'sell' | null {
  const action = new URLSearchParams(hash.split('?')[1] ?? '').get('action');
  return action === 'edit' || action === 'sell' ? action : null;
}

function dashboardSectionFromHash(hash: string): DashboardSection {
  if (memberIdFromHash(hash)) return 'members';
  if (employeeIdFromHash(hash)) return 'employeeFile';
  if (trainerIdFromHash(hash)) return 'trainerFile';
  if (hash === ALLOWANCES_HASH) return 'payExtras';
  const match = (Object.entries(DASHBOARD_SECTION_HASHES) as [DashboardSection, string][])
    .find(([, route]) => route === (hash || '#/'));
  return match?.[0] === 'reception' ? 'home' : match?.[0] ?? 'home';
}

function canAccessDashboardSection(
  section: DashboardSection,
  access: Record<DashboardSection, boolean>,
): boolean {
  return access[section];
}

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
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4" data-accent-mode={DEFAULT_ACCENT_MODE} dir="rtl">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-5 text-slate-700 shadow-sm">
        <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
        <span>{label}</span>
      </div>
    </main>
  );
}

function Brand({ compactDesktop = false, inverse = false, club = null }: { compactDesktop?: boolean; inverse?: boolean; club?: ClubIdentity | null }) {
  // inverse: the same ARIMAS GYM mark and name, drawn for the dark sidebar.
  // club: with the club identity style on, the club's logo and name take the place of ARIMAS GYM.
  return (
    <div className={`flex min-w-0 items-center ${compactDesktop ? 'gap-3 lg:gap-1' : 'gap-3'}`}>
      <div className={`grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-2xl text-white ${club?.logo ? 'bg-white ring-1 ring-slate-200' : club ? 'club-brand-mark' : inverse ? 'bg-white/10 ring-1 ring-white/15' : 'bg-slate-900'} ${compactDesktop ? 'lg:h-8 lg:w-8' : ''}`}>
        {club?.logo
          ? <img alt="" className="h-full w-full object-contain" src={club.logo} />
          : <Activity className={`h-6 w-6 ${compactDesktop ? 'lg:h-5 lg:w-5' : ''}`} aria-hidden="true" />}
      </div>
      <div className={`min-w-0 overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ${compactDesktop ? 'lg:max-w-0 lg:opacity-0' : 'lg:max-w-32 lg:opacity-100'}`}>
        <p className={`truncate text-sm font-extrabold ${club?.name ? '' : 'tracking-[0.12em]'} ${inverse ? 'text-white' : 'text-slate-950'}`}>{club?.name || 'ARIMAS GYM'}</p>
        <p className={`mt-0.5 text-xs ${inverse ? 'text-slate-400' : 'text-slate-500'}`}>نظام إدارة النادي</p>
      </div>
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
    <main className="grid min-h-screen bg-slate-50 lg:grid-cols-[1fr_1fr]" data-accent-mode={DEFAULT_ACCENT_MODE} dir="rtl">
      <section className="apple-hero hidden flex-col justify-between bg-slate-950 p-12 text-white lg:flex">
        <Brand />
        <div className="max-w-xl">
          <p className="mb-4 text-sm font-semibold text-slate-300">ARIMAS GYM · ADMINISTRATION</p>
          <h1 className="text-4xl font-black leading-tight">إدارة أكثر وضوحًا. تشغيل أكثر انضباطًا.</h1>
          <p className="mt-5 max-w-lg leading-8 text-slate-300">
            واجهة الإدارة الموحدة لإدارة النادي، مع تطبيق صلاحيات المستخدمين ونطاق الفروع من الخادم.
          </p>
        </div>
        <p className="text-xs text-slate-400">لوحة الإدارة الرسمية لنظام ARIMAS GYM</p>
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
                autoCapitalize="none" autoComplete="username" autoCorrect="off" enterKeyHint="next" spellCheck={false}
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
                autoComplete="current-password" enterKeyHint="go"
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
              {status === 'checking' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ForwardArrow />}
              دخول إلى النظام
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}

function BranchSelectionScreen() {
  const { branches, message, selectBranch, logout } = useAuth();
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4 py-10" data-accent-mode={DEFAULT_ACCENT_MODE} dir="rtl">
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
              متابعة إلى النظام <ForwardArrow />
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
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4 py-10" data-accent-mode={DEFAULT_ACCENT_MODE} dir="rtl">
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
            <input autoComplete="current-password" className="form-control" enterKeyHint="next" onChange={(event) => setCurrentPassword(event.target.value)} required type="password" value={currentPassword} />
          </label>
          <label className="block space-y-2">
            <span className="text-sm font-semibold text-slate-700">كلمة المرور الجديدة</span>
            <input autoComplete="new-password" className="form-control" enterKeyHint="next" minLength={12} onChange={(event) => setNewPassword(event.target.value)} required type="password" value={newPassword} />
          </label>
          <label className="block space-y-2">
            <span className="text-sm font-semibold text-slate-700">تأكيد كلمة المرور الجديدة</span>
            <input autoComplete="new-password" className="form-control" enterKeyHint="done" minLength={12} onChange={(event) => setConfirmation(event.target.value)} required type="password" value={confirmation} />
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
  // The club identity and colour style come from the server, so every device shows the same. Until a
  // club-wide colour style is chosen, each person keeps the style they picked before (kept on their device).
  const [branding, setBranding] = useState<ClubBranding>(() => readBrandingCache(localStorage));
  // The cached copy only paints early; nothing is saved until the server copy has loaded.
  const [brandingStatus, setBrandingStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [personalAccentMode] = useState<AccentMode>(() => readAccentMode(auth.user?.id, localStorage));
  // UI-ICONS-01: this person's switch for the coloured section icons of the liquid glass style.
  const colorIcons = useColorIcons(auth.user?.id);
  const secondaryIcons = useSecondaryIconStyle(auth.user?.id);
  const statusSymbols = useStatusSymbols(auth.user?.id);
  const clubIdentity = branding.identity;
  const accentMode: AccentMode = branding.accentMode ?? personalAccentMode;
  const effectiveAccentMode: AccentMode = accentMode === 'club' && !clubIdentity ? DEFAULT_ACCENT_MODE : accentMode;
  const clubStyleVariables = effectiveAccentMode === 'club' && clubIdentity
    ? paletteCssVariables(generateClubPalette(clubIdentity.primary, clubIdentity.secondary)) as CSSProperties
    : undefined;
  const [chosenSidebarTheme, setSidebarTheme] = useState<SidebarTheme | null>(() => readSidebarTheme(auth.user?.id, localStorage));
  const sidebarTheme = effectiveSidebarTheme(chosenSidebarTheme, effectiveAccentMode);
  const [sidebarSide, setSidebarSide] = useState<SidebarSide>(() => readSidebarSide(auth.user?.id, localStorage));
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const sidebarPinKey = `arimas.sidebar-pinned.v1.${auth.user?.id ?? 'unknown'}`;
  const [sidebarPinned, setSidebarPinned] = useState(() => localStorage.getItem(sidebarPinKey) === 'true');
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [sidebarKeyboardFocused, setSidebarKeyboardFocused] = useState(false);
  // On a touch screen the narrow sidebar has no hover: the first tap only opens it, the next tap chooses a page.
  const [sidebarTouchOpen, setSidebarTouchOpen] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const swallowNextSidebarClick = useRef(false);
  const sidebarExpanded = sidebarPinned || sidebarHovered || sidebarKeyboardFocused || sidebarTouchOpen;
  const sidebarCollapsed = !sidebarExpanded;
  const [activeSection, setActiveSection] = useState<DashboardSection>(() => dashboardSectionFromHash(window.location.hash));

  useEffect(() => {
    if (!auth.user?.id) return;
    trackUiEvent('screen_viewed', { screen: activeSection });
  }, [activeSection, auth.user?.id]);
  // Counts navigation clicks, so a page can return to its list when its own menu item is clicked again.
  const [navigationRequest, setNavigationRequest] = useState(0);
  const [currentHash, setCurrentHash] = useState(() => window.location.hash || DASHBOARD_SECTION_HASHES.home);
  const previousBranchId = useRef(auth.branchId);
  const [expandedNavigationGroups, setExpandedNavigationGroups] = useState<Record<DashboardGroupId, boolean>>({ club: true, packages: true, operations: true, store: true, marketing: true, finance: true, insights: true, users: true, hr: true, system: true });
  // HR-SHIFTS-03: the template whose "Assign" button opened the planner, so the planner starts with it chosen.
  const [plannerTemplateId, setPlannerTemplateId] = useState<string | null>(null);
  // EXP-01: the dashboard's quick add asked for a new expense, so the page opens with its form.
  const [newExpenseRequested, setNewExpenseRequested] = useState(false);
  const isArabic = locale === 'ar';
  const activeBranch = auth.branches.find((branch) => branch.id === auth.branchId);
  const canOpenReception = auth.hasPermission('checkin.record');
  const canOpenMembers = auth.hasPermission('member.read');
  const canOpenSubscriptions = auth.hasPermission('member.read');
  const canOpenPlans = auth.hasPermission('plan.manage');
  // The wizard sells a subscription too, but a member can be added alone when the policy allows it.
  const canOpenMemberCreate = auth.hasPermission('member.write');
  const canOpenSubscriptionSettings = auth.hasPermission('subscription.settings.manage');
  const canOpenFollowUps = auth.hasPermission('member.followup.manage');
  const canOpenExpiring = auth.hasPermission('subscription.expiring.manage');
  const canOpenLeads = auth.hasPermission('lead.manage');
  const canOpenCash = auth.hasPermission('cash.session') || auth.hasPermission('payment.collect');
  // EXP-01: expenses; recording, approving and reversing inside check their own permissions.
  const canOpenExpenses = auth.hasPermission('expense.read');
  // ACC-02: the accounts; journals, other income and closing a month inside check their own permissions.
  const canOpenAccounting = auth.hasPermission('accounting.read');
  // FIN-PAGES-01.
  const canOpenBank = auth.hasPermission('bank.read');
  const canOpenAssets = auth.hasPermission('asset.read');
  const canOpenBudgets = auth.hasPermission('budget.read');
  // SMALL-01: the review shows each list to whoever may act on it; any staff member reads the library.
  const canOpenOffers = auth.hasPermission('coupon.manage');
  const canOpenDuplicates = auth.hasPermission('member.merge') || (auth.hasPermission('member.read') && auth.hasPermission('subscription.cancel'));
  const canOpenGuides = true;
  const canOpenInvoices = auth.hasPermission('invoice.read');
  const canOpenAudit = auth.hasPermission('audit.read');
  // APPROVALS-01: the approvals center opens for anyone who decides or sends a request of a kind it lists.
  const canOpenApprovals = APPROVAL_PERMISSIONS.some((permission) => auth.hasPermission(permission));
  const canOpenReports = auth.hasPermission('report.view');
  const canOpenAttendanceAnalytics = auth.hasPermission('attendance.analytics.read');
  const canOpenImport = auth.hasPermission('import.run');
  // Settings open with settings.view (owner decision 2026-12-16); the parts inside check their own permissions.
  const canOpenAdministration = auth.hasPermission('settings.view');
  // HR-RBAC-01: the list needs staff.read; a new account needs staff.create together with staff.manage.
  const canOpenUsers = auth.hasPermission('staff.read');
  const canOpenStaffCreate = auth.hasPermission('staff.create') && auth.hasPermission('staff.manage');
  const canManageBranding = auth.hasPermission('branding.manage');
  // HR-SHIFTS-03: shifts and staff attendance. Every staff member except a kiosk account has their own attendance code.
  const canOpenShifts = auth.hasPermission('hr.shifts.read');
  const canOpenStaffAttendance = auth.hasPermission('hr.attendance.read');
  const canOpenMyAttendance = (auth.user?.roles ?? []).some((role) => role !== 'KIOSK');
  const canOpenStaffLeaves = auth.hasPermission('hr.leaves.read');
  // HR-PAYROLL-05: monthly payroll; every step inside checks its own permission.
  const canOpenPayroll = auth.hasPermission('hr.payroll.read');
  // HR-PEOPLE-09: hiring, staff documents, warnings, training and announcements; each part checks its own permission.
  const canOpenPeople = ['hr.hiring.read', 'hr.documents.read', 'hr.warnings.read', 'hr.training.read', 'hr.announcements.manage'].some((p) => auth.hasPermission(p));
  // FIT-PLANS-01: members' workout and meal plans, templates and the library; each part checks its own permission.
  const canOpenFitness = ['fitness.library.manage', 'fitness.plan.read', 'fitness.plan.manage', 'fitness.plan.own'].some((p) => auth.hasPermission(p));
  // CARE-01: whoever records cases opens the page too, for the ones they recorded or were given.
  const canOpenFeedback = ['feedback.create', 'feedback.read', 'feedback.manage'].some((p) => auth.hasPermission(p));
  // TASKS-01: everybody who writes tasks or is given them; the page shows each person what is theirs.
  // TARGETS-01: one's own target, everybody's, or writing them.
  const canOpenTargets = ['target.own', 'target.read', 'target.manage'].some((p) => auth.hasPermission(p));
  // SALES-TEAM-01: one's own card as a seller, everybody's month, or giving a seller's customers to others.
  const canOpenSalesTeam = SALES_TEAM_READERS.some((p) => auth.hasPermission(p));
  // COMM-01: one's own commissions, everybody's, or the rates.
  const canOpenCommissions = ['commission.own', 'commission.read', 'commission.manage'].some((p) => auth.hasPermission(p));
  // ADV-01: one's own advances, or the branch's.
  const canOpenAdvances = ['advance.own', 'advance.read'].some((p) => auth.hasPermission(p));
  // PAY-EXTRAS-01: one's own overtime and allowances, or deciding the branch's.
  const canOpenPayExtras = PAY_EXTRA_READERS.some((p) => auth.hasPermission(p));
  // TRN-TARGETS-01: one's own target as a trainer, every trainer's, or writing them.
  const canOpenTrainerTargets = TRAINER_TARGET_READERS.some((p) => auth.hasPermission(p));
  // FOLLOW-UP-01: whoever works on leads or on members' follow-ups, reads the two reports, or writes the texts or the steps.
  const canOpenCalls = CALLS_READERS.some((p) => auth.hasPermission(p));
  const canOpenTasks = ['task.create', 'task.read', 'task.manage'].some((p) => auth.hasPermission(p));
  // SHIFT-SWAP-01: whoever asks for a swap or a permit, and whoever decides one.
  const canOpenShiftRequests = ['hr.requests.create', 'hr.swaps.approve', 'hr.permits.approve'].some((p) => auth.hasPermission(p));
  // REVIEWS-01: one's own monthly reviews, the team's, or writing them.
  const canOpenReviews = ['hr.reviews.own', 'hr.reviews.read', 'hr.reviews.write'].some((p) => auth.hasPermission(p));
  // POINTS-01: one's own points and badges, or the team's.
  const canOpenStaffPoints = STAFF_POINTS_READERS.some((p) => auth.hasPermission(p));
  // HR-SCREENS-06: the employee file, staff reports and the trainer workspace; the server also checks the switches.
  const canOpenEmployeeFile = auth.hasPermission('hr.employee.read');
  const canOpenStaffReports = auth.hasPermission('report.view') && ['hr.employee.read', 'hr.attendance.read', 'hr.leaves.read', 'hr.payroll.read'].some((p) => auth.hasPermission(p));
  // TRN-TEAM-01: whoever may change a subscription's trainer and see its members.
  const canOpenTrainers = auth.hasPermission('subscription.edit') && auth.hasPermission('member.read');
  const canOpenTrainerWorkspace = (auth.user?.roles ?? []).includes('TRAINER');
  // TRN-FILE-01: a manager opens any trainer's file, a trainer their own; the server checks whose it is.
  const canOpenTrainerFile = canOpenTrainers || canOpenTrainerWorkspace;
  // SRV-01: the services switch and form layout, read once per sign-in. Until they arrive the section is not refused,
  // so a reload of #/services stays put; once read, a switched-off section is hidden and refused.
  const [serviceSettings, setServiceSettings] = useState<ServiceSettings | null>(null);
  useEffect(() => {
    if (!auth.user?.id) return;
    let cancelled = false;
    fetchServiceSettings().then((loaded) => { if (!cancelled) setServiceSettings(loaded); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [auth.user?.id]);
  const canOpenServices = auth.hasPermission('service.read') && serviceSettings?.enabled !== false;
  const canOpenServiceBookings = (auth.hasPermission('service.booking.read') || auth.hasPermission('service.booking.own')) && serviceSettings?.enabled !== false;
  const signedInUserId = auth.user?.id;
  // LIVE-SYNC-01: this person's auto-refresh choices, the connection watch, and (when chosen) the code of
  // every screen loaded in the background so screens still open if the connection drops.
  useEffect(() => activateLiveSyncFor(signedInUserId), [signedInUserId]);
  const liveSync = useLiveSync();
  useEffect(() => startConnectionWatch(), []);
  // UI-MOTION-02: sliding choice highlights and the settle after a reconnect, for the whole app.
  useEffect(() => startLayoutMotion(), []);
  useEffect(() => (signedInUserId && liveSync.prepareScreens ? prepareScreens() : undefined), [signedInUserId, liveSync.prepareScreens]);
  // Owner's decision: the app's code only is kept on the device (no personal data), behind the same switch.
  useEffect(() => { if (signedInUserId) syncOfflineShell(liveSync.prepareScreens); }, [signedInUserId, liveSync.prepareScreens]);
  const [brandingLoadRequest, setBrandingLoadRequest] = useState(0);
  useEffect(() => {
    if (!signedInUserId) return;
    let cancelled = false;
    fetchBranding()
      .then((loaded) => {
        if (cancelled) return;
        setBranding(loaded);
        writeBrandingCache(loaded, localStorage);
        setBrandingStatus('ready');
      })
      .catch(() => { if (!cancelled) setBrandingStatus('failed'); });
    return () => { cancelled = true; };
  }, [signedInUserId, brandingLoadRequest]);

  function reloadBranding() {
    setBrandingStatus('loading');
    setBrandingLoadRequest((count) => count + 1);
  }
  const canOpenPolicies = auth.hasPermission('membership.policy.manage');
  const canOpenRoles = auth.hasPermission('role.manage');
  const canOpenStore = auth.hasPermission('product.read');
  const canOpenPos = auth.hasPermission('pos.sell') && auth.hasPermission('product.read');
  const canOpenOrders = auth.hasPermission('order.read');
  // INV-01: each part of the inventory page has its own permission; one of them is enough to open it.
  const canOpenInventory = auth.hasPermission('stock.read') || auth.hasPermission('purchase.read') || auth.hasPermission('stock.transfer');
  const canOpenWhatsappInbox = auth.hasPermission(INBOX_READER);
  const canOpenWhatsappTemplates = auth.hasPermission('whatsapp.template.manage');
  const canOpenWhatsappSettings = auth.hasPermission('whatsapp.settings.manage');
  const canOpenWhatsappAccounts = auth.hasPermission('whatsapp.account.manage');
  const canOpenWhatsappMessages = auth.hasPermission('whatsapp.message.manage');
  const showingMembers = activeSection === 'members' && canOpenMembers;
  const showingSubscriptions = activeSection === 'subscriptions' && canOpenSubscriptions;
  const showingPlans = (activeSection === 'plans' || activeSection === 'packageCreate') && canOpenPlans;
  const showingLeads = activeSection === 'leads' && canOpenLeads;
  const showingCash = activeSection === 'cash' && canOpenCash;
  const showingExpenses = activeSection === 'expenses' && canOpenExpenses;
  const showingAccounting = activeSection === 'accounting' && canOpenAccounting;
  const showingBank = activeSection === 'bank' && canOpenBank;
  const showingAssets = activeSection === 'assets' && canOpenAssets;
  const showingBudgets = activeSection === 'budgets' && canOpenBudgets;
  const showingOffers = activeSection === 'offers' && canOpenOffers;
  const showingDuplicates = activeSection === 'duplicates' && canOpenDuplicates;
  const showingGuides = activeSection === 'guides' && canOpenGuides;
  const showingInvoices = activeSection === 'invoices' && canOpenInvoices;
  const showingAudit = activeSection === 'audit' && canOpenAudit;
  const showingApprovals = activeSection === 'approvals' && canOpenApprovals;
  const showingReports = activeSection === 'reports' && canOpenReports;
  const showingReportLists = activeSection === 'reportLists' && canOpenReports;
  const showingTargets = activeSection === 'targets' && canOpenTargets;
  const showingSalesTeam = activeSection === 'salesTeam' && canOpenSalesTeam;
  const showingCommissions = activeSection === 'commissions' && canOpenCommissions;
  const showingAdvances = activeSection === 'advances' && canOpenAdvances;
  const showingPayExtras = activeSection === 'payExtras' && canOpenPayExtras;
  const showingTrainerTargets = activeSection === 'trainerTargets' && canOpenTrainerTargets;
  const showingCalls = activeSection === 'calls' && canOpenCalls;
  const showingAttendanceAnalytics = activeSection === 'attendanceAnalytics' && canOpenAttendanceAnalytics;
  const showingImport = activeSection === 'import' && canOpenImport;
  const showingAdministration = activeSection === 'administration' && canOpenAdministration;
  const showingStaffUsers = activeSection === 'staffUsers' && canOpenUsers;
  const showingStaffCreate = activeSection === 'staffCreate' && canOpenStaffCreate;
  const showingPolicies = activeSection === 'policies' && canOpenPolicies;
  const showingRoles = activeSection === 'roles' && canOpenRoles;
  const showingProducts = activeSection === 'products' && canOpenStore;
  const showingCategories = activeSection === 'categories' && canOpenStore;
  const showingPos = activeSection === 'pos' && canOpenPos;
  const showingOrders = activeSection === 'orders' && canOpenOrders;
  const showingInventory = activeSection === 'inventory' && canOpenInventory;
  const showingWhatsappInbox = activeSection === 'whatsappInbox' && canOpenWhatsappInbox;
  const showingWhatsappTemplates = activeSection === 'whatsappTemplates' && canOpenWhatsappTemplates;
  const showingWhatsappSettings = activeSection === 'whatsappSettings' && canOpenWhatsappSettings;
  const showingWhatsappAccounts = activeSection === 'whatsappAccounts' && canOpenWhatsappAccounts;
  const showingWhatsappMessages = activeSection === 'whatsappMessages' && canOpenWhatsappMessages;
  const showingWhatsappAutomations = activeSection === 'whatsappAutomations' && canOpenWhatsappSettings;
  const showingShiftTemplates = activeSection === 'shiftTemplates' && canOpenShifts;
  const showingShiftPlanner = activeSection === 'shiftPlanner' && canOpenShifts;
  const showingShiftRotation = activeSection === 'shiftRotation' && canOpenShifts;
  const showingStaffAttendance = activeSection === 'staffAttendance' && canOpenStaffAttendance;
  const showingMyAttendance = activeSection === 'myAttendance' && canOpenMyAttendance;
  const showingStaffLeaves = activeSection === 'staffLeaves' && canOpenStaffLeaves;
  const showingPayroll = activeSection === 'payroll' && canOpenPayroll;
  const showingPeople = activeSection === 'people' && canOpenPeople;
  const showingFitness = activeSection === 'fitness' && canOpenFitness;
  const showingFeedback = activeSection === 'feedback' && canOpenFeedback;
  const showingTasks = activeSection === 'tasks' && canOpenTasks;
  const showingShiftRequests = activeSection === 'shiftRequests' && canOpenShiftRequests;
  const showingReviews = activeSection === 'reviews' && canOpenReviews;
  const showingStaffPoints = activeSection === 'staffPoints' && canOpenStaffPoints;
  const showingEmployeeFile = activeSection === 'employeeFile' && canOpenEmployeeFile;
  const showingStaffReports = activeSection === 'staffReports' && canOpenStaffReports;
  const showingTrainers = activeSection === 'trainers' && canOpenTrainers;
  const showingTrainerFile = activeSection === 'trainerFile' && canOpenTrainerFile;
  const showingTrainerWorkspace = activeSection === 'trainerWorkspace' && canOpenTrainerWorkspace;
  const showingServices = activeSection === 'services' && canOpenServices;
  const showingServiceBookings = activeSection === 'serviceBookings' && canOpenServiceBookings;
  const showingMemberCreate = activeSection === 'memberCreate' && canOpenMemberCreate;
  const showingFollowUps = activeSection === 'followUps' && canOpenFollowUps;
  const showingExpiring = activeSection === 'expiring' && canOpenExpiring;
  const showingSubscriptionSettings = activeSection === 'subscriptionSettings' && canOpenSubscriptionSettings;
  const navigationGroups: DashboardNavigationGroup[] = [
    {
      id: 'club',
      label: isArabic ? 'إدارة النادي' : 'Club management',
      items: [
        { id: 'members', label: isArabic ? 'الأعضاء' : 'Members', icon: 'members', allowed: canOpenMembers },
        { id: 'memberCreate', label: isArabic ? 'إضافة عضو' : 'Add member', icon: 'memberCreate', allowed: canOpenMemberCreate },
        { id: 'followUps', label: isArabic ? 'متابعات الأعضاء' : 'Member follow-ups', icon: 'followUps', allowed: canOpenFollowUps },
        { id: 'expiring', label: isArabic ? 'اشتراكات تنتهي قريباً' : 'Expiring subscriptions', icon: 'expiring', allowed: canOpenExpiring },
        { id: 'subscriptions', label: isArabic ? 'سجل الاشتراكات' : 'Subscription register', icon: 'subscriptions', allowed: canOpenSubscriptions },
        { id: 'fitness', label: isArabic ? 'التمارين والتغذية' : 'Workouts and nutrition', icon: 'fitness', allowed: canOpenFitness },
        { id: 'feedback', label: isArabic ? 'الشكاوى والمقترحات' : 'Complaints and suggestions', icon: 'suggestions', allowed: canOpenFeedback },
        { id: 'leads', label: isArabic ? 'العملاء المحتملون' : 'Leads', icon: 'leads', allowed: canOpenLeads },
        { id: 'calls', label: isArabic ? 'المكالمات والمتابعة' : 'Calls and follow-up', icon: 'calls', allowed: canOpenCalls },
        { id: 'import', label: isArabic ? 'استيراد الأعضاء' : 'Import members', icon: 'import', allowed: canOpenImport },
        { id: 'duplicates', label: isArabic ? 'مراجعة المكرر' : 'Review of duplicates', icon: 'duplicates', allowed: canOpenDuplicates },
      ],
    },
    {
      id: 'packages',
      label: isArabic ? 'الباقات' : 'Packages',
      items: [
        { id: 'plans', label: isArabic ? 'قائمة الباقات' : 'Package list', icon: 'plans', allowed: canOpenPlans },
        { id: 'packageCreate', label: isArabic ? 'إضافة باقة' : 'Add package', icon: 'packageCreate', allowed: canOpenPlans },
        { id: 'offers', label: isArabic ? 'العروض والكوبونات' : 'Offers and coupons', icon: 'offers', allowed: canOpenOffers },
        { id: 'subscriptionSettings', label: isArabic ? 'إعدادات الاشتراكات' : 'Subscription settings', icon: 'subscriptionSettings', allowed: canOpenSubscriptionSettings },
      ],
    },
    {
      id: 'store',
      label: isArabic ? 'المتجر' : 'Store',
      items: [
        { id: 'products', label: isArabic ? 'المنتجات' : 'Products', icon: 'products', allowed: canOpenStore },
        { id: 'categories', label: isArabic ? 'الفئات' : 'Categories', icon: 'categories', allowed: canOpenStore },
        { id: 'pos', label: isArabic ? 'نقطة البيع' : 'Point of sale', icon: 'pos', allowed: canOpenPos },
        { id: 'orders', label: isArabic ? 'الطلبات' : 'Orders', icon: 'orders', allowed: canOpenOrders },
        { id: 'inventory', label: isArabic ? 'المخزون والمشتريات' : 'Inventory and purchases', icon: 'inventory', allowed: canOpenInventory },
      ],
    },
    {
      id: 'marketing',
      label: isArabic ? 'التسويق' : 'Marketing',
      items: [
        { id: 'whatsappInbox', label: isArabic ? 'صندوق رسائل واتساب' : 'WhatsApp inbox', icon: 'whatsappInbox', allowed: canOpenWhatsappInbox },
        { id: 'whatsappTemplates', label: isArabic ? 'قوالب واتساب' : 'WhatsApp templates', icon: 'whatsappTemplates', allowed: canOpenWhatsappTemplates },
        { id: 'whatsappAccounts', label: isArabic ? 'حسابات واتساب' : 'WhatsApp numbers', icon: 'whatsappAccounts', allowed: canOpenWhatsappAccounts },
        { id: 'whatsappMessages', label: isArabic ? 'رسائل واتساب' : 'WhatsApp messages', icon: 'whatsappMessages', allowed: canOpenWhatsappMessages },
        { id: 'whatsappSettings', label: isArabic ? 'إعدادات واتساب' : 'WhatsApp settings', icon: 'whatsappSettings', allowed: canOpenWhatsappSettings },
      ],
    },
    {
      id: 'finance',
      label: isArabic ? 'الإدارة المالية' : 'Finance',
      items: [
        { id: 'cash', label: isArabic ? 'الصندوق والمدفوعات' : 'Cash & payments', icon: 'cash', allowed: canOpenCash },
        { id: 'expenses', label: isArabic ? 'المصروفات' : 'Expenses', icon: 'expenses', allowed: canOpenExpenses },
        { id: 'accounting', label: isArabic ? 'المحاسبة' : 'Accounting', icon: 'accounting', allowed: canOpenAccounting },
        { id: 'bank', label: isArabic ? 'مطابقة البنك' : 'Bank matching', icon: 'bank', allowed: canOpenBank },
        { id: 'assets', label: isArabic ? 'الأصول والإهلاك' : 'Assets and depreciation', icon: 'assets', allowed: canOpenAssets },
        { id: 'budgets', label: isArabic ? 'الميزانيات' : 'Budgets', icon: 'budgets', allowed: canOpenBudgets },
        { id: 'invoices', label: isArabic ? 'الفواتير' : 'Invoices', icon: 'invoices', allowed: canOpenInvoices },
      ],
    },
    {
      id: 'insights',
      label: isArabic ? 'التقارير والتحليلات' : 'Reports & analytics',
      items: [
        { id: 'reports', label: isArabic ? 'التقارير' : 'Reports', icon: 'reports', allowed: canOpenReports },
        { id: 'reportLists', label: isArabic ? 'قوائم التقارير' : 'Report lists', icon: 'reports', allowed: canOpenReports },
        { id: 'targets', label: isArabic ? 'أهداف المبيعات' : 'Sales targets', icon: 'targets', allowed: canOpenTargets },
        { id: 'salesTeam', label: isArabic ? 'فريق المبيعات' : 'Sales team', icon: 'salesTeam', allowed: canOpenSalesTeam },
        { id: 'attendanceAnalytics', label: isArabic ? 'تحليلات الحضور' : 'Attendance analytics', icon: 'reports', allowed: canOpenAttendanceAnalytics },
      ],
    },
    {
      id: 'users',
      label: isArabic ? 'المستخدمون' : 'Users',
      items: [
        { id: 'staffUsers', label: isArabic ? 'قائمة المستخدمين' : 'User list', icon: 'staffUsers', allowed: canOpenUsers },
        { id: 'staffCreate', label: isArabic ? 'مستخدم جديد' : 'New user', icon: 'staffCreate', allowed: canOpenStaffCreate },
      ],
    },
    {
      id: 'hr',
      label: isArabic ? 'الورديات والحضور' : 'Shifts & attendance',
      items: [
        { id: 'tasks', label: isArabic ? 'مهام الفريق' : 'Team tasks', icon: 'tasks', allowed: canOpenTasks },
        { id: 'staffAttendance', label: isArabic ? 'سجلات الحضور' : 'Attendance records', icon: 'staffAttendance', allowed: canOpenStaffAttendance },
        { id: 'shiftPlanner', label: isArabic ? 'مخطط الأسبوع' : 'Weekly planner', icon: 'shiftPlanner', allowed: canOpenShifts },
        { id: 'shiftTemplates', label: isArabic ? 'قوالب الورديات' : 'Shift templates', icon: 'shiftTemplates', allowed: canOpenShifts },
        { id: 'shiftRotation', label: isArabic ? 'تناوب الورديات' : 'Shift rotation', icon: 'shiftRotation', allowed: canOpenShifts },
        { id: 'staffLeaves', label: isArabic ? 'الإجازات' : 'Leave', icon: 'staffLeaves', allowed: canOpenStaffLeaves },
        { id: 'shiftRequests', label: isArabic ? 'طلبات الورديات' : 'Shift requests', icon: 'shiftRequests', allowed: canOpenShiftRequests },
        { id: 'reviews', label: isArabic ? 'تقييمات الفريق' : 'Team reviews', icon: 'reviews', allowed: canOpenReviews },
        { id: 'staffPoints', label: isArabic ? 'النقاط والشارات' : 'Points and badges', icon: 'staffPoints', allowed: canOpenStaffPoints },
        { id: 'payroll', label: isArabic ? 'الرواتب' : 'Payroll', icon: 'payroll', allowed: canOpenPayroll },
        { id: 'commissions', label: isArabic ? 'العمولات' : 'Commissions', icon: 'commissions', allowed: canOpenCommissions },
        { id: 'advances', label: isArabic ? 'السلف' : 'Salary advances', icon: 'advances', allowed: canOpenAdvances },
        { id: 'payExtras', label: isArabic ? 'البدلات والإضافي' : 'Allowances and overtime', icon: 'payExtras', allowed: canOpenPayExtras },
        { id: 'people', label: isArabic ? 'شؤون الموظفين' : 'Staff affairs', icon: 'people', allowed: canOpenPeople },
        { id: 'staffReports', label: isArabic ? 'تقارير الموظفين' : 'Staff reports', icon: 'staffReports', allowed: canOpenStaffReports },
        { id: 'trainers', label: isArabic ? 'المدربون' : 'Trainers', icon: 'trainerWorkspace', allowed: canOpenTrainers },
        { id: 'trainerTargets', label: isArabic ? 'أهداف المدربين' : "Trainers' targets", icon: 'trainerTargets', allowed: canOpenTrainerTargets },
        { id: 'trainerWorkspace', label: isArabic ? 'مساحة المدرب' : 'Trainer workspace', icon: 'trainerWorkspace', allowed: canOpenTrainerWorkspace },
        { id: 'myAttendance', label: isArabic ? 'حضوري' : 'My attendance', icon: 'myAttendance', allowed: canOpenMyAttendance },
        { id: 'guides', label: isArabic ? 'مكتبة الشروحات' : 'How-to library', icon: 'guides', allowed: canOpenGuides },
      ],
    },
    {
      id: 'system',
      label: isArabic ? 'إدارة النظام والرقابة' : 'System & governance',
      items: [
        { id: 'approvals', label: isArabic ? 'مركز الموافقات' : 'Approvals center', icon: 'approvals', allowed: canOpenApprovals },
        { id: 'audit', label: isArabic ? 'سجل التدقيق' : 'Audit log', icon: 'audit', allowed: canOpenAudit },
        { id: 'administration', label: isArabic ? 'الإدارة والإعدادات' : 'Administration', icon: 'administration', allowed: canOpenAdministration },
        { id: 'roles', label: isArabic ? 'الأدوار والصلاحيات' : 'Roles & permissions', icon: 'roles', allowed: canOpenRoles },
        { id: 'policies', label: isArabic ? 'سياسات العضوية' : 'Membership policies', icon: 'policies', allowed: canOpenPolicies },
      ],
    },
  ];
  const visibleNavigationGroups = navigationGroups
    .map((group) => ({ ...group, items: group.items.filter((item) => item.allowed) }))
    .filter((group) => group.items.length > 0);

  // APPLE-08: the phone's bar of main pages and the red counts, from the same list and permissions as the menu.
  const phonePages: PhonePage[] = [
    { id: 'home', label: isArabic ? 'نظرة عامة' : 'Overview', icon: 'home' },
    ...visibleNavigationGroups.flatMap((group) => group.items),
  ];
  const isPhone = useIsPhone();
  const phoneTabsShown = usePhoneTabsShown(auth.user?.id) && isPhone;
  const phoneTabs = choosePhoneTabs(usePhoneTabPages(auth.user?.id), phonePages);
  const alertCountsShown = useAlertCountsShown(auth.user?.id);
  const notifications = useNotificationSnapshot();
  const alertCounts = alertCountsShown ? countSectionAlerts(notifications?.items ?? []) : {};

  // APPLE-03: the window's title says which page is open, then whose app it is, so two open tabs can be told apart.
  const openPageLabel = navigationGroups.flatMap((group) => group.items).find((item) => item.id === activeSection)?.label;
  const clubName = clubIdentity?.name;
  useEffect(() => {
    document.title = windowTitle(activeSection, openPageLabel, clubName, isArabic);
    return () => { document.title = APP_NAME; };
  }, [activeSection, openPageLabel, clubName, isArabic]);

  // The browser's own bar follows the dark look, which exists in the liquid glass style only.
  useEffect(() => {
    paintBrowserBar(effectiveAccentMode === 'liquid');
    return () => paintBrowserBar();
  }, [effectiveAccentMode]);

  // With no close button in the drawer, the phone menu closes by tapping outside it,
  // by choosing a page, or with the Escape key.
  useEffect(() => {
    if (!mobileNavigationOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setMobileNavigationOpen(false);
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileNavigationOpen]);

  // A sidebar opened by touch closes again on a touch outside it, or with the Escape key.
  useEffect(() => {
    if (!sidebarTouchOpen) return;
    function closeOnOutsidePointer(event: PointerEvent) {
      if (!sidebarRef.current?.contains(event.target as Node | null)) setSidebarTouchOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setSidebarTouchOpen(false);
    }
    window.addEventListener('pointerdown', closeOnOutsidePointer);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutsidePointer);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [sidebarTouchOpen]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = isArabic ? 'rtl' : 'ltr';
    localStorage.setItem('arimas.locale', locale);
  }, [isArabic, locale]);

  useEffect(() => {
    if (previousBranchId.current === auth.branchId) return;
    previousBranchId.current = auth.branchId;

    // A member deep link is scoped to the branch in which it was opened.
    // Never keep the previous branch's member profile selected after switching.
    if (!memberIdFromHash(window.location.hash)) return;
    const membersHash = DASHBOARD_SECTION_HASHES.members;
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${window.location.search}${membersHash}`,
    );
    setCurrentHash(membersHash);
  }, [auth.branchId]);

  useEffect(() => {
    function syncSectionFromLocation() {
      const requestedHash = window.location.hash || DASHBOARD_SECTION_HASHES.home;
      setCurrentHash(requestedHash);
      const requestedSection = dashboardSectionFromHash(requestedHash);
      const sectionAccess: Record<DashboardSection, boolean> = {
        home: true,
        reception: canOpenReception,
        members: canOpenMembers,
        memberCreate: canOpenMemberCreate,
        followUps: canOpenFollowUps,
        expiring: canOpenExpiring,
        subscriptionSettings: canOpenSubscriptionSettings,
        subscriptions: canOpenSubscriptions,
        plans: canOpenPlans,
        packageCreate: canOpenPlans,
        leads: canOpenLeads,
        cash: canOpenCash,
        expenses: canOpenExpenses,
        accounting: canOpenAccounting,
        bank: canOpenBank,
        assets: canOpenAssets,
        budgets: canOpenBudgets,
        offers: canOpenOffers,
        duplicates: canOpenDuplicates,
        guides: canOpenGuides,
        invoices: canOpenInvoices,
        audit: canOpenAudit,
        approvals: canOpenApprovals,
        reports: canOpenReports,
        reportLists: canOpenReports,
        targets: canOpenTargets,
        salesTeam: canOpenSalesTeam,
        commissions: canOpenCommissions,
        advances: canOpenAdvances,
        payExtras: canOpenPayExtras,
        trainerTargets: canOpenTrainerTargets,
        calls: canOpenCalls,
        attendanceAnalytics: canOpenAttendanceAnalytics,
        import: canOpenImport,
        administration: canOpenAdministration,
        staffUsers: canOpenUsers,
        staffCreate: canOpenStaffCreate,
        roles: canOpenRoles,
        policies: canOpenPolicies,
        products: canOpenStore,
        categories: canOpenStore,
        pos: canOpenPos,
        orders: canOpenOrders,
        inventory: canOpenInventory,
        whatsappInbox: canOpenWhatsappInbox,
        whatsappTemplates: canOpenWhatsappTemplates,
        whatsappSettings: canOpenWhatsappSettings,
        whatsappAccounts: canOpenWhatsappAccounts,
        whatsappMessages: canOpenWhatsappMessages,
        whatsappAutomations: canOpenWhatsappSettings,
        shiftTemplates: canOpenShifts,
        shiftPlanner: canOpenShifts,
        shiftRotation: canOpenShifts,
        staffAttendance: canOpenStaffAttendance,
        myAttendance: canOpenMyAttendance,
        staffLeaves: canOpenStaffLeaves,
        payroll: canOpenPayroll,
        people: canOpenPeople,
        fitness: canOpenFitness,
        feedback: canOpenFeedback,
        tasks: canOpenTasks,
        shiftRequests: canOpenShiftRequests,
        reviews: canOpenReviews,
        staffPoints: canOpenStaffPoints,
        employeeFile: canOpenEmployeeFile,
        staffReports: canOpenStaffReports,
        trainers: canOpenTrainers,
        trainerFile: canOpenTrainerFile,
        trainerWorkspace: canOpenTrainerWorkspace,
        services: canOpenServices,
        serviceBookings: canOpenServiceBookings,
      };
      const isKnownHash = (Object.values(DASHBOARD_SECTION_HASHES).includes(requestedHash) && requestedHash !== DASHBOARD_SECTION_HASHES.employeeFile && requestedHash !== DASHBOARD_SECTION_HASHES.trainerFile)
        || (requestedSection === 'employeeFile' && employeeIdFromHash(requestedHash) !== null)
        || (requestedSection === 'trainerFile' && trainerIdFromHash(requestedHash) !== null)
        || (requestedSection === 'members' && memberIdFromHash(requestedHash) !== null)
        || requestedHash === ALLOWANCES_HASH;
      const allowed = isKnownHash && canAccessDashboardSection(requestedSection, sectionAccess);
      // A screen this role may not open (an old link, a bookmark): go home and show the permission note.
      if (isKnownHash && !allowed) notifyPermissionDenied();
      if (!allowed) {
        const homeHash = DASHBOARD_SECTION_HASHES.home;
        setCurrentHash(homeHash);
        if (window.location.hash !== homeHash) {
          window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}${homeHash}`);
        }
        setActiveSection('home');
        return;
      }
      setActiveSection(requestedSection);
    }

    window.addEventListener('hashchange', syncSectionFromLocation);
    syncSectionFromLocation();
    return () => window.removeEventListener('hashchange', syncSectionFromLocation);
  }, [canOpenWhatsappInbox, canOpenStaffPoints, canOpenSalesTeam, canOpenCalls, canOpenTrainerTargets, canOpenPayExtras, canOpenAdvances, canOpenCommissions, canOpenOffers, canOpenDuplicates, canOpenGuides, canOpenTargets, canOpenReviews, canOpenReception, canOpenMembers, canOpenSubscriptions, canOpenPlans, canOpenLeads, canOpenCash, canOpenExpenses, canOpenAccounting, canOpenBank, canOpenAssets, canOpenBudgets, canOpenInvoices, canOpenAudit, canOpenReports, canOpenAttendanceAnalytics, canOpenImport, canOpenAdministration, canOpenUsers, canOpenStaffCreate, canOpenRoles, canOpenPolicies, canOpenStore, canOpenPos, canOpenOrders, canOpenInventory, canOpenWhatsappTemplates, canOpenWhatsappSettings, canOpenWhatsappAccounts, canOpenWhatsappMessages, canOpenMemberCreate, canOpenSubscriptionSettings, canOpenFollowUps, canOpenExpiring, canOpenShifts, canOpenStaffAttendance, canOpenMyAttendance, canOpenStaffLeaves, canOpenPayroll, canOpenPeople, canOpenFitness, canOpenFeedback, canOpenTasks, canOpenShiftRequests, canOpenEmployeeFile, canOpenStaffReports, canOpenTrainers, canOpenTrainerFile, canOpenTrainerWorkspace, canOpenServices, canOpenServiceBookings]);

  // HR-STAFF-02: once per sign-in, a staff member who lands on the dashboard is taken to their default home page,
  // when their role may open it. A link to any other screen is left alone.
  const defaultHomeApplied = useRef(false);
  useEffect(() => {
    if (defaultHomeApplied.current || !auth.user) return;
    defaultHomeApplied.current = true;
    const homeAccess: Partial<Record<DashboardSection, boolean>> = {
      reception: canOpenReception,
      members: canOpenMembers,
      memberCreate: canOpenMemberCreate,
      subscriptions: canOpenSubscriptions,
      followUps: canOpenFollowUps,
      expiring: canOpenExpiring,
      leads: canOpenLeads,
      cash: canOpenCash,
      invoices: canOpenInvoices,
      pos: canOpenPos,
      reports: canOpenReports,
      staffUsers: canOpenUsers,
      tasks: canOpenTasks,
      shiftRequests: canOpenShiftRequests,
      targets: canOpenTargets,
      salesTeam: canOpenSalesTeam,
      commissions: canOpenCommissions,
      advances: canOpenAdvances,
      payExtras: canOpenPayExtras,
      trainerTargets: canOpenTrainerTargets,
      calls: canOpenCalls,
      reviews: canOpenReviews,
      staffPoints: canOpenStaffPoints,
      whatsappInbox: canOpenWhatsappInbox,
      accounting: canOpenAccounting,
      bank: canOpenBank,
      assets: canOpenAssets,
      budgets: canOpenBudgets,
      offers: canOpenOffers,
    };
    const section = auth.user.defaultHomePage as DashboardSection | null | undefined;
    if (!section || !homeAccess[section]) return;
    const hash = window.location.hash;
    if (hash && hash !== DASHBOARD_SECTION_HASHES.home) return;
    window.location.hash = DASHBOARD_SECTION_HASHES[section];
  }, [auth.user, canOpenWhatsappInbox, canOpenStaffPoints, canOpenSalesTeam, canOpenCalls, canOpenTrainerTargets, canOpenPayExtras, canOpenAdvances, canOpenCommissions, canOpenReception, canOpenMembers, canOpenMemberCreate, canOpenSubscriptions, canOpenFollowUps, canOpenExpiring, canOpenLeads, canOpenCash, canOpenInvoices, canOpenPos, canOpenReports, canOpenUsers, canOpenTasks, canOpenShiftRequests, canOpenTargets, canOpenReviews, canOpenAccounting, canOpenBank, canOpenAssets, canOpenBudgets, canOpenOffers]);

  function toggleSidebarPin() {
    const next = !sidebarPinned;
    setSidebarPinned(next);
    localStorage.setItem(sidebarPinKey, String(next));
  }

  // Saves the club identity and colour style for every staff member. Needs branding.manage; the server checks it too.
  async function changeBranding(next: Omit<ClubBranding, 'updatedAt'>): Promise<void> {
    if (!canManageBranding) throw new Error(isArabic ? 'تعديل الهوية يحتاج صلاحية العلامة التجارية والهوية.' : 'Changing the identity needs the brand and identity permission.');
    if (brandingStatus !== 'ready') throw new Error(isArabic ? 'انتظر حتى تُحمَّل الهوية المحفوظة.' : 'Wait until the saved identity has loaded.');
    try {
      const saved = await saveBranding({ ...next, updatedAt: branding.updatedAt });
      setBranding(saved);
      writeBrandingCache(saved, localStorage);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        // Another device saved since this one read it: load the newer copy and save nothing.
        reloadBranding();
        throw new Error(isArabic
          ? 'غُيّرت الهوية من جهاز آخر قبل قليل، فلم يُحفظ شيء. حمّلتُ الهوية الأحدث؛ راجع الحقول ثم طبّق مجدداً.'
          : 'The identity was just changed on another device, so nothing was saved. The newer one is loaded; check the fields, then apply again.');
      }
      throw error;
    }
  }

  // EXP-01: the settings page opens on the group and item kept for this tab, so the expenses page picks its own first.
  function openExpenseSettings() {
    rememberSettingsView('finance', 'expenses');
    navigate('administration');
  }

  // ACC-02: the same, for the accounting page.
  function openAccountingSettings() {
    rememberSettingsView('finance', 'accounting');
    navigate('administration');
  }

  // FIN-PAGES-01: the same, for bank matching, assets and budgets, and the printed invoice.
  function openBankSettings() {
    rememberSettingsView('finance', 'bankLayout');
    navigate('administration');
  }
  function openFinanceSettings() {
    rememberSettingsView('finance', 'financeSettings');
    navigate('administration');
  }
  function openInvoiceSettings() {
    rememberSettingsView('finance', 'invoiceTemplate');
    navigate('administration');
  }

  // REP-LISTS-01: the same, for the report lists.
  function openReportListSettings() {
    rememberSettingsView('finance', 'reportListsLayout');
    navigate('administration');
  }

  // TARGETS-01: the same, for the sales targets.
  function openTargetsSettings() {
    rememberSettingsView('finance', 'targetsLayout');
    navigate('administration');
  }

  // SALES-TEAM-01: the same, for the sales team.
  function openSalesTeamSettings() {
    rememberSettingsView('finance', 'salesTeamLayout');
    navigate('administration');
  }

  // COMM-01: the same, for the commissions.
  function openCommissionsSettings() {
    rememberSettingsView('staff', 'commissionsLayout');
    navigate('administration');
  }

  // ADV-01: the same, for the advances: the branch's rules, and the parts of the page.
  function openAdvanceRules() {
    rememberSettingsView('staff', 'advances');
    navigate('administration');
  }
  function openAdvancesSettings() {
    rememberSettingsView('staff', 'advancesLayout');
    navigate('administration');
  }

  // PAY-EXTRAS-01: the same, for the allowances and the overtime.
  function openPayExtraRules() {
    rememberSettingsView('staff', 'payExtras');
    navigate('administration');
  }
  // FOLLOW-UP-01: the branch's rules for whoever sets them, and otherwise the parts of the page.
  function openCallsSettings() {
    rememberSettingsView('customers', auth.hasPermission('followup.settings.manage') ? 'followUp' : 'followUpLayout');
    navigate('administration');
  }
  // TRN-TARGETS-01: the same, for the trainers' targets.
  function openTrainerTargetsSettings() {
    rememberSettingsView('staff', 'trainerTargetsLayout');
    navigate('administration');
  }

  function openPayExtrasSettings() {
    rememberSettingsView('staff', 'payExtrasLayout');
    navigate('administration');
  }

  // SMALL-01: the same, for the coupons and for the how-to library.
  function openOffersSettings() {
    rememberSettingsView('subscriptions', 'offersLayout');
    navigate('administration');
  }

  function openGuidesSettings() {
    rememberSettingsView('staff', 'guidesLayout');
    navigate('administration');
  }

  // TRN-TEAM-01: the same, for the trainers page.
  function openTrainersSettings() {
    rememberSettingsView('staff', 'trainersLayout');
    navigate('administration');
  }

  // HR-PEOPLE-09: the same, for the staff affairs page.
  function openPeopleSettings() {
    rememberSettingsView('staff', 'peopleLayout');
    navigate('administration');
  }

  // FIT-PLANS-01: the same, for workouts and nutrition.
  function openFitnessSettings() {
    rememberSettingsView('staff', 'fitnessLayout');
    navigate('administration');
  }

  // WA-010: the same, for the WhatsApp inbox.
  function openWhatsappInboxSettings() {
    rememberSettingsView('communications', 'whatsappInboxLayout');
    navigate('administration');
  }

  // POINTS-01: the same, for the points and badges.
  function openStaffPointsSettings() {
    rememberSettingsView('staff', 'staffPointsLayout');
    navigate('administration');
  }

  // REVIEWS-01: the same, for the team's reviews.
  function openReviewsSettings() {
    rememberSettingsView('staff', 'reviewsLayout');
    navigate('administration');
  }

  // SHIFT-SWAP-01: the same, for shift requests.
  function openShiftRequestsSettings() {
    rememberSettingsView('staff', 'shiftRequestsLayout');
    navigate('administration');
  }

  // TASKS-01: the same, for team tasks.
  function openTasksSettings() {
    rememberSettingsView('staff', 'tasksLayout');
    navigate('administration');
  }

  // CARE-01: the same, for complaints and suggestions.
  function openFeedbackSettings() {
    rememberSettingsView('staff', 'feedbackLayout');
    navigate('administration');
  }

  // INV-01: the same, for the inventory page.
  function openInventorySettings() {
    rememberSettingsView('receptionSales', 'inventoryLayout');
    navigate('administration');
  }

  function openSettingsLink(link: SettingsLink) {
    navigate(link);
  }

  // The sidebar colour and side stay open in the menu, so both can be tried in one visit.
  function changeSidebarTheme(theme: SidebarTheme) {
    setSidebarTheme(theme);
    persistSidebarTheme(auth.user?.id, theme, localStorage);
  }

  function changeSidebarSide(side: SidebarSide) {
    setSidebarSide(side);
    persistSidebarSide(auth.user?.id, side, localStorage);
  }

  function changeLocale() {
    setLocale((current) => current === 'ar' ? 'en' : 'ar');
  }

  function navigate(section: DashboardSection) {
    trackUiEvent('navigation_selected', { screen: section });
    const groupForSection: Partial<Record<DashboardSection, DashboardGroupId>> = {
      members: 'club',
      memberCreate: 'club',
      followUps: 'club',
      expiring: 'club',
      subscriptionSettings: 'packages',
      subscriptions: 'club',
      plans: 'packages',
      packageCreate: 'packages',
      offers: 'packages',
      duplicates: 'club',
      guides: 'hr',
      leads: 'club',
      import: 'club',
      reception: 'operations',
      cash: 'finance',
      expenses: 'finance',
      accounting: 'finance',
      bank: 'finance',
      assets: 'finance',
      budgets: 'finance',
      invoices: 'finance',
      reports: 'insights',
      reportLists: 'insights',
      targets: 'insights',
      salesTeam: 'insights',
      audit: 'system',
      approvals: 'system',
      administration: 'system',
      staffUsers: 'users',
      staffCreate: 'users',
      roles: 'system',
      policies: 'system',
      products: 'store',
      categories: 'store',
      inventory: 'store',
      whatsappInbox: 'marketing',
      whatsappTemplates: 'marketing',
      whatsappSettings: 'marketing',
      whatsappAccounts: 'marketing',
      whatsappMessages: 'marketing',
      whatsappAutomations: 'marketing',
      shiftTemplates: 'hr',
      shiftPlanner: 'hr',
      shiftRotation: 'hr',
      staffAttendance: 'hr',
      myAttendance: 'hr',
      staffLeaves: 'hr',
      shiftRequests: 'hr',
      reviews: 'hr',
      staffPoints: 'hr',
      payroll: 'hr',
      commissions: 'hr',
      advances: 'hr',
      payExtras: 'hr',
      trainerTargets: 'hr',
      calls: 'club',
      people: 'hr',
      fitness: 'club',
      feedback: 'club',
      tasks: 'hr',
      employeeFile: 'hr',
      staffReports: 'hr',
      trainers: 'hr',
      trainerFile: 'hr',
      trainerWorkspace: 'hr',
    };
    const groupId = groupForSection[section];
    if (groupId) setExpandedNavigationGroups((current) => ({ ...current, [groupId]: true }));
    setActiveSection(section);
    setNavigationRequest((count) => count + 1);
    const nextHash = DASHBOARD_SECTION_HASHES[section];
    if (window.location.hash !== nextHash) window.location.hash = nextHash;
    setMobileNavigationOpen(false);
    setSidebarTouchOpen(false);
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900" data-accent-mode={effectiveAccentMode} data-accent-section={activeSection} data-color-icons={colorIcons ? 'on' : 'off'} data-secondary-icons={secondaryIcons} data-phone-tabs={phoneTabsShown ? 'on' : undefined} data-status-symbols={statusSymbols ? 'on' : 'off'} style={clubStyleVariables} dir={isArabic ? 'rtl' : 'ltr'}>
      <PermissionNoticeHost isArabic={isArabic} />
      <ConfirmHost isArabic={isArabic} />
      <ToastHost isArabic={isArabic} />
      {mobileNavigationOpen && <button aria-label={isArabic ? 'إغلاق القائمة' : 'Close navigation'} className={`fixed inset-0 z-30 lg:hidden ${sidebarTheme === 'glass' ? 'bg-slate-900/15' : 'bg-slate-950/40'}`} onClick={() => setMobileNavigationOpen(false)} type="button" />}
      <aside
        className={`app-sidebar fixed inset-y-0 z-40 flex w-72 max-w-[85vw] flex-col p-5 transition-[width,transform] duration-300 ease-in-out lg:max-w-none lg:translate-x-0 ${sidebarSide === 'end' ? 'end-0 border-s' : 'start-0 border-e'} ${sidebarCollapsed ? 'lg:w-20 lg:px-1' : 'lg:w-72'} ${mobileNavigationOpen ? 'translate-x-0' : sidebarSide === 'end' ? 'max-lg:ltr:translate-x-full max-lg:rtl:-translate-x-full' : 'max-lg:ltr:-translate-x-full max-lg:rtl:translate-x-full'}`}
        data-sidebar-side={sidebarSide}
        data-sidebar-theme={sidebarTheme}
        data-sidebar-collapsed={sidebarCollapsed ? "true" : "false"}
        ref={sidebarRef}
        /* Only a real mouse opens the narrow sidebar by hovering; a touch screen's pretend hover does not. */
        onPointerEnter={(event) => { if (event.pointerType === 'mouse') setSidebarHovered(true); }}
        onPointerLeave={(event) => { if (event.pointerType === 'mouse') setSidebarHovered(false); }}
        onPointerDownCapture={(event) => {
          const narrowSidebarShown = typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1024px)').matches;
          if (event.pointerType !== 'mouse' && narrowSidebarShown && !sidebarExpanded) {
            setSidebarTouchOpen(true);
            swallowNextSidebarClick.current = true;
          }
        }}
        onClickCapture={(event) => {
          if (!swallowNextSidebarClick.current) return;
          swallowNextSidebarClick.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
        onFocusCapture={(event) => {
          if ((event.target as HTMLElement).matches(':focus-visible')) setSidebarKeyboardFocused(true);
        }}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSidebarKeyboardFocused(false);
        }}
      >
        <div className="flex h-14 shrink-0 items-center justify-between gap-1 overflow-hidden">
          <Brand club={effectiveAccentMode === 'club' ? clubIdentity : null} compactDesktop={sidebarCollapsed} inverse={sidebarTheme === 'dark' || sidebarTheme === 'navy'} />
          <div className="flex shrink-0 items-center gap-1">
            <button aria-label={isArabic ? (sidebarPinned ? 'إلغاء تثبيت القائمة الجانبية' : 'تثبيت القائمة الجانبية مفتوحة') : (sidebarPinned ? 'Unpin sidebar' : 'Pin sidebar open')} aria-pressed={sidebarPinned} className={`icon-button hidden lg:inline-flex ${sidebarCollapsed ? 'lg:h-8 lg:w-8 lg:p-1' : ''}`} onClick={toggleSidebarPin} title={isArabic ? (sidebarPinned ? 'إلغاء تثبيت القائمة الجانبية' : 'تثبيت القائمة الجانبية مفتوحة') : (sidebarPinned ? 'Unpin sidebar' : 'Pin sidebar open')} type="button">
              {sidebarPinned ? <PinOff className="h-5 w-5" aria-hidden="true" /> : <Pin className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>
        <div className="sidebar-divider mt-4" aria-hidden="true" />
        <div className="mt-4 min-h-0 flex-1 overflow-y-auto">
          <nav aria-label={isArabic ? 'التنقل الرئيسي' : 'Main navigation'} className="space-y-4">
            <section className="space-y-1">
              {/* Invisible, not removed, on the collapsed rail so the groups below do not move when it opens. */}
              <p className="sidebar-group-heading">
                <span className="min-w-0 truncate">{isArabic ? 'الرئيسية' : 'Main'}</span>
                <span className="sidebar-group-rule" aria-hidden="true" />
              </p>
              <button aria-label={isArabic ? 'نظرة عامة' : 'Overview'} aria-current={activeSection === 'home' ? 'page' : undefined} className={`nav-item w-full text-start ${sidebarCollapsed ? 'lg:justify-center lg:px-0' : ''} ${activeSection === 'home' ? 'nav-item-active' : ''}`} data-section="home" onClick={() => navigate('home')} title={sidebarCollapsed ? (isArabic ? 'نظرة عامة' : 'Overview') : undefined} type="button">
                <AppIcon className="nav-icon-tile" iconClassName="nav-section-icon h-[18px] w-[18px]" name="home" variant="badge" />
                <span className="sidebar-label min-w-0 truncate">{isArabic ? 'نظرة عامة' : 'Overview'}</span>
              </button>
            </section>
            {visibleNavigationGroups.map((group) => {
              return (
              <section className="space-y-1" key={group.id}>
                <button
                  aria-label={group.label}
                  aria-controls={`navigation-group-${group.id}`}
                  aria-expanded={expandedNavigationGroups[group.id]}
                  className={`sidebar-group-heading sidebar-group-toggle ${sidebarCollapsed ? 'lg:justify-center lg:px-0' : ''}`}
                  data-group={group.id}
                  onClick={() => setExpandedNavigationGroups((current) => ({ ...current, [group.id]: !current[group.id] }))}
                  title={sidebarCollapsed ? group.label : undefined}
                  type="button"
                >
                  <span className="sidebar-label min-w-0 truncate">{group.label}</span>
                  <span className="sidebar-group-rule" aria-hidden="true" />
                  <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${expandedNavigationGroups[group.id] ? '' : '-rotate-90 rtl:rotate-90'}`} aria-hidden="true" />
                </button>
                <div className="space-y-1" hidden={!expandedNavigationGroups[group.id]} id={`navigation-group-${group.id}`}>
                  {group.items.map((item) => {
                    return (
                      <button
                        aria-current={activeSection === item.id ? 'page' : undefined}
                        aria-label={item.label}
                        className={`nav-item w-full text-start ${sidebarCollapsed ? 'lg:justify-center lg:px-0' : ''} ${activeSection === item.id ? 'nav-item-active' : ''}`} data-section={item.id}
                        key={item.id}
                        onClick={() => navigate(item.id)}
                        title={sidebarCollapsed ? item.label : undefined}
                        type="button"
                      >
                        <AppIcon className="nav-icon-tile" iconClassName="nav-section-icon h-[18px] w-[18px]" name={item.icon} variant="badge" />
                        <span className="sidebar-label min-w-0 truncate">{item.label}</span>
                        {(alertCounts[item.id] ?? 0) > 0 && <span aria-hidden="true" className="alert-count">{alertCountText(alertCounts[item.id] ?? 0)}</span>}
                      </button>
                    );
                  })}
                </div>
              </section>
              );
            })}
          </nav>
        </div>
        <div className={`sidebar-footer-card mt-4 rounded-2xl p-4 ${sidebarCollapsed ? 'lg:flex lg:justify-center lg:px-2' : ''}`}>
          <div className="sidebar-footer-title flex items-center gap-2 text-xs font-bold"><ShieldCheck className="h-4 w-4 shrink-0" /> <span className="sidebar-label">{isArabic ? 'بيئة تشغيل آمنة' : 'Protected workspace'}</span></div>
          <p className="sidebar-footer-text sidebar-label mt-2 text-xs leading-6">{isArabic ? 'الصلاحيات ونطاق الفروع يظلان خاضعين للتحقق من الخادم.' : 'Permissions and branch scope remain server-enforced.'}</p>
        </div>
      </aside>

      <div className={`min-h-screen ${sidebarSide === 'end' ? (sidebarPinned ? 'lg:pe-72' : 'lg:pe-20') : (sidebarPinned ? 'lg:ps-72' : 'lg:ps-20')}`}>
        <header className="sticky top-0 z-20 flex min-h-18 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur sm:gap-3 sm:px-6">
          <button aria-label={isArabic ? 'فتح القائمة' : 'Open navigation'} className="icon-button phone-only" onClick={() => setMobileNavigationOpen(true)} type="button"><Menu className="h-5 w-5" aria-hidden="true" /></button>
          {auth.user && <StaffMenu branchName={activeBranch?.name} isArabic={isArabic} liquidActive={effectiveAccentMode === 'liquid'} onLogout={() => void auth.logout()} onSwitchAccount={() => void auth.logout()} user={auth.user} />}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            {auth.isOwner && (
              <label className="flex items-center gap-1 text-xs text-slate-500">
                <Building2 className="hidden h-4 w-4 sm:block" aria-hidden="true" />
                <span className="sr-only">{isArabic ? 'تغيير الفرع' : 'Change branch'}</span>
                <select aria-label={isArabic ? 'تغيير الفرع' : 'Change branch'} className="max-w-28 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs text-slate-800 sm:max-w-44 sm:px-3 sm:text-sm" onChange={(event) => auth.switchBranch(event.target.value)} value={auth.branchId ?? ''}>
                  {auth.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </select>
              </label>
            )}
            {!auth.isOwner && activeBranch && <span className="hidden max-w-40 truncate rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 sm:inline">{activeBranch.name}</span>}
            <SyncIndicator isArabic={isArabic} />
            {auth.user && (
              <NotificationBell isArabic={isArabic} key={auth.user.id} onOpen={(route) => { window.location.hash = route; }} />
            )}
            <button aria-label={isArabic ? 'تغيير اللغة' : 'Change language'} className="icon-button" onClick={changeLocale} type="button"><Globe2 className="h-5 w-5" /></button>
          </div>
        </header>
        <OfflineBanner isArabic={isArabic} />
        {/* HR-PEOPLE-09: what waits for this person; the kiosk has no records of its own. */}
        {canOpenMyAttendance && !showingMyAttendance && <MyRecordsBanner isArabic={isArabic} />}

        <main className="mx-auto max-w-7xl p-4 sm:p-7">
          {showingMemberCreate ? (
            <AddMemberPage
              key={auth.branchId ?? 'no-branch'}
              isArabic={isArabic}
              onCancel={() => navigate('members')}
              onOpenMember={(memberId) => { window.location.hash = `#/members/${encodeURIComponent(memberId)}`; }}
            />
          ) : showingFollowUps ? (
            <FollowUpsPage isArabic={isArabic} key={auth.branchId ?? 'no-branch'} />
          ) : showingExpiring ? (
            <ExpiringSubscriptionsPage isArabic={isArabic} key={auth.branchId ?? 'no-branch'} />
          ) : showingSubscriptionSettings ? (
            <SubscriptionSettingsPage isArabic={isArabic} />
          ) : showingMembers ? (
            <MembersPage
              key={auth.branchId ?? 'no-branch'}
              isArabic={isArabic}
              initialMemberId={previousBranchId.current === auth.branchId ? memberIdFromHash(currentHash) : null}
              initialAction={previousBranchId.current === auth.branchId ? memberActionFromHash(currentHash) : null}
              onOpenDuplicates={canOpenDuplicates ? () => navigate('duplicates') : undefined}
            />
          ) : showingSubscriptions ? (
            <SubscriptionsRegisterPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingPlans ? (
            <PackagesPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} navigationRequest={navigationRequest} onCreateDone={() => navigate('plans')} startInCreate={activeSection === 'packageCreate'} />
          ) : showingLeads ? (
            <LeadsPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingCash ? (
            <CashPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingExpenses ? (
            <Suspense fallback={<PageSkeleton />}>
              <ExpensesPage
                key={auth.branchId ?? 'no-branch'}
                isArabic={isArabic}
                onOpenCash={canOpenCash ? () => navigate('cash') : undefined}
                onOpenSettings={auth.hasPermission('expense.settings.manage') && canOpenAdministration ? openExpenseSettings : undefined}
                onStarted={() => setNewExpenseRequested(false)}
                startWithForm={newExpenseRequested}
              />
            </Suspense>
          ) : showingAccounting ? (
            <Suspense fallback={<PageSkeleton />}>
              <AccountingPage
                key={auth.branchId ?? 'no-branch'}
                isArabic={isArabic}
                onOpenSettings={auth.hasPermission('accounting.settings.manage') && canOpenAdministration ? openAccountingSettings : undefined}
              />
            </Suspense>
          ) : showingBank ? (
            <Suspense fallback={<PageSkeleton />}>
              <BankPage
                key={auth.branchId ?? 'no-branch'}
                isArabic={isArabic}
                onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openBankSettings : undefined}
              />
            </Suspense>
          ) : showingAssets ? (
            <Suspense fallback={<PageSkeleton />}>
              <AssetsPage
                key={auth.branchId ?? 'no-branch'}
                isArabic={isArabic}
                onOpenSettings={auth.hasPermission('finance.settings.manage') && canOpenAdministration ? openFinanceSettings : undefined}
              />
            </Suspense>
          ) : showingBudgets ? (
            <Suspense fallback={<PageSkeleton />}>
              <BudgetsPage
                key={auth.branchId ?? 'no-branch'}
                isArabic={isArabic}
                onOpenSettings={auth.hasPermission('finance.settings.manage') && canOpenAdministration ? openFinanceSettings : undefined}
              />
            </Suspense>
          ) : showingInvoices ? (
            <InvoicesPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenSettings={auth.hasPermission('invoice.template.manage') && canOpenAdministration ? openInvoiceSettings : undefined} />
          ) : showingApprovals ? (
            <Suspense fallback={<PageSkeleton />}><ApprovalsPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} /></Suspense>
          ) : showingAudit ? (
            <AuditPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingReports ? (
            <ReportsPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenAccounting={canOpenAccounting ? () => navigate('accounting') : undefined} onOpenLists={() => navigate('reportLists')} />
          ) : showingReportLists ? (
            <Suspense fallback={<PageSkeleton />}>
              <ReportListsPage
                key={auth.branchId ?? 'no-branch'}
                isArabic={isArabic}
                onOpenReports={() => navigate('reports')}
                onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openReportListSettings : undefined}
              />
            </Suspense>
          ) : showingStaffPoints ? (
            <Suspense fallback={<PageSkeleton />}>
              <StaffPointsPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openStaffPointsSettings : undefined} />
            </Suspense>
          ) : showingReviews ? (
            <Suspense fallback={<PageSkeleton />}>
              <ReviewsPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openReviewsSettings : undefined} />
            </Suspense>
          ) : showingOffers ? (
            <Suspense fallback={<PageSkeleton />}>
              <OffersPage isArabic={isArabic} onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openOffersSettings : undefined} />
            </Suspense>
          ) : showingDuplicates ? (
            <Suspense fallback={<PageSkeleton />}>
              <DuplicatesPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
            </Suspense>
          ) : showingGuides ? (
            <Suspense fallback={<PageSkeleton />}>
              <GuidesPage isArabic={isArabic} onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openGuidesSettings : undefined} />
            </Suspense>
          ) : showingCalls ? (
            <Suspense fallback={<PageSkeleton />}>
              <CallsPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenSettings={canOpenAdministration && ['role.manage', 'followup.settings.manage'].some((p) => auth.hasPermission(p)) ? openCallsSettings : undefined} />
            </Suspense>
          ) : showingTrainerTargets ? (
            <Suspense fallback={<PageSkeleton />}>
              <TrainerTargetsPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openTrainerTargetsSettings : undefined} />
            </Suspense>
          ) : showingPayExtras ? (
            <Suspense fallback={<PageSkeleton />}>
              <PayExtrasPage
                key={auth.branchId ?? 'no-branch'}
                isArabic={isArabic}
                onOpenRules={auth.hasPermission('pay.extras.manage') && canOpenAdministration ? openPayExtraRules : undefined}
                onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openPayExtrasSettings : undefined}
              />
            </Suspense>
          ) : showingAdvances ? (
            <Suspense fallback={<PageSkeleton />}>
              <AdvancesPage
                key={auth.branchId ?? 'no-branch'}
                isArabic={isArabic}
                onOpenCash={canOpenCash ? () => navigate('cash') : undefined}
                onOpenRules={auth.hasPermission('advance.settings.manage') && canOpenAdministration ? openAdvanceRules : undefined}
                onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openAdvancesSettings : undefined}
              />
            </Suspense>
          ) : showingCommissions ? (
            <Suspense fallback={<PageSkeleton />}>
              <CommissionsPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openCommissionsSettings : undefined} />
            </Suspense>
          ) : showingTargets ? (
            <Suspense fallback={<PageSkeleton />}>
              <TargetsPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openTargetsSettings : undefined} />
            </Suspense>
          ) : showingSalesTeam ? (
            <Suspense fallback={<PageSkeleton />}>
              <SalesTeamPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openSalesTeamSettings : undefined} />
            </Suspense>
          ) : showingAttendanceAnalytics ? (
            <Suspense fallback={<PageSkeleton />}><AttendanceAnalyticsPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} /></Suspense>
          ) : showingImport ? (
            <ImportPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingProducts ? (
            <Suspense fallback={<PageSkeleton />}><ProductsPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenCategories={() => navigate('categories')} /></Suspense>
          ) : showingCategories ? (
            <Suspense fallback={<PageSkeleton />}><CategoriesPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenProducts={() => navigate('products')} /></Suspense>
          ) : showingPos ? (
            <Suspense fallback={<PageSkeleton />}><PosPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenCash={canOpenCash ? () => navigate('cash') : undefined} onOpenOrders={canOpenOrders ? () => navigate('orders') : undefined} onOpenProducts={canOpenStore ? () => navigate('products') : undefined} /></Suspense>
          ) : showingOrders ? (
            <Suspense fallback={<PageSkeleton />}><OrdersPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenPos={canOpenPos ? () => navigate('pos') : undefined} /></Suspense>
          ) : showingInventory ? (
            <Suspense fallback={<PageSkeleton />}>
              <InventoryPage
                key={auth.branchId ?? 'no-branch'}
                isArabic={isArabic}
                onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openInventorySettings : undefined}
              />
            </Suspense>
          ) : showingWhatsappInbox ? (
            <Suspense fallback={<PageSkeleton />}>
              <WhatsappInboxPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openWhatsappInboxSettings : undefined} />
            </Suspense>
          ) : showingWhatsappTemplates ? (
            <Suspense fallback={<PageSkeleton />}><WhatsappTemplatesPage isArabic={isArabic} /></Suspense>
          ) : showingWhatsappSettings ? (
            <Suspense fallback={<PageSkeleton />}><WhatsappSettingsPage canManageAccounts={canOpenWhatsappAccounts} canManageMessages={canOpenWhatsappMessages} canManageTemplates={canOpenWhatsappTemplates} isArabic={isArabic} /></Suspense>
          ) : showingWhatsappAccounts ? (
            <Suspense fallback={<PageSkeleton />}><WhatsappAccountsPage branches={auth.branches} isArabic={isArabic} /></Suspense>
          ) : showingWhatsappMessages ? (
            <Suspense fallback={<PageSkeleton />}><WhatsappMessagesPage isArabic={isArabic} /></Suspense>
          ) : showingWhatsappAutomations ? (
            <Suspense fallback={<PageSkeleton />}><WhatsappAutomationsPage isArabic={isArabic} /></Suspense>
          ) : showingShiftTemplates ? (
            <Suspense fallback={<PageSkeleton />}><ShiftTemplatesPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenPlanner={(templateId) => { setPlannerTemplateId(templateId); navigate('shiftPlanner'); }} /></Suspense>
          ) : showingShiftPlanner ? (
            <Suspense fallback={<PageSkeleton />}><ShiftPlannerPage key={`${auth.branchId ?? 'no-branch'}:${plannerTemplateId ?? ''}`} initialTemplateId={plannerTemplateId} isArabic={isArabic} /></Suspense>
          ) : showingShiftRotation ? (
            <Suspense fallback={<PageSkeleton />}><ShiftRotationPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onOpenPlanner={() => navigate('shiftPlanner')} /></Suspense>
          ) : showingStaffAttendance ? (
            <Suspense fallback={<PageSkeleton />}><AttendancePage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} /></Suspense>
          ) : showingMyAttendance ? (
            <Suspense fallback={<PageSkeleton />}><MyAttendancePage isArabic={isArabic} /></Suspense>
          ) : showingStaffLeaves ? (
            <Suspense fallback={<PageSkeleton />}><LeavesPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} /></Suspense>
          ) : showingPayroll ? (
            <Suspense fallback={<PageSkeleton />}><PayrollPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} /></Suspense>
          ) : showingPeople ? (
            <Suspense fallback={<PageSkeleton />}>
              <PeoplePage isArabic={isArabic} onOpenSettings={auth.hasPermission('hr.screens.manage') && canOpenAdministration ? openPeopleSettings : undefined} />
            </Suspense>
          ) : showingShiftRequests ? (
            <Suspense fallback={<PageSkeleton />}>
              <ShiftRequestsPage isArabic={isArabic} onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openShiftRequestsSettings : undefined} />
            </Suspense>
          ) : showingTasks ? (
            <Suspense fallback={<PageSkeleton />}>
              <TasksPage isArabic={isArabic} onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openTasksSettings : undefined} />
            </Suspense>
          ) : showingFeedback ? (
            <Suspense fallback={<PageSkeleton />}>
              <FeedbackPage isArabic={isArabic} onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openFeedbackSettings : undefined} />
            </Suspense>
          ) : showingFitness ? (
            <Suspense fallback={<PageSkeleton />}>
              <FitnessPage isArabic={isArabic} onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openFitnessSettings : undefined} />
            </Suspense>
          ) : showingEmployeeFile && employeeIdFromHash(currentHash) ? (
            <Suspense fallback={<PageSkeleton />}><EmployeeFilePage key={employeeIdFromHash(currentHash) ?? ''} employeeId={employeeIdFromHash(currentHash) ?? ''} isArabic={isArabic} /></Suspense>
          ) : showingStaffReports ? (
            <Suspense fallback={<PageSkeleton />}><StaffReportsPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} /></Suspense>
          ) : showingTrainers ? (
            <Suspense fallback={<PageSkeleton />}>
              <TrainersPage
                key={auth.branchId ?? 'no-branch'}
                isArabic={isArabic}
                onOpenSettings={auth.hasPermission('role.manage') && canOpenAdministration ? openTrainersSettings : undefined}
              />
            </Suspense>
          ) : showingTrainerFile && trainerIdFromHash(currentHash) ? (
            <Suspense fallback={<PageSkeleton />}><TrainerFilePage key={`${auth.branchId ?? 'no-branch'}-${trainerIdFromHash(currentHash)}`} isArabic={isArabic} trainerId={trainerIdFromHash(currentHash) ?? ''} /></Suspense>
          ) : showingTrainerWorkspace ? (
            <Suspense fallback={<PageSkeleton />}><TrainerWorkspacePage isArabic={isArabic} /></Suspense>
          ) : showingServiceBookings ? (
            <Suspense fallback={<PageSkeleton />}><BookingsPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} layout={serviceSettings?.layout ?? DEFAULT_LAYOUT} onOpenServices={() => navigate('services')} /></Suspense>
          ) : showingServices ? (
            <Suspense fallback={<PageSkeleton />}><ServicesPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} layout={serviceSettings?.layout ?? DEFAULT_LAYOUT} /></Suspense>
          ) : showingPolicies ? (
            <MembershipPoliciesPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingRoles ? (
            <RolesPage isArabic={isArabic} />
          ) : showingStaffUsers ? (
            <StaffDirectoryPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingStaffCreate ? (
            <StaffCreatePage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} />
          ) : showingAdministration ? (
            <SettingsPage
              key={auth.branchId ?? 'no-branch'}
              access={{
                branches: auth.hasPermission('branch.manage'),
                staff: auth.hasPermission('staff.read') || (auth.hasPermission('staff.create') && auth.hasPermission('staff.manage')),
                dashboard: auth.isOwner && auth.hasPermission('staff.manage'),
                roles: canOpenRoles,
                policies: canOpenPolicies,
                plans: canOpenPlans,
                whatsappSettings: canOpenWhatsappSettings,
                whatsappTemplates: canOpenWhatsappTemplates,
                registration: canOpenSubscriptionSettings,
                payroll: auth.hasPermission('hr.payroll.manage'),
                attendance: auth.hasPermission('hr.shifts.manage'),
                expenses: auth.hasPermission('expense.settings.manage'),
                advances: auth.hasPermission('advance.settings.manage'),
                payExtras: auth.hasPermission('pay.extras.manage'),
                followUp: auth.hasPermission('followup.settings.manage'),
                accounting: auth.hasPermission('accounting.settings.manage'),
                financeSettings: auth.hasPermission('finance.settings.manage'),
                invoiceTemplate: auth.hasPermission('invoice.template.manage') && auth.hasPermission('invoice.read'),
                paymentMethods: auth.hasPermission('payment.methods.manage'),
                staffScreens: auth.hasPermission('hr.screens.manage'),
                services: auth.hasPermission('service.settings.manage'),
                receptionLayout: auth.hasPermission('membership.policy.manage'),
                memberEntry: auth.hasPermission('membership.policy.manage'),
                salesLayout: auth.hasPermission('role.manage'),
                notificationCenter: auth.hasPermission('role.manage'),
                subscriptionSettings: canOpenSubscriptionSettings,
              }}
              branding={{
                accentMode: effectiveAccentMode,
                clubAccentMode: branding.accentMode,
                sidebarTheme,
                sidebarSide,
                onSidebarThemeChange: changeSidebarTheme,
                onSidebarSideChange: changeSidebarSide,
                phonePages,
                clubIdentity,
                canEditIdentity: canManageBranding,
                brandingStatus,
                onBrandingReload: reloadBranding,
                onBrandingChange: changeBranding,
              }}
              isArabic={isArabic}
              onNavigate={openSettingsLink}
              onServicesSaved={setServiceSettings}
            />
          ) : (
            <DashboardPage key={auth.branchId ?? 'no-branch'} isArabic={isArabic} onAddExpense={() => { setNewExpenseRequested(true); navigate('expenses'); }} onNavigate={navigate} />
          )}
        </main>
        {phoneTabsShown && (
          <PhoneTabBar
            activeId={activeSection}
            counts={alertCounts}
            isArabic={isArabic}
            onMore={() => setMobileNavigationOpen(true)}
            onOpen={(id) => navigate(id as DashboardSection)}
            tabs={phoneTabs}
          />
        )}
      </div>
    </div>
  );
}

export default App;
