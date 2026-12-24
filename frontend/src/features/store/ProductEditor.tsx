import { askConfirm } from '../../shared/ui/ConfirmDialog';
import { useState, type FormEvent } from 'react';
import { LoaderCircle, Plus } from 'lucide-react';
import { BackArrow, ForwardArrow } from '../../shared/ui/DirectionIcons';
import { ImagePlus, Sparkles, Barcode as BarcodeIcon, Trash2 } from '../../shared/ui/solidGlyphs';
import { ApiError } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { InlineAlert } from '../../shared/ui/Primitives';
import {
  catalogApi,
  categoryTree,
  unitName,
  type BarcodeSymbology,
  type Category,
  type ProductDetail,
  type ProductInput,
  type Unit,
} from './catalogApi';
import { prepareImage, ProductImage } from './productImages';
import StockPanel from './StockPanel';

type Props = {
  isArabic: boolean;
  branchId: string;
  currency: string;
  units: Unit[];
  categories: Category[];
  product: ProductDetail | null;
  canEditMedia: boolean;
  canAdjustStock: boolean;
  onSaved: (product: ProductDetail) => void;
};

type UnitRow = { unitId: string; factor: string; forSale: boolean; forPurchase: boolean };

export const SECONDARY_BUTTON = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60';
const LABEL = 'grid gap-1.5 text-sm font-bold text-slate-700';
const SECTION = 'grid gap-4 rounded-2xl border border-slate-200 p-4';
const SYMBOLOGIES: BarcodeSymbology[] = ['EAN13', 'UPCA', 'CODE128', 'QR'];
const SYMBOLOGY_LABEL: Record<BarcodeSymbology, string> = { EAN13: 'EAN-13', UPCA: 'UPC-A', CODE128: 'Code 128', QR: 'QR' };

const messageOf = (error: unknown, fallback: string) => (error instanceof ApiError || error instanceof Error ? error.message : fallback);

function initialInput(product: ProductDetail | null, units: Unit[]): ProductInput {
  return {
    name: product?.name ?? '',
    description: product?.description ?? null,
    code: product?.code ?? null,
    categoryId: product?.category?.id ?? null,
    price: product?.price ?? '',
    baseUnitId: product?.baseUnit.id ?? units.find((unit) => unit.code === 'piece')?.id ?? units[0]?.id ?? '',
    unitOptions: product?.unitOptions.map((option) => ({ unitId: option.unit.id, factor: option.factor.replace(/\.?0+$/, ''), forSale: option.forSale, forPurchase: option.forPurchase })) ?? [],
    showInPos: product?.showInPos ?? true,
    showInStore: product?.showInStore ?? false,
  };
}

export default function ProductEditor({ isArabic, branchId, currency, units, categories, product, canEditMedia, canAdjustStock, onSaved }: Props) {
  const { branches } = useAuth();
  const branchTimeZone = branches.find((item) => item.id === branchId)?.timezone || undefined;
  const [input, setInput] = useState<ProductInput>(() => initialInput(product, units));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [symbology, setSymbology] = useState<BarcodeSymbology>('EAN13');
  const [barcodeValue, setBarcodeValue] = useState('');
  const [reuseReason, setReuseReason] = useState('');
  const [needsReuseReason, setNeedsReuseReason] = useState(false);

  const t = {
    basics: isArabic ? 'بيانات المنتج' : 'Product details',
    name: isArabic ? 'اسم المنتج' : 'Product name',
    description: isArabic ? 'الوصف' : 'Description',
    category: isArabic ? 'الفئة' : 'Category',
    noCategory: isArabic ? 'بدون فئة' : 'No category',
    price: isArabic ? `السعر (${currency}) لكل وحدة أساسية` : `Price (${currency}) per base unit`,
    code: isArabic ? 'كود المنتج (اختياري)' : 'Product code (optional)',
    unitsTitle: isArabic ? 'وحدات القياس' : 'Units of measure',
    baseUnit: isArabic ? 'الوحدة الأساسية' : 'Base unit',
    extraUnits: isArabic ? 'وحدات إضافية' : 'Extra units',
    addUnit: isArabic ? 'إضافة وحدة' : 'Add unit',
    unit: isArabic ? 'الوحدة' : 'Unit',
    factor: isArabic ? 'تحتوي على (وحدة أساسية)' : 'Contains (base units)',
    forSale: isArabic ? 'للبيع' : 'For sale',
    forPurchase: isArabic ? 'للشراء' : 'For purchase',
    removeUnit: isArabic ? 'حذف الوحدة' : 'Remove unit',
    visibility: isArabic ? 'أماكن الظهور' : 'Where it appears',
    showInPos: isArabic ? 'يظهر في نقطة البيع داخل الجيم' : 'Shown in the in-gym point of sale',
    showInStore: isArabic ? 'يظهر في متجر تطبيق العملاء' : 'Shown in the customer app store',
    save: isArabic ? 'حفظ المنتج' : 'Save product',
    saved: isArabic ? 'تم حفظ المنتج.' : 'Product saved.',
    created: isArabic ? 'تم إنشاء المنتج. يمكنك الآن إضافة الصور والباركود.' : 'Product created. You can now add images and barcodes.',
    images: isArabic ? 'صور المنتج' : 'Product images',
    imagesHelp: isArabic ? 'الصورة الأولى هي الصورة الرئيسية. حتى 8 صور، وتُصغَّر تلقائياً قبل الرفع.' : 'The first image is the main image. Up to 8 images, resized before upload.',
    addImages: isArabic ? 'إضافة صور' : 'Add images',
    primary: isArabic ? 'رئيسية' : 'Main',
    moveEarlier: isArabic ? 'نقل للأمام' : 'Move earlier',
    moveLater: isArabic ? 'نقل للخلف' : 'Move later',
    removeImage: isArabic ? 'حذف الصورة' : 'Remove image',
    barcodes: isArabic ? 'الباركود' : 'Barcodes',
    barcodesHelp: isArabic ? 'اختياري. يمكن إضافة أكثر من باركود، ولا يتكرر الباركود النشط داخل الفرع.' : 'Optional. A product can have several barcodes; an active barcode is unique in the branch.',
    symbology: isArabic ? 'النوع' : 'Type',
    barcodeValue: isArabic ? 'قيمة الباركود' : 'Barcode value',
    addBarcode: isArabic ? 'إضافة باركود' : 'Add barcode',
    generate: isArabic ? 'توليد EAN-13' : 'Generate EAN-13',
    retire: isArabic ? 'إيقاف' : 'Retire',
    retireConfirm: isArabic ? 'إيقاف هذا الباركود؟' : 'Retire this barcode?', retireConfirmText: isArabic ? 'يبقى في السجل ولن يُعاد استخدامه تلقائياً.' : 'It stays in history and is never reused automatically.',
    noBarcodes: isArabic ? 'لا يوجد باركود نشط.' : 'No active barcode.',
    history: isArabic ? 'باركود موقوف سابقاً' : 'Retired barcodes',
    reuseReason: isArabic ? 'سبب إعادة استخدام باركود موقوف سابقاً' : 'Reason to reuse a retired barcode',
    saveFirst: isArabic ? 'احفظ المنتج أولاً لإضافة الصور والباركود.' : 'Save the product first to add images and barcodes.',
    failed: isArabic ? 'تعذر تنفيذ العملية.' : 'The operation failed.',
  };

  const tree = categoryTree(categories.filter((category) => category.status === 'ACTIVE'));
  const activeUnits = units.filter((unit) => unit.isActive || unit.id === input.baseUnitId || input.unitOptions.some((row) => row.unitId === unit.id));

  async function run(operation: () => Promise<ProductDetail>, success?: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await operation();
      onSaved(saved);
      if (success) setNotice(success);
      return true;
    } catch (cause) {
      setError(messageOf(cause, t.failed));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function patch(change: Partial<ProductInput>) {
    setInput((current) => ({ ...current, ...change }));
  }

  function patchUnit(index: number, change: Partial<UnitRow>) {
    setInput((current) => ({ ...current, unitOptions: current.unitOptions.map((row, i) => (i === index ? { ...row, ...change } : row)) }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body: ProductInput = { ...input, code: input.code?.trim() || null, description: input.description?.trim() || null };
    if (product) await run(() => catalogApi.updateProduct(product.id, body), t.saved);
    else await run(() => catalogApi.createProduct(branchId, body), t.created);
  }

  async function addFiles(files: FileList | null) {
    if (!product || !files) return;
    for (const file of Array.from(files)) {
      const ok = await run(async () => catalogApi.addImage(product.id, await prepareImage(file)));
      if (!ok) break;
    }
  }

  function moveImage(index: number, delta: number) {
    if (!product) return;
    const ids = product.images.map((image) => image.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target] as string, ids[index] as string];
    void run(() => catalogApi.reorderImages(product.id, ids));
  }

  async function addBarcode(generate: boolean) {
    if (!product) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await catalogApi.addBarcode(product.id, generate
        ? { symbology: 'EAN13', generate: true }
        : { symbology, value: barcodeValue, ...(needsReuseReason && reuseReason.trim() ? { reuseReason: reuseReason.trim() } : {}) });
      onSaved(saved);
      setBarcodeValue('');
      setReuseReason('');
      setNeedsReuseReason(false);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409 && /reuse/i.test(cause.message)) setNeedsReuseReason(true);
      setError(messageOf(cause, t.failed));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5">
      {error && <InlineAlert message={error} />}
      {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-800" role="status">{notice}</p>}

      <form className="grid gap-5" onSubmit={submit}>
        <fieldset className={SECTION} disabled={busy}>
          <legend className="px-1 text-sm font-extrabold text-slate-900">{t.basics}</legend>
          <label className={LABEL}>{t.name}
            <input className="form-control" maxLength={120} onChange={(event) => patch({ name: event.target.value })} required value={input.name} />
          </label>
          <label className={LABEL}>{t.description}
            <textarea className="form-control min-h-24" maxLength={2000} onChange={(event) => patch({ description: event.target.value })} value={input.description ?? ''} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={LABEL}>{t.category}
              <select className="form-control" onChange={(event) => patch({ categoryId: event.target.value || null })} value={input.categoryId ?? ''}>
                <option value="">{t.noCategory}</option>
                {tree.map(({ category, depth }) => <option key={category.id} value={category.id}>{`${'— '.repeat(depth)}${category.name}`}</option>)}
              </select>
            </label>
            <label className={LABEL}>{t.price}
              <input className="form-control" inputMode="decimal" onChange={(event) => patch({ price: event.target.value.trim() })} pattern="\d{1,10}(\.\d{1,2})?" required value={input.price} />
            </label>
            <label className={LABEL}>{t.code}
              <input className="form-control" dir="ltr" maxLength={64} onChange={(event) => patch({ code: event.target.value })} value={input.code ?? ''} />
            </label>
          </div>
        </fieldset>

        <fieldset className={SECTION} disabled={busy}>
          <legend className="px-1 text-sm font-extrabold text-slate-900">{t.unitsTitle}</legend>
          <label className={LABEL}>{t.baseUnit}
            <select className="form-control" onChange={(event) => patch({ baseUnitId: event.target.value })} required value={input.baseUnitId}>
              {activeUnits.map((unit) => <option key={unit.id} value={unit.id}>{unitName(unit, isArabic)}</option>)}
            </select>
          </label>
          <div className="grid gap-3">
            <p className="text-sm font-bold text-slate-700">{t.extraUnits}</p>
            {input.unitOptions.map((row, index) => (
              <div className="grid items-end gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-[1fr_1fr_auto]" key={index}>
                <label className={LABEL}>{t.unit}
                  <select className="form-control" onChange={(event) => patchUnit(index, { unitId: event.target.value })} required value={row.unitId}>
                    <option value="" />
                    {activeUnits.filter((unit) => unit.id !== input.baseUnitId).map((unit) => <option key={unit.id} value={unit.id}>{unitName(unit, isArabic)}</option>)}
                  </select>
                </label>
                <label className={LABEL}>{t.factor}
                  <input className="form-control" inputMode="decimal" onChange={(event) => patchUnit(index, { factor: event.target.value.trim() })} pattern="\d{1,9}(\.\d{1,3})?" required value={row.factor} />
                </label>
                <button aria-label={t.removeUnit} className="icon-button" onClick={() => setInput((current) => ({ ...current, unitOptions: current.unitOptions.filter((_row, i) => i !== index) }))} type="button"><Trash2 aria-hidden="true" className="h-5 w-5" /></button>
                <div className="flex flex-wrap gap-4 text-sm text-slate-700 sm:col-span-3">
                  <label className="inline-flex items-center gap-2"><input checked={row.forSale} onChange={(event) => patchUnit(index, { forSale: event.target.checked })} role="switch" type="checkbox" />{t.forSale}</label>
                  <label className="inline-flex items-center gap-2"><input checked={row.forPurchase} onChange={(event) => patchUnit(index, { forPurchase: event.target.checked })} role="switch" type="checkbox" />{t.forPurchase}</label>
                </div>
              </div>
            ))}
            {input.unitOptions.length < 10 && (
              <button className={`${SECONDARY_BUTTON} justify-self-start`} onClick={() => patch({ unitOptions: [...input.unitOptions, { unitId: '', factor: '', forSale: true, forPurchase: false }] })} type="button">
                <Plus aria-hidden="true" className="h-4 w-4" />{t.addUnit}
              </button>
            )}
          </div>
        </fieldset>

        <fieldset className={SECTION} disabled={busy}>
          <legend className="px-1 text-sm font-extrabold text-slate-900">{t.visibility}</legend>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700"><input checked={input.showInPos} onChange={(event) => patch({ showInPos: event.target.checked })} role="switch" type="checkbox" />{t.showInPos}</label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700"><input checked={input.showInStore} onChange={(event) => patch({ showInStore: event.target.checked })} role="switch" type="checkbox" />{t.showInStore}</label>
        </fieldset>

        <button className="primary-button" disabled={busy} type="submit">
          {busy && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}{t.save}
        </button>
      </form>

      {!product && <p className="text-sm text-slate-500">{t.saveFirst}</p>}

      {product && product.stock !== undefined && (
        <StockPanel
          canAdjust={canAdjustStock && product.status === 'ACTIVE'}
          isArabic={isArabic}
          key={`${product.id}:${product.stock?.quantity ?? 'none'}:${product.stock?.lowStockThreshold ?? ''}`}
          onChanged={() => { void catalogApi.product(product.id).then(onSaved).catch(() => undefined); }}
          productId={product.id}
          stock={product.stock}
          timeZone={branchTimeZone}
          unitName={unitName(product.baseUnit, isArabic)}
        />
      )}

      {product && canEditMedia && (
        <>
          <section className={SECTION} aria-label={t.images}>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">{t.images}</h3>
              <p className="mt-1 text-xs text-slate-500">{t.imagesHelp}</p>
            </div>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {product.images.map((image, index) => (
                <li className="grid gap-2 rounded-xl border border-slate-200 p-2" key={image.id}>
                  <ProductImage alt={`${product.name} ${index + 1}`} className="aspect-square w-full rounded-lg" imageId={image.id} productId={product.id} />
                  <div className="flex items-center justify-between gap-1">
                    {index === 0 ? <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">{t.primary}</span> : <span />}
                    <span className="flex">
                      <button aria-label={t.moveEarlier} className="icon-button" disabled={busy || index === 0} onClick={() => moveImage(index, -1)} type="button">
                        <BackArrow />
                      </button>
                      <button aria-label={t.moveLater} className="icon-button" disabled={busy || index === product.images.length - 1} onClick={() => moveImage(index, 1)} type="button">
                        <ForwardArrow />
                      </button>
                      <button aria-label={t.removeImage} className="icon-button" disabled={busy} onClick={() => void run(() => catalogApi.removeImage(product.id, image.id))} type="button"><Trash2 aria-hidden="true" className="h-4 w-4" /></button>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
            {product.images.length < 8 && (
              <label className={`${SECONDARY_BUTTON} cursor-pointer justify-self-start`}>
                <ImagePlus aria-hidden="true" className="h-4 w-4" />{t.addImages}
                <input accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} multiple onChange={(event) => { void addFiles(event.target.files); event.target.value = ''; }} type="file" />
              </label>
            )}
          </section>

          <section className={SECTION} aria-label={t.barcodes} data-unsaved="ignore">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">{t.barcodes}</h3>
              <p className="mt-1 text-xs text-slate-500">{t.barcodesHelp}</p>
            </div>
            {product.barcodes.length === 0 ? <p className="text-sm text-slate-500">{t.noBarcodes}</p> : (
              <ul className="grid gap-2">
                {product.barcodes.map((barcode) => (
                  <li className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2" key={barcode.id}>
                    <span className="flex min-w-0 items-center gap-2 text-sm">
                      <BarcodeIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-500" />
                      <span className="font-bold text-slate-500">{SYMBOLOGY_LABEL[barcode.symbology]}</span>
                      <span className="truncate font-mono text-slate-900" dir="ltr">{barcode.value}</span>
                    </span>
                    <button className={SECONDARY_BUTTON} disabled={busy} onClick={() => { void askConfirm({ title: t.retireConfirm, message: t.retireConfirmText, tone: 'danger', confirmLabel: t.retire }).then((ok) => { if (ok) void run(() => catalogApi.retireBarcode(product.id, barcode.id)); }); }} type="button">{t.retire}</button>
                  </li>
                ))}
              </ul>
            )}
            <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
              <label className={LABEL}>{t.symbology}
                <select className="form-control" onChange={(event) => setSymbology(event.target.value as BarcodeSymbology)} value={symbology}>
                  {SYMBOLOGIES.map((item) => <option key={item} value={item}>{SYMBOLOGY_LABEL[item]}</option>)}
                </select>
              </label>
              <label className={LABEL}>{t.barcodeValue}
                <input className="form-control font-mono" dir="ltr" maxLength={512} onChange={(event) => setBarcodeValue(event.target.value)} value={barcodeValue} />
              </label>
            </div>
            {needsReuseReason && (
              <label className={LABEL}>{t.reuseReason}
                <input className="form-control" maxLength={200} minLength={3} onChange={(event) => setReuseReason(event.target.value)} value={reuseReason} />
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <button className={SECONDARY_BUTTON} disabled={busy || barcodeValue.length === 0 || (needsReuseReason && reuseReason.trim().length < 3)} onClick={() => void addBarcode(false)} type="button">
                <Plus aria-hidden="true" className="h-4 w-4" />{t.addBarcode}
              </button>
              <button className={SECONDARY_BUTTON} disabled={busy} onClick={() => void addBarcode(true)} type="button">
                <Sparkles aria-hidden="true" className="h-4 w-4" />{t.generate}
              </button>
            </div>
            {product.barcodeHistory.length > 0 && (
              <details className="text-sm text-slate-600">
                <summary className="cursor-pointer font-bold">{t.history} ({product.barcodeHistory.length})</summary>
                <ul className="mt-2 grid gap-1">
                  {product.barcodeHistory.map((barcode) => (
                    <li className="flex flex-wrap gap-2" key={barcode.id}>
                      <span className="font-mono" dir="ltr">{barcode.value}</span>
                      {barcode.retireReason && <span className="text-slate-500">— {barcode.retireReason}</span>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        </>
      )}
    </div>
  );
}
