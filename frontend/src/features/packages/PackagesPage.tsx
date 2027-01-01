import { EmptyState } from '../../shared/ui/Primitives';
import { visitDaysLimitText, visitDaysPeriodName } from '../../shared/visitDays';
import { PageIcon } from '../../shared/ui/PageIcon';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppIcon } from '../../shared/ui/AppIcon';
import { LoaderCircle, Plus } from 'lucide-react';
import { Tags, AlertCircle, CalendarDays, Printer, Copy, Eye, Pencil, Snowflake, Ticket } from '../../shared/ui/solidGlyphs';
import { FilterBar, SearchField } from '../../shared/ui/SearchField';
import { ApiError } from '../../api/client';
import { formatAmount, formatCurrency } from '../../shared/formatters';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { useAuth } from '../../auth/AuthProvider';
import Modal from '../../shared/ui/Modal';
import PackageForm, { type PackageFormMode } from './PackageForm';
import CounterPanel from '../shared/CounterPanel';
import type { CounterCardSetting } from '../shared/counterCustomizationApi';
import { averagePrice, packagesApi, priceListHtml, type Package, type PackageAccess, type PackageType } from './packagesApi';

type Props = { isArabic: boolean; startInCreate?: boolean; navigationRequest?: number; onCreateDone?: () => void };
type View = { kind: 'list' } | PackageFormMode;
type StatusFilter = 'all' | 'active' | 'inactive';
type OwnershipFilter = 'all' | 'branch' | 'organization';

const messageOf = (error: unknown, fallback: string) => (error instanceof ApiError || error instanceof Error ? error.message : fallback);
const metricColors: Record<string, string> = { slate: 'bg-slate-100 text-slate-700', blue: 'bg-blue-100 text-blue-800', cyan: 'bg-cyan-100 text-cyan-800', teal: 'bg-teal-100 text-teal-800', green: 'bg-green-100 text-green-800', amber: 'bg-amber-100 text-amber-800', orange: 'bg-orange-100 text-orange-800', rose: 'bg-rose-100 text-rose-800', violet: 'bg-violet-100 text-violet-800' };
const metricShapes: Record<string, string> = { 'rounded-xl': 'rounded-xl', 'rounded-2xl': 'rounded-2xl', 'rounded-3xl': 'rounded-3xl', 'rounded-full': 'rounded-full' };

// «الباقات»: the subscription plans under their new name, as a Bento workspace. Same API and permission
// (plan.manage). The server checks plan.manage; the branch-ownership check for edits is a separate
// backend change (see PKG-01 doc). Hiding a button here is not authorization.
export default function PackagesPage({ isArabic, startInCreate = false, navigationRequest = 0, onCreateDone }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const branch = auth.branches.find((item) => item.id === branchId);
  const canManage = auth.hasPermission('plan.manage');
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;
  const requestVersion = useRef(0);
  const statsOptionsRef = useRef<{ period: string; dataScope: string; periodFrom?: string; periodTo?: string }>({ period: 'all', dataScope: 'currentBranch' });

  const [packages, setPackages] = useState<Package[]>([]);
  const [serverStats, setServerStats] = useState<Awaited<ReturnType<typeof packagesApi.stats>> | null>(null);
  const [counterSettings, setCounterSettings] = useState<CounterCardSetting[]>([]);
  const [typesOpen, setTypesOpen] = useState(false);
  const [typeRows, setTypeRows] = useState<PackageType[]>([]);
  const [typeDrafts, setTypeDrafts] = useState<Record<string, { name: string; sortOrder: number }>>({});
  const [typeName, setTypeName] = useState('');
  const [typeBusy, setTypeBusy] = useState(false);
  const [archiving, setArchiving] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const [view, setView] = useState<View>(startInCreate ? { kind: 'create' } : { kind: 'list' });
  const [preview, setPreview] = useState<Package | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [ownership, setOwnership] = useState<OwnershipFilter>('all');

  const t = {
    eyebrow: isArabic ? 'العضويات والاشتراكات' : 'Membership',
    title: isArabic ? 'الباقات' : 'Packages',
    subtitle: isArabic ? 'إدارة باقات الاشتراك: المدة والجلسات والتجميد ونطاق الوصول والأسعار.' : 'Manage subscription packages: duration, sessions, freeze, access and prices.',
    create: isArabic ? 'إنشاء باقة' : 'Create package',
    manageTypes: isArabic ? 'أنواع الباقات' : 'Package types',
    createType: isArabic ? 'إضافة نوع' : 'Add type',
    updateType: isArabic ? 'حفظ التعديل' : 'Save changes',
    typeName: isArabic ? 'اسم النوع' : 'Type name',
    noType: isArabic ? 'بدون نوع' : 'No type',
    archived: isArabic ? 'مؤرشفة' : 'Archived',
    inApp: isArabic ? 'ظاهرة في التطبيق' : 'Shown in app',
    archive: isArabic ? 'أرشفة' : 'Archive',
    unarchive: isArabic ? 'استعادة' : 'Restore',
    archiveConfirm: isArabic ? 'أرشفة هذه الباقة؟' : 'Archive this package?', archiveConfirmText: isArabic ? 'لن تظهر للبيع أو في التطبيق.' : 'It will no longer be available for sale or in the app.', archiveConfirmButton: isArabic ? 'أرشفة' : 'Archive',
    sold: isArabic ? 'مبيعات الفرع' : 'Sold at branch',
    activeSubscriptions: isArabic ? 'اشتراكات نشطة' : 'Active subscriptions',
    activeMembers: isArabic ? 'أعضاء نشطون' : 'Active members',
    remainingSessions: isArabic ? 'الجلسات المتبقية' : 'Remaining sessions',
    seatsLeft: isArabic ? 'المقاعد المتبقية' : 'Seats left',
    print: isArabic ? 'طباعة قائمة الأسعار' : 'Print price list',
    retry: isArabic ? 'إعادة المحاولة' : 'Retry',
    loading: isArabic ? 'جارٍ تحميل الباقات…' : 'Loading packages…',
    empty: isArabic ? 'لا توجد باقات متاحة لهذا الفرع.' : 'No packages are available for this branch.',
    noMatch: isArabic ? 'لا توجد باقات تطابق البحث أو الفلاتر.' : 'No packages match the search or filters.',
    selectBranch: isArabic ? 'اختر فرعًا أولاً لعرض باقاته.' : 'Select a branch to view its packages.',
    total: isArabic ? 'إجمالي الباقات' : 'Total packages',
    activeCount: isArabic ? 'الباقات النشطة' : 'Active',
    inactiveCount: isArabic ? 'الباقات غير النشطة' : 'Inactive',
    average: isArabic ? 'متوسط سعر الباقات' : 'Average price',
    averageHelp: isArabic ? 'بسعر البيع في الفرع الحالي، للباقات النشطة وغير النشطة' : 'At the current branch sale price, active and inactive packages',
    searchLabel: isArabic ? 'بحث بالاسم أو السعر' : 'Search by name or price',
    status: isArabic ? 'الحالة' : 'Status',
    all: isArabic ? 'الكل' : 'All',
    active: isArabic ? 'نشطة' : 'Active',
    inactive: isArabic ? 'غير نشطة' : 'Inactive',
    ownership: isArabic ? 'الملكية' : 'Ownership',
    branchOwned: isArabic ? 'خاصة بالفرع' : 'Branch packages',
    orgOwned: isArabic ? 'عامة للمؤسسة' : 'Organization-wide',
    days: isArabic ? 'يوم' : 'days',
    sessions: (n: number | null) => (n === null ? (isArabic ? 'جلسات غير محدودة' : 'Unlimited sessions') : isArabic ? `${n} جلسة` : `${n} sessions`),
    freeze: (n: number) => (isArabic ? `تجميد حتى ${n} يوم` : `Freeze up to ${n} days`),
    salePrice: isArabic ? 'سعر البيع في الفرع' : 'Branch sale price',
    basePrice: isArabic ? 'السعر الأساسي' : 'Base price',
    noPrice: isArabic ? 'لا يوجد سعر صالح لعملة هذا الفرع.' : 'No valid price for this branch currency.',
    toggle: (name: string) => (isArabic ? `تفعيل الباقة: ${name}` : `Package active: ${name}`),
    preview: (name: string) => (isArabic ? `معاينة: ${name}` : `Preview: ${name}`),
    edit: (name: string) => (isArabic ? `تعديل: ${name}` : `Edit: ${name}`),
    duplicate: (name: string) => (isArabic ? `تكرار: ${name}` : `Duplicate: ${name}`),
    activated: isArabic ? 'تم تفعيل الباقة.' : 'Package activated.',
    deactivated: isArabic ? 'تم إيقاف الباقة؛ لن تُباع لاشتراكات جديدة.' : 'Package deactivated; it will not be sold to new subscriptions.',
    close: isArabic ? 'إغلاق' : 'Close',
    access: isArabic ? 'نطاق الوصول' : 'Access',
    owner: isArabic ? 'الملكية' : 'Ownership',
    duration: isArabic ? 'المدة' : 'Duration',
    branchPrices: isArabic ? 'أسعار الفروع' : 'Branch prices',
    priceListTitle: isArabic ? 'قائمة أسعار الباقات' : 'Package price list',
    printHeaders: (isArabic ? ['الباقة', 'المدة', 'الجلسات', 'السعر'] : ['Package', 'Duration', 'Sessions', 'Price']) as [string, string, string, string],
    printBlocked: isArabic ? 'منع المتصفح فتح نافذة الطباعة. اسمح بالنوافذ المنبثقة ثم أعد المحاولة.' : 'The browser blocked the print window. Allow pop-ups and try again.',
    nothingToPrint: isArabic ? 'لا توجد باقات نشطة بسعر صالح في هذا الفرع.' : 'No active packages with a valid price at this branch.',
  };
  const accessLabel = (value: PackageAccess) => ({
    HOME_BRANCH: isArabic ? 'الفرع الأساسي للعضو' : 'Member home branch',
    SELECTED_BRANCHES: isArabic ? 'فروع محددة' : 'Selected branches',
    ALL_BRANCHES: isArabic ? 'كل الفروع' : 'All branches',
  })[value];

  // A quiet reload (LIVE-SYNC-01) keeps the list and figures on screen and never cancels a reload the
  // staff member started; its failure leaves them as they are.
  const load = useCallback(async (quiet = false) => {
    if (activeBranch.current !== branchId) return;
    if (!canManage || !branchId) {
      setPackages([]);
      setLoading(false);
      return;
    }
    const version = quiet ? requestVersion.current : ++requestVersion.current;
    if (!quiet) {
      setLoading(true);
      setError(null);
      setServerStats(null);
    }
    try {
      const [result, statsResult] = await Promise.all([
        packagesApi.list(branchId),
        packagesApi.stats(branchId, statsOptionsRef.current).catch(() => null),
      ]);
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setPackages(result);
      setServerStats(statsResult);
      if (quiet) setError(null);
    } catch (cause) {
      if (quiet) throw cause;
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setError(messageOf(cause, isArabic ? 'تعذر تحميل الباقات.' : 'Could not load packages.'));
    } finally {
      if (!quiet && version === requestVersion.current && activeBranch.current === branchId) setLoading(false);
    }
  }, [branchId, canManage, isArabic]);

  useEffect(() => {
    activeBranch.current = branchId;
    requestVersion.current += 1;
    void load();
    return () => { requestVersion.current += 1; };
  }, [branchId, load]);

  // Every click on «إضافة باقة» opens the form and every click on «قائمة الباقات» returns to the list,
  // even when the page is already showing.
  // Leaving a form this way also reloads, because branch prices are saved immediately in the edit view.
  const viewKind = useRef(view.kind);
  viewKind.current = view.kind;
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    if (viewKind.current !== 'list') void loadRef.current();
    setView(startInCreate ? { kind: 'create' } : { kind: 'list' });
  }, [startInCreate, navigationRequest]);

  // LIVE-SYNC-01: the list refreshes itself; never while a package form is open.
  useAutoRefresh(() => load(true), { enabled: !loading && view.kind === 'list' });

  const canEdit = (pkg: Package) => auth.isOwner || pkg.branchId === branchId;

  async function openTypes() {
    setError(null);
    try {
      const rows = await packagesApi.types();
      setTypeRows(rows);
      setTypeDrafts(Object.fromEntries(rows.map((type) => [type.id, { name: type.name, sortOrder: type.sortOrder }])));
      setTypesOpen(true);
    } catch (cause) {
      setError(messageOf(cause, isArabic ? 'تعذر تحميل أنواع الباقات.' : 'Could not load package types.'));
    }
  }

  async function saveType() {
    const name = typeName.trim();
    if (!name) return;
    setTypeBusy(true);
    setError(null);
    try {
      await packagesApi.createType({ name });
      setTypeName('');
      const rows = await packagesApi.types();
      setTypeRows(rows);
      setTypeDrafts(Object.fromEntries(rows.map((type) => [type.id, { name: type.name, sortOrder: type.sortOrder }])));
      setNotice(isArabic ? 'تم إنشاء نوع الباقة.' : 'Package type created.');
    } catch (cause) {
      setError(messageOf(cause, isArabic ? 'تعذر حفظ نوع الباقة.' : 'Could not save package type.'));
    } finally {
      setTypeBusy(false);
    }
  }

  async function saveTypeDetails(type: PackageType) {
    const draft = typeDrafts[type.id] ?? { name: type.name, sortOrder: type.sortOrder };
    setTypeBusy(true);
    setError(null);
    try {
      await packagesApi.updateType(type.id, { name: draft.name.trim(), sortOrder: draft.sortOrder });
      const rows = await packagesApi.types();
      setTypeRows(rows);
      setTypeDrafts(Object.fromEntries(rows.map((item) => [item.id, { name: item.name, sortOrder: item.sortOrder }])));
      setNotice(isArabic ? 'تم تحديث نوع الباقة.' : 'Package type updated.');
      void load();
    } catch (cause) {
      setError(messageOf(cause, isArabic ? 'تعذر حفظ نوع الباقة.' : 'Could not save package type.'));
    } finally {
      setTypeBusy(false);
    }
  }

  async function toggleType(type: PackageType) {
    setTypeBusy(true);
    setError(null);
    try {
      await packagesApi.updateType(type.id, { isActive: !type.isActive });
      const rows = await packagesApi.types();
      setTypeRows(rows);
      setTypeDrafts(Object.fromEntries(rows.map((item) => [item.id, { name: item.name, sortOrder: item.sortOrder }])));
      void load();
    } catch (cause) {
      setError(messageOf(cause, isArabic ? 'تعذر تحديث نوع الباقة.' : 'Could not update package type.'));
    } finally {
      setTypeBusy(false);
    }
  }

  async function archivePackage(pkg: Package) {
    if (!pkg.archivedAt && !(await askConfirm({ title: t.archiveConfirm, message: t.archiveConfirmText, tone: 'danger', confirmLabel: t.archiveConfirmButton }))) return;
    setArchiving(pkg.id);
    setError(null);
    try {
      const updated = pkg.archivedAt ? await packagesApi.unarchive(pkg.id) : await packagesApi.archive(pkg.id);
      setPackages((items) => items.map((item) => item.id === pkg.id ? { ...item, isActive: updated.isActive, archivedAt: updated.archivedAt } : item));
      setNotice(pkg.archivedAt ? (isArabic ? 'تمت استعادة الباقة.' : 'Package restored.') : (isArabic ? 'تمت أرشفة الباقة.' : 'Package archived.'));
      void load();
    } catch (cause) {
      setError(messageOf(cause, isArabic ? 'تعذر أرشفة الباقة.' : 'Could not archive package.'));
    } finally {
      setArchiving(null);
    }
  }

  async function toggleActive(pkg: Package) {
    setToggling(pkg.id);
    setError(null);
    setNotice(null);
    try {
      const updated = await packagesApi.update(pkg.id, { isActive: !pkg.isActive });
      // The PATCH response has no branch context (priceAtBranch is null), so only the status is taken from it.
      setPackages((list) => list.map((item) => (item.id === pkg.id ? { ...item, isActive: updated.isActive } : item)));
      setNotice(updated.isActive ? t.activated : t.deactivated);
    } catch (cause) {
      setError(messageOf(cause, isArabic ? 'تعذر تنفيذ العملية.' : 'The operation failed.'));
    } finally {
      setToggling(null);
    }
  }

  function printPriceList() {
    const rows = packages
      .filter((item) => item.isActive && item.priceAtBranch)
      .map((item) => ({
        name: item.name,
        days: `${item.durationDays} ${t.days}`,
        sessions: t.sessions(item.sessions),
        price: formatCurrency(item.priceAtBranch?.price ?? '', item.priceAtBranch?.currency ?? ''),
      }));
    if (rows.length === 0) {
      setNotice(t.nothingToPrint);
      return;
    }
    const popup = window.open('', '_blank');
    if (!popup) {
      setError(t.printBlocked);
      return;
    }
    popup.opener = null;
    popup.document.write(priceListHtml({
      title: t.priceListTitle, branchName: branch?.name ?? '', isArabic, rows, headers: t.printHeaders,
      printedAt: new Date().toLocaleString(isArabic ? 'ar' : 'en'),
    }));
    popup.document.close();
    popup.focus();
    popup.print();
  }

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return packages.filter((item) => {
      if (status === 'active' && !item.isActive) return false;
      if (status === 'inactive' && item.isActive) return false;
      if (ownership === 'branch' && !item.branchId) return false;
      if (ownership === 'organization' && item.branchId) return false;
      if (!needle) return true;
      return item.name.toLowerCase().includes(needle) || item.price.includes(needle) || (item.priceAtBranch?.price ?? '').includes(needle);
    });
  }, [ownership, packages, search, status]);

  const stats = useMemo(() => ({
    total: serverStats?.totalPlans ?? packages.length,
    active: serverStats?.activePlanCount ?? packages.filter((item) => item.isActive && !item.archivedAt).length,
    inactive: serverStats?.inactivePlanCount ?? packages.filter((item) => !item.isActive && !item.archivedAt).length,
    average: branch?.currency ? averagePrice(packages, branch.currency) : null,
    sold: serverStats?.items.reduce((sum, item) => sum + item.sold, 0) ?? 0,
    activeSubscriptions: serverStats?.items.reduce((sum, item) => sum + item.active, 0) ?? 0,
    activeMembers: serverStats?.items.reduce((sum, item) => sum + item.activeMembers, 0) ?? 0,
    remainingSessions: serverStats?.items.some((item) => item.remainingSessions === null) ? null : serverStats?.items.reduce((sum, item) => sum + (item.remainingSessions ?? 0), 0) ?? 0,
    seatsLeft: serverStats?.items.length && serverStats.items.every((item) => item.seatsLeft !== null) ? serverStats.items.reduce((sum, item) => sum + (item.seatsLeft ?? 0), 0) : null,
  }), [branch?.currency, packages, serverStats]);

  if (!canManage) return null;

  if (view.kind !== 'list') {
    return (
      <PackageForm
        isArabic={isArabic}
        key={view.kind === 'edit' ? view.pkg.id : view.from?.id ?? 'new'}
        mode={view}
        onCancel={() => {
          // Branch prices are saved immediately in the edit view, so reload even after a cancel.
          setView({ kind: 'list' });
          onCreateDone?.();
          void load();
        }}
        onSaved={(message) => {
          setView({ kind: 'list' });
          setNotice(message);
          onCreateDone?.();
          void load();
        }}
      />
    );
  }

  return (
    <div className="grid gap-5" dir={isArabic ? 'rtl' : 'ltr'}>
      <header className="grid gap-4 rounded-2xl border border-slate-800 bg-linear-to-br from-slate-950 via-slate-900 to-slate-800 p-5 text-white sm:p-7 md:grid-cols-[1fr_auto] md:items-center">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-400"><AppIcon iconClassName="h-4 w-4" name="plans" variant="duotone" />{t.eyebrow}</p>
          <h1 className="mt-1 text-3xl font-black"><PageIcon name="plans" />{t.title}</h1>
          <p className="mt-2 max-w-[60ch] text-sm leading-7 text-slate-400">{t.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="inline-flex min-h-11 items-center gap-2 rounded-[14px] bg-white px-4 text-sm font-extrabold text-slate-950 hover:bg-slate-100 disabled:opacity-60" disabled={!branchId} onClick={() => setView({ kind: 'create' })} type="button">
            <Plus aria-hidden="true" className="h-[18px] w-[18px]" />{t.create}
          </button>
          {auth.isOwner && <button className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border border-slate-600 px-4 text-sm font-extrabold text-white hover:bg-slate-800" onClick={() => void openTypes()} type="button">{t.manageTypes}</button>}
          <button className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border border-slate-600 px-4 text-sm font-extrabold text-white hover:bg-slate-800 disabled:opacity-60" disabled={loading || packages.length === 0} onClick={printPriceList} type="button">
            <Printer aria-hidden="true" className="h-[18px] w-[18px]" />{t.print}
          </button>        </div>
      </header>

      {error && (
        <div className="flex flex-wrap items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">
          <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />{error}
          <button className="ms-auto font-bold underline" onClick={() => void load()} type="button">{t.retry}</button>
        </div>
      )}
      {notice && <p className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-800" role="status">{notice}</p>}
      {!branch && <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800" role="status">{t.selectBranch}</p>}

      <CounterPanel
        page="packages"
        isArabic={isArabic}
        onOptionsChange={(options) => {
          const previous = statsOptionsRef.current;
          const changed = previous.period !== options.period
            || previous.dataScope !== options.dataScope
            || (previous.periodFrom ?? '') !== (options.periodFrom ?? '')
            || (previous.periodTo ?? '') !== (options.periodTo ?? '');
          statsOptionsRef.current = options;
          if (changed) void load();
        }}
        onSettingsChange={setCounterSettings}
        counters={[
          { key: 'total', label: isArabic ? 'إجمالي الباقات' : 'Total packages', value: String(stats.total) },
          { key: 'active', label: isArabic ? 'الباقات النشطة' : 'Active packages', value: String(stats.active) },
          { key: 'inactive', label: isArabic ? 'الباقات غير النشطة' : 'Inactive packages', value: String(stats.inactive) },
          { key: 'archived', label: t.archived, value: serverStats ? String(serverStats.archivedCount) : '—' },
          { key: 'inApp', label: t.inApp, value: serverStats ? String(serverStats.inAppCount) : '—' },
          { key: 'averagePrice', label: t.average, value: stats.average ? formatCurrency(stats.average, branch?.currency ?? '') : '—', help: t.averageHelp },
          { key: 'sold', label: t.sold, value: serverStats ? String(stats.sold) : '—' },
          { key: 'activeSubscriptions', label: t.activeSubscriptions, value: serverStats ? String(stats.activeSubscriptions) : '—' },
          { key: 'activeMembers', label: t.activeMembers, value: serverStats ? String(stats.activeMembers) : '—' },
          { key: 'remainingSessions', label: t.remainingSessions, value: !serverStats ? '—' : stats.remainingSessions === null ? (isArabic ? 'غير محدود' : 'Unlimited') : String(stats.remainingSessions) },
          { key: 'seatsLeft', label: t.seatsLeft, value: !serverStats || stats.seatsLeft === null ? '—' : String(stats.seatsLeft) },
        ]}
      />

      <FilterBar activeCount={(search ? 1 : 0) + (status !== 'all' ? 1 : 0) + (ownership !== 'all' ? 1 : 0)} label={isArabic ? 'البحث والفلاتر' : 'Search and filters'} onReset={() => { setSearch(''); setStatus('all'); setOwnership('all'); }} resetLabel={isArabic ? 'مسح الفلاتر' : 'Clear filters'}>
        <SearchField clearLabel={isArabic ? 'مسح البحث' : 'Clear search'} label={t.searchLabel} onChange={setSearch} value={search} />
        <label className="grid gap-1 text-xs font-bold text-slate-500">{t.status}
          <select className="form-control" onChange={(event) => setStatus(event.target.value as StatusFilter)} value={status}>
            <option value="all">{t.all}</option><option value="active">{t.active}</option><option value="inactive">{t.inactive}</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs font-bold text-slate-500">{t.ownership}
          <select className="form-control" onChange={(event) => setOwnership(event.target.value as OwnershipFilter)} value={ownership}>
            <option value="all">{t.all}</option><option value="branch">{t.branchOwned}</option><option value="organization">{t.orgOwned}</option>
          </select>
        </label>
      </FilterBar>

      {loading && <p className="flex items-center gap-2 text-sm text-slate-500" role="status"><LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />{t.loading}</p>}
      {!loading && !error && packages.length === 0 && branch && <EmptyState action={<button className="primary-button" onClick={() => setView({ kind: 'create' })} type="button">{isArabic ? 'أضف أول باقة' : 'Add the first package'}</button>} icon={<Tags className="h-6 w-6" />}>{t.empty}</EmptyState>}
      {!loading && packages.length > 0 && filtered.length === 0 && <EmptyState icon={<Tags className="h-6 w-6" />}>{t.noMatch}</EmptyState>}

      <section aria-label={t.title} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((pkg) => (
          <article className={`grid gap-4 rounded-2xl border bg-white p-5 shadow-sm ${pkg.isActive ? 'border-slate-200' : 'border-slate-200 opacity-75'}`} data-testid={`plan-card-${pkg.id}`} key={pkg.id}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="truncate text-lg font-black text-slate-950">{pkg.name}</h3>
                <p className="mt-1 flex flex-wrap gap-1.5 text-xs">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-bold text-slate-700">{pkg.branchId ? t.branchOwned : t.orgOwned}</span>
                  {pkg.typeName && <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700">{pkg.typeName}</span>}
                  {pkg.showInApp && <span className="rounded-full bg-sky-50 px-2 py-0.5 font-bold text-sky-700">{t.inApp}</span>}
                  {pkg.archivedAt && <span className="rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-800">{t.archived}</span>}
                  <StatusBadge tone={pkg.isActive ? 'success' : 'neutral'}>{pkg.isActive ? t.active : t.inactive}</StatusBadge>
                </p>
              </div>
              {canEdit(pkg) && !pkg.archivedAt && (
                <button
                  aria-checked={pkg.isActive}
                  aria-label={t.toggle(pkg.name)}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${pkg.isActive ? 'bg-emerald-600' : 'bg-slate-300'}`}
                  disabled={toggling !== null}
                  onClick={() => void toggleActive(pkg)}
                  role="switch"
                  type="button"
                >
                  <span aria-hidden="true" className={`absolute top-1 size-5 rounded-full bg-white shadow transition-all ${pkg.isActive ? 'start-6' : 'start-1'}`} />
                </button>
              )}
            </div>

            <div>
              {pkg.priceAtBranch ? (
                <>
                  <p className="text-xs font-bold text-slate-500">{t.salePrice}</p>
                  <p className="text-2xl font-black text-slate-950" dir="ltr">{formatAmount(pkg.priceAtBranch.price)} <span className="text-sm font-bold text-slate-500">{pkg.priceAtBranch.currency}</span></p>
                  {pkg.priceAtBranch.price !== pkg.price && <p className="text-xs text-slate-500">{t.basePrice}: <bdi dir="ltr">{formatCurrency(pkg.price, pkg.currency)}</bdi></p>}
                </>
              ) : <p className="text-sm font-bold text-amber-700">{t.noPrice}</p>}
            </div>

            <ul className="grid grid-cols-2 gap-2 text-sm text-slate-700">
              <li className="flex items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-2"><CalendarDays aria-hidden="true" className="h-4 w-4 text-slate-400" />{pkg.durationDays} {t.days}</li>
              <li className="flex items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-2"><Ticket aria-hidden="true" className="h-4 w-4 text-slate-400" />{t.sessions(pkg.sessions)}</li>
              <li className="col-span-2 flex items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-2"><Snowflake aria-hidden="true" className="h-4 w-4 text-slate-400" />{t.freeze(pkg.maxFreezeDays)} · {accessLabel(pkg.access)}</li>
              {/* PKG-DAYS-01 */}
              {pkg.visitDaysLimit && pkg.visitDaysPeriod && <li className="col-span-2 flex items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-2"><CalendarDays aria-hidden="true" className="h-4 w-4 text-slate-400" />{visitDaysLimitText(pkg.visitDaysLimit, pkg.visitDaysPeriod, isArabic)}</li>}
              {/* SRV-01: free services the package includes. */}
              {(pkg.includedServices?.length ?? 0) > 0 && (
                <li className="col-span-2 rounded-xl bg-emerald-50 px-3 py-2 text-emerald-800">
                  {(isArabic ? 'يشمل: ' : 'Includes: ') + pkg.includedServices!.map((s) => `${s.name} ×${s.quantity}`).join(isArabic ? '، ' : ', ')}
                </li>
              )}
            </ul>

            {serverStats?.items.find((item) => item.planId === pkg.id) && (() => {
              const stat = serverStats.items.find((item) => item.planId === pkg.id)!;
              const labels: Record<string, string> = { sold: t.sold, activeSubscriptions: t.activeSubscriptions, activeMembers: t.activeMembers, remainingSessions: t.remainingSessions, seatsLeft: t.seatsLeft };
              const values: Record<string, string> = {
                sold: String(stat.sold),
                activeSubscriptions: String(stat.active),
                activeMembers: String(stat.activeMembers),
                remainingSessions: stat.remainingSessions === null ? (isArabic ? 'غير محدود' : 'Unlimited') : String(stat.remainingSessions),
                seatsLeft: !stat.seatsLeftAvailable ? '—' : stat.seatsLeft === null ? (isArabic ? 'غير محدود' : 'Unlimited') : String(stat.seatsLeft),
              };
              const metrics = counterSettings.filter((item) => item.visible && Object.prototype.hasOwnProperty.call(labels, item.key)).sort((a, b) => a.sortOrder - b.sortOrder);
              return <div className="flex flex-wrap gap-1.5">{metrics.map((item) => <span key={item.key} className={`px-2 py-1 text-[11px] font-semibold ${metricColors[item.color] ?? metricColors.slate} ${metricShapes[item.shape ?? 'rounded-2xl'] ?? metricShapes['rounded-2xl']} ${item.size === 'lg' ? 'text-sm' : item.size === 'sm' ? 'text-[10px]' : ''}`}>{item.label || labels[item.key]}: {values[item.key]}</span>)}</div>;
            })()}
            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
              <button aria-label={t.preview(pkg.name)} className="icon-button" onClick={() => setPreview(pkg)} type="button"><Eye aria-hidden="true" className="h-4 w-4" /></button>
              {canEdit(pkg) && !pkg.archivedAt && <button aria-label={t.edit(pkg.name)} className="icon-button" onClick={() => setView({ kind: 'edit', pkg })} type="button"><Pencil aria-hidden="true" className="h-4 w-4" /></button>}
              {auth.isOwner && <button className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 disabled:opacity-50" disabled={archiving !== null} onClick={() => void archivePackage(pkg)} type="button">{archiving === pkg.id ? '…' : pkg.archivedAt ? t.unarchive : t.archive}</button>}
              <button aria-label={t.duplicate(pkg.name)} className="icon-button" onClick={() => setView({ kind: 'create', from: pkg })} type="button"><Copy aria-hidden="true" className="h-4 w-4" /></button>
            </div>
          </article>
        ))}
      </section>

      {typesOpen && (
        <Modal asksBeforeLosing={false} closeLabel={t.close} onClose={() => setTypesOpen(false)} title={t.manageTypes}>
          <div className="grid gap-4">
            <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void saveType(); }}>
              <input className="form-control min-w-0 flex-1" maxLength={60} minLength={2} onChange={(event) => setTypeName(event.target.value)} placeholder={t.typeName} value={typeName} />
              <button className="primary-button" disabled={typeBusy || typeName.trim().length < 2} type="submit">{t.createType}</button>
            </form>
            <ul className="grid gap-2">
              {typeRows.map((type) => (
                <li className="grid gap-2 rounded-xl border border-slate-200 p-3" key={type.id}>
                  <div className="grid grid-cols-[1fr_6rem_auto] gap-2">
                    <input aria-label={t.typeName} className="form-control min-w-0" maxLength={60} minLength={2} onChange={(event) => setTypeDrafts((items) => ({ ...items, [type.id]: { ...(items[type.id] ?? { name: type.name, sortOrder: type.sortOrder }), name: event.target.value } }))} value={typeDrafts[type.id]?.name ?? type.name} />
                    <input aria-label={isArabic ? 'الترتيب' : 'Sort order'} className="form-control" max={100000} min={0} onChange={(event) => setTypeDrafts((items) => ({ ...items, [type.id]: { ...(items[type.id] ?? { name: type.name, sortOrder: type.sortOrder }), sortOrder: Number(event.target.value) } }))} type="number" value={typeDrafts[type.id]?.sortOrder ?? type.sortOrder} />
                    <button className="rounded-lg border border-slate-200 px-2 text-xs font-bold" disabled={typeBusy} onClick={() => void saveTypeDetails(type)} type="button">{t.updateType}</button>
                  </div>
                  <button className="justify-self-start text-xs font-bold underline" disabled={typeBusy} onClick={() => void toggleType(type)} type="button">{type.isActive ? t.active : t.inactive}</button>
                </li>
              ))}
            </ul>
          </div>
        </Modal>
      )}

      {preview && (
        <Modal closeLabel={t.close} onClose={() => setPreview(null)} title={preview.name}>
          <dl className="grid gap-3 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-slate-500">{t.status}</dt><dd className="font-bold">{preview.isActive ? t.active : t.inactive}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">{t.owner}</dt><dd className="font-bold">{preview.branchId ? (auth.branches.find((item) => item.id === preview.branchId)?.name ?? t.branchOwned) : t.orgOwned}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">{t.duration}</dt><dd className="font-bold">{preview.durationDays} {t.days}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">{isArabic ? 'الجلسات' : 'Sessions'}</dt><dd className="font-bold">{t.sessions(preview.sessions)}</dd></div>
            {preview.visitDaysLimit && preview.visitDaysPeriod && <div className="flex justify-between gap-3"><dt className="text-slate-500">{isArabic ? 'أيام الحضور' : 'Attendance days'}</dt><dd className="font-bold">{preview.visitDaysLimit} {visitDaysPeriodName(preview.visitDaysPeriod, isArabic)}</dd></div>}
            <div className="flex justify-between gap-3"><dt className="text-slate-500">{isArabic ? 'التجميد' : 'Freeze'}</dt><dd className="font-bold">{t.freeze(preview.maxFreezeDays)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">{t.access}</dt><dd className="font-bold">{accessLabel(preview.access)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">{t.basePrice}</dt><dd className="font-bold" dir="ltr">{formatCurrency(preview.price, preview.currency)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">{t.salePrice}</dt><dd className="font-bold" dir="ltr">{preview.priceAtBranch ? formatCurrency(preview.priceAtBranch.price, preview.priceAtBranch.currency) : '—'}</dd></div>
            {preview.branchPrices.length > 0 && (
              <div className="grid gap-1">
                <dt className="text-slate-500">{t.branchPrices}</dt>
                {preview.branchPrices.map((item) => (
                  <dd className="flex justify-between gap-3" key={item.branchId}>
                    <span>{auth.branches.find((b) => b.id === item.branchId)?.name ?? item.branchId}</span><b dir="ltr">{formatCurrency(item.price, item.currency)}</b>
                  </dd>
                ))}
              </div>
            )}
          </dl>
        </Modal>
      )}
    </div>
  );
}
