import { ModeReasonField } from '../../shared/financialReasons';
import { LevelBar } from '../../shared/ui/Shapes';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clearPending, isDefiniteRefusal, loadPending, pendingKeyFor, staffScope, type PendingRequest } from '../../shared/pendingRequest';
import { Check, ChevronDown, LoaderCircle, Plus, X } from 'lucide-react';
import { BackChevron, ForwardChevron } from '../../shared/ui/DirectionIcons';
import { AlertCircle, CheckCircle2, CreditCard, Receipt, UserPlus, Users, Wallet, Camera, FileText, PlayCircle, ShieldAlert, UserCheck, BadgePercent, Box, Layers, MapPin, Save, Trash2 } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { trackUiEvent } from '../../shared/analytics/uiAnalytics';
import { useAuth } from '../../auth/AuthProvider';
import { formatCurrency, formatDate } from '../../shared/formatters';
import {
  amountFromPercent, withFirstAmount, emptyFollowUp, emptyHealth, healthAnswered, normalizeForm, hadPrivateDetails, withoutPrivateDetails, emptyMember, emptySubscription, endDateOf, enrollmentBody, finalPrice, paidTotal, percentFromAmount,
  stepOneProblems, toCents, draftData, guardianNeeded, missingRequiredFields, type EnrollmentForm, type IdentityType, type PaymentMethod, type StepOneProblem,
} from './enrollmentForm';
import { buttonShown, layoutIssues, layoutOf, required, shown, type AddMemberLayout } from './addMemberLayout';
import { extrasText, FollowUpSection, HealthSection, PreferencesPanel } from './EnrollmentExtras';
import { MemberCodeCard } from './MemberCarePanels';
import MemberPhotoPicker from './MemberPhotoPicker';
import CouponField, { NO_COUPON, couponStops, type CouponAnswer } from '../offers/CouponField';
import { missingReferenceText, referenceLabel, usePaymentWays } from '../../shared/paymentWays';
import { isShown, useScreenLayout } from '../../shared/screenLayout/screenLayouts';

// MEM-ADD-001: add a member in two steps (details, then subscription and payment), with a live summary.
// Prices, discounts, rules and permissions are checked again on the server; this screen only previews them.

type Options = {
  branchId: string;
  currency: string;
  today: string;
  settings: {
    subscriptionOptional: boolean; requireIdentity: boolean; requireGuardianForMinors: boolean; ptRequiresGymMembership: boolean; ptMinAge: number; sources: string[];
    healthProfileMode: 'OFF' | 'OPTIONAL' | 'REQUIRED'; defaultFollowUpDays: number | null; helpVideoUrl: string | null; trainerCapacity: number;
    requirePhoto: boolean; requireGender: boolean; requireBirthDate: boolean; requireEmergencyContact: boolean;
    // MEM-ADD-005: which fields and buttons show and which fields are required.
    addMemberLayout?: Partial<AddMemberLayout> | null;
    // SUB-INST-01: selling on instalments.
    instalmentsEnabled?: boolean;
    instalmentMaxCount?: number;
    instalmentIntervalDays?: number;
    // SUB-PLANS-01: package types as cards first (true, as before) or one list of every package.
    planTypesFirst?: boolean;
  };
  capabilities: {
    canSell: boolean; canDiscount: boolean; unlimitedDiscount: boolean; canOverride: boolean; canCollect: boolean; canManageSettings: boolean;
    canFollowUp: boolean; canWriteHealth: boolean; canSellInstalments?: boolean;
  };
  cashSessionOpen: boolean;
  packageTypes: { id: string | null; name: string; planCount: number; isPersonalTraining: boolean }[];
  plans: { id: string; name: string; typeId: string | null; durationDays: number; sessions: number | null; price: string; currency: string; maxDiscountPercent: string | null; guardianRequired: boolean }[];
  sellers: { id: string; name: string }[];
  trainers: { id: string; name: string; activeMembers: number; capacity: number }[];
  suggestedTrainerId: string | null;
  currentUserId: string;
};

type Issue = { code: string; overridable: boolean; message: string };
type Quote = {
  listPrice: string; discountPercent: string; discountAmount: string; finalPrice: string; startDate: string; endDate: string;
  maxDiscountPercent: string | null; discountAllowed: boolean; discountAboveCap: boolean; issues: Issue[];
};
type DraftSummary = { id: string; title: string; updatedAt: string; createdBy: { name: string } };
type Saved = {
  member: { id: string; memberNo: number; fullName: string }; payments: { receiptNo: string; amount: string }[]; balance: string; balanceCurrency: string; overridden: string[];
  followUpId: string | null; healthProfile: { answered: number; total: number } | null;
};

type Props = { isArabic: boolean; onOpenMember: (memberId: string) => void; onCancel: () => void };

const NO_TYPE = '__none__';

function errorText(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

function newKey(): string {
  return `enroll-${crypto.randomUUID()}`;
}

type PendingSave = PendingRequest<unknown, { form: EnrollmentForm; draftId: string | null; retype: boolean }>;

export default function AddMemberPage({ isArabic, onOpenMember, onCancel }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId ?? '';
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const t = useMemo(() => text(isArabic), [isArabic]);
  const x = useMemo(() => extrasText(isArabic), [isArabic]);

  const [options, setOptions] = useState<Options | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<EnrollmentForm | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const [showProblems, setShowProblems] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [openPanels, setOpenPanels] = useState<Record<string, boolean>>({});
  // SMALL-01: the branch's payment ways, and a coupon with what the server says of it.
  const ways = usePaymentWays(branchId);
  const offersLayout = useScreenLayout('offers');
  const [coupon, setCoupon] = useState<CouponAnswer>(NO_COUPON);
  // A save whose answer never arrived is kept in this staff member's browser storage with its Idempotency-Key and
  // the form without private details, so after a reload the same save can be sent again and the server returns the
  // member it already created. It is per staff member and branch, and logout removes it.
  const pendingScope = branchId ? staffScope(auth.user?.id, `enroll.${branchId}`) : null;
  const [pendingSave, setPendingSave] = useState<PendingSave | null>(() => loadPending<unknown, PendingSave['restore']>(pendingScope) as PendingSave | null);

  const loadDrafts = useCallback(async () => {
    if (!branchId) return;
    try {
      setDrafts(await apiRequest<DraftSummary[]>(`/enrollments/drafts?branchId=${encodeURIComponent(branchId)}`));
    } catch {
      setDrafts([]);
    }
  }, [branchId]);

  useEffect(() => {
    if (!branchId) return;
    let cancelled = false;
    void (async () => {
      try {
        const loaded = await apiRequest<Options>(`/enrollments/options?branchId=${encodeURIComponent(branchId)}`);
        if (cancelled) return;
        setOptions(loaded);
        const subscription = emptySubscription(loaded.today, loaded.sellers.some((s) => s.id === loaded.currentUserId) ? loaded.currentUserId : '');
        subscription.enabled = loaded.capabilities.canSell;
        if (!loaded.capabilities.canCollect) subscription.payments = [];
        if (!loaded.capabilities.canCollect) subscription.paymentMode = 'PARTIAL';
        const assignee = loaded.capabilities.canFollowUp ? loaded.currentUserId : '';
        setForm({ step: 1, member: { ...emptyMember }, subscription, overrideReason: '', followUp: emptyFollowUp(loaded.today, loaded.settings.defaultFollowUpDays, assignee), health: { ...emptyHealth } });
      } catch (error) {
        if (!cancelled) setLoadError(errorText(error, t.loadFailed));
      }
    })();
    void loadDrafts();
    return () => { cancelled = true; };
  }, [branchId, loadDrafts, t.loadFailed]);

  const plan = useMemo(() => options?.plans.find((p) => p.id === form?.subscription.planId) ?? null, [options, form?.subscription.planId]);
  const plansOfType = useMemo(() => {
    if (!options || !form) return [];
    const typeId = form.subscription.typeId;
    if (!typeId) return [];
    return options.plans.filter((p) => (typeId === NO_TYPE ? p.typeId === null : p.typeId === typeId));
  }, [options, form]);

  const sub = form?.subscription;
  const listPrice = plan?.price ?? '0.00';
  const localFinal = finalPrice(listPrice, sub?.discountAmount ?? '');
  const subscribing = Boolean(sub?.enabled && sub.planId);
  const total = sub ? paidTotal(sub.payments) : '0.00';
  const couponOn = subscribing && Boolean(sub?.couponCode?.trim());
  const couponPrice = couponOn && coupon.state === 'YES' ? coupon.check?.finalPrice ?? null : null;

  // A way that is off, in a new form or an old draft, becomes the first one that is on.
  const payments = sub?.payments;
  useEffect(() => {
    const allowed = payments ? ways.keepAllowed(payments) : null;
    if (allowed) setForm((current) => (current ? { ...current, subscription: { ...current.subscription, payments: allowed } } : current));
  }, [ways, payments]);

  // One full payment follows the price when a coupon is accepted or taken away.
  const lastCouponPrice = useRef<string | null>(null);
  useEffect(() => {
    if (lastCouponPrice.current === couponPrice) return;
    lastCouponPrice.current = couponPrice;
    setForm((current) => (current && current.subscription.paymentMode === 'FULL' && current.subscription.payments.length === 1
      ? { ...current, subscription: { ...current.subscription, payments: withFirstAmount(current.subscription.payments, couponPrice ?? localFinal) } }
      : current));
  }, [couponPrice, localFinal]);

  // Server quote: price, discount, end date and the rules. Refreshed shortly after the inputs settle.
  const member = form?.member;
  useEffect(() => {
    if (!options || !sub?.enabled || !sub.planId || !member) {
      setQuote(null);
      return;
    }
    const handle = window.setTimeout(() => {
      const discount = toCents(sub.discountAmount) ?? 0;
      void apiRequest<Quote>('/enrollments/quote', {
        method: 'POST',
        body: {
          branchId,
          planId: sub.planId,
          ...(sub.startDate ? { startDate: sub.startDate } : {}),
          ...(discount > 0 ? { discountAmount: (discount / 100).toFixed(2) } : {}),
          ...(member.gender ? { gender: member.gender } : {}),
          ...(member.birthDate ? { birthDate: member.birthDate } : {}),
          hasIdentity: Boolean(member.identityType && member.identityNumber.trim()),
          hasGuardian: Boolean(member.guardianName.trim() && member.guardianPhone.trim()),
        },
      }).then((q) => { setQuote(q); setQuoteError(null); }).catch((error) => { setQuote(null); setQuoteError(errorText(error, t.quoteFailed)); });
    }, 300);
    return () => window.clearTimeout(handle);
  }, [options, branchId, sub?.enabled, sub?.planId, sub?.startDate, sub?.discountAmount, member, t.quoteFailed]);

  if (!branchId) return <div className="rounded-3xl bg-amber-50 p-5 text-sm text-amber-800" role="alert">{t.chooseBranch}</div>;
  if (loadError) return <div className="rounded-3xl bg-rose-50 p-5 text-sm text-rose-700" role="alert"><p className="flex items-center gap-2"><AlertCircle className="h-4 w-4" />{loadError}</p></div>;
  if (!options || !form || !sub || !member) return <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500"><LoaderCircle className="h-5 w-5 animate-spin" />{t.loading}</div>;

  const caps = options.capabilities;
  const settings = options.settings;
  const suggestedTrainer = options.trainers.find((tr) => tr.id === options.suggestedTrainerId) ?? null;
  const chosenTrainer = options.trainers.find((tr) => tr.id === sub.trainerId) ?? null;
  const finalShown = couponPrice ?? quote?.finalPrice ?? localFinal;
  const endShown = quote?.endDate ?? (plan ? endDateOf(sub.startDate, plan.durationDays) : '');
  const money = (value: string) => formatCurrency(value, plan?.currency ?? options.currency, locale);
  const layout = layoutOf(settings);
  const problems = stepOneProblems(member, settings, options.today, { phoneRequired: required(layout, 'phone') });
  const issues = quote?.issues ?? [];
  const identityMissing = settings.requireIdentity && !(member.identityType && member.identityNumber.trim());
  const ruleIssues: Issue[] = [
    ...(identityMissing && !subscribing ? [{ code: 'IDENTITY_REQUIRED', overridable: true, message: t.identityRequired }] : []),
    ...missingRequiredFields(member, settings).map((code) => ({ code, overridable: true, message: t.issue[code] ?? code })),
    ...layoutIssues(layout, member, subscribing ? sub : null).map((code) => ({ code, overridable: true, message: t.issue[code] ?? code })),
    ...issues,
  ];
  const guardian = guardianNeeded(member, settings, subscribing ? plan : null, options.today);
  const guardianOpen = guardian.shown || Boolean(openPanels.guardian);
  const healthMissing = settings.healthProfileMode === 'REQUIRED' && !healthAnswered(form.health).questionsAnswered;
  if (healthMissing) ruleIssues.push({ code: 'HEALTH_PROFILE_REQUIRED', overridable: false, message: x.healthRequired });
  const needsOverride = ruleIssues.some((i) => i.overridable);
  const blocked = ruleIssues.some((i) => !i.overridable) || (needsOverride && (!caps.canOverride || form.overrideReason.trim().length < 3));
  const finalCents = toCents(finalShown) ?? 0;
  const paidCents = toCents(total) ?? 0;
  const paymentProblem = !subscribing
    ? null
    : sub.paymentMode === 'FULL' && paidCents !== finalCents
      ? t.fullMustMatch(money(finalShown))
      : sub.paymentMode === 'PARTIAL' && finalCents > 0 && paidCents >= finalCents
        ? t.partialMustBeLess
        : sub.payments.some((p) => p.method === 'CASH' && (toCents(p.amount) ?? 0) > 0) && !options.cashSessionOpen
          ? t.cashClosed
          : ways.missesReference(sub.payments)
            ? missingReferenceText(isArabic)
            : null;
  const discountProblem = quote && !quote.discountAllowed ? (quote.discountAboveCap ? t.aboveCap(quote.maxDiscountPercent ?? '') : t.noDiscountRight) : null;
  const subscriptionRequired = !settings.subscriptionOptional;
  const missingSubscription = subscriptionRequired && !subscribing;
  const canSave = !saving && problems.length === 0 && !blocked && !paymentProblem && !discountProblem && !(couponOn && couponStops(coupon)) && !missingSubscription && !(sub.enabled && !sub.planId);

  function update(change: (f: EnrollmentForm) => EnrollmentForm) {
    setForm((current) => (current ? change(current) : current));
    setMessage(null);
  }
  const setMember = (patch: Partial<EnrollmentForm['member']>) => update((f) => ({ ...f, member: { ...f.member, ...patch } }));
  const setSub = (patch: Partial<EnrollmentForm['subscription']>) => update((f) => ({ ...f, subscription: { ...f.subscription, ...patch } }));
  const setFollowUp = (patch: Partial<EnrollmentForm['followUp']>) => update((f) => ({ ...f, followUp: { ...f.followUp, ...patch } }));
  const setHealth = (patch: Partial<EnrollmentForm['health']>) => update((f) => ({ ...f, health: { ...f.health, ...patch } }));

  function next() {
    setShowProblems(true);
    if (problems.length > 0) return;
    setShowProblems(false);
    update((f) => ({ ...f, step: 2 }));
  }

  async function saveDraft() {
    if (!form) return;
    const title = form.member.fullName.trim() || form.member.phone.trim() || t.untitled;
    try {
      const data = draftData(form);
      if (draftId) await apiRequest(`/enrollments/drafts/${draftId}`, { method: 'PUT', body: { title, data } });
      else setDraftId((await apiRequest<{ id: string }>('/enrollments/drafts', { method: 'POST', body: { branchId, title, data } })).id);
      setMessage({ kind: 'ok', text: form.member.photo ? `${t.draftSaved} ${t.draftNoPhoto}` : t.draftSaved });
      void loadDrafts();
    } catch (error) {
      setMessage({ kind: 'error', text: errorText(error, t.draftFailed) });
    }
  }

  async function openDraft(id: string) {
    try {
      const draft = await apiRequest<{ id: string; data: EnrollmentForm }>(`/enrollments/drafts/${id}`);
      const data = draft.data;
      if (!data?.member || !data.subscription || !options) throw new Error(t.draftFailed);
      setForm(normalizeForm(data, options.today));
      setDraftId(draft.id);
      setDraftsOpen(false);
      setMessage(null);
    } catch (error) {
      setMessage({ kind: 'error', text: errorText(error, t.draftFailed) });
    }
  }

  async function removeDraft(id: string) {
    try {
      await apiRequest(`/enrollments/drafts/${id}`, { method: 'DELETE' });
      if (draftId === id) setDraftId(null);
      void loadDrafts();
    } catch (error) {
      setMessage({ kind: 'error', text: errorText(error, t.draftFailed) });
    }
  }

  async function save() {
    if (!form || !canSave) return;
    const body = enrollmentBody(form, branchId, draftId);
    const key = pendingKeyFor(pendingScope, body, { restore: { form: withoutPrivateDetails(form), draftId, retype: hadPrivateDetails(form) }, newKey });
    setSaving(true);
    setMessage(null);
    try {
      const result = await apiRequest<Saved>('/enrollments', { method: 'POST', body, headers: { 'Idempotency-Key': key } });
      trackUiEvent('member_created', {}, result.member.id);
      if (form.subscription.enabled) trackUiEvent('subscription_sold', {}, result.member.id);
      clearPending(pendingScope);
      setPendingSave(null);
      setSaved(result);
    } catch (error) {
      // Only a clear refusal proves nothing was saved; otherwise the key stays for the retry.
      if (error instanceof ApiError && isDefiniteRefusal(error.status)) clearPending(pendingScope);
      setPendingSave(loadPending<unknown, PendingSave['restore']>(pendingScope) as PendingSave | null);
      setMessage({ kind: 'error', text: errorText(error, t.saveFailed) });
    } finally {
      setSaving(false);
    }
  }

  function chooseType(typeId: string) {
    setSub({ typeId, planId: '', discountAmount: '', discountPercent: '', couponCode: '' });
  }

  function choosePlan(planId: string) {
    const chosen = options?.plans.find((p) => p.id === planId);
    const price = chosen?.price ?? '0.00';
    setSub({
      planId,
      // SUB-PLANS-01: in the one-list view the chosen package sets its type.
      ...(chosen ? { typeId: chosen.typeId ?? NO_TYPE } : {}),
      discountAmount: '',
      discountPercent: '',
      // A coupon may be for other packages, so it is written again.
      couponCode: '',
      payments: sub && sub.paymentMode === 'FULL' && sub.payments.length === 1 ? withFirstAmount(sub.payments, price) : sub?.payments ?? [],
    });
  }

  function setDiscountPercent(value: string) {
    const amount = amountFromPercent(listPrice, value);
    const payments = sub && sub.paymentMode === 'FULL' && sub.payments.length === 1 ? withFirstAmount(sub.payments, finalPrice(listPrice, amount)) : sub?.payments;
    setSub({ discountPercent: value, discountAmount: amount, ...(payments ? { payments } : {}) });
  }

  function setDiscountAmount(value: string) {
    const percent = percentFromAmount(listPrice, value);
    const payments = sub && sub.paymentMode === 'FULL' && sub.payments.length === 1 ? withFirstAmount(sub.payments, finalPrice(listPrice, value)) : sub?.payments;
    setSub({ discountAmount: value, discountPercent: percent, ...(payments ? { payments } : {}) });
  }

  function setPayment(index: number, patch: Partial<{ method: PaymentMethod; amount: string; reference: string }>) {
    if (!sub) return;
    setSub({ payments: sub.payments.map((p, i) => (i === index ? { ...p, ...patch } : p)) });
  }

  const toggle = (panel: string) => setOpenPanels((current) => ({ ...current, [panel]: !current[panel] }));
  const problemText: Record<StepOneProblem, string> = {
    name: t.needName, phone: t.needPhone, identityPair: t.identityPair, identityRequired: t.identityRequired, guardian: t.needGuardian,
    email: t.needEmail, inviteCode: t.needInviteCode,
  };
  const req = (on: boolean) => (on ? ' *' : '');

  if (saved) {
    return (
      <div className="mx-auto max-w-2xl space-y-5 rounded-3xl border border-emerald-200 bg-white p-6 shadow-sm" dir={isArabic ? 'rtl' : 'ltr'} role="status">
        <p className="flex items-center gap-2 text-lg font-black text-emerald-800"><CheckCircle2 className="h-6 w-6" />{t.savedTitle}</p>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-slate-50 p-3"><dt className="text-xs text-slate-500">{t.member}</dt><dd className="mt-1 font-bold">{saved.member.fullName}</dd></div>
          <div className="rounded-2xl bg-slate-50 p-3"><dt className="text-xs text-slate-500">{t.memberNo}</dt><dd className="mt-1 font-bold tabular-nums">{saved.member.memberNo}</dd></div>
          {saved.payments.map((p) => (
            <div className="rounded-2xl bg-slate-50 p-3" key={p.receiptNo}><dt className="text-xs text-slate-500">{t.receipt} {p.receiptNo}</dt><dd className="mt-1 font-bold tabular-nums">{formatCurrency(p.amount, saved.balanceCurrency, locale)}</dd></div>
          ))}
          <div className="rounded-2xl bg-slate-50 p-3"><dt className="text-xs text-slate-500">{t.balanceDue}</dt><dd className="mt-1 font-bold tabular-nums">{formatCurrency(saved.balance, saved.balanceCurrency, locale)}</dd></div>
        </dl>
        {(saved.followUpId || saved.healthProfile) && (
          <ul className="space-y-1 text-sm text-slate-600">
            {saved.followUpId && <li>• {t.followUpSaved}</li>}
            {saved.healthProfile && <li>• {t.healthSaved(saved.healthProfile.answered, saved.healthProfile.total)}</li>}
          </ul>
        )}
        <MemberCodeCard isArabic={isArabic} memberId={saved.member.id} startOpen />
        <p className="text-sm text-slate-500">{t.savedNote}</p>
        <div className="flex flex-wrap gap-2">
          <button className="primary-button" onClick={() => onOpenMember(saved.member.id)} type="button"><UserCheck className="h-4 w-4" />{t.openMember}</button>
          <button className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" onClick={() => {
            setSaved(null);
            setDraftId(null);
            setQuote(null);
            setForm({
              step: 1, member: { ...emptyMember }, subscription: { ...emptySubscription(options.today, form.subscription.sellerId), enabled: caps.canSell }, overrideReason: '',
              followUp: emptyFollowUp(options.today, settings.defaultFollowUpDays, form.followUp.assignedToId), health: { ...emptyHealth },
            });
            void loadDrafts();
          }} type="button"><UserPlus className="h-4 w-4" />{t.addAnother}</button>
        </div>
      </div>
    );
  }

  const field = 'block space-y-1.5';
  const label = 'text-sm font-semibold text-slate-700';
  const card = 'rounded-3xl border border-slate-200 bg-white shadow-sm';
  const cardHead = 'flex items-center justify-between gap-3 rounded-t-3xl border-b border-slate-100 bg-slate-50 px-5 py-3';
  const mark = guardian.required ? ' *' : '';
  // MEM-ADD-004: folded unless the package or the minors rule asks for a guardian.
  const guardianCard = (
    <div className="rounded-2xl border border-slate-200">
      <button aria-expanded={guardianOpen} className="flex w-full items-center justify-between gap-3 p-4 text-start" disabled={guardian.required} onClick={() => toggle('guardian')} type="button">
        <span>
          <span className="block font-bold text-slate-800"><Users className="me-2 inline h-4 w-4 text-teal-700" />{t.guardianCard}{mark}</span>
          <span className="block text-xs text-slate-500">{guardian.reason === 'plan' ? t.guardianByPlan : guardian.reason === 'minor' ? t.guardianByAge : t.guardianCardHint}</span>
        </span>
        {!guardian.required && <ChevronDown className={`h-4 w-4 shrink-0 transition ${guardianOpen ? 'rotate-180' : ''}`} />}
      </button>
      {guardianOpen && (
        <div className="grid gap-3 border-t border-slate-100 p-4 sm:grid-cols-3">
          <label className={field}><span className={label}>{t.guardianName}{mark}</span><input className="form-control" maxLength={120} onChange={(e) => setMember({ guardianName: e.target.value })} value={member.guardianName} /></label>
          <label className={field}><span className={label}>{t.guardianPhone}{mark}</span><input className="form-control" dir="ltr" maxLength={30} onChange={(e) => setMember({ guardianPhone: e.target.value })} value={member.guardianPhone} /></label>
          <label className={field}><span className={label}>{t.guardianRelation}</span><input className="form-control" maxLength={40} onChange={(e) => setMember({ guardianRelation: e.target.value })} value={member.guardianRelation} /></label>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5" dir={isArabic ? 'rtl' : 'ltr'}>
      <nav aria-label={t.breadcrumb} className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm">
        <ol className="flex flex-wrap items-center gap-2 text-slate-500">
          <li>{t.dashboard}</li><li aria-hidden="true">›</li>
          <li><button className="font-semibold text-teal-700 hover:underline" onClick={onCancel} type="button">{t.members}</button></li><li aria-hidden="true">›</li>
          <li aria-current="page" className="font-bold text-slate-900">{t.addMember}</li>
        </ol>
      </nav>

      {settings.helpVideoUrl && buttonShown(layout, 'helpVideo') && (
        <a className="flex items-center justify-between gap-3 rounded-2xl border border-sky-100 bg-sky-50 px-4 py-3 text-sm text-sky-900 hover:bg-sky-100" href={settings.helpVideoUrl} rel="noopener noreferrer" target="_blank">
          <span><PlayCircle className="me-2 inline h-5 w-5" /><strong>{t.videoTitle}</strong> · {t.videoHint}</span>
          <span className="font-bold">{t.watch}</span>
        </a>
      )}

      <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-teal-800 p-5 text-white shadow-sm">
        <div className="flex items-center gap-3">
          <span className="rounded-2xl bg-white/15 p-3"><UserPlus className="h-7 w-7" /></span>
          <div>
            <h1 className="text-2xl font-black">{t.addMember}</h1>
            <p className="text-sm text-teal-50">{form.step === 1 ? t.stepOneHint : t.stepTwoHint}</p>
          </div>
        </div>
        <ol className="flex items-center gap-3 text-sm" aria-label={t.steps}>
          {[1, 2].map((n) => (
            <li className={`flex items-center gap-2 ${form.step === n ? 'font-black' : 'opacity-70'}`} key={n} aria-current={form.step === n ? 'step' : undefined}>
              <span className={`grid h-8 w-8 place-items-center rounded-full ${form.step >= n ? 'bg-white text-teal-800' : 'bg-white/20'}`}>{form.step > n ? <Check aria-hidden="true" className="h-4 w-4" /> : n}</span>
              {n === 1 ? t.stepOne : t.stepTwo}
            </li>
          ))}
        </ol>
        <div className="relative">
          {buttonShown(layout, 'saveDraft') && <button className="rounded-xl bg-white/15 px-3 py-2 text-sm font-bold hover:bg-white/25" onClick={() => setDraftsOpen((v) => !v)} type="button" aria-expanded={draftsOpen}><FileText className="me-1 inline h-4 w-4" />{t.drafts} ({drafts.length})</button>}
          {draftsOpen && (
            <div className="absolute end-0 z-20 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-2 text-slate-800 shadow-lg">
              {drafts.length === 0 ? <p className="p-3 text-sm text-slate-500">{t.noDrafts}</p> : drafts.map((d) => (
                <div className="flex items-center justify-between gap-2 rounded-xl p-2 hover:bg-slate-50" key={d.id}>
                  <button className="min-w-0 flex-1 text-start" onClick={() => void openDraft(d.id)} type="button">
                    <span className="block truncate text-sm font-bold">{d.title}</span>
                    <span className="block text-xs text-slate-500">{d.createdBy.name} · {formatDate(d.updatedAt, locale)}</span>
                  </button>
                  <button aria-label={t.deleteDraft} className="icon-button" onClick={() => void removeDraft(d.id)} type="button"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      </header>

      {pendingSave?.restore && !saving && (
        <div className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" role="status">
          <p>{t.pendingSave}</p>
          {pendingSave.restore.retype && <p className="mt-1">{t.pendingRetype}</p>}
          <div className="flex flex-wrap gap-2">
            <button className="rounded-xl bg-amber-700 px-3 py-2 text-xs font-bold text-white" onClick={() => { const r = pendingSave.restore!; setForm(normalizeForm(r.form, options.today)); setDraftId(r.draftId); setShowProblems(false); }} type="button">{t.restorePending}</button>
            <button className="rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-bold" onClick={() => { clearPending(pendingScope); setPendingSave(null); }} type="button">{t.discardPending}</button>
          </div>
        </div>
      )}

      {message && (
        <div className={`rounded-2xl p-4 text-sm ${message.kind === 'error' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-800'}`} role={message.kind === 'error' ? 'alert' : 'status'}>{message.text}</div>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-5">
          {form.step === 1 ? (
            <>
            {(shown(layout, 'photo') || settings.requirePhoto) && (
              <section className={card} aria-labelledby="member-photo">
                <div className={cardHead}><h2 className="font-extrabold" id="member-photo"><Camera className="me-2 inline h-5 w-5 text-teal-700" />{t.photo}</h2></div>
                <div className="p-5">
                  <MemberPhotoPicker camera={buttonShown(layout, 'camera')} hint={t.photoDraftHint} isArabic={isArabic} onChange={(photo) => setMember({ photo })} required={settings.requirePhoto} value={member.photo} />
                </div>
              </section>
            )}
            <section className={card} aria-labelledby="member-details">
              <div className={cardHead}><h2 className="font-extrabold" id="member-details"><Users className="me-2 inline h-5 w-5 text-teal-700" />{t.memberDetails}</h2></div>
              <div className="grid gap-4 p-5 sm:grid-cols-2">
                <label className={field}><span className={label}>{t.fullName} *{layout.rules.threeWordName ? ` (${t.threeWordsHint})` : ''}</span><input className="form-control" maxLength={120} onChange={(e) => setMember({ fullName: e.target.value })} value={member.fullName} /></label>
                <label className={field}><span className={label}>{t.phone}{req(required(layout, 'phone'))}</span><input className="form-control" dir="ltr" maxLength={30} onChange={(e) => setMember({ phone: e.target.value })} placeholder="+2499…" value={member.phone} /></label>
                {shown(layout, 'email') && (
                  <label className={field}><span className={label}>{t.email}{req(required(layout, 'email'))}</span><input autoComplete="off" className="form-control" dir="ltr" inputMode="email" maxLength={254} onChange={(e) => setMember({ email: e.target.value })} type="email" value={member.email} /></label>
                )}
                {(shown(layout, 'gender') || settings.requireGender) && (
                  <label className={field}><span className={label}>{t.gender}{req(settings.requireGender)}</span>
                    <select className="form-control" onChange={(e) => setMember({ gender: e.target.value as EnrollmentForm['member']['gender'] })} value={member.gender}>
                      <option value="">—</option><option value="MALE">{t.male}</option><option value="FEMALE">{t.female}</option>
                    </select>
                  </label>
                )}
                {(shown(layout, 'birthDate') || settings.requireBirthDate) && (
                  <label className={field}><span className={label}>{t.birthDate}{req(settings.requireBirthDate)}</span><input className="form-control" max={options.today} onChange={(e) => setMember({ birthDate: e.target.value })} type="date" value={member.birthDate} /></label>
                )}
                {(shown(layout, 'identity') || settings.requireIdentity) && (
                  <>
                    <label className={field}><span className={label}>{t.identityType}{req(settings.requireIdentity)}</span>
                      <select className="form-control" onChange={(e) => setMember({ identityType: e.target.value as '' | IdentityType })} value={member.identityType}>
                        <option value="">—</option>
                        <option value="NATIONAL_ID">{t.nationalId}</option><option value="PASSPORT">{t.passport}</option><option value="RESIDENCE_PERMIT">{t.residence}</option><option value="OTHER">{t.otherId}</option>
                      </select>
                    </label>
                    <label className={field}><span className={label}>{t.identityNumber}{req(settings.requireIdentity)}</span><input className="form-control" dir="ltr" maxLength={40} onChange={(e) => setMember({ identityNumber: e.target.value })} value={member.identityNumber} /></label>
                  </>
                )}
                {shown(layout, 'inviteCode') && (
                  <label className={`${field} sm:col-span-2`}><span className={label}>{t.inviteCode}</span>
                    <input autoComplete="off" className="form-control uppercase" dir="ltr" maxLength={12} onChange={(e) => setMember({ inviteCode: e.target.value.toUpperCase() })} placeholder="INV-XXXXXXXX" value={member.inviteCode} />
                    <span className="block text-xs text-slate-500">{t.inviteCodeHint}</span>
                  </label>
                )}
                <div className="sm:col-span-2">{guardianCard}</div>
                {(shown(layout, 'emergencyContact') || settings.requireEmergencyContact) && (
                  <>
                    <label className={field}><span className={label}>{t.emergencyName}{req(settings.requireEmergencyContact)}</span><input className="form-control" maxLength={120} onChange={(e) => setMember({ emergencyContactName: e.target.value })} value={member.emergencyContactName} /></label>
                    <label className={field}><span className={label}>{t.emergencyPhone}{req(settings.requireEmergencyContact)}</span><input className="form-control" dir="ltr" maxLength={30} onChange={(e) => setMember({ emergencyContactPhone: e.target.value })} value={member.emergencyContactPhone} /></label>
                  </>
                )}
                {shown(layout, 'notes') && (
                  <label className={`${field} sm:col-span-2`}><span className={label}>{t.notes}{req(required(layout, 'notes'))}</span><textarea className="form-control min-h-20" maxLength={2000} onChange={(e) => setMember({ notes: e.target.value })} value={member.notes} /></label>
                )}
                {showProblems && problems.length > 0 && (
                  <ul className="space-y-1 rounded-2xl bg-rose-50 p-3 text-sm text-rose-700 sm:col-span-2" role="alert">{problems.map((p) => <li key={p}>• {problemText[p]}</li>)}</ul>
                )}
              </div>
            </section>
            </>
          ) : (
            <>
              <section className={card} aria-labelledby="choose-plan">
                <div className={cardHead}>
                  <h2 className="font-extrabold" id="choose-plan"><Box className="me-2 inline h-5 w-5 text-teal-700" />{t.choosePlan}</h2>
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input checked={sub.enabled} disabled={!caps.canSell || subscriptionRequired} onChange={(e) => setSub({ enabled: e.target.checked })} role="switch" type="checkbox" />
                    {t.addSubscription}
                  </label>
                </div>
                {!caps.canSell ? (
                  <p className="p-5 text-sm text-slate-500">{t.noSellRight}</p>
                ) : sub.enabled ? (
                  <div className="space-y-5 p-5">
                    {/* SUB-PLANS-01: the package policy may show every package in one list instead of type cards first. */}
                    {settings.planTypesFirst !== false && <div>
                      <p className={`${label} mb-2 flex items-center gap-2`}><Layers className="h-4 w-4 text-teal-700" />{t.packageType}</p>
                      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                        {options.packageTypes.map((pt) => {
                          const id = pt.id ?? NO_TYPE;
                          const active = sub.typeId === id;
                          return (
                            <button aria-pressed={active} className={`rounded-2xl border p-3 text-center transition ${active ? 'border-teal-600 bg-teal-50 ring-2 ring-teal-200' : 'border-slate-200 hover:border-teal-300'}`} key={id} onClick={() => chooseType(id)} type="button">
                              <Box className="mx-auto h-5 w-5 text-teal-700" />
                              <span className="mt-1 block font-bold">{pt.name}</span>
                              <span className="block text-xs text-slate-500">{pt.planCount} {t.plansCount}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>}
                    <label className={field}><span className={label}>{t.plan} *</span>
                      {settings.planTypesFirst !== false ? (
                        <select className="form-control" disabled={!sub.typeId || plansOfType.length === 0} onChange={(e) => choosePlan(e.target.value)} value={sub.planId}>
                          <option value="">{sub.typeId ? (plansOfType.length ? t.choose : t.noPlansForType) : t.chooseTypeFirst}</option>
                          {plansOfType.map((p) => <option key={p.id} value={p.id}>{p.name} — {formatCurrency(p.price, p.currency, locale)}</option>)}
                        </select>
                      ) : (
                        <select className="form-control" disabled={options.plans.length === 0} name="planAll" onChange={(e) => choosePlan(e.target.value)} value={sub.planId}>
                          <option value="">{t.choose}</option>
                          {options.packageTypes.map((pt) => {
                            const inType = options.plans.filter((p) => p.typeId === pt.id);
                            return inType.length === 0 ? null : (
                              <optgroup key={pt.id ?? NO_TYPE} label={pt.name}>
                                {inType.map((p) => <option key={p.id} value={p.id}>{p.name} — {formatCurrency(p.price, p.currency, locale)}</option>)}
                              </optgroup>
                            );
                          })}
                        </select>
                      )}
                    </label>
                    <div className="grid gap-4 md:grid-cols-3">
                      {shown(layout, 'seller') && (
                        <label className={field}><span className={label}>{t.seller}{req(required(layout, 'seller'))}</span>
                          <select className="form-control" onChange={(e) => setSub({ sellerId: e.target.value })} value={sub.sellerId}>
                            <option value="">—</option>
                            {options.sellers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        </label>
                      )}
                      {shown(layout, 'trainer') && (
                        <label className={field}><span className={label}>{t.trainer}{req(required(layout, 'trainer'))}</span>
                          <select className="form-control" onChange={(e) => setSub({ trainerId: e.target.value })} value={sub.trainerId}>
                            <option value="">{t.noTrainer}</option>
                            {options.trainers.map((tr) => <option key={tr.id} value={tr.id}>{tr.name} ({tr.activeMembers}/{tr.capacity}){tr.activeMembers >= tr.capacity ? ` · ${t.trainerFull}` : ''}</option>)}
                          </select>
                        </label>
                      )}
                      {shown(layout, 'source') && (
                        <label className={field}><span className={label}><MapPin className="me-1 inline h-4 w-4" />{t.source}{req(required(layout, 'source'))}</span>
                          <select className="form-control" onChange={(e) => setSub({ source: e.target.value })} value={sub.source}>
                            <option value="">{t.chooseSource}</option>
                            {settings.sources.map((s) => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </label>
                      )}
                    </div>
                    {suggestedTrainer && shown(layout, 'trainer') && buttonShown(layout, 'suggestedTrainer') && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-100 bg-sky-50 p-4">
                        <div>
                          <p className="font-bold text-sky-900">{t.trainerSuggestion}</p>
                          <p className="text-sm text-sky-800">{suggestedTrainer.name} ({suggestedTrainer.activeMembers}/{suggestedTrainer.capacity}) · {t.activeMembers(suggestedTrainer.activeMembers)}</p>
                          <LevelBar kind="used" max={suggestedTrainer.capacity} value={suggestedTrainer.activeMembers} />
                        </div>
                        <button className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" disabled={sub.trainerId === options.suggestedTrainerId} onClick={() => setSub({ trainerId: options.suggestedTrainerId ?? '' })} type="button"><UserCheck className="h-4 w-4" />{t.useSuggested}</button>
                      </div>
                    )}
                    {guardian.reason === 'plan' && guardianCard}
                    {chosenTrainer && chosenTrainer.activeMembers >= chosenTrainer.capacity && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{t.trainerFullNote}</p>}
                    <PreferencesPanel onChange={setSub} onToggle={() => toggle('preferences')} open={Boolean(openPanels.preferences) || Boolean(sub.preferredTime || sub.trainerNote)} sub={sub} t={x} />
                  </div>
                ) : (
                  <p className="p-5 text-sm text-slate-500">{t.memberOnly}</p>
                )}
              </section>

              {subscribing && (
                <section className={card} aria-labelledby="payment-details">
                  <div className={cardHead}><h2 className="font-extrabold" id="payment-details"><CreditCard className="me-2 inline h-5 w-5 text-teal-700" />{t.paymentDetails}</h2></div>
                  <div className="space-y-4 p-5">
                    <div className="grid gap-4 md:grid-cols-4">
                      <label className={field}><span className={label}>{t.paymentMethod}</span>
                        <select className="form-control" disabled={!caps.canCollect || sub.payments.length === 0} onChange={(e) => setPayment(0, { method: e.target.value as PaymentMethod })} value={sub.payments[0]?.method ?? 'CASH'}>
                          {ways.on.map((m) => <option key={m} value={m}>{t.method[m]}</option>)}
                        </select>
                      </label>
                      <div className={field}><span className={label}>{t.paymentDate}</span><p className="form-control bg-slate-50 text-slate-600">{t.atSave}</p></div>
                      <label className={field}><span className={label}>{t.startDate}</span><input className="form-control" onChange={(e) => setSub({ startDate: e.target.value })} type="date" value={sub.startDate} /></label>
                      <div className={field}><span className={label}>{t.endDate}</span><p className="form-control bg-slate-50 tabular-nums text-slate-600">{endShown ? formatDate(endShown, locale) : '—'}</p></div>
                    </div>
                    <div className="grid gap-4 md:grid-cols-4">
                      <fieldset className={field}>
                        <legend className={label}>{t.paymentType}</legend>
                        <div className={`mt-1.5 grid overflow-hidden rounded-xl border border-slate-200 ${buttonShown(layout, 'installment') ? 'grid-cols-2' : 'grid-cols-1'}`}>
                          {(buttonShown(layout, 'installment') ? (['FULL', 'PARTIAL'] as const) : (['FULL'] as const)).map((mode) => (
                            <button aria-pressed={sub.paymentMode === mode} className={`px-3 py-2 text-sm font-bold ${sub.paymentMode === mode ? 'bg-teal-700 text-white' : 'bg-white text-slate-600'}`} disabled={!caps.canCollect} key={mode} onClick={() => setSub({ paymentMode: mode, ...(mode === 'FULL' && sub.payments.length === 1 ? { payments: withFirstAmount(sub.payments, finalShown) } : {}) })} type="button">
                              {mode === 'FULL' ? t.full : t.installment}
                            </button>
                          ))}
                        </div>
                      </fieldset>
                      {buttonShown(layout, 'discount') && <label className={field}><span className={label}><BadgePercent className="me-1 inline h-4 w-4" />{t.discountPercent}</span><input className="form-control tabular-nums" disabled={!caps.canDiscount} inputMode="decimal" onChange={(e) => setDiscountPercent(e.target.value)} value={sub.discountPercent} placeholder="0" /></label>}
                      {buttonShown(layout, 'discount') && <label className={field}><span className={label}>{t.discountAmount}</span><input className="form-control tabular-nums" disabled={!caps.canDiscount} inputMode="decimal" onChange={(e) => setDiscountAmount(e.target.value)} value={sub.discountAmount} placeholder="0" /></label>}
                      {buttonShown(layout, 'discount') && (toCents(sub.discountAmount) ?? 0) > 0 && <div className={field}><ModeReasonField fallback="HIDDEN" isArabic={isArabic} label={t.discountReason} list="discountReasons" mode="discountReasonMode" name="discountReason" onChange={(value) => setSub({ discountReason: value })} value={sub.discountReason ?? ''} /></div>}
                      <div className={field}><span className={label}>{t.finalPrice}</span><p className="form-control bg-slate-50 font-black tabular-nums">{money(finalShown)}</p></div>
                    </div>
                    {plan?.maxDiscountPercent && <p className="text-xs text-slate-500">{t.capNote(plan.maxDiscountPercent)}{caps.unlimitedDiscount ? ` ${t.unlimitedNote}` : ''}</p>}
                    {(isShown(offersLayout, 'buttons', 'couponInSale') || couponOn) && (
                      <div className="md:max-w-sm">
                        <CouponField
                          branchId={branchId}
                          code={sub.couponCode ?? ''}
                          disabled={saving}
                          isArabic={isArabic}
                          onAnswer={setCoupon}
                          onCode={(couponCode) => setSub({ couponCode })}
                          planId={sub.planId}
                          price={(toCents(sub.discountAmount) ?? 0) > 0 ? localFinal : undefined}
                        />
                      </div>
                    )}
                    {discountProblem && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="alert">{discountProblem}</p>}

                    {caps.canCollect ? (
                      <div className="space-y-3">
                        {buttonShown(layout, 'splitPayment') && <button aria-expanded={Boolean(openPanels.split) || sub.payments.length > 1} className="flex w-full items-center justify-between rounded-2xl border border-dashed border-slate-300 px-4 py-3 text-sm font-bold" onClick={() => toggle('split')} type="button">
                          <span><Wallet className="me-2 inline h-4 w-4" />{t.splitPayment} · {t.paid}: {money(total)}</span><ChevronDown className="h-4 w-4" />
                        </button>}
                        {(openPanels.split || sub.payments.length > 1 || sub.paymentMode === 'PARTIAL' || sub.payments.some((p) => ways.needsReference(p.method))) && (
                          <div className="space-y-2">
                            {sub.payments.map((p, i) => (
                              <div className="grid gap-2 rounded-2xl bg-slate-50 p-3 md:grid-cols-[1fr_1fr_1fr_auto]" key={i}>
                                <select aria-label={t.paymentMethod} className="form-control" onChange={(e) => setPayment(i, { method: e.target.value as PaymentMethod })} value={p.method}>
                                  {ways.on.map((m) => <option key={m} value={m}>{t.method[m]}</option>)}
                                </select>
                                <input aria-label={t.amount} className="form-control tabular-nums" inputMode="decimal" onChange={(e) => setPayment(i, { amount: e.target.value })} placeholder={t.amount} value={p.amount} />
                                <input aria-label={referenceLabel(ways.needsReference(p.method), isArabic)} aria-required={ways.needsReference(p.method)} className="form-control" maxLength={100} onChange={(e) => setPayment(i, { reference: e.target.value })} placeholder={referenceLabel(ways.needsReference(p.method), isArabic)} value={p.reference} />
                                <button aria-label={t.removePayment} className="icon-button" disabled={sub.payments.length === 1 && sub.paymentMode === 'FULL'} onClick={() => setSub({ payments: sub.payments.filter((_, j) => j !== i) })} type="button"><X className="h-4 w-4" /></button>
                              </div>
                            ))}
                            {sub.payments.length < (buttonShown(layout, 'splitPayment') ? 5 : 1) && <button className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" onClick={() => setSub({ payments: [...sub.payments, { method: ways.first, amount: '', reference: '' }] })} type="button"><Plus className="h-4 w-4" />{t.addPayment}</button>}
                          </div>
                        )}
                        {sub.paymentMode === 'PARTIAL' && <p className="text-xs text-slate-500">{t.partialNote(money(fromCentsSafe(finalCents - paidCents)))}</p>}
                        {sub.paymentMode === 'PARTIAL' && options?.settings.instalmentsEnabled && caps.canSellInstalments && paidCents > 0 && (
                          <label className="block space-y-1.5" data-testid="add-member-instalments">
                            <span className="text-sm font-semibold">{t.instalmentCount}</span>
                            <select className="form-control" name="instalmentCount" onChange={(e) => setSub({ instalmentCount: Number(e.target.value) })} value={sub.instalmentCount}>
                              <option value={0}>{t.noSchedule}</option>
                              {Array.from({ length: Math.max(0, (options.settings.instalmentMaxCount ?? 3) - 1) }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n}</option>)}
                            </select>
                            {sub.instalmentCount >= 2 && <span className="block text-xs text-slate-500">{t.instalmentHint(sub.instalmentCount, options.settings.instalmentIntervalDays ?? 30)}</span>}
                          </label>
                        )}
                        {paymentProblem && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="alert">{paymentProblem}</p>}
                      </div>
                    ) : (
                      <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{t.noCollectRight}</p>
                    )}

                    {buttonShown(layout, 'paymentNotes') && <button aria-expanded={Boolean(openPanels.notes)} className="flex w-full items-center justify-between rounded-2xl border border-dashed border-slate-300 px-4 py-3 text-sm font-bold" onClick={() => toggle('notes')} type="button">
                      <span><FileText className="me-2 inline h-4 w-4" />{t.paymentNotes}</span><ChevronDown className="h-4 w-4" />
                    </button>}
                    {openPanels.notes && buttonShown(layout, 'paymentNotes') && <textarea aria-label={t.paymentNotes} className="form-control min-h-20" maxLength={500} onChange={(e) => setSub({ note: e.target.value })} value={sub.note} />}
                    {quoteError && <p className="text-sm text-rose-700" role="alert">{quoteError}</p>}
                  </div>
                </section>
              )}

              <FollowUpSection allowed={caps.canFollowUp} followUp={form.followUp} onChange={setFollowUp} staff={options.sellers} t={x} />
              <HealthSection allowed={caps.canWriteHealth} health={form.health} mode={settings.healthProfileMode} onChange={setHealth} onToggle={() => toggle('health')} open={Boolean(openPanels.health) || settings.healthProfileMode === 'REQUIRED'} t={x} />

              {(ruleIssues.length > 0 || missingSubscription) && (
                <section className="space-y-3 rounded-3xl border border-amber-200 bg-amber-50 p-5" aria-labelledby="rules">
                  <h2 className="flex items-center gap-2 font-extrabold text-amber-900" id="rules"><ShieldAlert className="h-5 w-5" />{t.rules}</h2>
                  <ul className="space-y-1 text-sm text-amber-900">
                    {missingSubscription && <li>• {t.subscriptionRequired}</li>}
                    {ruleIssues.map((i) => <li key={i.code}>• {t.issue[i.code] ?? i.message}{i.overridable ? ` (${t.overridable})` : ` (${t.notOverridable})`}</li>)}
                  </ul>
                  {needsOverride && (caps.canOverride ? (
                    <label className={field}><span className={label}>{t.overrideReason} *</span><textarea className="form-control min-h-16" maxLength={500} onChange={(e) => update((f) => ({ ...f, overrideReason: e.target.value }))} value={form.overrideReason} /></label>
                  ) : <p className="text-sm text-amber-900">{t.noOverrideRight}</p>)}
                </section>
              )}
            </>
          )}
        </div>

        <aside className="space-y-4 xl:sticky xl:top-24" aria-labelledby="summary">
          <section className={card}>
            <div className={cardHead}><h2 className="font-extrabold" id="summary"><Receipt className="me-2 inline h-5 w-5 text-teal-700" />{t.summary}</h2></div>
            <dl className="space-y-2 p-4 text-sm">
              <div className="rounded-2xl bg-slate-50 p-3"><dt className="text-xs text-slate-500">{t.member}</dt><dd className="mt-1 font-bold">{member.fullName.trim() || '—'}</dd></div>
              <Row label={t.plan} value={subscribing && plan ? plan.name : t.notChosen} />
              <Row label={t.startDate} value={subscribing && sub.startDate ? formatDate(sub.startDate, locale) : '—'} />
              <Row label={t.endDate} value={subscribing && endShown ? formatDate(endShown, locale) : '—'} />
              <Row label={t.paymentMethod} value={subscribing && sub.payments[0] ? (sub.payments.length > 1 ? t.splitPayment : t.method[sub.payments[0].method]) : '—'} />
              <div className="space-y-1 rounded-2xl border border-slate-200 p-3 tabular-nums">
                <Row label={t.price} value={money(subscribing ? (quote?.listPrice ?? listPrice) : '0.00')} />
                <Row label={t.discountAmount} value={money(subscribing ? (quote?.discountAmount ?? (sub.discountAmount || '0.00')) : '0.00')} />
                {couponPrice !== null && coupon.check?.discount && <Row label={t.coupon} value={money(coupon.check.discount)} />}
                <div className="flex items-center justify-between border-t border-slate-100 pt-2 font-black"><dt>{t.finalPrice}</dt><dd className="text-teal-700">{money(subscribing ? finalShown : '0.00')}</dd></div>
              </div>
              <Row label={t.paid} value={money(subscribing ? total : '0.00')} />
            </dl>
          </section>
          <section className={`${card} p-4 text-sm`}>
            <p className="font-bold"><Wallet className="me-2 inline h-4 w-4 text-amber-600" />{t.wallet}</p>
            <p className="mt-1 text-slate-500">{t.walletNew}</p>
          </section>
        </aside>
      </div>

      <footer className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-3xl border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur">
        <div className="flex flex-wrap gap-2">
          <button className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" onClick={onCancel} type="button"><X className="h-4 w-4" />{t.cancel}</button>
          {buttonShown(layout, 'saveDraft') && <button className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" onClick={() => void saveDraft()} type="button"><Save className="h-4 w-4" />{t.saveDraft}</button>}
        </div>
        <div className="flex flex-wrap gap-2">
          {form.step === 2 && <button className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" onClick={() => update((f) => ({ ...f, step: 1 }))} type="button"><BackChevron />{t.previous}</button>}
          {form.step === 1 ? (
            <button className="primary-button" onClick={next} type="button">{t.next}<ForwardChevron /></button>
          ) : (
            <button className="primary-button" disabled={!canSave} onClick={() => void save()} type="button">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}{t.saveMember}</button>
          )}
        </div>
      </footer>
    </div>
  );
}

function fromCentsSafe(cents: number): string {
  const value = Math.max(0, cents);
  return `${Math.floor(value / 100)}.${String(value % 100).padStart(2, '0')}`;
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center justify-between gap-3"><dt className="text-slate-500">{label}</dt><dd className="font-semibold">{value}</dd></div>;
}

function text(ar: boolean) {
  const pick = (a: string, e: string) => (ar ? a : e);
  return {
    loading: pick('جار التحميل…', 'Loading…'),
    loadFailed: pick('تعذر تحميل بيانات الإضافة.', 'Could not load the form.'),
    quoteFailed: pick('تعذر حساب السعر.', 'Could not price the subscription.'),
    chooseBranch: pick('اختر الفرع أولاً.', 'Choose a branch first.'),
    breadcrumb: pick('مسار التنقل', 'Breadcrumb'),
    dashboard: pick('لوحة التحكم', 'Dashboard'),
    members: pick('الأعضاء', 'Members'),
    addMember: pick('إضافة عضو', 'Add member'),
    steps: pick('خطوات الإضافة', 'Steps'),
    stepOne: pick('بيانات العضو', 'Member details'),
    stepTwo: pick('تفاصيل الاشتراك', 'Subscription details'),
    stepOneHint: pick('الاسم والتواصل والهوية', 'Name, contact and identity'),
    stepTwoHint: pick('اختر الباقة · تفاصيل الدفع', 'Choose a plan · payment details'),
    drafts: pick('المسودات', 'Drafts'),
    noDrafts: pick('لا توجد مسودات.', 'No drafts.'),
    deleteDraft: pick('حذف المسودة', 'Delete draft'),
    untitled: pick('مسودة بلا اسم', 'Untitled draft'),
    draftSaved: pick('حُفظت المسودة. تبقى 30 يوماً.', 'Draft saved. It is kept for 30 days.'),
    draftFailed: pick('تعذر حفظ المسودة أو فتحها.', 'Could not save or open the draft.'),
    memberDetails: pick('بيانات العضو', 'Member details'),
    fullName: pick('الاسم الكامل', 'Full name'),
    phone: pick('الهاتف', 'Phone'),
    gender: pick('الجنس', 'Gender'),
    male: pick('ذكر', 'Male'),
    female: pick('أنثى', 'Female'),
    birthDate: pick('تاريخ الميلاد', 'Birth date'),
    identityType: pick('نوع الهوية', 'Identity document'),
    identityNumber: pick('رقم الهوية', 'Document number'),
    nationalId: pick('بطاقة قومية', 'National ID'),
    passport: pick('جواز سفر', 'Passport'),
    residence: pick('إقامة', 'Residence permit'),
    otherId: pick('أخرى', 'Other'),
    guardian: pick('ولي الأمر', 'Guardian'),
    guardianCard: pick('بيانات ولي الأمر / الوصي', 'Guardian details'),
    guardianCardHint: pick('أضف بيانات تواصل ولي الأمر. يمكنه استقبال إشعارات الحضور عبر واتساب.', "Add the guardian's contact details. They can get attendance notices on WhatsApp."),
    guardianByPlan: pick('الباقة المختارة تتطلب بيانات ولي الأمر.', 'The chosen package needs a guardian.'),
    guardianByAge: pick('العضو دون 18 سنة: بيانات ولي الأمر مطلوبة.', 'The member is under 18: a guardian is required.'),
    photo: pick('صورة العميل', 'Member photo'),
    photoDraftHint: pick('الصورة لا تُحفظ في المسودة؛ اخترها مرة أخرى عند فتحها.', 'The photo is not kept in drafts; choose it again when you open one.'),
    draftNoPhoto: pick('الصورة لم تُحفظ في المسودة.', 'The photo was not kept in the draft.'),
    guardianHint: pick('مطلوب لمن هم دون 18 سنة', 'required under 18'),
    guardianName: pick('اسم ولي الأمر', 'Guardian name'),
    guardianPhone: pick('هاتف ولي الأمر', 'Guardian phone'),
    guardianRelation: pick('صلة القرابة', 'Relation'),
    emergencyName: pick('جهة اتصال للطوارئ', 'Emergency contact'),
    emergencyPhone: pick('هاتف الطوارئ', 'Emergency phone'),
    notes: pick('ملاحظات', 'Notes'),
    needName: pick('اكتب الاسم الكامل.', 'Enter the full name.'),
    needPhone: pick('اكتب رقم الهاتف.', 'Enter the phone number.'),
    identityPair: pick('نوع الهوية ورقمها يُكتبان معاً.', 'Enter both the document type and number.'),
    identityRequired: pick('وثيقة الهوية مطلوبة حسب إعدادات الاشتراكات.', 'An identity document is required by the subscription settings.'),
    needGuardian: pick('العضو دون 18 سنة: اكتب اسم ولي الأمر وهاتفه.', 'The member is under 18: enter the guardian\'s name and phone.'),
    choosePlan: pick('اختر الباقة', 'Choose a plan'),
    addSubscription: pick('إضافة اشتراك', 'Add subscription'),
    noSellRight: pick('لا تملك صلاحية بيع الاشتراكات؛ سيُحفظ العضو فقط.', 'You cannot sell subscriptions; only the member will be saved.'),
    memberOnly: pick('سيُحفظ العضو دون اشتراك.', 'The member will be saved without a subscription.'),
    packageType: pick('حدد نوع الحزمة', 'Package type'),
    plansCount: pick('باقات', 'plans'),
    noPlansForType: pick('لا توجد باقات متاحة للبيع من هذا النوع حالياً.', 'No packages of this type are currently available for sale.'),
    plan: pick('الباقة', 'Plan'),
    choose: pick('اختر الباقة', 'Choose a plan'),
    chooseTypeFirst: pick('يرجى اختيار نوع الباقة أولاً', 'Choose a package type first'),
    seller: pick('البائع', 'Seller'),
    trainer: pick('المدرب', 'Trainer'),
    noTrainer: pick('بدون مدرب', 'No trainer'),
    source: pick('مصدر الاشتراك', 'Source'),
    chooseSource: pick('اختر المصدر', 'Choose a source'),
    trainerSuggestion: pick('ترشيح توزيع المدربين', 'Suggested trainer'),
    activeMembers: (n: number) => (ar ? `${n} مشترك نشط` : `${n} active members`),
    useSuggested: pick('استخدم المدرب المقترح', 'Use the suggested trainer'),
    paymentDetails: pick('تفاصيل الدفع', 'Payment details'),
    paymentMethod: pick('طريقة الدفع', 'Payment method'),
    paymentDate: pick('تاريخ الدفع', 'Payment date'),
    atSave: pick('عند الحفظ', 'When saved'),
    startDate: pick('تاريخ البداية', 'Start date'),
    endDate: pick('تاريخ النهاية', 'End date'),
    paymentType: pick('نوع الدفع', 'Payment type'),
    full: pick('دفع كامل', 'Full'),
    installment: pick('خطة تقسيط', 'Installment'),
    instalmentCount: pick('جدول الأقساط', 'Instalment schedule'),
    noSchedule: pick('بدون جدول (الباقي دين على العضو)', 'No schedule (the rest stays as debt)'),
    instalmentHint: (count: number, days: number) => (ar ? `الدفعة الآن هي القسط الأول، والباقي يُقسَّم بالتساوي على ${count - 1} أقساط، قسط كل ${days} يوماً. تظهر الأقساط في ملف العضو.` : `The payment now is the first instalment; the rest is split equally over ${count - 1} more, one every ${days} days. The instalments show on the member's profile.`),
    discountPercent: pick('الخصم (%)', 'Discount (%)'),
    discountAmount: pick('مبلغ الخصم', 'Discount'),
    discountReason: pick('سبب الخصم', 'Discount reason'),
    coupon: pick('خصم الكوبون', 'Coupon discount'),
    finalPrice: pick('السعر النهائي', 'Final price'),
    capNote: (p: string) => (ar ? `أقصى خصم لهذه الباقة ${p}%.` : `This plan allows up to ${p}% discount.`),
    unlimitedNote: pick('لديك صلاحية تجاوزه.', 'You may go past it.'),
    aboveCap: (p: string) => (ar ? `الخصم أكبر من حد الباقة (${p}%) ولا تملك صلاحية الخصم غير المحدود.` : `The discount is above the plan limit (${p}%) and you cannot go past it.`),
    noDiscountRight: pick('لا تملك صلاحية الخصم على الاشتراكات.', 'You cannot give discounts.'),
    splitPayment: pick('دفع مقسّم', 'Split payment'),
    paid: pick('المدفوع الآن', 'Paid now'),
    amount: pick('المبلغ', 'Amount'),
    removePayment: pick('حذف الدفعة', 'Remove payment'),
    addPayment: pick('إضافة دفعة', 'Add payment'),
    partialNote: (rest: string) => (ar ? `يبقى ${rest} ديناً على حساب العضو. جدول الأقساط يأتي لاحقاً.` : `${rest} stays owed on the member's account. Installment schedules come later.`),
    fullMustMatch: (price: string) => (ar ? `في الدفع الكامل يجب أن تساوي الدفعات السعر النهائي ${price}.` : `For a full payment the payments must add up to ${price}.`),
    partialMustBeLess: pick('في خطة التقسيط يكون المدفوع الآن أقل من السعر النهائي.', 'With an installment, pay less than the final price now.'),
    cashClosed: pick('الخزينة مغلقة في هذا الفرع؛ افتح وردية قبل استلام النقد أو اختر طريقة أخرى.', 'The cash drawer is closed at this branch; open it or choose another method.'),
    noCollectRight: pick('لا تملك صلاحية تحصيل المدفوعات؛ يبقى المبلغ ديناً على العضو.', 'You cannot take payments; the amount stays owed.'),
    method: {
      CASH: pick('نقدي', 'Cash'), CARD: pick('بطاقة', 'Card'), BANK_TRANSFER: pick('تحويل بنكي', 'Bank transfer'), MOBILE_WALLET: pick('محفظة إلكترونية', 'Mobile wallet'),
    } as Record<PaymentMethod, string>,
    paymentNotes: pick('ملاحظات (اختياري)', 'Notes (optional)'),
    followUpSaved: pick('حُددت المتابعة القادمة وتظهر في قائمة المتابعات.', 'The next follow-up is planned and shows in the follow-ups list.'),
    healthSaved: (n: number, total: number) => (ar ? `حُفظ الملف الرياضي والصحي (${n}/${total}).` : `Sport and health profile saved (${n}/${total}).`),
    trainerFull: pick('مكتمل', 'full'),
    trainerFullNote: pick('وصل هذا المدرب إلى الحد الأقصى من المشتركين في إعدادات الاشتراكات. يمكنك المتابعة أو اختيار مدرب آخر.', 'This trainer has reached the member limit in the subscription settings. You can go on or choose another trainer.'),
    videoTitle: pick('شاهد الشرح', 'Watch the walkthrough'),
    videoHint: pick('فيديو قصير يشرح إضافة عضو خطوة بخطوة.', 'A short video on adding a member step by step.'),
    watch: pick('فتح الفيديو', 'Open video'),
    rules: pick('شروط التسجيل', 'Registration rules'),
    subscriptionRequired: pick('إعدادات الاشتراكات تشترط اختيار باقة عند إضافة عضو.', 'The subscription settings require a plan for a new member.'),
    overridable: pick('يمكن تجاوزه بصلاحية وسبب', 'can be overridden with a reason'),
    notOverridable: pick('لا يمكن تجاوزه', 'cannot be overridden'),
    overrideReason: pick('سبب التجاوز', 'Reason for the override'),
    noOverrideRight: pick('لا تملك صلاحية تجاوز هذه الشروط.', 'You cannot override these rules.'),
    issue: {
      IDENTITY_REQUIRED: pick('وثيقة الهوية مطلوبة', 'An identity document is required'),
      PHOTO_REQUIRED: pick('صورة العميل مطلوبة', 'The member photo is required'),
      GENDER_REQUIRED: pick('الجنس مطلوب', 'The gender is required'),
      BIRTH_DATE_REQUIRED: pick('تاريخ الميلاد مطلوب', 'The birth date is required'),
      EMERGENCY_CONTACT_REQUIRED: pick('اسم ورقم جهة الطوارئ مطلوبان', 'An emergency contact name and phone are required'),
      PLAN_GUARDIAN_REQUIRED: pick('الباقة تتطلب اسم ولي الأمر وهاتفه', "The package needs the guardian's name and phone"),
      GUARDIAN_REQUIRED: pick('العضو دون 18 سنة ويحتاج ولي أمر', 'A member under 18 needs a guardian'),
      GUARDIAN_BIRTH_DATE_REQUIRED: pick('أدخل تاريخ الميلاد أو بيانات ولي الأمر', "Enter the birth date or the guardian's details"),
      PLAN_GENDER_REQUIRED: pick('الباقة لجنس محدد؛ اختر الجنس', 'The plan is for one gender; choose the gender'),
      PLAN_GENDER: pick('الباقة للجنس الآخر', 'The plan is for the other gender'),
      PLAN_BIRTH_DATE_REQUIRED: pick('للباقة شرط سن؛ اكتب تاريخ الميلاد', 'The plan has an age rule; enter the birth date'),
      PLAN_AGE: pick('عمر العضو خارج حدود سن الباقة', 'The age is outside the plan\'s range'),
      PT_BIRTH_DATE_REQUIRED: pick('التدريب الشخصي يتطلب تاريخ الميلاد', 'Personal training needs the birth date'),
      PT_MIN_AGE: pick('التدريب الشخصي من سن محددة', 'Personal training has a minimum age'),
      PT_GYM_MEMBERSHIP_REQUIRED: pick('التدريب الشخصي يتطلب عضوية جيم سارية', 'Personal training needs a current gym subscription'),
      HEALTH_PROFILE_REQUIRED: pick('الملف الصحي مطلوب: أجب عن الأسئلة الصحية الخمسة', 'The health profile is required: answer the five health questions'),
      EMAIL_REQUIRED: pick('البريد الإلكتروني مطلوب', 'The email is required'),
      NOTES_REQUIRED: pick('الملاحظات مطلوبة', 'The notes are required'),
      SELLER_REQUIRED: pick('اختيار البائع مطلوب', 'Choose the seller'),
      TRAINER_REQUIRED: pick('اختيار المدرب مطلوب', 'Choose the trainer'),
      SOURCE_REQUIRED: pick('مصدر الاشتراك مطلوب', 'Choose the source'),
      THREE_WORD_NAME: pick('اكتب الاسم ثلاثياً', 'Write the full name in three words'),
    } as Record<string, string>,
    email: pick('البريد الإلكتروني', 'Email'),
    inviteCode: pick('كود الدعوة', 'Invite code'),
    inviteCodeHint: pick('إن جاء العضو بدعوة صديق، اكتب الكود (INV-…) ليرتبط بمن دعاه.', 'If the member came with a friend\'s invite, type the code (INV-…) to link them to the inviter.'),
    needEmail: pick('البريد الإلكتروني غير صحيح.', 'The email is not valid.'),
    needInviteCode: pick('كود الدعوة يبدأ بـ INV- ثم ثمانية أحرف أو أرقام.', 'The invite code is INV- and eight letters or digits.'),
    threeWordsHint: pick('الاسم الثلاثي مطلوب', 'three-word name'),
    summary: pick('ملخص الاشتراك', 'Subscription summary'),
    member: pick('العضو', 'Member'),
    notChosen: pick('غير محددة', 'Not chosen'),
    price: pick('السعر', 'Price'),
    wallet: pick('رصيد المحفظة', 'Wallet balance'),
    walletNew: pick('العضو الجديد لا يملك رصيداً بعد. استخدام الرصيد كخصم متاح للأعضاء الحاليين في مرحلة لاحقة.', 'A new member has no balance yet. Using a balance comes later for existing members.'),
    cancel: pick('إلغاء', 'Cancel'),
    saveDraft: pick('حفظ كمسودة', 'Save draft'),
    previous: pick('السابق', 'Previous'),
    next: pick('التالي', 'Next'),
    saveMember: pick('حفظ إضافة العضو', 'Save member'),
    saveFailed: pick('تعذر حفظ العضو.', 'Could not save the member.'),
    pendingSave: pick('لم تصل نتيجة حفظ سابق لعضو، وربما تم. استرجع البيانات واضغط حفظ مرة أخرى: إن كان قد تم فستظهر بيانات العضو المحفوظ دون تكرار.', 'An earlier save got no answer and may have gone through. Restore it and save again: if it went through, you get the saved member without a second one.'),
    pendingRetype: pick('لم نحفظ رقم الهوية وبيانات ولي الأمر والطوارئ والملاحظات وإجابات الملف الصحي على هذا الجهاز. أعد كتابتها كما كانت تماماً قبل الحفظ.', 'The ID number, guardian, emergency contact, notes and health answers were not kept on this device. Type them again exactly as before saving.'),
    restorePending: pick('استرجاع البيانات', 'Restore it'),
    discardPending: pick('تحققت، تجاهلها', 'Checked, discard it'),
    savedTitle: pick('تمت إضافة العضو', 'Member added'),
    memberNo: pick('رقم العضوية', 'Member number'),
    receipt: pick('إيصال', 'Receipt'),
    balanceDue: pick('المتبقي على العضو', 'Balance due'),
    savedNote: pick('رسالة الترحيب وكود العضو على واتساب تتبع إعدادات واتساب.', 'The WhatsApp welcome and member code follow the WhatsApp settings.'),
    openMember: pick('فتح ملف العضو', 'Open member'),
    addAnother: pick('إضافة عضو آخر', 'Add another member'),
  };
}
