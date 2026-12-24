import { Stepper } from '../../shared/ui/Stepper';
import { useMemo, useState, type FormEvent } from 'react';
import { LoaderCircle } from 'lucide-react';
import { ImagePlus, Save, Trash2 } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import Modal from '../../shared/ui/Modal';
import { fileToPhoto } from '../members/memberPhoto';
import { clock, errorText, KIND_LABELS, slotStarts, type Service, type ServiceCategory, type ServiceKind, type ServiceLayout } from './servicesShared';

// SRV-01: create or edit a service. Fields the owner hid in Settings are not shown and not sent; fields made required
// must be filled. A service for every branch is the owner's; anyone else adds services for the selected branch.
// The appointment times preview shows how the interval and session length split a morning, to avoid overlaps.

const MONEY = '^\\d{1,10}(\\.\\d{1,2})?$';

type Props = {
  isArabic: boolean;
  layout: ServiceLayout;
  categories: ServiceCategory[];
  service: Service | null;
  onSaved: (service: Service, message: string) => void;
  onCancel: () => void;
};

export default function ServiceForm({ isArabic, layout, categories, service, onSaved, onCancel }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const editing = service !== null;
  const shown = (field: keyof ServiceLayout['fields']) => layout.fields[field] !== 'HIDDEN';
  const required = (field: keyof ServiceLayout['fields']) => layout.fields[field] === 'REQUIRED';

  const [name, setName] = useState(service?.name ?? '');
  const [kind, setKind] = useState<ServiceKind>(service?.kind ?? 'SESSION');
  const [scope, setScope] = useState<'branch' | 'all'>(service ? (service.branchId ? 'branch' : 'all') : auth.isOwner ? 'all' : 'branch');
  const [categoryId, setCategoryId] = useState(service?.categoryId ?? '');
  const [description, setDescription] = useState(service?.description ?? '');
  const [image, setImage] = useState<string | null>(service?.image ?? null);
  const [interval, setInterval] = useState(String(service?.slotIntervalMinutes ?? 60));
  const [sessionMinutes, setSessionMinutes] = useState(service?.sessionMinutes ? String(service.sessionMinutes) : '');
  const [bufferMinutes, setBufferMinutes] = useState(String(service?.bufferMinutes ?? 0));
  const [capacity, setCapacity] = useState(String(service?.capacity ?? 1));
  const [freezeDays, setFreezeDays] = useState(service?.freezeDays ? String(service.freezeDays) : '');
  const [price, setPrice] = useState(service?.price ?? '');
  const [gender, setGender] = useState<'' | 'MALE' | 'FEMALE'>(service?.eligibleGender ?? '');
  const [isActive, setIsActive] = useState(service?.isActive ?? true);
  const [bookable, setBookable] = useState(service?.bookable ?? true);
  const [quick, setQuick] = useState(service?.showInQuickActions ?? false);
  const [inApp, setInApp] = useState(service?.showInApp ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preview = useMemo(() => {
    const step = Number(interval);
    const length = sessionMinutes ? Number(sessionMinutes) : null;
    if (!Number.isInteger(step) || step < 5) return [];
    return slotStarts(600, 840, step, length && length >= 5 ? length : null).slice(0, 4);
  }, [interval, sessionMinutes]);

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      setImage(await fileToPhoto(file));
    } catch (reason) {
      const code = reason instanceof Error ? reason.message : '';
      setError(code === 'notImage' ? pick('الملف ليس صورة.', 'The file is not a picture.') : code === 'tooLarge' ? pick('الصورة أكبر من 10 ميجابايت.', 'The picture is larger than 10 MB.') : pick('تعذر قراءة الصورة.', 'Could not read the picture.'));
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!branchId) return;
    setBusy(true);
    setError(null);
    const body: Record<string, unknown> = {
      name: name.trim(),
      kind,
      price,
      slotIntervalMinutes: Number(interval),
      isActive,
      bookable: kind === 'SESSION' ? bookable : false,
    };
    if (kind === 'FREEZE_DAYS') body.freezeDays = Number(freezeDays);
    if (shown('category')) body.categoryId = categoryId || null;
    if (shown('description')) body.description = description.trim() || null;
    if (shown('image')) body.image = image;
    if (shown('sessionMinutes')) body.sessionMinutes = sessionMinutes ? Number(sessionMinutes) : null;
    if (shown('bufferMinutes')) body.bufferMinutes = Number(bufferMinutes || 0);
    if (shown('capacity')) body.capacity = Number(capacity || 1);
    if (shown('eligibleGender')) body.eligibleGender = gender || null;
    if (layout.buttons.quickActionsSwitch === 'SHOWN') body.showInQuickActions = quick;
    if (layout.buttons.memberAppSwitch === 'SHOWN') body.showInApp = inApp;
    try {
      const saved = editing
        ? await apiRequest<Service>(`/services/${service.id}`, { method: 'PATCH', body })
        : await apiRequest<Service>('/services', { method: 'POST', body: { ...body, ...(scope === 'branch' ? { branchId } : {}) } });
      onSaved(saved, editing ? pick('حُفظت الخدمة.', 'Service saved.') : pick('أُضيفت الخدمة.', 'Service added.'));
    } catch (reason) {
      setError(errorText(reason, pick('تعذر حفظ الخدمة.', 'Could not save the service.')));
    } finally {
      setBusy(false);
    }
  }

  const label = 'grid gap-1 text-sm font-bold text-slate-700';
  const activeCategories = categories.filter((c) => c.isActive || c.id === categoryId);

  return (
    <Modal closeLabel={pick('إغلاق', 'Close')} onClose={onCancel} title={editing ? pick('تعديل خدمة', 'Edit service') : pick('إنشاء خدمة جديدة', 'New service')} wide>
      <form className="grid gap-4" onSubmit={(event) => void submit(event)}>
        {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>{pick('اسم الخدمة', 'Service name')}
            <input className="form-control" maxLength={80} minLength={2} onChange={(e) => setName(e.target.value)} required value={name} />
          </label>
          <label className={label}>{pick('نوع الخدمة', 'Kind')}
            <select className="form-control" onChange={(e) => setKind(e.target.value as ServiceKind)} value={kind}>
              {(Object.keys(KIND_LABELS) as ServiceKind[]).map((k) => <option key={k} value={k}>{isArabic ? KIND_LABELS[k].ar : KIND_LABELS[k].en}</option>)}
            </select>
          </label>
          {!editing && (
            <label className={label}>{pick('تتبع', 'Belongs to')}
              <select className="form-control" disabled={!auth.isOwner} onChange={(e) => setScope(e.target.value as 'branch' | 'all')} value={scope}>
                {auth.isOwner && <option value="all">{pick('كل الفروع', 'Every branch')}</option>}
                <option value="branch">{pick('هذا الفرع فقط', 'This branch only')}</option>
              </select>
            </label>
          )}
          {shown('category') && (
            <label className={label}>{pick('الفئة', 'Category')}
              <select className="form-control" onChange={(e) => setCategoryId(e.target.value)} required={required('category')} value={categoryId}>
                <option value="">{pick('بدون فئة', 'No category')}</option>
                {activeCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}
          <label className={label}>{pick('السعر', 'Price')}
            <input className="form-control" dir="ltr" inputMode="decimal" onChange={(e) => setPrice(e.target.value)} pattern={MONEY} placeholder="50000.00" required value={price} />
          </label>
          {kind === 'FREEZE_DAYS' && (
            <label className={label}>{pick('أيام التجميد التي تضيفها', 'Freeze days it adds')}
              <Stepper><input className="form-control" max={365} min={1} onChange={(e) => setFreezeDays(e.target.value)} required type="number" value={freezeDays} /></Stepper>
            </label>
          )}
          {shown('eligibleGender') && (
            <label className={label}>{pick('الجنس المسموح', 'Allowed gender')}
              <select className="form-control" onChange={(e) => setGender(e.target.value as '' | 'MALE' | 'FEMALE')} value={gender}>
                <option value="">{pick('الجميع', 'Everyone')}</option>
                <option value="MALE">{pick('رجال', 'Men')}</option>
                <option value="FEMALE">{pick('نساء', 'Women')}</option>
              </select>
            </label>
          )}
        </div>

        {shown('description') && (
          <label className={label}>{pick('الوصف (يظهر للعميل)', 'Description (shown to the member)')}
            <textarea className="form-control min-h-20" maxLength={1000} onChange={(e) => setDescription(e.target.value)} required={required('description')} value={description} />
          </label>
        )}

        {kind === 'SESSION' && (
          <fieldset className="grid gap-3 rounded-2xl border border-slate-200 p-4">
            <legend className="px-1 text-sm font-extrabold">{pick('مدة الخدمة', 'Duration')}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={label}>{pick('الفاصل بين بدايات المواعيد (دقيقة)', 'Minutes between appointment starts')}
                <Stepper><input className="form-control" max={720} min={5} onChange={(e) => setInterval(e.target.value)} required type="number" value={interval} /></Stepper>
              </label>
              {shown('sessionMinutes') && (
                <label className={label}>{pick('مدة جلسة العميل (دقيقة)', 'Session length (minutes)')}
                  <Stepper><input className="form-control" max={720} min={5} onChange={(e) => setSessionMinutes(e.target.value)} placeholder={pick('مثل الفاصل', 'Same as the interval')} type="number" value={sessionMinutes} /></Stepper>
                </label>
              )}
              {shown('bufferMinutes') && (
                <label className={label}>{pick('وقت التجهيز بعد الجلسة (دقيقة)', 'Minutes kept free after a session')}
                  <Stepper><input className="form-control" max={240} min={0} onChange={(e) => setBufferMinutes(e.target.value)} type="number" value={bufferMinutes} /></Stepper>
                </label>
              )}
              {shown('capacity') && (
                <label className={label}>{pick('عدد الأشخاص في الموعد', 'People per appointment')}
                  <Stepper><input className="form-control" max={100} min={1} onChange={(e) => setCapacity(e.target.value)} type="number" value={capacity} /></Stepper>
                </label>
              )}
            </div>
            {layout.buttons.timesPreview === 'SHOWN' && (
              <div aria-live="polite" className="rounded-xl bg-slate-50 p-3 text-sm">
                <p className="text-xs font-bold text-slate-500">{pick('معاينة المواعيد من الساعة 10:00', 'Appointment times from 10:00')}</p>
                <p className="mt-1 flex flex-wrap gap-2" dir="ltr">{preview.length ? preview.map((s) => <span className="rounded-lg bg-white px-2 py-1 font-semibold tabular-nums shadow-sm" key={s.start}>{clock(s.start)} – {clock(s.end)}</span>) : '—'}</p>
              </div>
            )}
          </fieldset>
        )}

        {shown('image') && (
          <div className="grid gap-2">
            <span className="text-sm font-bold text-slate-700">{pick('صورة الخدمة (تظهر في تطبيق العضو)', 'Picture (shown in the member app)')}{required('image') ? ' *' : ''}</span>
            <div className="flex flex-wrap items-center gap-3">
              {image && <img alt="" className="h-16 w-16 rounded-xl object-cover" src={image} />}
              <label className="secondary-button cursor-pointer"><ImagePlus className="h-4 w-4" />{pick('اختيار صورة', 'Choose a picture')}
                <input accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void pickImage(e.target.files?.[0])} type="file" />
              </label>
              {image && <button className="secondary-button" onClick={() => setImage(null)} type="button"><Trash2 className="h-4 w-4" />{pick('إزالة', 'Remove')}</button>}
            </div>
          </div>
        )}

        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm"><input checked={isActive} onChange={(e) => setIsActive(e.target.checked)} role="switch" type="checkbox" />{pick('نشطة ومتاحة', 'Active and available')}</label>
          {kind === 'SESSION' && <label className="flex items-center gap-2 text-sm"><input checked={bookable} onChange={(e) => setBookable(e.target.checked)} role="switch" type="checkbox" />{pick('تُحجز بموعد', 'Taken by appointment')}</label>}
          {layout.buttons.quickActionsSwitch === 'SHOWN' && <label className="flex items-center gap-2 text-sm"><input checked={quick} onChange={(e) => setQuick(e.target.checked)} role="switch" type="checkbox" />{pick('إظهارها في الإجراءات السريعة', 'Show in quick actions')}</label>}
          {layout.buttons.memberAppSwitch === 'SHOWN' && <label className="flex items-center gap-2 text-sm"><input checked={inApp} onChange={(e) => setInApp(e.target.checked)} role="switch" type="checkbox" />{pick('إظهارها في تطبيق العضو', 'Show in the member app')}</label>}
        </div>

        <div className="flex flex-wrap gap-2">
          <button className="primary-button" disabled={busy || !branchId || (required('image') && !image)} type="submit">
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{editing ? pick('حفظ', 'Save') : pick('إنشاء الخدمة', 'Create service')}
          </button>
          <button className="secondary-button" disabled={busy} onClick={onCancel} type="button">{pick('إلغاء', 'Cancel')}</button>
        </div>
      </form>
    </Modal>
  );
}
