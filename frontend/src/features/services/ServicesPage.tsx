import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { Users, Tags, Pencil, FolderTree, ConciergeBell } from '../../shared/ui/solidGlyphs';
import { SearchField } from '../../shared/ui/SearchField';
import { apiRequest } from '../../api/client';
import { formatCurrency } from '../../shared/formatters';
import { useAuth } from '../../auth/AuthProvider';
import Modal from '../../shared/ui/Modal';
import { EmptyState, InlineAlert, LoadingState, PageHeader, Panel } from '../../shared/ui/Primitives';
import ServiceForm from './ServiceForm';
import SpecialistsModal from './SpecialistsModal';
import { errorText, KIND_LABELS, query, type Service, type ServiceCategory, type ServiceLayout, type ServicesSummary } from './servicesShared';

// SRV-01: the services catalogue. Staff with service.read see the list; service.manage adds and edits (a service for
// every branch is the owner's). Categories are the owner's. The owner can give an all-branch service its own price in
// one branch. Package inclusions are edited from the package screen, and balances are used from the member's file.

type Props = { isArabic: boolean; layout: ServiceLayout };
type Tab = 'services' | 'categories';
type Status = 'active' | 'inactive' | 'all';

const MONEY = '^\\d{1,10}(\\.\\d{1,2})?$';

export default function ServicesPage({ isArabic, layout }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const canManage = auth.hasPermission('service.manage');
  const [tab, setTab] = useState<Tab>('services');
  const [status, setStatus] = useState<Status>('active');
  const [categoryId, setCategoryId] = useState('');
  const [search, setSearch] = useState('');
  const [services, setServices] = useState<Service[] | null>(null);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [summary, setSummary] = useState<ServicesSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<Service | 'new' | null>(null);
  const [pricing, setPricing] = useState<Service | null>(null);
  const [staffing, setStaffing] = useState<Service | null>(null);

  const load = useCallback(async () => {
    if (!branchId) return;
    setError(null);
    try {
      const [list, cats, sum] = await Promise.all([
        apiRequest<Service[]>(`/services${query({ branchId, status, categoryId: categoryId || undefined, search: search.trim() || undefined })}`),
        apiRequest<ServiceCategory[]>(`/service-categories${query({ branchId })}`),
        apiRequest<ServicesSummary>(`/services/summary${query({ branchId })}`),
      ]);
      setServices(list);
      setCategories(cats);
      setSummary(sum);
    } catch (reason) {
      setError(errorText(reason, pick('تعذر تحميل الخدمات.', 'Could not load services.')));
    }
  }, [branchId, status, categoryId, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), search ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [load, search]);

  const tile = (label: string, value: number | string) => (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
      <p className="text-xs font-bold text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-black tabular-nums">{value}</p>
    </div>
  );

  const tabButton = (value: Tab, label: string) => (
    <button aria-pressed={tab === value} className={tab === value ? 'primary-button' : 'secondary-button'} onClick={() => setTab(value)} type="button">{label}</button>
  );

  return (
    <div className="grid gap-5">
      <PageHeader icon="services"
        actions={canManage && tab === 'services' ? <button className="primary-button" onClick={() => setEditing('new')} type="button"><Plus className="h-4 w-4" />{pick('خدمة جديدة', 'New service')}</button> : undefined}
        description={pick('الخدمات التي تبيعها أو تضمّنها في الباقات، مثل الحجامة والمساج والتجميد.', 'Services you sell or include in packages, such as cupping, massage and freeze days.')}
        eyebrow={pick('الخدمات والحجوزات', 'Services and bookings')}
        title={pick('الخدمات', 'Services')}
      />
      {error && <InlineAlert action={<button className="underline" onClick={() => void load()} type="button">{pick('إعادة المحاولة', 'Retry')}</button>} message={error} />}
      {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}

      {summary && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {tile(pick('خدمات نشطة', 'Active services'), summary.activeServices)}
          {tile(pick('خدمات متوقفة', 'Inactive services'), summary.inactiveServices)}
          {tile(pick('فئات نشطة', 'Active categories'), summary.activeCategories)}
          {tile(pick('باقات تشمل خدمات', 'Packages with services'), summary.plansWithServices)}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {tabButton('services', pick('الخدمات', 'Services'))}
        {tabButton('categories', pick('الفئات', 'Categories'))}
      </div>

      {tab === 'services' ? (
        <Panel>
          <div className="flex flex-wrap items-end gap-3">
            <SearchField className="min-w-48 flex-1" clearLabel={pick('مسح البحث', 'Clear search')} label={pick('بحث', 'Search')} onChange={setSearch} placeholder={pick('اسم الخدمة', 'Service name')} showLabel value={search} />
            <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('الحالة', 'Status')}
              <select className="form-control" onChange={(e) => setStatus(e.target.value as Status)} value={status}>
                <option value="active">{pick('نشطة', 'Active')}</option>
                <option value="inactive">{pick('متوقفة', 'Inactive')}</option>
                <option value="all">{pick('الكل', 'All')}</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('الفئة', 'Category')}
              <select className="form-control" onChange={(e) => setCategoryId(e.target.value)} value={categoryId}>
                <option value="">{pick('كل الفئات', 'All categories')}</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          </div>
          <div className="mt-4">
            {services === null ? <LoadingState label={pick('جارٍ التحميل', 'Loading')} /> : services.length === 0 ? (
              <EmptyState icon={<ConciergeBell className="h-6 w-6" />} action={(search || categoryId || status !== 'active') && <button className="secondary-button" onClick={() => { setSearch(''); setCategoryId(''); setStatus('active'); }} type="button">{pick('عرض الخدمات النشطة', 'Show active services')}</button>}>{pick('لا توجد خدمات بهذه الشروط.', 'No services match.')}</EmptyState>
            ) : (
              <ul className="grid gap-3 md:grid-cols-2">
                {services.map((s) => (
                  <li className="flex gap-3 rounded-2xl border border-slate-200 p-4" key={s.id}>
                    {s.image ? <img alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" src={s.image} /> : <span aria-hidden="true" className="grid h-14 w-14 shrink-0 place-items-center rounded-xl text-lg font-black text-white" style={{ background: s.category?.color ?? '#64748b' }}>{s.name.slice(0, 1)}</span>}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-extrabold">{s.name}</p>
                        {!s.isActive && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">{pick('متوقفة', 'Inactive')}</span>}
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">{s.branchId ? pick('هذا الفرع', 'This branch') : pick('كل الفروع', 'Every branch')}</span>
                      </div>
                      <p className="mt-1 text-sm text-slate-600">
                        {isArabic ? KIND_LABELS[s.kind].ar : KIND_LABELS[s.kind].en}
                        {s.kind === 'SESSION' ? ` · ${s.effectiveSessionMinutes} ${pick('دقيقة', 'min')}` : ` · ${s.freezeDays ?? 0} ${pick('يوم', 'days')}`}
                        {s.category ? ` · ${s.category.name}` : ''}
                      </p>
                      <p className="mt-1 text-sm font-bold tabular-nums" dir="ltr">{formatCurrency(s.priceAtBranch?.price ?? s.price, s.priceAtBranch?.currency ?? s.currency)}</p>
                      {s.includedInPlans > 0 && <p className="mt-1 text-xs text-emerald-700">{pick(`مشمولة في ${s.includedInPlans} باقة`, `Included in ${s.includedInPlans} package(s)`)}</p>}
                      <div className="mt-2 flex flex-wrap gap-2">
                        {canManage && (auth.isOwner || s.branchId) && <button className="secondary-button" onClick={() => setEditing(s)} type="button"><Pencil className="h-4 w-4" />{pick('تعديل', 'Edit')}</button>}
                        {auth.isOwner && !s.branchId && layout.buttons.branchPrices === 'SHOWN' && <button className="secondary-button" onClick={() => setPricing(s)} type="button">{pick('أسعار الفروع', 'Branch prices')}</button>}
                        {canManage && (auth.isOwner || s.branchId) && s.kind === 'SESSION' && <button className="secondary-button" onClick={() => setStaffing(s)} type="button"><Users className="h-4 w-4" />{pick('الأخصائيون', 'Specialists')}</button>}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Panel>
      ) : (
        <CategoriesPanel categories={categories} isArabic={isArabic} onChanged={(message) => { setNotice(message); void load(); }} />
      )}

      {editing && (
        <ServiceForm
          categories={categories}
          isArabic={isArabic}
          layout={layout}
          onCancel={() => setEditing(null)}
          onSaved={(_, message) => { setEditing(null); setNotice(message); void load(); }}
          service={editing === 'new' ? null : editing}
        />
      )}
      {pricing && <BranchPricesModal isArabic={isArabic} onClose={() => { setPricing(null); void load(); }} service={pricing} />}
      {staffing && <SpecialistsModal isArabic={isArabic} onClose={() => setStaffing(null)} onSaved={(message) => { setStaffing(null); setNotice(message); }} service={staffing} />}
    </div>
  );
}

function CategoriesPanel({ isArabic, categories, onChanged }: { isArabic: boolean; categories: ServiceCategory[]; onChanged: (message: string) => void }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const canEdit = auth.isOwner;
  const [name, setName] = useState('');
  const [color, setColor] = useState('#0ea5e9');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiRequest('/service-categories', { method: 'POST', body: { name: name.trim(), color } });
      setName('');
      onChanged(pick('أُضيفت الفئة.', 'Category added.'));
    } catch (reason) {
      setError(errorText(reason, pick('تعذر إضافة الفئة.', 'Could not add the category.')));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(category: ServiceCategory) {
    setError(null);
    try {
      await apiRequest(`/service-categories/${category.id}`, { method: 'PATCH', body: { isActive: !category.isActive } });
      onChanged(category.isActive ? pick('أُوقفت الفئة.', 'Category turned off.') : pick('فُعّلت الفئة.', 'Category turned on.'));
    } catch (reason) {
      setError(errorText(reason, pick('تعذر تعديل الفئة.', 'Could not change the category.')));
    }
  }

  return (
    <Panel>
      {error && <p className="mb-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      {canEdit && (
        <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={(event) => void add(event)}>
          <label className="grid flex-1 gap-1 text-sm font-bold text-slate-700">{pick('اسم الفئة', 'Category name')}
            <input className="form-control" maxLength={60} minLength={2} onChange={(e) => setName(e.target.value)} required value={name} />
          </label>
          <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('اللون', 'Colour')}
            <input className="h-10 w-16 rounded-lg border border-slate-200" onChange={(e) => setColor(e.target.value)} type="color" value={color} />
          </label>
          <button className="primary-button" disabled={busy} type="submit"><Tags className="h-4 w-4" />{pick('إضافة فئة', 'Add category')}</button>
        </form>
      )}
      {categories.length === 0 ? <EmptyState icon={<FolderTree className="h-6 w-6" />}>{pick('لا توجد فئات بعد.', 'No categories yet.')}</EmptyState> : (
        <ul className="grid gap-2">
          {categories.map((c) => (
            <li className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 p-3" key={c.id}>
              <span aria-hidden="true" className="h-4 w-4 rounded-full" style={{ background: c.color }} />
              <span className="flex-1 font-bold">{c.name}</span>
              <span className="text-sm text-slate-500">{pick(`${c.activeServices} خدمة نشطة`, `${c.activeServices} active`)}</span>
              {!c.isActive && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">{pick('متوقفة', 'Off')}</span>}
              {canEdit && <button className="secondary-button" onClick={() => void toggle(c)} type="button">{c.isActive ? pick('إيقاف', 'Turn off') : pick('تفعيل', 'Turn on')}</button>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function BranchPricesModal({ isArabic, service, onClose }: { isArabic: boolean; service: Service; onClose: () => void }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(service.branchPrices.map((p) => [p.branchId, p.price])));
  const [busyBranch, setBusyBranch] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function save(branchId: string) {
    setBusyBranch(branchId);
    setError(null);
    setSaved(null);
    try {
      const value = (prices[branchId] ?? '').trim();
      if (value) await apiRequest(`/services/${service.id}/branch-prices/${branchId}`, { method: 'PUT', body: { price: value } });
      else await apiRequest(`/services/${service.id}/branch-prices/${branchId}`, { method: 'DELETE' });
      setSaved(branchId);
    } catch (reason) {
      setError(errorText(reason, pick('تعذر حفظ السعر.', 'Could not save the price.')));
    } finally {
      setBusyBranch(null);
    }
  }

  return (
    <Modal asksBeforeLosing={false} closeLabel={pick('إغلاق', 'Close')} onClose={onClose} title={pick(`أسعار ${service.name} في الفروع`, `${service.name} prices by branch`)}>
      <p className="mb-3 text-sm text-slate-600">{pick(`السعر العام ${formatCurrency(service.price, service.currency)}. اترك الخانة فارغة ليعود الفرع للسعر العام.`, `The standard price is ${formatCurrency(service.price, service.currency)}. Leave a box empty to use it.`)}</p>
      {error && <p className="mb-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      <ul className="grid gap-2">
        {auth.branches.map((b) => (
          <li className="flex flex-wrap items-end gap-2" key={b.id}>
            <label className="grid flex-1 gap-1 text-sm font-bold text-slate-700">{b.name}
              <input className="form-control" dir="ltr" inputMode="decimal" onChange={(e) => setPrices((p) => ({ ...p, [b.id]: e.target.value }))} pattern={MONEY} placeholder={service.price} value={prices[b.id] ?? ''} />
            </label>
            <button className="secondary-button" disabled={busyBranch !== null} onClick={() => void save(b.id)} type="button">{saved === b.id ? pick('حُفظ', 'Saved') : pick('حفظ', 'Save')}</button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
