import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { Activity, AlertCircle, ArrowLeft, ChevronDown, ChevronUp, GripVertical, LoaderCircle, type LucideIcon } from 'lucide-react';
import { APP_ICONS } from '../../shared/ui/AppIcon';
import { apiRequest } from '../../api/client';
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
import { isEffectActive, useVisualEffects, type VisualEffectId } from '../../shared/visualEffectsPreference';
import ServicesDashboardCard from '../services/ServicesDashboardCard';
import DashboardGlobalSearch from './DashboardGlobalSearch';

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
type Destination = 'memberCreate' | 'members' | 'leads' | 'pos' | 'cash' | 'invoices' | 'audit' | 'reports' | 'import' | 'administration' | 'services' | 'serviceBookings';
type QuickActionId = Exclude<Destination, 'memberCreate' | 'services' | 'serviceBookings'>;
type Props = { isArabic: boolean; onNavigate: (destination: Destination) => void };
type WidgetId = 'reception' | 'attendance' | 'summary' | 'quick';
const WIDGET_IDS: WidgetId[] = ['reception', 'attendance', 'summary', 'quick'];
const QUICK_ACTION_IDS: QuickActionId[] = ['members', 'leads', 'pos', 'cash', 'invoices', 'audit', 'reports', 'import', 'administration'];

function readQuickActionPreferences(userId: string | undefined): Record<QuickActionId, boolean> {
  const defaults = Object.fromEntries(QUICK_ACTION_IDS.map((id) => [id, true])) as Record<QuickActionId, boolean>;
  if (!userId) return defaults;
  try {
    const raw = localStorage.getItem(`arimas.dashboard.quick-actions.v1.${userId}`);
    if (!raw) return defaults;
    const saved = JSON.parse(raw) as Partial<Record<QuickActionId, unknown>>;
    return Object.fromEntries(QUICK_ACTION_IDS.map((id) => [id, saved[id] !== false])) as Record<QuickActionId, boolean>;
  } catch {
    return defaults;
  }
}

function readWidgetPreferences(userId: string | undefined) {
  const defaults = { order: [...WIDGET_IDS], visible: { reception: true, attendance: true, summary: true, quick: true } };
  if (!userId) return defaults;
  try {
    const raw = localStorage.getItem(`arimas.dashboard.widgets.v1.${userId}`);
    if (!raw) return defaults;
    const saved = JSON.parse(raw) as { order?: unknown; visible?: Partial<Record<WidgetId, unknown>> };
    const savedOrder = Array.isArray(saved.order)
      ? [...new Set(saved.order.filter((id): id is WidgetId => WIDGET_IDS.includes(id as WidgetId)))]
      : [];
    const order = ['reception' as const, ...savedOrder.filter((id) => id !== 'reception')];
    return {
      order: [...order, ...WIDGET_IDS.filter((id) => !order.includes(id))],
      visible: {
        reception: saved.visible?.reception !== false,
        attendance: saved.visible?.attendance !== false,
        summary: saved.visible?.summary !== false,
        quick: saved.visible?.quick !== false,
      },
    };
  } catch {
    return defaults;
  }
}

const today = (timeZone?: string) => new Intl.DateTimeFormat('en-CA', timeZone ? { timeZone } : undefined).format(new Date());

export default function DashboardPage({ isArabic, onNavigate }: Props) {
  const auth = useAuth();
  const visualEffects = useVisualEffects(auth.user?.id);
  const effectOn = (effect: VisualEffectId) => isEffectActive(visualEffects.preference, effect, visualEffects.reducedMotion);
  const branchId = auth.branchId;
  const activeBranch = auth.branches.find((item) => item.id === branchId);
  const branchTimeZone = activeBranch?.timezone;
  const canViewReports = auth.hasPermission('report.view');
  const canCheckIn = auth.hasPermission('checkin.record');
  // REF-001: saving the friend needs lead.manage; finding the inviting member needs member.read.
  const canInvite = auth.hasPermission('lead.manage') && auth.hasPermission('member.read') && Boolean(auth.branchId);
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
  const [draggedWidget, setDraggedWidget] = useState<WidgetId | null>(null);
  const [attendanceRefreshKey, setAttendanceRefreshKey] = useState(0);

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
    localStorage.setItem(`arimas.dashboard.widgets.v1.${auth.user.id}`, JSON.stringify({ order: widgetOrder, visible: visibleWidgets }));
  }, [auth.user?.id, widgetOrder, visibleWidgets]);

  useEffect(() => {
    if (!auth.user?.id) return;
    localStorage.setItem(`arimas.dashboard.quick-actions.v1.${auth.user.id}`, JSON.stringify(quickActionVisibility));
  }, [auth.user?.id, quickActionVisibility]);

  function moveWidget(id: WidgetId, target: WidgetId) {
    if (id === target || id === 'reception' || target === 'reception') return;
    setWidgetOrder((current) => {
      const sourceIndex = current.indexOf(id);
      const targetIndex = current.indexOf(target);
      const next = current.filter((item) => item !== id);
      const insertionIndex = next.indexOf(target) + (sourceIndex < targetIndex ? 1 : 0);
      next.splice(insertionIndex < 0 ? next.length : insertionIndex, 0, id);
      return next;
    });
  }

  function widgetControls(id: WidgetId) {
    const index = widgetOrder.indexOf(id);
    return (
      <div className="flex items-center gap-1">
        <button aria-label={isArabic ? 'تحريك العنصر لأعلى' : 'Move widget up'} className="icon-button h-8 w-8" disabled={index <= (id === 'reception' ? 0 : 1)} onClick={() => { const target = widgetOrder[index - 1]; if (target) moveWidget(id, target); }} type="button"><ChevronUp className="h-4 w-4" /></button>
        <button aria-label={isArabic ? 'تحريك العنصر لأسفل' : 'Move widget down'} className="icon-button h-8 w-8" disabled={index < 0 || index >= widgetOrder.length - 1} onClick={() => { const target = widgetOrder[index + 1]; if (target) moveWidget(id, target); }} type="button"><ChevronDown className="h-4 w-4" /></button>
        <button aria-label={isArabic ? 'اسحب لتحريك العنصر' : 'Drag to move widget'} className="icon-button h-8 w-8 cursor-grab" draggable onDragStart={() => setDraggedWidget(id)} onDragEnd={() => setDraggedWidget(null)} type="button"><GripVertical className="h-4 w-4" /></button>
      </div>
    );
  }

  function widgetDropProps(id: WidgetId) {
    return {
      onDragOver: (event: DragEvent<HTMLElement>) => event.preventDefault(),
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        if (draggedWidget) moveWidget(draggedWidget, id);
        setDraggedWidget(null);
      },
    };
  }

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
    reception: isArabic ? 'الاستقبال وتسجيل الحضور' : 'Reception & check-in',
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
    layoutHelp: isArabic ? 'اسحب مقبض التحريك أو استخدم أزرار الأسهم لتغيير الترتيب. يُحفظ التخصيص لهذا المستخدم على هذا المتصفح.' : 'Drag the handle or use arrow buttons to reorder. Layout is saved for this user in this browser.',
    quickActionsTitle: isArabic ? 'تخصيص الإجراءات السريعة' : 'Customize quick actions',
    quickActionsHelp: isArabic ? 'اختر الإجراءات التي تريد ظهورها. لا يمكن إظهار إجراء لا تسمح به صلاحيات حسابك.' : 'Choose which permitted actions to show. Actions outside your permissions cannot be enabled here.',
    quickActionsReset: isArabic ? 'استعادة الإجراءات الافتراضية' : 'Reset quick actions',
  };

  const actions: { id: QuickActionId; label: string; description: string; icon: LucideIcon; allowed: boolean }[] = [
    { id: 'members', label: t.membersAction, description: isArabic ? 'البحث في ملفات الأعضاء وإدارة الاشتراكات' : 'Find member profiles and manage memberships', icon: APP_ICONS.members.icon, allowed: auth.hasPermission('member.read') },
    { id: 'leads', label: t.leads, description: isArabic ? 'متابعة الاستفسارات وتحويل العملاء' : 'Follow up enquiries and convert leads', icon: APP_ICONS.leads.icon, allowed: auth.hasPermission('lead.manage') },
    { id: 'pos', label: t.pos, description: isArabic ? 'بيع منتجات المتجر وتحصيل ثمنها' : 'Sell store products and take payment', icon: APP_ICONS.pos.icon, allowed: auth.hasPermission('pos.sell') && auth.hasPermission('product.read') },
    { id: 'cash', label: t.cash, description: isArabic ? 'جلسات الصندوق والمدفوعات والتحصيل' : 'Cash sessions, payments and collections', icon: APP_ICONS.cash.icon, allowed: auth.hasPermission('cash.session') || auth.hasPermission('payment.collect') },
    { id: 'invoices', label: t.invoices, description: isArabic ? 'مراجعة الفواتير الصادرة وطباعتها' : 'Review and print issued invoices', icon: APP_ICONS.invoices.icon, allowed: auth.hasPermission('invoice.read') },
    { id: 'audit', label: t.audit, description: isArabic ? 'مراجعة سجل الأحداث والتغييرات' : 'Review recorded events and changes', icon: APP_ICONS.audit.icon, allowed: auth.hasPermission('audit.read') },
    { id: 'reports', label: t.reports, description: isArabic ? 'عرض التقارير التشغيلية والمالية' : 'View operational and financial reports', icon: APP_ICONS.reports.icon, allowed: canViewReports },
    { id: 'import', label: t.import, description: isArabic ? 'استيراد الأعضاء مع المعاينة والتحقق' : 'Import members with validation preview', icon: APP_ICONS.import.icon, allowed: auth.hasPermission('import.run') },
    { id: 'administration', label: t.administration, description: isArabic ? 'إدارة الفروع والخطط والفريق' : 'Manage branches, plans and staff', icon: APP_ICONS.administration.icon, allowed: auth.hasPermission('branch.manage') || auth.hasPermission('plan.manage') || auth.hasPermission('staff.manage') || auth.hasPermission('staff.read') },
  ];
  const permittedActions = actions.filter((action) => action.allowed);
  const visibleActions = permittedActions.filter((action) => quickActionVisibility[action.id] !== false);
  const totals = summary?.total;
  const branchRows = summary?.branches ?? [];
  const hasMetrics = Boolean(totals || branchRows.length);

  return (
    <div className="flex flex-col gap-7">
      <WelcomeHero
        branchLabel={activeBranch ? `${t.branch}: ${activeBranch.name}` : t.noBranch}
        customize={customizeAllowed ? { label: t.customize, expanded: customizeOpen, onToggle: () => setCustomizeOpen((open) => !open) } : undefined}
        dateLabel={today(branchTimeZone)}
        greeting={`${t.greeting}، ${auth.user?.fullName || auth.user?.phone || ''}`}
        isArabic={isArabic}
      />

      {auth.hasPermission('member.read') && (
        <DashboardGlobalSearch branchId={branchId} isArabic={isArabic} />
      )}

      {/* DASH-QA-001: the "+" button opens the quick actions (add member today; expense and invite later). */}
      {(auth.hasPermission('member.write') || canInvite) && (
        <QuickAddMenu
          canAddMember={auth.hasPermission('member.write')}
          canInvite={canInvite}
          isArabic={isArabic}
          onAddMember={() => onNavigate('memberCreate')}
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
            <button className="text-sm font-bold text-slate-500" onClick={() => { setWidgetOrder([...WIDGET_IDS]); setVisibleWidgets({ reception: true, attendance: true, summary: true, quick: true }); }} type="button">{t.reset}</button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {WIDGET_IDS.filter((id) => (id !== 'reception' && id !== 'attendance') || canCheckIn).map((id) => (
              <label className="flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-sm font-semibold" key={id}>
                <input checked={visibleWidgets[id]} onChange={(event) => setVisibleWidgets((current) => ({ ...current, [id]: event.target.checked }))} type="checkbox" />
                {id === 'reception' ? t.reception : id === 'attendance' ? t.attendance : id === 'summary' ? t.today : t.quick}
              </label>
            ))}
          </div>
          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">{t.quickActionsTitle}</h3>
              <button className="text-sm font-bold text-slate-500" onClick={() => setQuickActionVisibility(Object.fromEntries(QUICK_ACTION_IDS.map((id) => [id, true])) as Record<QuickActionId, boolean>)} type="button">{t.quickActionsReset}</button>
            </div>
            <p className="mt-1 text-xs text-slate-500">{t.quickActionsHelp}</p>
            <fieldset aria-label={t.quickActionsTitle} className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {permittedActions.map((action) => (
                <label className="flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-sm font-semibold" key={action.id}>
                  <input checked={quickActionVisibility[action.id] !== false} onChange={(event) => setQuickActionVisibility((current) => ({ ...current, [action.id]: event.target.checked }))} type="checkbox" />
                  {action.label}
                </label>
              ))}
              {!permittedActions.length && <p className="text-sm text-slate-500">{isArabic ? 'لا توجد إجراءات متاحة وفق صلاحيات حسابك.' : 'No actions are available under your permissions.'}</p>}
            </fieldset>
          </div>
          <p className="mt-3 text-xs text-slate-500">{t.layoutHelp}</p>
        </section>
      )}

      {canCheckIn && visibleWidgets.reception && (
        <section {...widgetDropProps('reception')} className="scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5" id="dashboard-reception" style={{ order: widgetOrder.indexOf('reception') }}>
          <div className="mb-3 flex items-center justify-between gap-3 px-2">
            <h2 className="font-extrabold">{t.reception}</h2>

          </div>
          <ReceptionPage key={`registration-${branchId ?? 'no-branch'}`} isArabic={isArabic} mode="registration" onCheckInRecorded={() => setAttendanceRefreshKey((current) => current + 1)} />
        </section>
      )}

      {canCheckIn && visibleWidgets.attendance && (
        <section {...widgetDropProps('attendance')} className="scroll-mt-24" id="dashboard-attendance" style={{ order: widgetOrder.indexOf('attendance') }}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-lg font-extrabold text-slate-950">{t.attendance}</h2>
            {customizeAllowed && widgetControls('attendance')}
          </div>
          <ReceptionPage key={`attendance-${branchId ?? 'no-branch'}`} isArabic={isArabic} mode="activity" refreshKey={attendanceRefreshKey} />
        </section>
      )}

      {visibleWidgets.summary && (
        <section {...widgetDropProps('summary')} className="space-y-4" style={{ order: widgetOrder.indexOf('summary') }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-lg font-extrabold text-slate-950">{t.today}</h2><p className="mt-1 text-sm text-slate-500">{activeBranch?.name ?? ''}</p></div>
            <div className="flex items-center gap-2">
              {customizeAllowed && widgetControls('summary')}
            </div>
          </div>
          {!canViewReports ? <NoPermission isArabic={isArabic} /> : loading ? <p className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500" role="status"><LoaderCircle className="h-4 w-4 animate-spin" />{isArabic ? 'جارٍ تحميل مؤشرات اليوم…' : "Loading today's indicators…"}</p> : error ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800" role="alert"><span className="flex items-center gap-2"><AlertCircle className="h-4 w-4" />{error}</span><button className="font-bold underline" onClick={() => void loadSummary()} type="button">{t.retry}</button></div> : !hasMetrics ? <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">{t.noData}</p> : <>
            {totals && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {/* UI-FX-01: Magic UI effects, each on its own switch in Settings > brand and identity > motion effects. */}
              {([[t.allowed, totals.checkInsAllowed], [t.denied, totals.checkInsDenied], [t.members, totals.newMembers], [t.subscriptions, totals.newSubscriptions]] as const).map(([label, value], index) => <BlurFade active={effectOn('blurFade')} className="h-full" delay={index * 0.06} key={label}><article className="relative h-full overflow-hidden rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-3xl font-black tabular-nums text-slate-950"><NumberTicker active={effectOn('numberTicker')} value={value} /></p><BorderBeam active={effectOn('borderBeam')} delay={index * 2} /></article></BlurFade>)}
            </div>}
            {branchRows.map((row) => <article className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5" key={row.branch.id}>
              <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-extrabold">{row.branch.name} · {row.branch.code}</h3><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{row.branch.currency}</span></div>
              {!totals && <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[[t.allowed, row.checkInsAllowed], [t.denied, row.checkInsDenied], [t.members, row.newMembers], [t.subscriptions, row.newSubscriptions]].map(([label, value]) => <div className="rounded-xl bg-slate-50 p-3" key={label}><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-black tabular-nums">{value}</p></div>)}
              </div>}
              <div className="grid gap-4 sm:grid-cols-2">
                <div><p className="text-xs font-semibold text-slate-500">{t.revenue}</p>{Object.entries(row.revenueByCurrency ?? {}).map(([currency, amount]) => <p className="mt-2 text-sm font-extrabold" dir="ltr" key={currency}>{amount} {currency}</p>)}</div>
                <div><p className="text-xs font-semibold text-slate-500">{t.collections}</p>{Object.entries(row.collectionsByCurrency ?? {}).map(([currency, amount]) => <p className="mt-2 text-sm font-extrabold" dir="ltr" key={currency}>{amount.net} {currency}</p>)}</div>
              </div>
            </article>)}
          </>}
        </section>
      )}

      {visibleWidgets.quick && (
        <section {...widgetDropProps('quick')} className="space-y-4" style={{ order: widgetOrder.indexOf('quick') }}>
          <div className="flex items-center justify-between gap-3">
            <div><h2 className="text-lg font-extrabold text-slate-950">{t.quick}</h2><p className="mt-1 text-sm text-slate-500">{isArabic ? 'تظهر هنا الوظائف المتاحة وفق صلاحيات حسابك.' : 'Only actions granted to your account are shown here.'}</p></div>
            {customizeAllowed && widgetControls('quick')}
          </div>
          {visibleActions.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {visibleActions.map((action, index) => {
              const Icon = action.icon;
              return <BlurFade active={effectOn('blurFade')} className="h-full" delay={index * 0.04} key={action.id}><button data-section={action.id} className="group flex h-full min-h-28 w-full items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5 text-start transition hover:border-slate-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500" onClick={() => onNavigate(action.id)} type="button"><span className="dashboard-action-icon grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700"><Icon className="h-6 w-6" aria-hidden="true" /></span><span className="min-w-0 flex-1"><span className="block font-bold text-slate-900">{action.label}</span><span className="mt-1 block text-sm leading-6 text-slate-500">{action.description}</span></span><ArrowLeft className="mt-1 h-4 w-4 shrink-0 text-slate-400 transition group-hover:-translate-x-1 rtl:rotate-0 ltr:rotate-180" aria-hidden="true" /></button></BlurFade>;
            })}
          </div> : <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">{isArabic ? 'لا توجد إجراءات متاحة لحسابك.' : 'No actions are available for your account.'}</p>}
        </section>
      )}

      {/* SRV-01/02: services and bookings cards; each hidden while services are off, the owner hid it in Settings,
          or the account may not open its page. */}
      <ServicesDashboardCard isArabic={isArabic} onOpen={onNavigate} />

      <section className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5" style={{ order: 10 }}>
        <Activity className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
        <p className="text-sm leading-7 text-slate-600">{isArabic ? 'تُعرض المؤشرات من واجهات النظام الحالية فقط. لا ينشئ هذا الملخص عمليات مالية أو قرارات دخول، وتظل قواعد العمل والصلاحيات ونطاق الفرع خاضعة للخادم.' : 'Indicators come only from existing system APIs. This overview does not create financial operations or access decisions; business rules, permissions and branch scope remain server-enforced.'}</p>
      </section>
    </div>
  );
}
