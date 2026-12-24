import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { Stepper } from '../../shared/ui/Stepper';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { LoaderCircle, Plus } from 'lucide-react';
import { Package, Archive, FolderTree, Pencil, Building2 } from '../../shared/ui/solidGlyphs';
import { AppIcon } from '../../shared/ui/AppIcon';
import { SearchField } from '../../shared/ui/SearchField';
import { ApiError } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import Modal from '../../shared/ui/Modal';
import { EmptyState, InlineAlert, LoadingState } from '../../shared/ui/Primitives';
import { catalogApi, categoryTree, type Category } from './catalogApi';
import { SECONDARY_BUTTON } from './ProductEditor';

type Props = { isArabic: boolean; onOpenProducts: () => void };
type Draft = { id: string | null; name: string; parentId: string; sortOrder: string };

const messageOf = (error: unknown, fallback: string) => (error instanceof ApiError || error instanceof Error ? error.message : fallback);
const LABEL = 'grid gap-1.5 text-sm font-bold text-slate-700';

export default function CategoriesPage({ isArabic, onOpenProducts }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const branch = auth.branches.find((item) => item.id === branchId);
  const canManage = auth.hasPermission('category.manage');
  const requestVersion = useRef(0);

  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  const t = {
    eyebrow: isArabic ? 'المتجر' : 'Store',
    title: isArabic ? 'إدارة الفئات' : 'Category management',
    description: isArabic
      ? 'نظّم منتجات الفرع في أقسام وأقسام فرعية. تظهر الأقسام كتبويبات في نقطة البيع وفي متجر التطبيق.'
      : 'Organise branch products into sections and sub-sections. Sections appear as tabs in the point of sale and the app store.',
    add: isArabic ? 'إضافة قسم' : 'Add section',
    products: isArabic ? 'المنتجات' : 'Products',
    count: (n: number) => (isArabic ? `${n} قسم` : `${n} sections`),
    search: isArabic ? 'ابحث عن قسم' : 'Search sections',
    loading: isArabic ? 'جارٍ تحميل الأقسام…' : 'Loading sections…',
    empty: isArabic ? 'لا توجد أقسام بعد.' : 'No sections yet.',
    emptySearch: isArabic ? 'لا توجد أقسام مطابقة.' : 'No matching sections.',
    noBranch: isArabic ? 'اختر فرعًا لعرض أقسامه.' : 'Select a branch to see its sections.',
    name: isArabic ? 'اسم القسم' : 'Section name',
    parent: isArabic ? 'القسم الرئيسي' : 'Parent section',
    topLevel: isArabic ? 'بدون (قسم رئيسي)' : 'None (top level)',
    order: isArabic ? 'الترتيب' : 'Order',
    productCount: (n: number) => (isArabic ? `${n} منتج` : `${n} products`),
    childCount: (n: number) => (isArabic ? `${n} قسم فرعي` : `${n} sub-sections`),
    edit: isArabic ? 'تعديل' : 'Edit',
    remove: isArabic ? 'حذف' : 'Delete',
    removeConfirm: (name: string) => (isArabic ? `حذف القسم «${name}»؟` : `Delete the section “${name}”?`),
    newSection: isArabic ? 'قسم جديد' : 'New section',
    editSection: isArabic ? 'تعديل القسم' : 'Edit section',
    save: isArabic ? 'حفظ' : 'Save',
    close: isArabic ? 'إغلاق' : 'Close',
    failed: isArabic ? 'تعذر تنفيذ العملية.' : 'The operation failed.',
  };

  const load = useCallback(async () => {
    if (!branchId) {
      setLoading(false);
      return;
    }
    const version = ++requestVersion.current;
    setLoading(true);
    setError(null);
    try {
      const list = await catalogApi.categories(branchId);
      if (version === requestVersion.current) setCategories(list);
    } catch (cause) {
      if (version === requestVersion.current) setError(messageOf(cause, isArabic ? 'تعذر تحميل الأقسام.' : 'Could not load sections.'));
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [branchId, isArabic]);

  useEffect(() => {
    void load();
    return () => { requestVersion.current += 1; };
  }, [load]);

  const tree = categoryTree(categories);
  const needle = search.trim().toLowerCase();
  const visible = needle ? tree.filter(({ category }) => category.name.toLowerCase().includes(needle)) : tree;

  // A section cannot be moved under itself or one of its sub-sections.
  const blockedParents = (id: string | null) => {
    if (!id) return new Set<string>();
    const out = new Set([id]);
    for (const { category } of tree) if (category.parentId && out.has(category.parentId)) out.add(category.id);
    return out;
  };

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !branchId) return;
    setBusy(true);
    setFormError(null);
    try {
      const body = { name: draft.name.trim(), parentId: draft.parentId || null, sortOrder: Number(draft.sortOrder) || 0 };
      if (draft.id) await catalogApi.updateCategory(draft.id, body);
      else await catalogApi.createCategory({ branchId, ...body });
      setDraft(null);
      await load();
    } catch (cause) {
      setFormError(messageOf(cause, t.failed));
    } finally {
      setBusy(false);
    }
  }

  async function archive(category: Category) {
    if (!(await askConfirm({ title: t.removeConfirm(category.name), tone: 'danger', confirmLabel: isArabic ? 'حذف' : 'Delete' }))) return;
    setBusy(true);
    setError(null);
    try {
      await catalogApi.archiveCategory(category.id);
      await load();
    } catch (cause) {
      setError(messageOf(cause, t.failed));
    } finally {
      setBusy(false);
    }
  }

  const blocked = blockedParents(draft?.id ?? null);

  return (
    <div className="flex flex-col gap-6">
      <section aria-label={t.title} className="rounded-3xl border border-slate-800 bg-linear-to-br from-slate-950 via-slate-900 to-slate-800 px-5 py-6 text-white sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="flex min-w-0 flex-[1_1_320px] items-start gap-4">
            <AppIcon className="grid size-14 shrink-0 place-items-center rounded-2xl border border-slate-700 bg-slate-900" iconClassName="h-7 w-7" name="categories" variant="badge" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-400">{t.eyebrow}{branch ? ` · ${branch.name}` : ''}</p>
              <h1 className="mt-1 text-2xl font-black sm:text-3xl">{t.title}</h1>
              <p className="mt-2 max-w-[60ch] text-sm leading-7 text-slate-400">{t.description}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex min-h-8 items-center rounded-full border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-200">{t.count(categories.length)}</span>
            <button className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border border-slate-600 px-4 text-sm font-extrabold text-white hover:bg-slate-800" onClick={onOpenProducts} type="button">
              <Package aria-hidden="true" className="h-[18px] w-[18px]" />{t.products}
            </button>
            {canManage && branchId && (
              <button className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border border-white bg-white px-4 text-sm font-extrabold text-slate-900 hover:bg-slate-100" onClick={() => { setFormError(null); setDraft({ id: null, name: '', parentId: '', sortOrder: '0' }); }} type="button">
                <Plus aria-hidden="true" className="h-[18px] w-[18px]" />{t.add}
              </button>
            )}
          </div>
        </div>
      </section>

      {!branchId ? <EmptyState icon={<Building2 className="h-6 w-6" />}>{t.noBranch}</EmptyState> : (
        <>
          <div className="rounded-2xl border border-slate-200 bg-white p-4" role="search">
            <SearchField clearLabel={isArabic ? 'مسح البحث' : 'Clear search'} label={t.search} onChange={setSearch} value={search} />
          </div>

          {error && <InlineAlert message={error} />}

          {loading ? <LoadingState label={t.loading} /> : visible.length === 0 ? (
            <EmptyState icon={<FolderTree className="h-6 w-6" />} action={needle
              ? <button className="secondary-button" onClick={() => setSearch('')} type="button">{isArabic ? 'عرض كل الأقسام' : 'Show all sections'}</button>
              : canManage && <button className="primary-button" onClick={() => { setFormError(null); setDraft({ id: null, name: '', parentId: '', sortOrder: '0' }); }} type="button">{isArabic ? 'أضف أول قسم' : 'Create the first section'}</button>}
            >{needle ? t.emptySearch : t.empty}</EmptyState>
          ) : (
            <ul aria-label={t.title} className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {visible.map(({ category, depth }) => (
                <li className="flex items-center gap-3 px-4 py-3" key={category.id}>
                  <span aria-hidden="true" className="shrink-0">
                    {Array.from({ length: depth }, (_item, index) => <span className="inline-block w-5 text-slate-300" key={index}>│</span>)}
                  </span>
                  <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500"><FolderTree className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-extrabold text-slate-900">{category.name}</p>
                    <p className="text-xs text-slate-500">{t.productCount(category.productCount)}{category.childCount > 0 ? ` · ${t.childCount(category.childCount)}` : ''}</p>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1">
                      <button aria-label={`${t.edit}: ${category.name}`} className="icon-button" disabled={busy} onClick={() => { setFormError(null); setDraft({ id: category.id, name: category.name, parentId: category.parentId ?? '', sortOrder: String(category.sortOrder) }); }} title={t.edit} type="button"><Pencil aria-hidden="true" className="h-5 w-5" /></button>
                      <button aria-label={`${t.remove}: ${category.name}`} className="icon-button" disabled={busy} onClick={() => void archive(category)} title={t.remove} type="button"><Archive aria-hidden="true" className="h-5 w-5" /></button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {draft && (
        <Modal closeLabel={t.close} onClose={() => setDraft(null)} title={draft.id ? t.editSection : t.newSection}>
          <form className="grid gap-4" onSubmit={save}>
            {formError && <InlineAlert message={formError} />}
            <label className={LABEL}>{t.name}
              <input className="form-control" maxLength={80} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required value={draft.name} />
            </label>
            <label className={LABEL}>{t.parent}
              <select className="form-control" onChange={(event) => setDraft({ ...draft, parentId: event.target.value })} value={draft.parentId}>
                <option value="">{t.topLevel}</option>
                {tree.filter(({ category }) => !blocked.has(category.id)).map(({ category, depth }) => (
                  <option key={category.id} value={category.id}>{`${'— '.repeat(depth)}${category.name}`}</option>
                ))}
              </select>
            </label>
            <label className={LABEL}>{t.order}
              <Stepper><input className="form-control" inputMode="numeric" max={10000} min={0} onChange={(event) => setDraft({ ...draft, sortOrder: event.target.value })} type="number" value={draft.sortOrder} /></Stepper>
            </label>
            <div className="flex flex-wrap gap-2">
              <button className="primary-button" disabled={busy} type="submit">{busy && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}{t.save}</button>
              <button className={SECONDARY_BUTTON} onClick={() => setDraft(null)} type="button">{t.close}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
