import { StatusBadge } from '../../shared/ui/StatusBadge';
import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LoaderCircle, Plus } from 'lucide-react';
import { Package, Archive, Store, ArchiveRestore, FolderTree, Eye, Pencil, Building2 } from '../../shared/ui/solidGlyphs';
import { AppIcon } from '../../shared/ui/AppIcon';
import { SearchField } from '../../shared/ui/SearchField';
import { clearLoadError } from '../../shared/liveSync/loadError';
import { runOptimistic } from '../../shared/liveSync/optimistic';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { ApiError } from '../../api/client';
import { formatCurrency } from '../../shared/formatters';
import { useAuth } from '../../auth/AuthProvider';
import Modal from '../../shared/ui/Modal';
import { EmptyState, InlineAlert, LoadingState } from '../../shared/ui/Primitives';
import { catalogApi, categoryTree, unitName, type CatalogStatus, type Category, type ProductDetail, type ProductListItem, type StockFilter, type Unit } from './catalogApi';
import ProductEditor from './ProductEditor';
import { ProductImage } from './productImages';
import { STOCK_BADGE, stockLabel } from './StockPanel';

type Props = { isArabic: boolean; onOpenCategories: () => void };

const messageOf = (error: unknown, fallback: string) => (error instanceof ApiError || error instanceof Error ? error.message : fallback);

export default function ProductsPage({ isArabic, onOpenCategories }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const branch = auth.branches.find((item) => item.id === branchId);
  const can = {
    create: auth.hasPermission('product.create'),
    update: auth.hasPermission('product.update'),
    remove: auth.hasPermission('product.delete'),
    categories: auth.hasPermission('product.read'),
    stock: auth.hasPermission('stock.read'),
    adjustStock: auth.hasPermission('stock.adjust'),
  };
  const requestVersion = useRef(0);
  const loadError = useRef<string | null>(null);

  const [items, setItems] = useState<ProductListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [units, setUnits] = useState<Unit[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState<CatalogStatus>('ACTIVE');
  const [stockFilter, setStockFilter] = useState<StockFilter | ''>('');
  const [attention, setAttention] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ product: ProductDetail | null } | null>(null);
  const [previewing, setPreviewing] = useState<ProductDetail | null>(null);

  const t = {
    eyebrow: isArabic ? 'المتجر' : 'Store',
    title: isArabic ? 'إدارة المنتجات' : 'Product management',
    description: isArabic
      ? 'أضف منتجات الفرع بالصور والأسعار والباركود ووحدات القياس، وحدّد أين يظهر كل منتج: نقطة البيع أو تطبيق العملاء.'
      : 'Add branch products with images, prices, barcodes and units, and choose where each appears: point of sale or customer app.',
    add: isArabic ? 'إضافة منتج' : 'Add product',
    categories: isArabic ? 'الفئات' : 'Categories',
    count: (n: number) => (isArabic ? `${n} منتج` : `${n} products`),
    search: isArabic ? 'ابحث بالاسم أو الكود أو الباركود' : 'Search by name, code or barcode',
    searchButton: isArabic ? 'بحث' : 'Search',
    allCategories: isArabic ? 'كل الفئات' : 'All categories',
    active: isArabic ? 'المنتجات الحالية' : 'Current products',
    archived: isArabic ? 'المحذوفة' : 'Deleted',
    loading: isArabic ? 'جارٍ تحميل المنتجات…' : 'Loading products…',
    empty: isArabic ? 'لا توجد منتجات بعد. ابدأ بإضافة منتج.' : 'No products yet. Start by adding one.',
    emptySearch: isArabic ? 'لا توجد منتجات مطابقة.' : 'No matching products.',
    noBranch: isArabic ? 'اختر فرعًا لعرض منتجاته.' : 'Select a branch to see its products.',
    product: isArabic ? 'المنتج' : 'Product',
    category: isArabic ? 'الفئة' : 'Category',
    price: isArabic ? 'السعر' : 'Price',
    barcode: isArabic ? 'الباركود' : 'Barcode',
    showsIn: isArabic ? 'يظهر في' : 'Shown in',
    actions: isArabic ? 'الإجراءات' : 'Actions',
    pos: isArabic ? 'نقطة البيع' : 'POS',
    store: isArabic ? 'التطبيق' : 'App',
    hidden: isArabic ? 'مخفي' : 'Hidden',
    none: '—',
    preview: isArabic ? 'معاينة' : 'Preview',
    edit: isArabic ? 'تعديل' : 'Edit',
    remove: isArabic ? 'حذف' : 'Delete',
    restore: isArabic ? 'استعادة' : 'Restore',
    removeConfirm: (name: string) => (isArabic ? `حذف «${name}»؟` : `Delete “${name}”?`),
    removeConfirmText: isArabic
      ? 'سيختفي من القوائم ونقطة البيع والتطبيق، ويبقى سجله محفوظاً ويمكن استعادته.'
      : 'It leaves lists, POS and the app; its history is kept and it can be restored.',
    close: isArabic ? 'إغلاق' : 'Close',
    newProduct: isArabic ? 'منتج جديد' : 'New product',
    editProduct: isArabic ? 'تعديل المنتج' : 'Edit product',
    perUnit: (unit: string) => (isArabic ? `لكل ${unit}` : `per ${unit}`),
    descriptionLabel: isArabic ? 'الوصف' : 'Description',
    code: isArabic ? 'الكود' : 'Code',
    units: isArabic ? 'وحدات القياس' : 'Units',
    contains: (factor: string, unit: string) => (isArabic ? `= ${factor} ${unit}` : `= ${factor} ${unit}`),
    failed: isArabic ? 'تعذر تنفيذ العملية.' : 'The operation failed.',
    stockCol: isArabic ? 'المخزون' : 'Stock',
    notTracked: isArabic ? 'غير متتبَّع' : 'Not tracked',
    allStock: isArabic ? 'كل المخزون' : 'All stock',
    attentionFilter: isArabic ? 'منخفض أو نافد' : 'Low or out',
    outFilter: isArabic ? 'نفذت الكمية' : 'Out of stock',
    attention: (n: number) => (isArabic ? `${n} منتج مخزون منخفض` : `${n} low-stock products`),
  };

  // A quiet reload (LIVE-SYNC-01) keeps the list on screen and never cancels a reload the staff member started.
  const load = useCallback(async (quiet = false) => {
    if (!branchId) {
      setLoading(false);
      return;
    }
    const version = quiet ? requestVersion.current : ++requestVersion.current;
    if (!quiet) {
      setLoading(true);
      setError(null);
    }
    try {
      const [page, unitList, categoryList, attentionCount] = await Promise.all([
        catalogApi.products(branchId, { search: appliedSearch, categoryId: categoryId || undefined, status, stock: stockFilter || undefined }),
        catalogApi.units(),
        catalogApi.categories(branchId),
        can.stock ? catalogApi.lowStock(branchId).then((report) => report.count).catch(() => 0) : Promise.resolve(0),
      ]);
      if (version !== requestVersion.current) return;
      setItems(page.items);
      setTotal(page.total);
      setUnits(unitList);
      setCategories(categoryList);
      setAttention(attentionCount);
      if (quiet) clearLoadError(setError, loadError);
    } catch (cause) {
      if (quiet) throw cause;
      if (version === requestVersion.current) setError(loadError.current = messageOf(cause, isArabic ? 'تعذر تحميل المنتجات.' : 'Could not load products.'));
    } finally {
      if (!quiet && version === requestVersion.current) setLoading(false);
    }
  }, [appliedSearch, branchId, can.stock, categoryId, isArabic, status, stockFilter]);

  useEffect(() => {
    void load();
    return () => { requestVersion.current += 1; };
  }, [load]);

  // Refreshes itself, but not while a product form or preview is open or a change is saving.
  useAutoRefresh(() => load(true), { enabled: !loading && busyId === null && editing === null && previewing === null });

  // Archive and restore show at once (the product leaves this list, which shows one status) and come back
  // if the server refuses. They touch no money and are undone by the opposite button.
  async function moveOut(item: ProductListItem, operation: () => Promise<unknown>) {
    const index = items.findIndex((entry) => entry.id === item.id);
    setBusyId(item.id);
    setError(null);
    try {
      await runOptimistic(
        setItems,
        (list) => list.filter((entry) => entry.id !== item.id),
        (list) => (list.some((entry) => entry.id === item.id) ? list : [...list.slice(0, Math.max(0, index)), item, ...list.slice(Math.max(0, index))]),
        operation,
      );
      setTotal((count) => Math.max(0, count - 1));
      await load(true).catch(() => undefined);
    } catch (cause) {
      setError(messageOf(cause, t.failed));
    } finally {
      setBusyId(null);
    }
  }

  async function act(id: string, operation: () => Promise<unknown>) {
    setBusyId(id);
    setError(null);
    try {
      await operation();
      await load();
    } catch (cause) {
      setError(messageOf(cause, t.failed));
    } finally {
      setBusyId(null);
    }
  }

  async function open(id: string, mode: 'preview' | 'edit') {
    await act(id, async () => {
      const detail = await catalogApi.product(id);
      if (mode === 'preview') setPreviewing(detail);
      else setEditing({ product: detail });
    });
  }

  const visibility = (item: ProductListItem) => {
    const places = [item.showInPos && t.pos, item.showInStore && t.store].filter(Boolean);
    return places.length ? places.join(' · ') : t.hidden;
  };

  return (
    <div className="flex flex-col gap-6">
      <section aria-label={t.title} className="relative overflow-hidden rounded-3xl border border-slate-800 bg-linear-to-br from-slate-950 via-slate-900 to-slate-800 px-5 py-6 text-white sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="flex min-w-0 flex-[1_1_320px] items-start gap-4">
            <AppIcon className="grid size-14 shrink-0 place-items-center rounded-2xl border border-slate-700 bg-slate-900" iconClassName="h-7 w-7" name="products" variant="badge" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-400">{t.eyebrow}{branch ? ` · ${branch.name}` : ''}</p>
              <h1 className="mt-1 text-2xl font-black sm:text-3xl">{t.title}</h1>
              <p className="mt-2 max-w-[60ch] text-sm leading-7 text-slate-400">{t.description}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex min-h-8 items-center rounded-full border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-200">{t.count(total)}</span>
            {can.stock && attention > 0 && (
              <button className="inline-flex min-h-8 items-center rounded-full border border-amber-200 bg-amber-50 px-3 text-xs font-bold text-amber-800" onClick={() => { setStatus('ACTIVE'); setStockFilter('ATTENTION'); }} type="button">
                {t.attention(attention)}
              </button>
            )}
            {can.categories && (
              <button className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border border-slate-600 px-4 text-sm font-extrabold text-white hover:bg-slate-800" onClick={onOpenCategories} type="button">
                <FolderTree aria-hidden="true" className="h-[18px] w-[18px]" />{t.categories}
              </button>
            )}
            {can.create && branchId && (
              <button className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border border-white bg-white px-4 text-sm font-extrabold text-slate-900 hover:bg-slate-100" onClick={() => setEditing({ product: null })} type="button">
                <Plus aria-hidden="true" className="h-[18px] w-[18px]" />{t.add}
              </button>
            )}
          </div>
        </div>
      </section>

      {!branchId ? <EmptyState icon={<Building2 className="h-6 w-6" />}>{t.noBranch}</EmptyState> : (
        <>
          <form
            className={`grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 ${can.stock ? 'md:grid-cols-[1fr_12rem_11rem_auto]' : 'md:grid-cols-[1fr_14rem_auto]'}`}
            onSubmit={(event) => { event.preventDefault(); setAppliedSearch(search.trim()); }}
            role="search"
          >
            <SearchField clearLabel={isArabic ? 'مسح البحث' : 'Clear search'} label={t.search} onChange={setSearch} value={search} />
            <label>
              <span className="sr-only">{t.category}</span>
              <select className="form-control" onChange={(event) => setCategoryId(event.target.value)} value={categoryId}>
                <option value="">{t.allCategories}</option>
                {categoryTree(categories).map(({ category, depth }) => <option key={category.id} value={category.id}>{`${'— '.repeat(depth)}${category.name}`}</option>)}
              </select>
            </label>
            {can.stock && (
              <label>
                <span className="sr-only">{t.stockCol}</span>
                <select className="form-control" onChange={(event) => setStockFilter(event.target.value as StockFilter | '')} value={stockFilter}>
                  <option value="">{t.allStock}</option>
                  <option value="ATTENTION">{t.attentionFilter}</option>
                  <option value="OUT">{t.outFilter}</option>
                </select>
              </label>
            )}
            <div className="flex gap-2">
              <button className="primary-button" type="submit">{t.searchButton}</button>
            </div>
          </form>

          {can.remove && (
            <div className="flex gap-2" role="group" aria-label={t.product}>
              {(['ACTIVE', 'ARCHIVED'] as const).map((value) => (
                <button aria-pressed={status === value} className={`min-h-10 rounded-full border px-4 text-sm font-bold ${status === value ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600'}`} key={value} onClick={() => setStatus(value)} type="button">
                  {value === 'ACTIVE' ? t.active : t.archived}
                </button>
              ))}
            </div>
          )}

          {error && <InlineAlert message={error} />}

          {loading ? <LoadingState label={t.loading} /> : items.length === 0 ? (
            <EmptyState icon={<Package className="h-6 w-6" />} action={appliedSearch || categoryId || stockFilter
              ? <button className="secondary-button" onClick={() => { setSearch(''); setAppliedSearch(''); setCategoryId(''); setStockFilter(''); }} type="button">{isArabic ? 'عرض كل المنتجات' : 'Show all products'}</button>
              : status === 'ACTIVE' && can.create && <button className="primary-button" onClick={() => setEditing({ product: null })} type="button">{isArabic ? 'أضف أول منتج' : 'Create the first product'}</button>}
            >{appliedSearch || categoryId || stockFilter ? t.emptySearch : t.empty}</EmptyState>
          ) : (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white" aria-label={t.title}>
              <div className="hidden grid-cols-[minmax(0,2.2fr)_1fr_1fr_1.2fr_1fr_auto] gap-4 border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-extrabold text-slate-500 lg:grid">
                <span>{t.product}</span><span>{t.category}</span><span>{t.price}</span><span>{t.barcode}</span><span>{t.showsIn}</span><span className="w-[8.5rem]">{t.actions}</span>
              </div>
              <ul className="divide-y divide-slate-100">
                {items.map((item) => (
                  <li className="grid items-center gap-3 px-4 py-3 lg:grid-cols-[minmax(0,2.2fr)_1fr_1fr_1.2fr_1fr_auto] lg:gap-4" key={item.id}>
                    <div className="flex min-w-0 items-center gap-3">
                      <ProductImage alt={item.name} className="size-14 rounded-xl" imageId={item.primaryImageId} productId={item.id} />
                      <div className="min-w-0">
                        <p className="truncate font-extrabold text-slate-900">{item.name}</p>
                        <p className="truncate text-xs text-slate-500" dir="auto">{item.code ?? t.none}</p>
                        {item.stock !== undefined && (
                          <StatusBadge className="mt-1" tone={item.stock ? STOCK_BADGE[item.stock.status] : 'neutral'}>
                            {item.stock ? stockLabel(item.stock, isArabic) : t.notTracked}
                          </StatusBadge>
                        )}
                      </div>
                    </div>
                    <span className="text-sm text-slate-600">{item.category?.name ?? t.none}</span>
                    <span className="text-sm font-bold text-slate-900">{formatCurrency(item.price, item.currency)} <span className="block text-xs font-normal text-slate-500">{t.perUnit(unitName(item.baseUnit, isArabic))}</span></span>
                    <span className="truncate font-mono text-xs text-slate-600" dir="ltr">{item.barcodes[0]?.value ?? t.none}{item.barcodes.length > 1 ? ` +${item.barcodes.length - 1}` : ''}</span>
                    <span className="text-xs font-bold text-slate-600">{visibility(item)}</span>
                    <div className="flex items-center gap-1">
                      {busyId === item.id && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin text-slate-400" />}
                      <button aria-label={`${t.preview}: ${item.name}`} className="icon-button" disabled={busyId !== null} onClick={() => void open(item.id, 'preview')} title={t.preview} type="button"><Eye aria-hidden="true" className="h-5 w-5" /></button>
                      {status === 'ACTIVE' && can.update && (
                        <button aria-label={`${t.edit}: ${item.name}`} className="icon-button" disabled={busyId !== null} onClick={() => void open(item.id, 'edit')} title={t.edit} type="button"><Pencil aria-hidden="true" className="h-5 w-5" /></button>
                      )}
                      {status === 'ACTIVE' && can.remove && (
                        <button aria-label={`${t.remove}: ${item.name}`} className="icon-button" disabled={busyId !== null} onClick={() => { void askConfirm({ title: t.removeConfirm(item.name), message: t.removeConfirmText, tone: 'danger', confirmLabel: t.remove }).then((ok) => { if (ok) void moveOut(item, () => catalogApi.archiveProduct(item.id)); }); }} title={t.remove} type="button"><Archive aria-hidden="true" className="h-5 w-5" /></button>
                      )}
                      {status === 'ARCHIVED' && can.remove && (
                        <button aria-label={`${t.restore}: ${item.name}`} className="icon-button" disabled={busyId !== null} onClick={() => void moveOut(item, () => catalogApi.restoreProduct(item.id))} title={t.restore} type="button"><ArchiveRestore aria-hidden="true" className="h-5 w-5" /></button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {editing && branchId && (
        <Modal closeLabel={t.close} onClose={() => { setEditing(null); void load(); }} title={editing.product ? t.editProduct : t.newProduct} wide>
          <ProductEditor
            branchId={branchId}
            canAdjustStock={can.adjustStock}
            canEditMedia={can.update}
            categories={categories}
            currency={branch?.currency ?? editing.product?.currency ?? 'SDG'}
            isArabic={isArabic}
            onSaved={(product) => setEditing({ product })}
            product={editing.product}
            units={units}
          />
        </Modal>
      )}

      {previewing && (
        <Modal closeLabel={t.close} onClose={() => setPreviewing(null)} title={previewing.name} wide>
          <div className="grid gap-5">
            <div className="flex gap-3 overflow-x-auto">
              {previewing.images.length === 0
                ? <ProductImage alt={previewing.name} className="size-40 rounded-2xl" imageId={null} productId={previewing.id} />
                : previewing.images.map((image, index) => <ProductImage alt={`${previewing.name} ${index + 1}`} className="size-40 rounded-2xl" imageId={image.id} key={image.id} productId={previewing.id} />)}
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="font-bold text-slate-500">{t.price}</dt><dd className="text-lg font-black text-slate-950">{formatCurrency(previewing.price, previewing.currency)} <span className="text-sm font-normal text-slate-500">{t.perUnit(unitName(previewing.baseUnit, isArabic))}</span></dd></div>
              <div><dt className="font-bold text-slate-500">{t.category}</dt><dd>{previewing.category?.name ?? t.none}</dd></div>
              {previewing.stock !== undefined && (
                <div><dt className="font-bold text-slate-500">{t.stockCol}</dt><dd>{previewing.stock ? stockLabel(previewing.stock, isArabic) : t.notTracked}</dd></div>
              )}
              <div><dt className="font-bold text-slate-500">{t.code}</dt><dd dir="auto">{previewing.code ?? t.none}</dd></div>
              <div><dt className="font-bold text-slate-500">{t.showsIn}</dt><dd className="flex items-center gap-2"><Store aria-hidden="true" className="h-4 w-4 text-slate-400" />{visibility(previewing)}</dd></div>
              <div className="sm:col-span-2"><dt className="font-bold text-slate-500">{t.barcode}</dt><dd className="font-mono" dir="ltr">{previewing.barcodes.map((barcode) => barcode.value).join('، ') || t.none}</dd></div>
              <div className="sm:col-span-2"><dt className="font-bold text-slate-500">{t.units}</dt>
                <dd>{[unitName(previewing.baseUnit, isArabic), ...previewing.unitOptions.map((option) => `${unitName(option.unit, isArabic)} ${t.contains(option.factor.replace(/\.?0+$/, ''), unitName(previewing.baseUnit, isArabic))}`)].join(' · ')}</dd>
              </div>
              <div className="sm:col-span-2"><dt className="font-bold text-slate-500">{t.descriptionLabel}</dt><dd className="whitespace-pre-line">{previewing.description ?? t.none}</dd></div>
            </dl>
            {previewing.status === 'ACTIVE' && can.update && (
              <button className="primary-button justify-self-start" onClick={() => { setEditing({ product: previewing }); setPreviewing(null); }} type="button"><Pencil aria-hidden="true" className="h-4 w-4" />{t.edit}</button>
            )}
            {previewing.status === 'ARCHIVED' && <p className="flex items-center gap-2 text-sm text-slate-500"><Package aria-hidden="true" className="h-4 w-4" />{t.archived}</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}
