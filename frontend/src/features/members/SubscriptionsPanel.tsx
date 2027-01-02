import { ModeReasonField } from '../../shared/financialReasons';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LoaderCircle, Plus, RefreshCw } from 'lucide-react';
import { AlertCircle, PlayCircle, PauseCircle, XCircle } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import { formatCurrency, formatDate, formatNumber } from '../../shared/formatters';
import { clearPending, isDefiniteRefusal, isSameRequest, loadPending, pendingKeyFor, staffScope, type PendingRequest } from '../../shared/pendingRequest';
import { useAuth } from '../../auth/AuthProvider';
import { ProgressRing, daysLeft } from '../../shared/ui/Shapes';
import { StatusBadge, statusTone } from '../../shared/ui/StatusBadge';
import SubscriptionActions from './SubscriptionActions';
import TransferSubscriptionForm, { type TransferRules } from './TransferSubscriptionForm';
import TransferRequestBox, { type PendingTransfer } from './TransferRequestBox';
import CancelRequestBox, { type PendingCancel } from './CancelRequestBox';
import ChangePackageForm, { type ChangeRules } from './ChangePackageForm';
import CancelSubscriptionForm from './CancelSubscriptionForm';
import InstalmentSaleFields from './InstalmentSaleFields';
import InstalmentSchedule from './InstalmentSchedule';
import { asMemberPoints, pointsWorth, type MemberPoints } from './MemberPointsPanel';
import CouponField, { NO_COUPON, couponStops, type CouponAnswer } from '../offers/CouponField';
import { cleanCode } from '../offers/offersShared';
import { isShown, useScreenLayout } from '../../shared/screenLayout/screenLayouts';
import { Stepper } from '../../shared/ui/Stepper';
import { visitDaysUsedText, type VisitDays } from '../../shared/visitDays';
import type { InstalmentOffer, InstalmentRow } from './instalmentPlan';

type SubscriptionSummary = {
  id: string;
  planId?: string;
  planName: string;
  startDate: string;
  endDate: string;
  state: string;
  price?: string;
  currency?: string;
  access: string;
  remainingSessions: number | null;
  // PKG-DAYS-01: attendance days used and left in the current period; null without a limit.
  visitDays?: VisitDays | null;
  sellerId?: string | null;
  trainerId?: string | null;
  source?: string | null;
  preferredTime?: string | null;
  trainerNote?: string | null;
  // SUB-TRANSFER-01: who this subscription went to (it is then cancelled), or came from.
  transferredTo?: { id: string; memberNo: number; fullName: string } | null;
  transferredFrom?: { id: string; memberNo: number; fullName: string } | null;
  // SUB-TRANSFER-02: a transfer request waiting for approval.
  pendingTransfer?: PendingTransfer | null;
  // SUB-CANCEL-02: a cancel request waiting for approval.
  pendingCancel?: PendingCancel | null;
  // SUB-CHANGE-01: how this subscription came from or left a package change, and whether editing is locked.
  changeCount?: number;
  changedBy?: 'UPGRADE' | 'DOWNGRADE' | null;
  changedAway?: 'UPGRADE' | 'DOWNGRADE' | null;
  editLocked?: boolean;
  // SUB-RENEW-01: the sale renewed a subscription of the same package type, and it was sold to a returning customer.
  isRenewal?: boolean;
  isReturning?: boolean;
  // SUB-START-01: the subscription waits for the first attendance from its planned start until firstVisitBy, the
  // last day it still counts; after that it starts by firstVisitLapse.
  awaitingFirstVisit?: boolean;
  plannedStartDate?: string | null;
  firstVisitBy?: string | null;
  firstVisitLapse?: 'KEEP_ORIGINAL' | 'START_LAST_DAY' | null;
  // SUB-INST-01: the instalments of a sale on instalments; 0 for any other sale.
  instalmentCount?: number;
  // SMALL-01: the coupon the sale used.
  couponCode?: string | null;
};

// SUB-RENEW-01: what selling the chosen package to this member would be. SUB-INST-01: and whether it may be sold on
// instalments (null while instalments are off in the subscription settings).
type SaleQuote = { renewal: boolean; returning: boolean; daysSinceLastEnd: number | null; listPrice?: string | null; returningPrice: string | null; currency: string | null; instalments?: InstalmentOffer | null; start?: StartOffer | null };
// SUB-START-01: how far ahead and back a sale may start, and the start on the first attendance.
type StartOffer = { firstVisit: boolean; firstVisitDefault: boolean; waitDays: number; lapse: 'KEEP_ORIGINAL' | 'START_LAST_DAY'; futureMaxDays: number | null; pastMaxDays: number; overrideAllowed: boolean; today: string };

function shiftDay(day: string, days: number): string {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

type Plan = {
  id: string;
  name: string;
  durationDays: number;
  sessions: number | null;
  isActive: boolean;
  priceAtBranch: { branchId: string; price: string; currency: string } | null;
};

type Props = {
  memberId: string;
  memberStatus: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  subscriptions: SubscriptionSummary[];
  branchId: string | null;
  canSell: boolean;
  canDiscount: boolean;
  canFreeze: boolean;
  canCancel: boolean;
  canReadFinancials: boolean;
  // MEM-ADD-003.
  canEdit?: boolean;
  // member.identity.override: may pass an overridable registration rule with a reason.
  canOverrideRules?: boolean;
  canChangeSeller?: boolean;
  canActivate?: boolean;
  canBackdateFreeze?: boolean;
  // SUB-FREEZE-01: subscription.freeze.override may freeze past the settings' count, last-days and minimum rules.
  canOverrideFreeze?: boolean;
  // SUB-TRANSFER-01: subscription.transfer and subscription.transfer.override.
  canTransfer?: boolean;
  canOverrideTransfer?: boolean;
  canApproveTransferFirst?: boolean;
  // SUB-CANCEL-02: first and final approval of cancel requests.
  canApproveCancelFirst?: boolean;
  canApproveCancel?: boolean;
  canApproveTransfer?: boolean;
  // SUB-CHANGE-01: subscription.change.
  canChange?: boolean;
  // SUB-CANCEL-01: payment.refund, for returning a cancelled subscription's credit to the payments right away.
  canRefund?: boolean;
  currentUserId?: string | null;
  isArabic: boolean;
  onChanged: () => Promise<void>;
};

// SUB-FREEZE-01: the freeze rules of the subscription settings (GET /subscriptions/freeze-rules).
type FreezeRules = {
  reasonMode: 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
  reasons: string[];
  backdateReasonRequired: boolean;
  minDaysEnabled: boolean;
  minDays: number;
  maxCount: number;
  blockLastDays: number;
};

type SaleBody = { memberId: string; planId: string; branchId: string; startDate?: string; price?: string; overrideReason?: string; instalments?: InstalmentRow[]; startOnFirstVisit?: boolean; discountReason?: string; pointsUsed?: number; couponCode?: string };

function messageOf(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

/** A subscription that was transferred or changed to another package: its own state says nothing any more. */
function movedOn(subscription: SubscriptionSummary): boolean {
  return Boolean(subscription.transferredTo || subscription.changedAway);
}

/** APPLE-04: the days still ahead, as a ring that opens as the subscription runs out. Only while it is running. */
function DaysRing({ subscription, isArabic, locale }: { subscription: SubscriptionSummary; isArabic: boolean; locale: string }) {
  const days = subscription.state === 'ACTIVE' && !movedOn(subscription) ? daysLeft(subscription.startDate, subscription.endDate) : null;
  if (!days) return null;
  const left = formatNumber(days.left, locale);
  const total = formatNumber(days.total, locale);
  return (
    <ProgressRing
      centre={left}
      label={isArabic ? `الأيام المتبقية: ${left} من ${total}` : `Days left: ${left} of ${total}`}
      max={days.total}
      tone={days.left <= 2 ? 'danger' : days.left <= 7 ? 'warning' : 'success'}
      value={days.left}
    />
  );
}

function stateName(state: string, isArabic: boolean): string {
  const labels: Record<string, [string, string]> = {
    ACTIVE: ['نشط', 'Active'],
    UPCOMING: ['قادم', 'Upcoming'],
    FROZEN: ['مجمّد', 'Frozen'],
    SUSPENDED: ['موقوف', 'Suspended'],
    EXPIRED: ['منتهي', 'Expired'],
    CANCELLED: ['ملغي', 'Cancelled'],
  };
  const pair = labels[state] ?? [state, state];
  return pair[isArabic ? 0 : 1];
}

export default function SubscriptionsPanel(props: Props) {
  const {
    memberId, memberStatus, subscriptions, branchId, canSell, canDiscount,
    canFreeze, canCancel, isArabic, onChanged,
  } = props;
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [plans, setPlans] = useState<Plan[]>([]);
  const [plansLoading, setPlansLoading] = useState(false);
  const [plansError, setPlansError] = useState<string | null>(null);
  // A sale whose answer never arrived is kept in the browser (survives a reload) and restored here, so the
  // retry sends the same Idempotency-Key and the server returns the first sale instead of selling a renewal.
  // It is kept per staff member and removed at logout.
  const { user } = useAuth();
  const pendingScope = staffScope(user?.id, `sale.${memberId}`);
  const [pendingSale, setPendingSale] = useState<PendingRequest<SaleBody> | null>(() => loadPending<SaleBody>(pendingScope));
  const [planId, setPlanId] = useState(() => pendingSale?.body?.planId ?? '');
  const [startDate, setStartDate] = useState(() => pendingSale?.body?.startDate ?? '');
  const [salePrice, setSalePrice] = useState(() => pendingSale?.body?.price ?? '');
  const [saleQuote, setSaleQuote] = useState<SaleQuote | null>(null);
  // SUB-START-01: the seller's choice to start on the first attendance; null = the package's default.
  const [firstVisitChoice, setFirstVisitChoice] = useState<boolean | null>(() => pendingSale?.body?.startOnFirstVisit ?? null);
  // SUB-INST-01: the parts of a sale on instalments, and whether they pass the same rules as the server.
  const [instalmentRows, setInstalmentRows] = useState<InstalmentRow[] | null>(null);
  const [instalmentsValid, setInstalmentsValid] = useState(true);
  const [saleRound, setSaleRound] = useState(0);
  const onInstalmentsChange = useCallback((rows: InstalmentRow[] | null, valid: boolean) => { setInstalmentRows(rows); setInstalmentsValid(valid); }, []);
  const [overrideReason, setOverrideReason] = useState(() => pendingSale?.body?.overrideReason ?? '');
  // SUB-REASONS-01: the reason for a discount, when Subscription settings → 10 asks for one.
  const [discountReason, setDiscountReason] = useState(() => pendingSale?.body?.discountReason ?? '');
  // SUB-POINTS-01: the member's points, and how many to take off this sale's price.
  const [memberPoints, setMemberPoints] = useState<MemberPoints | null>(null);
  const [pointsUsed, setPointsUsed] = useState(() => (pendingSale?.body?.pointsUsed ? String(pendingSale.body.pointsUsed) : ''));
  // SMALL-01: a coupon for this sale, and what the server says of it.
  const offersLayout = useScreenLayout('offers');
  const [couponCode, setCouponCode] = useState(() => pendingSale?.body?.couponCode ?? '');
  const [coupon, setCoupon] = useState<CouponAnswer>(NO_COUPON);
  const offersCoupon = isShown(offersLayout, 'buttons', 'couponInSale') || couponCode !== '';
  const [saleNeedsRefresh, setSaleNeedsRefresh] = useState(false);
  const [actionNeedsRefresh, setActionNeedsRefresh] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [freezeTarget, setFreezeTarget] = useState<string | null>(null);
  const [freezeReason, setFreezeReason] = useState('');
  const [freezeStart, setFreezeStart] = useState('');
  const [freezeOverride, setFreezeOverride] = useState('');
  const [freezeRules, setFreezeRules] = useState<FreezeRules | null>(null);
  // SUB-TRANSFER-01: read once; the transfer button shows only while transfers are on in the settings.
  const [transferRules, setTransferRules] = useState<TransferRules | null>(null);
  useEffect(() => {
    if (!props.canTransfer) return;
    let active = true;
    apiRequest<TransferRules>('/subscriptions/transfer-rules').then((loaded) => { if (active) setTransferRules(loaded); }).catch(() => undefined);
    return () => { active = false; };
  }, [props.canTransfer]);
  // SUB-CHANGE-01: the change button shows only while upgrades or downgrades are on in the settings.
  const [changeRules, setChangeRules] = useState<ChangeRules | null>(null);
  useEffect(() => {
    if (!props.canChange) return;
    let active = true;
    apiRequest<ChangeRules>('/subscriptions/change-rules').then((loaded) => { if (active) setChangeRules(loaded); }).catch(() => undefined);
    return () => { active = false; };
  }, [props.canChange]);
  const [cancelTarget, setCancelTarget] = useState<string | null>(null);

  const words = {
    sell: isArabic ? 'بيع اشتراك / تجديد' : 'Sell subscription / renew',
    plan: isArabic ? 'الخطة' : 'Plan',
    choosePlan: isArabic ? 'اختر خطة متاحة' : 'Choose an available plan',
    startDate: isArabic ? 'تاريخ البداية (اختياري)' : 'Start date (optional)',
    salePrice: isArabic ? 'سعر البيع بعد الخصم (اختياري)' : 'Discounted sale price (optional)',
    overrideReason: isArabic ? 'سبب تجاوز شرط التسجيل (عند الحاجة)' : 'Reason to pass a registration rule (if needed)',
    discountReason: isArabic ? 'سبب الخصم' : 'Discount reason',
    automaticDate: isArabic ? 'اتركه فارغًا ليحدد النظام بداية التجديد تلقائيًا بعد آخر اشتراك.' : 'Leave blank to schedule renewal after the latest subscription.',
    sellButton: isArabic ? 'تأكيد البيع' : 'Confirm sale',
    loadingPlans: isArabic ? 'جارٍ تحميل الخطط…' : 'Loading plans…',
    noPlans: isArabic ? 'لا توجد خطط قابلة للبيع بهذا الفرع والعملة.' : 'No plans are sellable at this branch and currency.',
    inactiveMember: isArabic ? 'لا يمكن بيع اشتراك لعضو غير نشط.' : 'A subscription cannot be sold to an inactive member.',
    freeze: isArabic ? 'تجميد الاشتراك' : 'Freeze subscription',
    unfreeze: isArabic ? 'فك التجميد' : 'Unfreeze',
    cancel: isArabic ? 'إلغاء الاشتراك' : 'Cancel subscription',
    reason: isArabic ? 'السبب' : 'Reason',
    optionalReason: isArabic ? 'سبب التجميد (اختياري)' : 'Freeze reason (optional)',
    requiredReason: isArabic ? 'سبب التجميد (مطلوب)' : 'Freeze reason (required)',
    freezeOverride: isArabic ? 'سبب تجاوز قواعد التجميد (عند الحاجة)' : 'Reason to pass the freeze rules (if needed)',
    ruleMin: (days: number) => (isArabic ? `أقل مدة تُحسب ${days} أيام` : `At least ${days} days are counted`),
    ruleCount: (times: number) => (isArabic ? `حتى ${times} مرة لكل اشتراك` : `Up to ${times} times per subscription`),
    ruleLast: (days: number) => (isArabic ? `لا تجميد في آخر ${days} أيام` : `No freeze in the last ${days} days`),
    freezeFrom: isArabic ? 'يبدأ التجميد من (لتجميد بأثر رجعي)' : 'Freeze starts on (for a past day)',
    freezeFromHint: isArabic ? 'اتركه فارغاً ليبدأ اليوم. يُسمح فقط بأيام لم يحضر فيها العضو، وفي حدود إعدادات الاشتراكات.' : 'Leave blank to start today. Only days the member did not come, within the subscription settings.',
    cancelReason: isArabic ? 'سبب الإلغاء (مطلوب)' : 'Cancellation reason (required)',
    confirmFreeze: isArabic ? 'تأكيد التجميد' : 'Confirm freeze',
    confirmCancel: isArabic ? 'تأكيد الإلغاء' : 'Confirm cancellation',
    dismiss: isArabic ? 'رجوع' : 'Back',
    loading: isArabic ? 'جارٍ تنفيذ الإجراء…' : 'Processing…',
    saleDone: isArabic ? 'تم تسجيل الاشتراك. تم تحديث ملف العضو.' : 'Subscription recorded. Member profile refreshed.',
    actionDone: isArabic ? 'تم تحديث حالة الاشتراك.' : 'Subscription state updated.',
    retry: isArabic ? 'إعادة تحميل الخطط' : 'Reload plans',
    refreshFailed: isArabic ? 'تم تسجيل البيع، لكن تعذر تحديث ملف العضو. أعد المحاولة لتحديث البيانات دون تسجيل بيع جديد.' : 'The sale was recorded, but the member profile could not be refreshed. Retry the refresh without creating another sale.',
    retryProfile: isArabic ? 'إعادة تحديث ملف العضو' : 'Retry member profile refresh',
    actionRefreshFailed: isArabic ? 'تم تنفيذ الإجراء، لكن تعذر تحديث ملف العضو. أعد المحاولة دون تكرار الإجراء.' : 'The subscription action was completed, but the member profile could not be refreshed. Retry the refresh without repeating the action.',
    retryActionRefresh: isArabic ? 'إعادة تحديث ملف العضو' : 'Retry member profile',
    pendingSale: isArabic ? 'لم تصل نتيجة محاولة بيع سابقة لهذا العضو، وربما تمت. اضغط تأكيد البيع بنفس الاختيارات: إن كانت قد تمت فلن تُسجّل مرة ثانية.' : 'An earlier sale to this member got no answer and may have gone through. Press Confirm sale with the same choices: if it went through, it is not recorded twice.',
    pendingChanged: isArabic ? 'غيّرت الاختيارات عن المحاولة السابقة. أعدها كما كانت، أو تحقق من اشتراكات العضو أعلاه ثم تجاهل المحاولة السابقة.' : 'The choices differ from the earlier attempt. Put them back, or check the subscriptions below and then discard the earlier attempt.',
    discardPending: isArabic ? 'تحققت، تجاهل المحاولة السابقة' : 'Checked, discard the earlier attempt',
  };

  useEffect(() => {
    if (!canSell || !branchId) {
      setPlans([]);
      return;
    }
    let active = true;
    setPlansLoading(true);
    setPlansError(null);
    apiRequest<Plan[]>(`/plans?branchId=${encodeURIComponent(branchId)}`)
      .then((result) => {
        if (!active) return;
        const sellable = result.filter((plan) => plan.isActive && plan.priceAtBranch?.branchId === branchId);
        setPlans(sellable);
        setPlanId((current) => sellable.some((plan) => plan.id === current) ? current : sellable[0]?.id ?? '');
      })
      .catch((loadError: unknown) => {
        if (active) setPlansError(messageOf(loadError, isArabic ? 'تعذر تحميل الخطط.' : 'Could not load plans.'));
      })
      .finally(() => {
        if (active) setPlansLoading(false);
      });
    return () => { active = false; };
  }, [branchId, canSell, isArabic]);

  // SUB-RENEW-01: whether the sale will be a renewal or to a returning customer, and the returning price. Without
  // a price typed in, the server sells a returning customer at that price.
  useEffect(() => {
    setSaleQuote(null);
    setFirstVisitChoice(null);
    // SUB-INST-01: another package starts without instalments.
    setInstalmentRows(null);
    setInstalmentsValid(true);
    if (!canSell || !branchId || !planId) return undefined;
    let active = true;
    const query = new URLSearchParams({ branchId, memberId, planId });
    apiRequest<SaleQuote>(`/subscriptions/sale-quote?${query.toString()}`)
      .then((quote) => { if (active) setSaleQuote(quote ?? null); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [canSell, branchId, memberId, planId]);

  // SUB-POINTS-01: the member's points, read again after each sale.
  useEffect(() => {
    if (!canSell) return undefined;
    let active = true;
    apiRequest<unknown>(`/members/${encodeURIComponent(memberId)}/points`)
      .then((loaded) => { if (active) setMemberPoints(asMemberPoints(loaded)); })
      .catch(() => { if (active) setMemberPoints(null); });
    return () => { active = false; };
  }, [canSell, memberId, saleRound]);

  const salePlan = plans.find((plan) => plan.id === planId);
  const pointsRate = salePlan?.priceAtBranch ? memberPoints?.discountRates.find((rate) => rate.currency === salePlan.priceAtBranch?.currency) ?? null : null;
  // Points come off the price at the active rate of the sale's currency; not with instalments, whose parts add up to the price.
  const offersPoints = Boolean(memberPoints?.enabled && memberPoints.canRedeem && memberPoints.balance > 0 && pointsRate && !instalmentRows);
  const pointsCount = offersPoints ? Math.min(memberPoints?.balance ?? 0, Math.max(0, Math.round(Number(pointsUsed) || 0))) : 0;

  const startOffer = saleQuote?.start ?? null;
  // Any sale that starts today or later may wait for the first attendance; the chosen day stays its planned start.
  const offersFirstVisit = startOffer !== null && (!startDate || startDate >= startOffer.today);
  const startsOnFirstVisit = offersFirstVisit && (firstVisitChoice ?? startOffer?.firstVisitDefault ?? false);
  const startMin = startOffer && !startOffer.overrideAllowed ? shiftDay(startOffer.today, -startOffer.pastMaxDays) : undefined;
  const startMax = startOffer && !startOffer.overrideAllowed && startOffer.futureMaxDays !== null ? shiftDay(startOffer.today, startOffer.futureMaxDays) : undefined;

  function currentSaleBody(): SaleBody | null {
    if (!branchId || !planId) return null;
    return {
      memberId, planId, branchId, ...(startDate ? { startDate } : {}), ...(canDiscount && salePrice.trim() ? { price: salePrice.trim() } : {}),
      ...(props.canOverrideRules && overrideReason.trim() ? { overrideReason: overrideReason.trim() } : {}),
      ...(canDiscount && salePrice.trim() && discountReason.trim() ? { discountReason: discountReason.trim() } : {}),
      ...(instalmentRows ? { instalments: instalmentRows } : {}),
      ...(offersFirstVisit && firstVisitChoice !== null ? { startOnFirstVisit: firstVisitChoice } : {}),
      ...(pointsCount > 0 ? { pointsUsed: pointsCount } : {}),
      ...(offersCoupon && cleanCode(couponCode) ? { couponCode: cleanCode(couponCode) } : {}),
    };
  }
  const pendingDiffers = pendingSale !== null && !isSameRequest(pendingSale, currentSaleBody());

  function discardPending() {
    clearPending(pendingScope);
    setPendingSale(null);
  }

  async function sell(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saleBody = currentSaleBody();
    if (!saleBody || pendingDiffers || memberStatus !== 'ACTIVE' || saleNeedsRefresh || actionNeedsRefresh || !instalmentsValid || couponStops(coupon)) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const key = pendingKeyFor(pendingScope, saleBody, { keepBody: true });
    let saleCommitted = false;
    try {
      await apiRequest('/subscriptions', {
        method: 'POST',
        body: saleBody,
        headers: { 'Idempotency-Key': key },
      });
      saleCommitted = true;
      clearPending(pendingScope);
      setPendingSale(null);
      // SUB-INST-01: the next sale starts without instalments.
      setSaleRound((round) => round + 1);
      setSaleNeedsRefresh(true);
      setNotice(words.saleDone);
      await onChanged();
      setSaleNeedsRefresh(false);
      setStartDate('');
      setSalePrice('');
      setOverrideReason('');
      setPointsUsed('');
      setCouponCode('');
    } catch (saleError) {
      if (!saleCommitted) {
        // Only a clear refusal proves nothing was sold; otherwise the key stays for the retry.
        if (saleError instanceof ApiError && isDefiniteRefusal(saleError.status)) clearPending(pendingScope);
        setPendingSale(loadPending<SaleBody>(pendingScope));
      }
      setError(saleCommitted ? words.refreshFailed : messageOf(saleError, isArabic ? 'تعذر تسجيل الاشتراك.' : 'Could not sell subscription.'));
    } finally {
      setBusy(false);
    }
  }

  async function retryProfileRefresh() {
    setBusy(true);
    setError(null);
    try {
      await onChanged();
      setSaleNeedsRefresh(false);
      setStartDate('');
      setSalePrice('');
      setOverrideReason('');
      setPointsUsed('');
      setCouponCode('');
      setNotice(words.saleDone);
    } catch {
      setError(words.refreshFailed);
    } finally {
      setBusy(false);
    }
  }

  // SUB-FREEZE-01: read the freeze rules once, when the freeze form first opens. Without them the form keeps its
  // earlier shape (an optional reason) and the server still applies every rule.
  function openFreeze(subscriptionId: string) {
    setFreezeTarget(subscriptionId);
    setFreezeReason('');
    setFreezeStart('');
    setFreezeOverride('');
    setError(null);
    if (!freezeRules) apiRequest<FreezeRules>('/subscriptions/freeze-rules').then(setFreezeRules).catch(() => undefined);
  }

  async function freeze(subscriptionId: string) {
    if (actionNeedsRefresh) return;
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/subscriptions/${subscriptionId}/freeze`, {
        method: 'POST',
        body: {
          ...(freezeReason.trim() ? { reason: freezeReason.trim() } : {}),
          ...(props.canBackdateFreeze && freezeStart ? { startDate: freezeStart } : {}),
          ...(props.canOverrideFreeze && freezeOverride.trim() ? { overrideReason: freezeOverride.trim() } : {}),
        },
      });
    } catch (actionError) {
      setError(messageOf(actionError, isArabic ? 'تعذر تجميد الاشتراك.' : 'Could not freeze subscription.'));
      setBusy(false);
      return;
    }
    setFreezeTarget(null);
    setFreezeReason('');
    setFreezeStart('');
    setFreezeOverride('');
    setActionNeedsRefresh(true);
    setNotice(words.actionDone);
    try {
      await onChanged();
      setActionNeedsRefresh(false);
    } catch {
      setError(words.actionRefreshFailed);
    } finally {
      setBusy(false);
    }
  }

  async function unfreeze(subscriptionId: string) {
    if (actionNeedsRefresh) return;
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/subscriptions/${subscriptionId}/unfreeze`, { method: 'POST', body: {} });
    } catch (actionError) {
      setError(messageOf(actionError, isArabic ? 'تعذر فك تجميد الاشتراك.' : 'Could not unfreeze subscription.'));
      setBusy(false);
      return;
    }
    setActionNeedsRefresh(true);
    setNotice(words.actionDone);
    try {
      await onChanged();
      setActionNeedsRefresh(false);
    } catch {
      setError(words.actionRefreshFailed);
    } finally {
      setBusy(false);
    }
  }

  // SUB-CANCEL-01: CancelSubscriptionForm cancels (and refunds, when offered); this refreshes the profile after it.
  async function afterCancel(message: string) {
    setCancelTarget(null);
    setActionNeedsRefresh(true);
    setNotice(message);
    setBusy(true);
    setError(null);
    try {
      await onChanged();
      setActionNeedsRefresh(false);
    } catch {
      setError(words.actionRefreshFailed);
    } finally {
      setBusy(false);
    }
  }

  async function retryActionProfileRefresh() {
    setBusy(true);
    setError(null);
    try {
      await onChanged();
      setActionNeedsRefresh(false);
      setNotice(words.actionDone);
    } catch {
      setError(words.actionRefreshFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3" aria-labelledby="member-subscriptions-heading">
      <h3 id="member-subscriptions-heading" className="font-extrabold">{isArabic ? 'الاشتراكات' : 'Subscriptions'}</h3>

      {canSell && (
        <form className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4" onSubmit={sell}>
          <div className="flex items-center gap-2 text-sm font-bold"><Plus className="h-4 w-4" />{words.sell}</div>
          {memberStatus !== 'ACTIVE' ? (
            <p className="text-sm text-amber-700">{words.inactiveMember}</p>
          ) : plansLoading ? (
            <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{words.loadingPlans}</p>
          ) : plansError ? (
            <div className="text-sm text-rose-700" role="alert">{plansError}<button className="ms-2 font-bold underline" onClick={() => { setPlansError(null); setPlansLoading(true); apiRequest<Plan[]>(`/plans?branchId=${encodeURIComponent(branchId ?? '')}`).then((result) => setPlans(result.filter((plan) => plan.isActive && plan.priceAtBranch?.branchId === branchId))).catch((loadError: unknown) => setPlansError(messageOf(loadError, words.retry))).finally(() => setPlansLoading(false)); }} type="button">{words.retry}</button></div>
          ) : plans.length === 0 ? (
            <p className="text-sm text-slate-500">{words.noPlans}</p>
          ) : (
            <>
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold">{words.plan}</span>
                <select className="form-control" disabled={busy || saleNeedsRefresh || actionNeedsRefresh} onChange={(event) => { setPlanId(event.target.value); setSalePrice(''); }} required value={planId}>
                  <option value="">{words.choosePlan}</option>
                  {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} — {formatCurrency(plan.priceAtBranch!.price, plan.priceAtBranch!.currency, locale)}</option>)}
                </select>
              </label>
              <div className="space-y-1.5">
                <label className="block space-y-1.5">
                  <span className="text-sm font-semibold">{words.startDate}</span>
                  <input className="form-control" disabled={busy || saleNeedsRefresh} max={startMax} min={startMin} onChange={(event) => setStartDate(event.target.value)} type="date" value={startDate} />
                </label>
                <p className="text-xs text-slate-500">{words.automaticDate}</p>
              </div>
              {offersFirstVisit && startOffer && (
                <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm font-bold text-slate-700">
                  <input checked={startsOnFirstVisit} className="mt-1" disabled={busy || saleNeedsRefresh || actionNeedsRefresh} name="startOnFirstVisit" onChange={(event) => setFirstVisitChoice(event.target.checked)} type="checkbox" />
                  <span>
                    {isArabic ? 'يبدأ من أول حضور' : 'Starts on first attendance'}
                    <span className="block text-xs font-normal text-slate-500">{isArabic
                      ? `يبقى تاريخ البداية مخططاً حتى أول حضور، وتتحرك النهاية بنفس التأخير. ينتظر حتى ${formatNumber(startOffer.waitDays, locale)} أيام، ${startOffer.lapse === 'START_LAST_DAY' ? 'ثم يبدأ من آخر يوم مسموح' : 'ثم يحتفظ بتاريخيه الأصليين'} إن لم يحضر.`
                      : `The start stays planned until the first attendance, and the end moves by the same delay. It waits up to ${formatNumber(startOffer.waitDays, locale)} days, then ${startOffer.lapse === 'START_LAST_DAY' ? 'starts on the last allowed day' : 'keeps its original dates'} if the member does not come.`}</span>
                  </span>
                </label>
              )}
              {canDiscount && <label className="block space-y-1.5"><span className="text-sm font-semibold">{words.salePrice}</span><input className="form-control" disabled={busy || saleNeedsRefresh || actionNeedsRefresh} inputMode="decimal" maxLength={15} onChange={(event) => setSalePrice(event.target.value)} pattern="[0-9]+([.][0-9]{1,2})?" placeholder={saleQuote?.returningPrice ?? plans.find((plan) => plan.id === planId)?.priceAtBranch?.price ?? ''} value={salePrice} /></label>}
              {canDiscount && salePrice.trim() && Number(salePrice) < Number(saleQuote?.returningPrice ?? plans.find((plan) => plan.id === planId)?.priceAtBranch?.price ?? 0) && <ModeReasonField disabled={busy || saleNeedsRefresh || actionNeedsRefresh} fallback="HIDDEN" isArabic={isArabic} label={words.discountReason} list="discountReasons" mode="discountReasonMode" name="discountReason" onChange={setDiscountReason} value={discountReason} />}
              {offersCoupon && branchId && planId && (
                <CouponField
                  branchId={branchId}
                  code={couponCode}
                  disabled={busy || saleNeedsRefresh || actionNeedsRefresh}
                  isArabic={isArabic}
                  memberId={memberId}
                  onAnswer={setCoupon}
                  onCode={setCouponCode}
                  planId={planId}
                  price={canDiscount && /^\d{1,10}(\.\d{1,2})?$/.test(salePrice.trim()) ? salePrice.trim() : undefined}
                />
              )}
              {offersPoints && pointsRate && memberPoints && (
                <label className="block space-y-1.5" data-testid="sale-points">
                  <span className="text-sm font-semibold">{isArabic ? 'خصم بالنقاط' : 'Points off the price'}</span>
                  <Stepper><input className="form-control" disabled={busy || saleNeedsRefresh || actionNeedsRefresh} inputMode="numeric" max={memberPoints.balance} min={0} name="pointsUsed" onChange={(event) => setPointsUsed(event.target.value)} type="number" value={pointsUsed} /></Stepper>
                  <span className="block text-xs text-slate-500">{isArabic
                    ? `الرصيد ${formatNumber(memberPoints.balance, locale)} نقطة · ${formatNumber(pointsRate.points, locale)} نقطة = ${formatCurrency(pointsRate.amount, pointsRate.currency, locale)}${pointsCount > 0 ? ` · الخصم ${formatCurrency(pointsWorth(pointsCount, pointsRate), pointsRate.currency, locale)}` : ''}`
                    : `Balance ${formatNumber(memberPoints.balance, locale)} points · ${formatNumber(pointsRate.points, locale)} points = ${formatCurrency(pointsRate.amount, pointsRate.currency, locale)}${pointsCount > 0 ? ` · discount ${formatCurrency(pointsWorth(pointsCount, pointsRate), pointsRate.currency, locale)}` : ''}`}</span>
                </label>
              )}
              {saleQuote?.returning && saleQuote.returningPrice && saleQuote.currency && (
                <p className="rounded-xl bg-emerald-50 p-2 text-xs leading-6 text-emerald-800" data-testid="sale-returning" role="status">
                  {isArabic ? 'عميل عائد' : 'Returning customer'}{saleQuote.daysSinceLastEnd !== null ? ` · ${isArabic ? `انتهى آخر اشتراك منذ ${formatNumber(saleQuote.daysSinceLastEnd, locale)} يوماً` : `last subscription ended ${formatNumber(saleQuote.daysSinceLastEnd, locale)} days ago`}` : ''} · {isArabic ? 'سعر العائد' : 'returning price'}: {formatCurrency(saleQuote.returningPrice, saleQuote.currency, locale)}
                </p>
              )}
              {saleQuote?.renewal && <p className="text-xs leading-6 text-slate-600" data-testid="sale-renewal">{isArabic ? 'سيُسجَّل هذا البيع تجديداً لأن العضو كان لديه اشتراك من نوع الباقة نفسه.' : 'This sale will be marked as a renewal because the member had a subscription of the same package type.'}</p>}
              {saleQuote?.instalments?.allowed && (
                <InstalmentSaleFields
                  currency={saleQuote.currency}
                  disabled={busy || saleNeedsRefresh || actionNeedsRefresh}
                  isArabic={isArabic}
                  key={`${planId}:${saleQuote.instalments.today}:${saleRound}`}
                  locale={locale}
                  offer={saleQuote.instalments}
                  onChange={onInstalmentsChange}
                  // The instalments add up to what is left after the coupon.
                  price={(coupon.state === 'YES' && coupon.check?.finalPrice) || (canDiscount && salePrice.trim()) || saleQuote.returningPrice || plans.find((plan) => plan.id === planId)?.priceAtBranch?.price || null}
                />
              )}
              {props.canOverrideRules && <label className="block space-y-1.5"><span className="text-sm font-semibold">{words.overrideReason}</span><input className="form-control" disabled={busy || saleNeedsRefresh || actionNeedsRefresh} maxLength={500} onChange={(event) => setOverrideReason(event.target.value)} value={overrideReason} /></label>}
              {pendingSale && (
                <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status">
                  <p>{pendingDiffers ? words.pendingChanged : words.pendingSale}</p>
                  <button className="rounded-xl border border-amber-300 bg-white px-3 py-1 text-xs font-bold" disabled={busy} onClick={discardPending} type="button">{words.discardPending}</button>
                </div>
              )}
              {saleNeedsRefresh && <button className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900" disabled={busy} onClick={() => void retryProfileRefresh()} type="button">{words.retryProfile}</button>}
              <button className="primary-button" disabled={busy || !planId || saleNeedsRefresh || actionNeedsRefresh || pendingDiffers || !instalmentsValid || couponStops(coupon)} type="submit">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{words.sellButton}</button>
            </>
          )}
        </form>
      )}

      {subscriptions.length === 0 ? (
        <p className="text-sm text-slate-500">{isArabic ? 'لا توجد اشتراكات مسجلة.' : 'No subscriptions recorded.'}</p>
      ) : (
        <div className="space-y-2">
          {subscriptions.map((subscription) => (
            <article className="rounded-2xl border border-slate-200 p-3" data-testid={`subscription-card-${subscription.id}`} key={subscription.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-sm">{subscription.planName}</strong>
                <StatusBadge status={movedOn(subscription) ? null : subscription.state} tone={movedOn(subscription) ? 'neutral' : statusTone(subscription.state)}>{subscription.transferredTo ? (isArabic ? 'محوَّل' : 'Transferred') : subscription.changedAway ? (subscription.changedAway === 'UPGRADE' ? (isArabic ? 'رُقّي' : 'Upgraded') : (isArabic ? 'خُفّض' : 'Downgraded')) : stateName(subscription.state, isArabic)}</StatusBadge>
              </div>
              {subscription.transferredTo && <p className="mt-2 text-xs text-slate-600">{isArabic ? 'حُوِّل إلى' : 'Transferred to'} <a className="font-bold underline" href={`#/members/${subscription.transferredTo.id}`}>{subscription.transferredTo.fullName} ({subscription.transferredTo.memberNo})</a></p>}
              {subscription.transferredFrom && <p className="mt-2 text-xs text-slate-600">{isArabic ? 'وصل بالتحويل من' : 'Transferred from'} <a className="font-bold underline" href={`#/members/${subscription.transferredFrom.id}`}>{subscription.transferredFrom.fullName} ({subscription.transferredFrom.memberNo})</a></p>}
              {subscription.awaitingFirstVisit && subscription.firstVisitBy && (
                <p className="mt-2 text-xs" data-testid="awaiting-first-visit">
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-800">{isArabic ? 'ينتظر أول حضور' : 'Waiting for first attendance'}</span>
                  <span className="ms-2 text-slate-600">{isArabic ? 'آخر يوم مسموح' : 'Last allowed day'} {formatDate(subscription.firstVisitBy, locale, { dateStyle: 'medium' })}</span>
                </p>
              )}
              {subscription.couponCode && (
                <p className="mt-2 text-xs text-slate-600">
                  {isArabic ? 'كوبون' : 'Coupon'} <bdi className="font-bold" dir="ltr">{subscription.couponCode}</bdi>
                </p>
              )}
              {(subscription.isRenewal || subscription.isReturning) && (
                <p className="mt-2 flex flex-wrap gap-1 text-xs">
                  {subscription.isRenewal && <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700">{isArabic ? 'تجديد' : 'Renewal'}</span>}
                  {subscription.isReturning && <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">{isArabic ? 'عميل عائد' : 'Returning customer'}</span>}
                </p>
              )}
              {subscription.changedBy && <p className="mt-2 text-xs text-slate-600">{subscription.changedBy === 'UPGRADE' ? (isArabic ? 'وصل بترقية من باقة سابقة' : 'Came from an upgrade') : (isArabic ? 'وصل بتخفيض من باقة سابقة' : 'Came from a downgrade')}{(subscription.changeCount ?? 0) > 1 ? ` · ${isArabic ? 'عدد التغييرات' : 'changes'}: ${formatNumber(subscription.changeCount ?? 0, locale)}` : ''}</p>}
              <div className="mt-2 flex items-center gap-3">
                <DaysRing isArabic={isArabic} locale={locale} subscription={subscription} />
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">{formatDate(subscription.startDate, locale)} — {formatDate(subscription.endDate, locale)}</p>
                  <p className="mt-1 text-xs text-slate-600 empty:hidden">
                    {[
                      props.canReadFinancials && subscription.price !== undefined && subscription.currency ? formatCurrency(subscription.price, subscription.currency, locale) : null,
                      subscription.remainingSessions === null ? null : `${formatNumber(subscription.remainingSessions, locale)} ${isArabic ? 'جلسة متبقية' : 'sessions left'}`,
                    ].filter(Boolean).join(' · ')}
                  </p>
                  {subscription.visitDays && <p className={`mt-1 text-xs ${subscription.visitDays.left === 0 && !subscription.visitDays.countedToday ? 'font-bold text-amber-800' : 'text-slate-600'}`}>{visitDaysUsedText(subscription.visitDays, isArabic, (day) => formatDate(day, locale, { dateStyle: 'medium' }))}</p>}
                </div>
              </div>
              {props.canReadFinancials && (subscription.instalmentCount ?? 0) > 0 && <InstalmentSchedule isArabic={isArabic} locale={locale} subscriptionId={subscription.id} />}
              <div className="mt-3 flex flex-wrap gap-2">
                {canFreeze && subscription.state === 'ACTIVE' && (
                  <button className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold" disabled={busy || actionNeedsRefresh} onClick={() => openFreeze(subscription.id)} type="button"><PauseCircle className="me-1 inline h-4 w-4" />{words.freeze}</button>
                )}
                {canFreeze && subscription.state === 'FROZEN' && (
                  <button className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold" disabled={busy || actionNeedsRefresh} onClick={() => void unfreeze(subscription.id)} type="button"><PlayCircle className="me-1 inline h-4 w-4" />{words.unfreeze}</button>
                )}
                {props.canTransfer && transferRules?.enabled && !subscription.pendingTransfer && memberStatus === 'ACTIVE' && (subscription.state === 'ACTIVE' || subscription.state === 'UPCOMING') && (
                  <TransferSubscriptionForm
                    branchId={branchId}
                    canApprove={props.canApproveTransfer ?? false}
                    canOverride={props.canOverrideTransfer ?? false}
                    currency={subscription.currency}
                    disabled={busy || actionNeedsRefresh}
                    isArabic={isArabic}
                    memberId={memberId}
                    onDone={async (message) => { setNotice(message); await onChanged(); }}
                    price={subscription.price}
                    rules={transferRules}
                    subscriptionId={subscription.id}
                  />
                )}
                {props.canChange && changeRules && (changeRules.upgradeEnabled || changeRules.downgradeEnabled) && !subscription.pendingTransfer && memberStatus === 'ACTIVE' && (subscription.state === 'ACTIVE' || subscription.state === 'UPCOMING') && (
                  <ChangePackageForm
                    branchId={branchId}
                    canDiscount={canDiscount}
                    currentPlanId={subscription.planId}
                    disabled={busy || actionNeedsRefresh}
                    isArabic={isArabic}
                    onDone={async (message) => { setNotice(message); await onChanged(); }}
                    rules={changeRules}
                    subscriptionId={subscription.id}
                  />
                )}
                {canCancel && subscription.state !== 'CANCELLED' && !subscription.pendingCancel && (
                  <button className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700" disabled={busy || actionNeedsRefresh} onClick={() => { setCancelTarget(subscription.id); setError(null); }} type="button"><XCircle className="me-1 inline h-4 w-4" />{words.cancel}</button>
                )}
              </div>
              {subscription.pendingTransfer && (
                <TransferRequestBox
                  canApproveFinal={props.canApproveTransfer ?? false}
                  canApproveFirst={props.canApproveTransferFirst ?? false}
                  currentUserId={props.currentUserId ?? null}
                  disabled={busy || actionNeedsRefresh}
                  isArabic={isArabic}
                  onDone={async (message) => { setNotice(message); await onChanged(); }}
                  request={subscription.pendingTransfer}
                />
              )}
              {subscription.pendingCancel && (
                <CancelRequestBox
                  canApproveFinal={props.canApproveCancel ?? false}
                  canApproveFirst={props.canApproveCancelFirst ?? false}
                  currentUserId={props.currentUserId ?? null}
                  disabled={busy || actionNeedsRefresh}
                  isArabic={isArabic}
                  onDone={async (message) => { setNotice(message); await onChanged(); }}
                  request={subscription.pendingCancel}
                />
              )}
              {(props.canEdit || props.canChangeSeller || props.canActivate) && (
                <div className="mt-2">
                  <SubscriptionActions
                    branchId={branchId}
                    canActivate={props.canActivate ?? false}
                    canChangeSeller={props.canChangeSeller ?? false}
                    canEdit={(props.canEdit ?? false) && !subscription.editLocked}
                    detail={{ startDate: subscription.startDate, sellerId: subscription.sellerId ?? null, trainerId: subscription.trainerId ?? null, source: subscription.source ?? null, preferredTime: subscription.preferredTime ?? null, trainerNote: subscription.trainerNote ?? null }}
                    disabled={busy || actionNeedsRefresh}
                    isArabic={isArabic}
                    onDone={async () => { setNotice(words.actionDone); await onChanged(); }}
                    state={subscription.state}
                    subscriptionId={subscription.id}
                  />
                </div>
              )}
              {freezeTarget === subscription.id && (
                <form className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3" onSubmit={(event) => { event.preventDefault(); void freeze(subscription.id); }}>
                  {(() => {
                    const reasonRequired = freezeRules?.reasonMode === 'REQUIRED' || (Boolean(freezeStart) && Boolean(freezeRules?.backdateReasonRequired));
                    const reasonShown = reasonRequired || freezeRules?.reasonMode !== 'HIDDEN';
                    const ruleLines = freezeRules ? [
                      ...(freezeRules.minDaysEnabled ? [words.ruleMin(freezeRules.minDays)] : []),
                      ...(freezeRules.maxCount > 0 ? [words.ruleCount(freezeRules.maxCount)] : []),
                      ...(freezeRules.blockLastDays > 0 ? [words.ruleLast(freezeRules.blockLastDays)] : []),
                    ] : [];
                    return (
                      <>
                        {ruleLines.length > 0 && <p className="text-xs text-slate-500">{ruleLines.join(' · ')}</p>}
                        {reasonShown && (
                          <label className="block space-y-1">
                            <span className="text-xs font-bold">{reasonRequired ? words.requiredReason : words.optionalReason}</span>
                            <input className="form-control" list={`freeze-reasons-${subscription.id}`} maxLength={500} minLength={reasonRequired ? 2 : undefined} onChange={(event) => setFreezeReason(event.target.value)} required={reasonRequired} value={freezeReason} />
                            <datalist id={`freeze-reasons-${subscription.id}`}>{(freezeRules?.reasons ?? []).map((item) => <option key={item} value={item} />)}</datalist>
                          </label>
                        )}
                      </>
                    );
                  })()}
                  {props.canBackdateFreeze && <label className="block space-y-1"><span className="text-xs font-bold">{words.freezeFrom}</span><input className="form-control" max={new Date().toISOString().slice(0, 10)} onChange={(event) => setFreezeStart(event.target.value)} type="date" value={freezeStart} /><span className="block text-xs text-slate-500">{words.freezeFromHint}</span></label>}
                  {props.canOverrideFreeze && <label className="block space-y-1"><span className="text-xs font-bold">{words.freezeOverride}</span><input className="form-control" maxLength={500} onChange={(event) => setFreezeOverride(event.target.value)} value={freezeOverride} /></label>}
                  <div className="flex gap-2"><button className="primary-button" disabled={busy || actionNeedsRefresh} type="submit">{words.confirmFreeze}</button><button className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold" onClick={() => setFreezeTarget(null)} type="button">{words.dismiss}</button></div>
                </form>
              )}
              {cancelTarget === subscription.id && (
                <CancelSubscriptionForm
                  canRefund={props.canRefund ?? false}
                  disabled={busy || actionNeedsRefresh}
                  isArabic={isArabic}
                  onCancelled={afterCancel}
                  onDismiss={() => setCancelTarget(null)}
                  subscriptionId={subscription.id}
                />
              )}
            </article>
          ))}
        </div>
      )}

      {error && <p className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}
      {notice && <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status"><RefreshCw className="mt-0.5 h-4 w-4 shrink-0" />{notice}</p>}
      {actionNeedsRefresh && <button className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900" disabled={busy} onClick={() => void retryActionProfileRefresh()} type="button">{words.retryActionRefresh}</button>}
    </section>
  );
}
