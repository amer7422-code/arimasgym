import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Check, LoaderCircle, Plus, RefreshCw, Tags } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';
import { useAuth, type Branch } from '../../auth/AuthProvider';

type Plan = {
  id: string;
  branchId: string | null;
  name: string;
  durationDays: number;
  sessions: number | null;
  price: string;
  currency: string;
  access: 'HOME_BRANCH' | 'SELECTED_BRANCHES' | 'ALL_BRANCHES';
  allowedBranchIds: string[];
  maxFreezeDays: number;
  isActive: boolean;
  branchPrices: { branchId: string; price: string; currency: string }[];
  priceAtBranch: { branchId: string; price: string; currency: string } | null;
};

type Props = { isArabic: boolean };

type PlanDraft = { name: string; price: string; maxFreezeDays: string; isActive: boolean };

const messageOf = (error: unknown, fallback: string) =>
  error instanceof ApiError || error instanceof Error ? error.message : fallback;

export default function SubscriptionPlansPage({ isArabic }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const branch = auth.branches.find((item) => item.id === branchId);
  const canManage = auth.hasPermission('plan.manage');
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;
  const requestVersion = useRef(0);

  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingPlan, setEditingPlan] = useState<string | null>(null);
  const [planDraft, setPlanDraft] = useState<PlanDraft>({ name: '', price: '', maxFreezeDays: '30', isActive: true });
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [access, setAccess] = useState<Plan['access']>('HOME_BRANCH');

  const words = {
    title: isArabic ? 'خطط الاشتراك والأسعار' : 'Subscription plans & pricing',
    description: isArabic
      ? 'إدارة مدد الاشتراك والجلسات ونطاق الوصول والأسعار الأساسية وأسعار الفروع.'
      : 'Manage durations, sessions, access scope, base prices and branch-specific prices.',
    refresh: isArabic ? 'تحديث' : 'Refresh',
    loading: isArabic ? 'جارٍ تحميل الخطط…' : 'Loading plans…',
    empty: isArabic ? 'لا توجد خطط متاحة لهذا الفرع.' : 'No plans are available for this branch.',
    create: isArabic ? 'إنشاء خطة جديدة' : 'Create a plan',
    save: isArabic ? 'حفظ' : 'Save',
    cancel: isArabic ? 'إلغاء' : 'Cancel',
    edit: isArabic ? 'تعديل' : 'Edit',
    active: isArabic ? 'مفعّلة' : 'Active',
    inactive: isArabic ? 'معطّلة' : 'Inactive',
  };

  const load = useCallback(async () => {
    if (activeBranch.current !== branchId) return;
    if (!canManage || !branchId) {
      setPlans([]);
      setLoading(false);
      return;
    }
    const version = ++requestVersion.current;
    setLoading(true);
    setError(null);
    try {
      const result = await apiRequest<Plan[]>(
        `/plans?branchId=${encodeURIComponent(branchId)}&includeInactive=true`,
      );
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setPlans(result);
    } catch (cause) {
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setError(messageOf(cause, isArabic ? 'تعذر تحميل الخطط.' : 'Could not load plans.'));
    } finally {
      if (version === requestVersion.current && activeBranch.current === branchId) setLoading(false);
    }
  }, [branchId, canManage, isArabic]);

  useEffect(() => {
    activeBranch.current = branchId;
    requestVersion.current += 1;
    setEditingPlan(null);
    setPriceDrafts({});
    void load();
    return () => { requestVersion.current += 1; };
  }, [branchId, load]);

  async function runAction(operation: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await operation();
    } catch (cause) {
      setError(messageOf(cause, isArabic ? 'تعذر تنفيذ العملية.' : 'The operation failed.'));
    } finally {
      setBusy(false);
    }
  }

  async function createPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!branchId) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const selectedAccess = String(form.get('access')) as Plan['access'];
    const allowedBranchIds = form.getAll('allowedBranchIds').map(String);
    if (selectedAccess === 'SELECTED_BRANCHES' && allowedBranchIds.length === 0) {
      setError(isArabic ? 'اختر فرعًا واحدًا على الأقل.' : 'Select at least one allowed branch.');
      return;
    }
    const selectedBranch = String(form.get('branchId') ?? '');
    const body = {
      name: String(form.get('name') ?? '').trim(),
      durationDays: Number(form.get('durationDays')),
      sessions: String(form.get('sessions') ?? '').trim() ? Number(form.get('sessions')) : undefined,
      price: String(form.get('price') ?? '').trim(),
      currency: String(form.get('currency') ?? '').trim().toUpperCase(),
      access: selectedAccess,
      maxFreezeDays: Number(form.get('maxFreezeDays') || 30),
      ...(selectedBranch ? { branchId: selectedBranch } : {}),
      ...(selectedAccess === 'SELECTED_BRANCHES' ? { allowedBranchIds } : {}),
    };
    await runAction(async () => {
      await apiRequest('/plans', { method: 'POST', body });
      setNotice(isArabic ? 'تم إنشاء الخطة.' : 'Plan created.');
      formElement.reset();
      setAccess('HOME_BRANCH');
      await load();
    });
  }

  async function updatePlan(event: FormEvent<HTMLFormElement>, plan: Plan) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      name: String(form.get('name') ?? '').trim(),
      price: String(form.get('price') ?? '').trim(),
      maxFreezeDays: Number(form.get('maxFreezeDays')),
      isActive: String(form.get('isActive')) === 'true',
    };
    await runAction(async () => {
      await apiRequest(`/plans/${plan.id}`, { method: 'PATCH', body });
      setEditingPlan(null);
      setNotice(isArabic ? 'تم تحديث الخطة.' : 'Plan updated.');
      await load();
    });
  }

  async function saveBranchPrice(plan: Plan, targetBranch: Branch) {
    const key = `${plan.id}:${targetBranch.id}`;
    const value = (priceDrafts[key] ?? plan.branchPrices.find((item) => item.branchId === targetBranch.id)?.price ?? '').trim();
    await runAction(async () => {
      if (value) {
        await apiRequest(`/plans/${plan.id}/branch-prices/${targetBranch.id}`, { method: 'PUT', body: { price: value } });
        setNotice(isArabic ? 'تم حفظ سعر الفرع.' : 'Branch price saved.');
      } else if (plan.branchPrices.some((item) => item.branchId === targetBranch.id)) {
        await apiRequest(`/plans/${plan.id}/branch-prices/${targetBranch.id}`, { method: 'DELETE' });
        setNotice(isArabic ? 'أزيل السعر الخاص وعاد الفرع للسعر الأساسي إن تطابقت العملة.' : 'Branch override removed; the base price applies when currencies match.');
      }
      await load();
    });
  }

  if (!canManage) return null;

  return (
    <div className="space-y-6" dir={isArabic ? 'rtl' : 'ltr'}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-500">
            <Tags className="h-4 w-4" aria-hidden="true" />
            {isArabic ? 'العضويات والاشتراكات' : 'Membership'}
          </div>
          <h1 className="text-2xl font-black text-slate-950">{words.title}</h1>
          <p className="mt-2 max-w-3xl text-sm leading-7 text-slate-500">{words.description}</p>
        </div>
        <button className="secondary-button" disabled={loading || busy} onClick={() => void load()} type="button">
          <RefreshCw className="h-4 w-4" aria-hidden="true" />{words.refresh}
        </button>
      </header>

      {error && <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}<button className="ms-auto font-bold underline" onClick={() => void load()} type="button">{isArabic ? 'إعادة المحاولة' : 'Retry'}</button></div>}
      {notice && <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800" role="status">{notice}</p>}
      {!branch && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800" role="status">{isArabic ? 'اختر فرعًا أولاً لعرض خططه.' : 'Select a branch to view its plans.'}</p>}
      {loading && <div className="flex items-center gap-2 text-sm text-slate-500" role="status"><LoaderCircle className="h-4 w-4 animate-spin" />{words.loading}</div>}

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2"><Check className="h-5 w-5 text-slate-500" /><h2 className="font-extrabold">{isArabic ? 'الخطط المتاحة في الفرع' : 'Plans available at this branch'}</h2></div>
        {plans.map((plan) => (
          <article className="space-y-3 rounded-xl border border-slate-100 p-4" key={plan.id} data-testid={`plan-card-${plan.id}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold">{plan.name}</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {plan.durationDays} {isArabic ? 'يوم' : 'days'} · {plan.sessions ?? (isArabic ? 'غير محدود' : 'Unlimited sessions')} · {plan.price} {plan.currency} · {plan.access} · {plan.isActive ? words.active : words.inactive}
                </p>
                {plan.priceAtBranch
                  ? <p className="mt-1 text-sm font-semibold text-slate-700">{isArabic ? 'سعر البيع في الفرع:' : 'Branch sale price:'} {plan.priceAtBranch.price} {plan.priceAtBranch.currency}</p>
                  : <p className="mt-1 text-xs text-amber-700">{isArabic ? 'لا يوجد سعر صالح لهذه العملة في الفرع.' : 'No valid price is configured for this branch currency.'}</p>}
              </div>
              {(auth.isOwner || plan.branchId === branchId) && (
                <button className="secondary-button" onClick={() => {
                  setEditingPlan(editingPlan === plan.id ? null : plan.id);
                  setPlanDraft({ name: plan.name, price: plan.price, maxFreezeDays: String(plan.maxFreezeDays), isActive: plan.isActive });
                }} type="button">{editingPlan === plan.id ? words.cancel : words.edit}</button>
              )}
            </div>

            {editingPlan === plan.id && (
              <form className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2" onSubmit={(event) => void updatePlan(event, plan)}>
                <label className="space-y-1 text-sm"><span>{isArabic ? 'اسم الخطة' : 'Plan name'}</span><input className="form-control" maxLength={100} minLength={2} name="name" required value={planDraft.name} onChange={(event) => setPlanDraft((current) => ({ ...current, name: event.target.value }))} /></label>
                <label className="space-y-1 text-sm"><span>{isArabic ? 'السعر الأساسي' : 'Base price'} ({plan.currency})</span><input className="form-control" inputMode="decimal" name="price" pattern="^\d+(\.\d{1,2})?$" required value={planDraft.price} onChange={(event) => setPlanDraft((current) => ({ ...current, price: event.target.value }))} /></label>
                <label className="space-y-1 text-sm"><span>{isArabic ? 'أقصى أيام تجميد' : 'Maximum freeze days'}</span><input className="form-control" max="365" min="0" name="maxFreezeDays" required type="number" value={planDraft.maxFreezeDays} onChange={(event) => setPlanDraft((current) => ({ ...current, maxFreezeDays: event.target.value }))} /></label>
                <label className="space-y-1 text-sm"><span>{isArabic ? 'الحالة' : 'Status'}</span><select className="form-control" defaultValue={String(planDraft.isActive)} name="isActive"><option value="true">{words.active}</option><option value="false">{words.inactive}</option></select></label>
                <div className="flex gap-2 sm:col-span-2"><button className="primary-button" disabled={busy} type="submit">{words.save}</button><button className="secondary-button" onClick={() => setEditingPlan(null)} type="button">{words.cancel}</button></div>
              </form>
            )}

            {!plan.branchId && auth.isOwner && (
              <div className="space-y-2 rounded-lg bg-slate-50 p-3">
                <h4 className="text-sm font-bold">{isArabic ? 'أسعار الخطة حسب الفرع' : 'Branch-specific prices'}</h4>
                <p className="text-xs text-slate-500">{isArabic ? 'كل سعر خاص يُحفظ بعملة الفرع. اترك الحقل فارغًا لإزالة السعر الخاص؛ لا يحدث تحويل تلقائي للعملات.' : 'Each override is stored in the branch currency. Clear a value to remove the override; currencies are never converted automatically.'}</p>
                {auth.branches.map((targetBranch) => (
                  <div className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_auto]" key={targetBranch.id}>
                    <span className="text-sm">{targetBranch.name} · {targetBranch.currency}</span>
                    <input aria-label={`${plan.name} — ${targetBranch.name} price`} className="form-control" inputMode="decimal" placeholder={plan.currency === targetBranch.currency ? plan.price : (isArabic ? 'أدخل سعرًا بعملة الفرع' : 'Enter a price in the branch currency')} value={priceDrafts[`${plan.id}:${targetBranch.id}`] ?? plan.branchPrices.find((item) => item.branchId === targetBranch.id)?.price ?? ''} onChange={(event) => setPriceDrafts((current) => ({ ...current, [`${plan.id}:${targetBranch.id}`]: event.target.value }))} />
                    <button className="secondary-button" disabled={busy} onClick={() => void saveBranchPrice(plan, targetBranch)} type="button">{words.save}</button>
                  </div>
                ))}
              </div>
            )}
          </article>
        ))}
        {!loading && plans.length === 0 && !error && <p className="text-sm text-slate-500">{words.empty}</p>}
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-extrabold">{words.create}</h2>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => void createPlan(event)}>
          <label className="space-y-1 text-sm"><span>{isArabic ? 'اسم الخطة' : 'Plan name'}</span><input className="form-control" maxLength={100} minLength={2} name="name" required /></label>
          <label className="space-y-1 text-sm"><span>{isArabic ? 'المدة بالأيام' : 'Duration in days'}</span><input className="form-control" defaultValue="30" max="3660" min="1" name="durationDays" required type="number" /></label>
          <label className="space-y-1 text-sm"><span>{isArabic ? 'عدد الجلسات (اختياري)' : 'Sessions (optional)'}</span><input className="form-control" max="10000" min="1" name="sessions" type="number" /></label>
          <label className="space-y-1 text-sm"><span>{isArabic ? 'السعر الأساسي' : 'Base price'}</span><input className="form-control" inputMode="decimal" name="price" pattern="^\d+(\.\d{1,2})?$" placeholder="1500.00" required /></label>
          <label className="space-y-1 text-sm"><span>{isArabic ? 'العملة' : 'Currency'}</span><input className="form-control" defaultValue={branch?.currency ?? 'SDG'} maxLength={3} minLength={3} name="currency" pattern="[A-Za-z]{3}" required /></label>
          <label className="space-y-1 text-sm"><span>{isArabic ? 'ملكية الخطة' : 'Plan ownership'}</span><select className="form-control" defaultValue={auth.isOwner ? '' : (branchId ?? '')} name="branchId" disabled={!auth.isOwner}>{auth.isOwner && <option value="">{isArabic ? 'خطة عامة للمؤسسة' : 'Organization-wide plan'}</option>}{branch && <option value={branch.id}>{branch.name}</option>}</select>{!auth.isOwner && <input type="hidden" name="branchId" value={branchId ?? ''} />}</label>
          <label className="space-y-1 text-sm"><span>{isArabic ? 'نطاق الوصول' : 'Access scope'}</span><select className="form-control" name="access" value={access} onChange={(event) => setAccess(event.target.value as Plan['access'])}><option value="HOME_BRANCH">{isArabic ? 'الفرع الأساسي للعضو' : 'Member home branch'}</option>{auth.isOwner && <><option value="SELECTED_BRANCHES">{isArabic ? 'فروع محددة' : 'Selected branches'}</option><option value="ALL_BRANCHES">{isArabic ? 'كل الفروع' : 'All branches'}</option></>}</select></label>
          <label className="space-y-1 text-sm"><span>{isArabic ? 'أقصى أيام تجميد' : 'Maximum freeze days'}</span><input className="form-control" defaultValue="30" max="365" min="0" name="maxFreezeDays" type="number" /></label>
          {access === 'SELECTED_BRANCHES' && auth.isOwner && <fieldset className="rounded-lg border border-slate-200 p-3 sm:col-span-2"><legend className="px-1 text-sm font-semibold">{isArabic ? 'الفروع المسموحة' : 'Allowed branches'}</legend><div className="grid gap-2 sm:grid-cols-2">{auth.branches.map((item) => <label className="flex items-center gap-2 text-sm" key={item.id}><input name="allowedBranchIds" type="checkbox" value={item.id} />{item.name}</label>)}</div></fieldset>}
          <button className="primary-button sm:col-span-2" disabled={busy || loading || !branchId} type="submit"><Plus className="h-4 w-4" />{words.create}</button>
        </form>
      </section>
    </div>
  );
}
