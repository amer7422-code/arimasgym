import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { GripVertical, LoaderCircle, type LucideIcon } from 'lucide-react';
import { AlertCircle, Activity } from '../../shared/ui/solidGlyphs';
import { APP_ICONS } from '../../shared/ui/AppIcon';
import { apiRequest } from '../../api/client';
import { formatCurrency } from '../../shared/formatters';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { useAuth } from '../../auth/AuthProvider';
import ReceptionPage from '../reception/ReceptionPage';
import WelcomeHero from './WelcomeHero';
import QuickAddMenu from './QuickAddMenu';
import InviteFriendDialog from './InviteFriendDialog';
import { NoPermission } from '../../shared/PermissionNotice';
import { BlurFade } from '../../shared/magic-ui/BlurFade';
import { BorderBeam } from '../../shared/magic-ui/BorderBeam';
import { NumberTicker } from '../../shared/magic-ui/NumberTicker';
import { AnimatedValue } from '../../shared/liveSync/AnimatedValue';
import { isEffectActive, useVisualEffects, type VisualEffectId } from '../../shared/visualEffectsPreference';
import { useServiceQuickActions } from '../services/useServiceQuickActions';
import { useRenewalsQuickAction } from './useRenewalsQuickAction';
import DashboardGlobalSearch, { type DashboardSearchRequest } from './DashboardGlobalSearch';
import InstalmentsOverdueBanner from './InstalmentsOverdueBanner';
import TargetGlance from '../targets/TargetGlance';
import { rememberReportList } from '../reports/reportListChoice';
import { goToTasks } from '../tasks/tasksShared';
import DashboardActionCard from './DashboardActionCard';
import { useDragReorder, type ReorderHandleProps } from './useDragReorder';
import RevenueGlanceCard from './RevenueGlanceCard';
import DashboardShortcuts, { type ShortcutId } from './DashboardShortcuts';
import DashboardAlertsPanel, { branchAlerts, type AlertsTab } from './DashboardAlertsPanel';
import { cardFigures, useDashboardCards } from './useDashboardCards';
import {
  mergeShownOrder, quickOrderKey, quickShownKey, readQuickActionOrder, readQuickActionPreferences, readWidgetPreferences, shownFrom, widgetsKey,
  QUICK_ACTION_IDS, WIDGET_IDS, type Destination, type QuickActionId, type WidgetId,
} from './dashboardPreferences';
import { leaveRegisterIntent } from '../subscriptions/registerIntent';
import { isShown, useScreenLayout } from '../../shared/screenLayout/screenLayouts';
import { useNotificationSnapshot } from '../../shared/notificationStore';
import { readBrandingCache } from '../../shared/clubBranding';
import './dashboardLook.css';
import './dashboardBright.css';

type SummaryBranch = {
  branch: { id: string; code: string; name: string; currency: string };
  revenueByCurrency: Record<string, string>;
  collectionsByCurrency: Record<string, { net: string }>;
  checkInsAllowed: number;
  checkInsDenied: number;
  newMembers: number;
  newSubscriptions: number;
};
type SummaryTotal = {
  revenueByCurrency: Record<string, string>;
  collectionsByCurrency: Record<string, { net: string }>;
  checkInsAllowed: number;
  checkInsDenied: number;
  newMembers: number;
  newSubscriptions: number;
};
type DashboardSummary = { from: string; to: string; branches: SummaryBranch[]; total: SummaryTotal | null };
type Props = { isArabic: boolean; onNavigate: (destination: Destination) => void; onAddExpense?: () => void };

const shiftDay = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const today = (timeZone?: string) => new Intl.DateTimeFormat('en-CA', timeZone ? { timeZone } : undefined).format(new Date());

export default function DashboardPage({ isArabic, onNavigate, onAddExpense }: Props) {
  const auth = useAuth();
  const visualEffects = useVisualEffects(auth.user?.id);
  const effectOn = (effect: VisualEffectId) => isEffectActive(visualEffects.preference, effect, visualEffects.reducedMotion);
  const branchId = auth.branchId;
  const activeBranch = auth.branches.find((item) => item.id === branchId);
  const branchTimeZone = activeBranch?.timezone;
  const canViewReports = auth.hasPermission('report.view');
  const canReadAttendance = auth.hasPermission('checkin.history.read');
  // REF-001: saving the friend needs lead.manage; finding the inviting member needs member.read.
  const canInvite = auth.hasPermission('lead.manage') && auth.hasPermission('member.read') && Boolean(auth.branchId);
  // EXP-01: recording an expense needs both permissions, as its route does.
  const canAddExpense = auth.hasPermission('expense.read') && auth.hasPermission('expense.record') && Boolean(auth.branchId) && Boolean(onAddExpense);
  const tasksLayout = useScreenLayout('tasks');
  const canAddTask = auth.hasPermission('task.create') && Boolean(auth.branchId) && isShown(tasksLayout, 'buttons', 'add');
  const [inviteOpen, setInviteOpen] = useState(false);
  const requestVersion = useRef(0);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initialPreferences = useRef(readWidgetPreferences(auth.user?.id));
  const [widgetOrder, setWidgetOrder] = useState<WidgetId[]>(initialPreferences.current.order);
  const [visibleWidgets, setVisibleWidgets] = useState<Record<WidgetId, boolean>>(initialPreferences.current.visible);
  const [quickActionVisibility, setQuickActionVisibility] = useState<Record<QuickActionId, boolean>>(() => readQuickActionPreferences(auth.user?.id));
  const [customizeAllowed, setCustomizeAllowed] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [quickActionOrder, setQuickActionOrder] = useState<QuickActionId[]>(() => readQuickActionOrder(auth.user?.id));
  // DASH-DND-01 (owner, 22 Dec): the six-dot handles show only after "تخصيص الداشبورد" is pressed.
  const customizing = customizeAllowed && customizeOpen;
  const quickDrag = useDragReorder({ group: 'dashboard-quick-actions', order: quickActionOrder, onReorder: setQuickActionOrder });
  const serviceActions = useServiceQuickActions(isArabic);
  // SUB-RENEW-01: the renewals-due card, while the owner shows it in the subscription settings.
  const renewalActions = useRenewalsQuickAction(isArabic);
  const [attendanceRefreshKey, setAttendanceRefreshKey] = useState(0);

  // DASH-LOOK-01: the look of the owner's picture. Every part needs its own permission first, then the club's switch in
  // Settings > General > Customise the dashboard, then this user's own choice in the customise panel.
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const layout = useScreenLayout('dashboard');
  const alerts = useNotificationSnapshot();
  const [alertsTab, setAlertsTab] = useState<AlertsTab>('all');
  const [searchRequest, setSearchRequest] = useState<DashboardSearchRequest | null>(null);
  const cards = useDashboardCards(branchId, isShown(layout, 'columns', 'cardNumbers'), customizeOpen);
  const figures = cardFigures(cards, isArabic, locale);
  const shortcuts = ([
    ['addMember', auth.hasPermission('member.write')],
    // Both start from the search box: pick the member, then sell or check in with the buttons under the name.
    ['newSubscription', auth.hasPermission('subscription.sell') && auth.hasPermission('member.read')],
    ['checkIn', auth.hasPermission('checkin.record')],
    ['payment', auth.hasPermission('payment.collect')],
  ] as [ShortcutId, boolean][]).filter(([id, allowed]) => allowed && isShown(layout, 'buttons', id)).map(([id]) => id);
  const alertItems = branchAlerts(alerts?.items ?? [], branchId);
  const allowedWidgets: Record<WidgetId, boolean> = {
    glance: canViewReports && Boolean(branchId) && isShown(layout, 'columns', 'revenueGlance'),
    shortcuts: shortcuts.length > 0,
    quick: true,
    alerts: alerts !== null && isShown(layout, 'columns', 'alertsPanel'),
    summary: true,
    attendance: canReadAttendance,
  };
  const widgetShown = (id: WidgetId) => allowedWidgets[id] && visibleWidgets[id];
  // The handles move a section past the ones on screen; a hidden section keeps its place.
  const widgetDrag = useDragReorder({
    group: 'dashboard-widgets',
    order: widgetOrder.filter(widgetShown),
    onReorder: (next) => setWidgetOrder((full) => mergeShownOrder(full, next)),
  });
  const orderOf = (id: WidgetId): CSSProperties => ({ order: widgetOrder.indexOf(id) });

  function chooseShortcut(id: ShortcutId) {
    if (id === 'addMember') onNavigate('memberCreate');
    else if (id === 'payment') onNavigate('cash');
    else setSearchRequest((current) => ({ intent: id === 'checkIn' ? 'checkIn' : 'sell', count: (current?.count ?? 0) + 1 }));
  }

  // The bar's button opens the late instalments: the panel beside the cards when it holds them, else the instalments list.
  const lateInPanel = widgetShown('alerts') && alertItems.some((item) => item.kind === 'subscriptions.instalment_overdue');
  const reviewOverdue = lateInPanel
    ? () => {
      setAlertsTab('instalments');
      document.getElementById('dashboard-alerts')?.scrollIntoView({ behavior: visualEffects.reducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
    : canViewReports ? () => { rememberReportList('instalments'); onNavigate('reportLists'); } : undefined;

  function openAction(id: QuickActionId) {
    const day = today(branchTimeZone);
    if (id === 'endedSubscriptions') {
      leaveRegisterIntent({ status: 'ACTIVE', endDateFrom: '', endDateTo: shiftDay(day, -1) });
      onNavigate('subscriptions');
    } else if (id === 'frozenSubscriptions') {
      leaveRegisterIntent({ status: 'FROZEN', endDateFrom: day, endDateTo: '' });
      onNavigate('subscriptions');
    } else {
      onNavigate(id);
    }
  }

  // A quiet reload (LIVE-SYNC-01) keeps today's figures on screen and never cancels a reload the staff member started.
  const loadSummary = useCallback(async (quiet = false) => {
    if (!canViewReports || !branchId) {
      setSummary(null);
      setLoading(false);
      setError(null);
      return;
    }
    const version = quiet ? requestVersion.current : ++requestVersion.current;
    if (!quiet) {
      setLoading(true);
      setError(null);
    }
    const date = today(branchTimeZone);
    try {
      const result = await apiRequest<DashboardSummary>(`/reports/summary?from=${encodeURIComponent(date)}&to=${encodeURIComponent(date)}&branchId=${encodeURIComponent(branchId)}`);
      if (version === requestVersion.current) {
        setSummary(result);
        if (quiet) setError(null);
      }
    } catch (reason) {
      if (quiet) throw reason;
      if (version === requestVersion.current) setError(reason instanceof Error ? reason.message : (isArabic ? 'تعذر تحميل مؤشرات اليوم.' : "Today's indicators could not be loaded."));
    } finally {
      if (!quiet && version === requestVersion.current) setLoading(false);
    }
  }, [branchId, branchTimeZone, canViewReports, isArabic]);

  useEffect(() => {
    void loadSummary();
    return () => { requestVersion.current += 1; };
  }, [loadSummary]);

  useAutoRefresh(() => loadSummary(true), { enabled: !loading && !customizeOpen });

  useEffect(() => {
    let active = true;
    setCustomizeAllowed(false);
    setCustomizeOpen(false);
    void apiRequest<{ enabled: boolean }>('/dashboard-customization/access')
      .then((result) => { if (active) setCustomizeAllowed(result.enabled === true); })
      .catch(() => { if (active) setCustomizeAllowed(false); });
    return () => { active = false; };
  }, [auth.user?.id]);

  useEffect(() => {
    if (!auth.user?.id) return;
    localStorage.setItem(widgetsKey(auth.user.id), JSON.stringify({ order: widgetOrder, visible: visibleWidgets }));
  }, [auth.user?.id, widgetOrder, visibleWidgets]);

  useEffect(() => {
    if (!auth.user?.id) return;
    localStorage.setItem(quickShownKey(auth.user.id), JSON.stringify(quickActionVisibility));
  }, [auth.user?.id, quickActionVisibility]);

  useEffect(() => {
    if (!auth.user?.id) return;
    localStorage.setItem(quickOrderKey(auth.user.id), JSON.stringify(quickActionOrder));
  }, [auth.user?.id, quickActionOrder]);

  // The only reorder control: a six-dot grip (drag it, or focus it and use the arrow keys). No up/down buttons.
  function dragHandle(label: string, props: ReorderHandleProps) {
    return (
      <button aria-label={label} className="icon-button h-8 w-8 cursor-grab touch-none select-none active:cursor-grabbing" title={label} type="button" {...props}>
        <GripVertical aria-hidden="true" className="h-4 w-4" />
      </button>
    );
  }

  const reorderFrame = customizing ? 'rounded-2xl outline-2 outline-dashed outline-offset-4 outline-slate-300 data-[dragging=true]:opacity-70 data-[dragging=true]:outline-slate-500' : '';

  const t = {
    greeting: isArabic ? 'مرحبًا' : 'Welcome',
    branch: isArabic ? 'الفرع النشط' : 'Active branch',
    today: isArabic ? 'ملخص اليوم' : "Today's summary",
    allowed: isArabic ? 'دخول مسموح' : 'Allowed check-ins',
    denied: isArabic ? 'دخول مرفوض' : 'Denied check-ins',
    members: isArabic ? 'أعضاء جدد' : 'New members',
    subscriptions: isArabic ? 'اشتراكات جديدة' : 'New subscriptions',
    revenue: isArabic ? 'الإيراد حسب العملة' : 'Revenue by currency',
    collections: isArabic ? 'صافي التحصيل حسب العملة' : 'Net collections by currency',
    quick: isArabic ? 'إجراءات سريعة' : 'Quick actions',
    noBranch: isArabic ? 'اختر فرعًا لعرض مؤشرات التشغيل.' : 'Select a branch to view operational indicators.',
    noPermission: isArabic ? 'مؤشرات الأداء غير متاحة لدورك. يمكنك استخدام الإجراءات المسموح بها أدناه.' : 'Performance indicators are not available for your role. Use the permitted actions below.',
    noData: isArabic ? 'لا توجد بيانات مسجلة لهذا اليوم.' : 'No activity has been recorded for today.',
    retry: isArabic ? 'إعادة المحاولة' : 'Retry',
    attendance: isArabic ? 'حركة الحضور' : 'Attendance activity',
    membersAction: isArabic ? 'إدارة الأعضاء' : 'Manage members',
    leads: isArabic ? 'العملاء المحتملون' : 'Leads & follow-ups',
    cash: isArabic ? 'الصندوق والمدفوعات' : 'Cash & payments',
    pos: isArabic ? 'نقطة البيع' : 'Point of sale',
    invoices: isArabic ? 'الفواتير' : 'Invoices',
    audit: isArabic ? 'سجل التدقيق' : 'Audit log',
    reports: isArabic ? 'التقارير والتحليلات' : 'Reports & analytics',
    import: isArabic ? 'استيراد الأعضاء' : 'Import members',
    administration: isArabic ? 'الإدارة والإعدادات' : 'Administration',
    customize: isArabic ? 'تخصيص الداشبورد' : 'Customize dashboard',
    reset: isArabic ? 'استعادة الافتراضي' : 'Reset layout',
    layoutHelp: isArabic ? 'اسحب النقاط الست في أي قسم أو بطاقة لتغيير مكانه، أو اضغط عليها ثم استخدم مفاتيح الأسهم. يُحفظ التخصيص لهذا المستخدم على هذا المتصفح.' : 'Drag the six-dot handle on any section or card to move it, or focus it and use the arrow keys. Layout is saved for this user in this browser.',
    dragWidget: isArabic ? 'اسحب لتحريك العنصر' : 'Drag to move widget',
    subscriptionsAction: isArabic ? 'الاشتراكات' : 'Subscriptions',
    plansAction: isArabic ? 'الباقات' : 'Packages',
    ended: isArabic ? 'الاشتراكات المنتهية' : 'Ended subscriptions',
    frozen: isArabic ? 'الاشتراكات المجمّدة' : 'Frozen subscriptions',
    staff: isArabic ? 'الموظفون' : 'Staff',
    quickActionsTitle: isArabic ? 'تخصيص الإجراءات السريعة' : 'Customize quick actions',
    quickActionsHelp: isArabic ? 'اختر الإجراءات التي تريد ظهورها. لا يمكن إظهار إجراء لا تسمح به صلاحيات حسابك.' : 'Choose which permitted actions to show. Actions outside your permissions cannot be enabled here.',
    quickActionsReset: isArabic ? 'استعادة الإجراءات الافتراضية' : 'Reset quick actions',
  };

  const actions: { id: QuickActionId; label: string; description: string; footer?: ReactNode; icon: LucideIcon; allowed: boolean }[] = [
    { id: 'members', label: t.membersAction, description: isArabic ? 'البحث في ملفات الأعضاء وإدارة الاشتراكات' : 'Find member profiles and manage memberships', icon: APP_ICONS.members.icon, allowed: auth.hasPermission('member.read') },
    { id: 'subscriptions', label: t.subscriptionsAction, description: isArabic ? 'سجل اشتراكات الفرع' : "The branch's subscription register", icon: APP_ICONS.subscriptions.icon, allowed: auth.hasPermission('member.read') },
    { id: 'plans', label: t.plansAction, description: isArabic ? 'إدارة الباقات وأسعارها' : 'Manage packages and their prices', icon: APP_ICONS.plans.icon, allowed: auth.hasPermission('plan.manage') },
    // These two are a number and the list behind it, so they show only with their number.
    { id: 'endedSubscriptions', label: t.ended, description: '', icon: APP_ICONS.endedSubscriptions.icon, allowed: Boolean(figures.endedSubscriptions) },
    { id: 'frozenSubscriptions', label: t.frozen, description: '', icon: APP_ICONS.frozenSubscriptions.icon, allowed: Boolean(figures.frozenSubscriptions) },
    { id: 'staffUsers', label: t.staff, description: isArabic ? 'حسابات الموظفين وأدوارهم' : 'Staff accounts and their roles', icon: APP_ICONS.staffUsers.icon, allowed: auth.hasPermission('staff.read') },
    { id: 'leads', label: t.leads, description: isArabic ? 'متابعة الاستفسارات وتحويل العملاء' : 'Follow up enquiries and convert leads', icon: APP_ICONS.leads.icon, allowed: auth.hasPermission('lead.manage') },
    { id: 'pos', label: t.pos, description: isArabic ? 'بيع منتجات المتجر وتحصيل ثمنها' : 'Sell store products and take payment', icon: APP_ICONS.pos.icon, allowed: auth.hasPermission('pos.sell') && auth.hasPermission('product.read') },
    { id: 'cash', label: t.cash, description: isArabic ? 'جلسات الصندوق والمدفوعات والتحصيل' : 'Cash sessions, payments and collections', icon: APP_ICONS.cash.icon, allowed: auth.hasPermission('cash.session') || auth.hasPermission('payment.collect') },
    { id: 'invoices', label: t.invoices, description: isArabic ? 'مراجعة الفواتير الصادرة وطباعتها' : 'Review and print issued invoices', icon: APP_ICONS.invoices.icon, allowed: auth.hasPermission('invoice.read') },
    { id: 'audit', label: t.audit, description: isArabic ? 'مراجعة سجل الأحداث والتغييرات' : 'Review recorded events and changes', icon: APP_ICONS.audit.icon, allowed: auth.hasPermission('audit.read') },
    { id: 'reports', label: t.reports, description: isArabic ? 'عرض التقارير التشغيلية والمالية' : 'View operational and financial reports', icon: APP_ICONS.reports.icon, allowed: canViewReports },
    { id: 'import', label: t.import, description: isArabic ? 'استيراد الأعضاء مع المعاينة والتحقق' : 'Import members with validation preview', icon: APP_ICONS.import.icon, allowed: auth.hasPermission('import.run') },
    { id: 'administration', label: t.administration, description: isArabic ? 'إدارة الفروع والخطط والفريق' : 'Manage branches, plans and staff', icon: APP_ICONS.administration.icon, allowed: auth.hasPermission('branch.manage') || auth.hasPermission('plan.manage') || auth.hasPermission('staff.manage') || auth.hasPermission('staff.read') },
    // Present only while services are on, the owner shows that card in Settings, and the account may open its page.
    ...serviceActions.map((action) => ({ ...action, allowed: true })),
    ...renewalActions.map((action) => ({ ...action, allowed: true })),
  ];
  const widgetLabels: Record<WidgetId, string> = {
    glance: isArabic ? 'لمحة الإيرادات' : 'Revenue at a glance',
    shortcuts: isArabic ? 'الأزرار الملوّنة' : 'Coloured buttons',
    quick: t.quick,
    alerts: isArabic ? 'لوحة التنبيهات' : 'Alerts panel',
    summary: t.today,
    attendance: t.attendance,
  };
  const permittedActions = actions.filter((action) => action.allowed);
  const visibleActions = quickActionOrder
    .map((id) => permittedActions.find((action) => action.id === id))
    .filter((action): action is (typeof permittedActions)[number] => Boolean(action && quickActionVisibility[action.id] !== false));
  const totals = summary?.total;
  const branchRows = summary?.branches ?? [];
  const hasMetrics = Boolean(totals || branchRows.length);

  return (
    <div className="dash-look" data-bright={isShown(layout, 'columns', 'brightColours') ? '' : undefined}>
      <WelcomeHero
        branchLabel={activeBranch ? `${t.branch}: ${activeBranch.name}` : t.noBranch}
        customize={customizeAllowed ? { label: t.customize, expanded: customizeOpen, onToggle: () => setCustomizeOpen((open) => !open) } : undefined}
        dateLabel={today(branchTimeZone)}
        greeting={`${t.greeting}، ${auth.user?.fullName || auth.user?.phone || ''}`}
        isArabic={isArabic}
      />

      {(auth.hasPermission('member.read') || auth.hasPermission('checkin.record') || auth.hasPermission('hr.attendance.scan')) && (
        <DashboardGlobalSearch branchId={branchId} isArabic={isArabic} onCheckInRecorded={() => setAttendanceRefreshKey((current) => current + 1)} request={searchRequest} />
      )}

      {/* DASH-QA-001: the "+" button opens the quick actions (add a member, record an expense, invite a friend, write a task). */}
      {(auth.hasPermission('member.write') || canInvite || canAddExpense || canAddTask) && (
        <QuickAddMenu
          canAddExpense={canAddExpense}
          canAddMember={auth.hasPermission('member.write')}
          canAddTask={canAddTask}
          canInvite={canInvite}
          isArabic={isArabic}
          onAddExpense={onAddExpense}
          onAddMember={() => onNavigate('memberCreate')}
          onAddTask={() => goToTasks({ add: {} })}
          onInvite={() => setInviteOpen(true)}
        />
      )}
      {inviteOpen && auth.branchId && (
        <InviteFriendDialog branchId={auth.branchId} clubName={activeBranch?.name ?? ''} isArabic={isArabic} onClose={() => setInviteOpen(false)} />
      )}

      {customizeAllowed && customizeOpen && (
        <section aria-label={t.customize} className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-extrabold">{t.customize}</h2>
            <button className="text-sm font-bold text-slate-500" onClick={() => { setWidgetOrder([...WIDGET_IDS]); setVisibleWidgets(shownFrom(null, WIDGET_IDS)); }} type="button">{t.reset}</button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {WIDGET_IDS.filter((id) => allowedWidgets[id]).map((id) => (
              <label className="flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-sm font-semibold" key={id}>
                <input checked={visibleWidgets[id]} onChange={(event) => setVisibleWidgets((current) => ({ ...current, [id]: event.target.checked }))} role="switch" type="checkbox" />
                {widgetLabels[id]}
              </label>
            ))}
          </div>
          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">{t.quickActionsTitle}</h3>
              <button className="text-sm font-bold text-slate-500" onClick={() => { setQuickActionVisibility(shownFrom(null, QUICK_ACTION_IDS)); setQuickActionOrder([...QUICK_ACTION_IDS]); }} type="button">{t.quickActionsReset}</button>
            </div>
            <p className="mt-1 text-xs text-slate-500">{t.quickActionsHelp}</p>
            <fieldset aria-label={t.quickActionsTitle} className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {permittedActions.map((action) => (
                <label className="flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-sm font-semibold" key={action.id}>
                  <input checked={quickActionVisibility[action.id] !== false} onChange={(event) => setQuickActionVisibility((current) => ({ ...current, [action.id]: event.target.checked }))} role="switch" type="checkbox" />
                  {action.label}
                </label>
              ))}
              {!permittedActions.length && <p className="text-sm text-slate-500">{isArabic ? 'لا توجد إجراءات متاحة وفق صلاحيات حسابك.' : 'No actions are available under your permissions.'}</p>}
            </fieldset>
          </div>
          <p className="mt-3 text-xs text-slate-500">{t.layoutHelp}</p>
        </section>
      )}

      {widgetShown('glance') && branchId && (
        <section {...widgetDrag.itemProps('glance')} aria-label={widgetLabels.glance} className={reorderFrame} style={orderOf('glance')}>
          <RevenueGlanceCard
            branchId={branchId}
            dragHandle={customizing && dragHandle(t.dragWidget, widgetDrag.handleProps('glance'))}
            isArabic={isArabic}
            key={branchId}
            onOpenReport={() => onNavigate('reports')}
            paused={customizeOpen}
          />
        </section>
      )}

      {/* SUB-INST-01: the overdue-instalments warning bar, while the subscription settings turn it on. */}
      <InstalmentsOverdueBanner isArabic={isArabic} locale={locale} onReview={reviewOverdue} />

      {/* TARGETS-01: this month's target, once one is written. */}
      <TargetGlance isArabic={isArabic} />

      {widgetShown('shortcuts') && (
        <section {...widgetDrag.itemProps('shortcuts')} aria-label={widgetLabels.shortcuts} className={reorderFrame} style={orderOf('shortcuts')}>
          <DashboardShortcuts
            dragHandle={customizing && dragHandle(t.dragWidget, widgetDrag.handleProps('shortcuts'))}
            isArabic={isArabic}
            onChoose={chooseShortcut}
            shown={shortcuts}
          />
        </section>
      )}

      {widgetShown('attendance') && (
        <section {...widgetDrag.itemProps('attendance')} className={`scroll-mt-24 ${reorderFrame}`} id="dashboard-attendance" style={orderOf('attendance')}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-lg font-extrabold text-slate-950">{t.attendance}</h2>
            {customizing && dragHandle(t.dragWidget, widgetDrag.handleProps('attendance'))}
          </div>
          <ReceptionPage key={`attendance-${branchId ?? 'no-branch'}`} isArabic={isArabic} mode="activity" refreshKey={attendanceRefreshKey} />
        </section>
      )}

      {widgetShown('summary') && (
        <section {...widgetDrag.itemProps('summary')} className={`space-y-4 ${reorderFrame}`} style={orderOf('summary')}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-lg font-extrabold text-slate-950">{t.today}</h2><p className="mt-1 text-sm text-slate-500">{activeBranch?.name ?? ''}</p></div>
            <div className="flex items-center gap-2">
              {customizing && dragHandle(t.dragWidget, widgetDrag.handleProps('summary'))}
            </div>
          </div>
          {!canViewReports ? <NoPermission isArabic={isArabic} /> : loading ? <p className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500" role="status"><LoaderCircle className="h-4 w-4 animate-spin" />{isArabic ? 'جارٍ تحميل مؤشرات اليوم…' : "Loading today's indicators…"}</p> : error ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800" role="alert"><span className="flex items-center gap-2"><AlertCircle className="h-4 w-4" />{error}</span><button className="font-bold underline" onClick={() => void loadSummary()} type="button">{t.retry}</button></div> : !hasMetrics ? <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">{t.noData}</p> : <>
            {totals && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {/* UI-FX-01: Magic UI effects, each on its own switch in Settings > brand and identity > motion effects. */}
              {([[t.allowed, totals.checkInsAllowed], [t.denied, totals.checkInsDenied], [t.members, totals.newMembers], [t.subscriptions, totals.newSubscriptions]] as const).map(([label, value], index) => <BlurFade active={effectOn('blurFade')} className="h-full" delay={index * 0.06} key={label}><article className="relative h-full overflow-hidden rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-3xl font-black tabular-nums text-slate-950"><NumberTicker active={effectOn('numberTicker')} value={value} /></p><BorderBeam active={effectOn('borderBeam')} delay={index * 2} /></article></BlurFade>)}
            </div>}
            {branchRows.map((row) => <article className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5" key={row.branch.id}>
              <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-extrabold">{row.branch.name} · {row.branch.code}</h3><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{row.branch.currency}</span></div>
              {!totals && <div className="cascade-list grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[[t.allowed, row.checkInsAllowed], [t.denied, row.checkInsDenied], [t.members, row.newMembers], [t.subscriptions, row.newSubscriptions]].map(([label, value]) => <div className="rounded-xl bg-slate-50 p-3" key={label}><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-black tabular-nums"><AnimatedValue value={value ?? ''} /></p></div>)}
              </div>}
              <div className="grid gap-4 sm:grid-cols-2">
                <div><p className="text-xs font-semibold text-slate-500">{t.revenue}</p>{Object.entries(row.revenueByCurrency ?? {}).map(([currency, amount]) => <p className="mt-2 text-sm font-extrabold" dir="ltr" key={currency}>{formatCurrency(amount, currency)}</p>)}</div>
                <div><p className="text-xs font-semibold text-slate-500">{t.collections}</p>{Object.entries(row.collectionsByCurrency ?? {}).map(([currency, amount]) => <p className="mt-2 text-sm font-extrabold" dir="ltr" key={currency}>{formatCurrency(amount.net, currency)}</p>)}</div>
              </div>
            </article>)}
          </>}
        </section>
      )}

      {widgetShown('quick') && (
        <section {...widgetDrag.itemProps('quick')} className={`space-y-4 ${widgetShown('alerts') ? 'dash-cards-side' : ''} ${reorderFrame}`} style={orderOf('quick')}>
          <div className="flex items-center justify-between gap-3">
            <div><h2 className="text-lg font-extrabold text-slate-950">{t.quick}</h2><p className="mt-1 text-sm text-slate-500">{isArabic ? 'تظهر هنا الوظائف المتاحة وفق صلاحيات حسابك.' : 'Only actions granted to your account are shown here.'}</p></div>
            {customizing && dragHandle(t.dragWidget, widgetDrag.handleProps('quick'))}
          </div>
          {visibleActions.length ? <div className="dash-cards">
            {visibleActions.map((action, index) => {
              const Icon = action.icon;
              const figure = figures[action.id];
              return (
                <div {...quickDrag.itemProps(action.id)} className={`relative h-full ${customizing ? 'rounded-2xl data-[dragging=true]:opacity-70 data-[dragging=true]:ring-2 data-[dragging=true]:ring-slate-400' : ''}`} key={action.id}>
                  <BlurFade active={effectOn('blurFade')} className="h-full" delay={index * 0.04}>
                    <DashboardActionCard
                      chips={figure?.chips}
                      description={figure?.description ?? action.description}
                      footer={action.footer}
                      icon={<Icon aria-hidden="true" className="h-7 w-7" />}
                      onClick={() => openAction(action.id)}
                      section={action.id}
                      showArrow={false}
                      title={action.label}
                      value={figure?.value}
                    />
                  </BlurFade>
                  {customizing && (
                    <span className="absolute end-3 top-3 z-10">
                      {dragHandle(isArabic ? `اسحب لتحريك ${action.label}` : `Drag to move ${action.label}`, quickDrag.handleProps(action.id))}
                    </span>
                  )}
                </div>
              );
            })}
          </div> : <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">{isArabic ? 'لا توجد إجراءات متاحة لحسابك.' : 'No actions are available for your account.'}</p>}
        </section>
      )}

      {widgetShown('alerts') && (
        <aside {...widgetDrag.itemProps('alerts')} aria-label={widgetLabels.alerts} className={`scroll-mt-24 ${widgetShown('quick') ? 'dash-alerts-side' : ''} ${reorderFrame}`} id="dashboard-alerts" style={orderOf('alerts')}>
          <DashboardAlertsPanel
            dragHandle={customizing && dragHandle(t.dragWidget, widgetDrag.handleProps('alerts'))}
            isArabic={isArabic}
            items={alertItems}
            logo={readBrandingCache(localStorage).identity?.logo ?? null}
            onOpen={(route) => { window.location.hash = route; }}
            onTab={setAlertsTab}
            tab={alertsTab}
          />
        </aside>
      )}

      <section className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5" style={{ order: 10 }}>
        <Activity className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
        <p className="text-sm leading-7 text-slate-600">{isArabic ? 'تُعرض المؤشرات من واجهات النظام الحالية فقط. لا ينشئ هذا الملخص عمليات مالية أو قرارات دخول، وتظل قواعد العمل والصلاحيات ونطاق الفرع خاضعة للخادم.' : 'Indicators come only from existing system APIs. This overview does not create financial operations or access decisions; business rules, permissions and branch scope remain server-enforced.'}</p>
      </section>
    </div>
  );
}
