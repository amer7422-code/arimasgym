import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { LoaderCircle, Menu, Minus, Plus, X } from 'lucide-react';
import { ShoppingCart, CheckCircle2, ReceiptText, UserRound, CirclePause, Search, Trash2, Building2, Package } from '../../shared/ui/solidGlyphs';
import { PaymentMethodMark } from '../../shared/ui/Shapes';
import { ClearSearchButton } from '../../shared/ui/SearchField';
import { AppIcon } from '../../shared/ui/AppIcon';
import { ApiError } from '../../api/client';
import { formatCurrency } from '../../shared/formatters';
import { missingReferenceText, referenceLabel, usePaymentWays } from '../../shared/paymentWays';
import { useAuth } from '../../auth/AuthProvider';
import Modal from '../../shared/ui/Modal';
import { EmptyState, InlineAlert, LoadingState } from '../../shared/ui/Primitives';
import { isShown, useScreenLayout } from '../../shared/screenLayout/screenLayouts';
import { catalogApi, categoryTree, unitName, type Category, type ProductListItem } from './catalogApi';
import { SECONDARY_BUTTON } from './ProductEditor';
import { ProductImage } from './productImages';
import {
  discountCentsFor,
  formatCents,
  lineCents,
  newIdempotencyKey,
  posApi,
  type DiscountType,
  type MemberOption,
  type PaymentMethod,
  type SaleInput,
  type SaleSummary,
} from './posApi';
import { STOCK_BADGE, stockLabel } from './StockPanel';
import { trackPosSaleCompleted } from '../../shared/analytics/uiAnalytics';
import { MAX_HELD_ORDERS, newHeldOrderId, heldOrderRecoveryStorageKey, readHeldOrderRecovery, newHeldOrderClaimToken, readUnresumedClaim, saveUnresumedClaim, clearUnresumedClaim, readPendingHold, writePendingHold, clearPendingHold, sameHoldContent, type HeldOrder, type HeldOrderRecovery, type HeldOrdersRead, type HoldRequest } from './heldOrders';
import PosMenu from './PosMenu';

type Props = { isArabic: boolean; onOpenOrders?: () => void; onOpenProducts?: () => void; onOpenCash?: () => void };
type CartLine = { product: ProductListItem; quantity: string };
type PendingSale = { branchId: string; cashierId: string; fingerprint: string; key: string; body: SaleInput };

function pendingSaleStorageKey(branchId: string, cashierId: string): string {
  return `arimas.pos.pending-sale:${branchId}:${cashierId}`;
}

type PendingSaleRead = { kind: 'none' } | { kind: 'pending'; sale: PendingSale } | { kind: 'corrupt' };

// Same pattern as the server's Idempotency-Key and sale attempt key.
const ATTEMPT_KEY = /^[A-Za-z0-9_-]{8,100}$/;

// The fingerprint covers everything the record is used for: its branch, cashier, key and request. A record
// whose key changed alone no longer matches, so it can never be retried or settled under a different key.
// Records in the earlier format (fingerprint of the request only) are treated as unreadable; that format was
// never released.
function pendingSaleFingerprint(sale: { branchId: string; cashierId: string; key: string; body: SaleInput }): string {
  return JSON.stringify(['pos-pending-sale-v2', sale.branchId, sale.cashierId, sale.key, sale.body]);
}

function readPendingSale(branchId: string | null, cashierId: string | null): PendingSaleRead {
  if (!branchId || !cashierId) return { kind: 'none' };
  try {
    const raw = localStorage.getItem(pendingSaleStorageKey(branchId, cashierId));
    if (raw === null) return { kind: 'none' };
    const value = JSON.parse(raw) as Partial<PendingSale>;
    if (value.branchId !== branchId || value.cashierId !== cashierId || typeof value.key !== 'string' || !ATTEMPT_KEY.test(value.key) ||
        typeof value.fingerprint !== 'string' || !value.body || value.body.branchId !== branchId ||
        value.fingerprint !== pendingSaleFingerprint({ branchId, cashierId, key: value.key, body: value.body })) return { kind: 'corrupt' };
    return { kind: 'pending', sale: value as PendingSale };
  } catch {
    // A damaged or inaccessible recovery record must never be treated as proof that no sale is pending.
    return { kind: 'corrupt' };
  }
}

const QUANTITY = /^\d{1,10}(\.\d{1,3})?$/;
const messageOf = (error: unknown, fallback: string) => (error instanceof ApiError || error instanceof Error ? error.message : fallback);
const unresumedClaimKey = (branchId: string, cashierId: string | null, orderId: string) => `${branchId}:${cashierId ?? ''}:${orderId}`;

function addQuantity(current: string, step: number): string {
  const next = Math.round((Number(current) + step) * 1000) / 1000;
  return next <= 0 ? '0' : String(next);
}

export default function PosPage({ isArabic, onOpenOrders, onOpenProducts, onOpenCash }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const cashierId = auth.user?.id ?? null;
  const branchIdRef = useRef(branchId);
  const previousBranchIdRef = useRef(branchId);
  const previousCashierIdRef = useRef(cashierId);
  branchIdRef.current = branchId;
  const branch = auth.branches.find((item) => item.id === branchId);
  const can = {
    discount: auth.hasPermission('pos.discount'),
    members: auth.hasPermission('member.read'),
    stock: auth.hasPermission('stock.read'),
  };
  const requestVersion = useRef(0);
  const memberVersion = useRef(0);
  const [pendingSaleState, setPendingSaleState] = useState<PendingSaleRead>(() => readPendingSale(branchId, cashierId));
  const pendingSale = pendingSaleState.kind === 'pending' ? pendingSaleState.sale : null;
  const saleRecoveryBlocked = pendingSaleState.kind === 'corrupt';
  const pendingSaleRef = useRef<PendingSale | null>(pendingSale);

  const [products, setProducts] = useState<ProductListItem[]>([]);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  // id, memberNo and fullName are null for a member restored from a held order the cashier may not read;
  // the sale then asks the server to keep the held order's member (keepHeldMember).
  const [member, setMember] = useState<{ id: string | null; memberNo: number | null; fullName: string | null } | null>(null);
  // SET-LAYOUT-04: the club may hide cart buttons and the customer and discount sections. A section that already holds
  // a value (from a held order) still shows, so nothing is applied to a sale out of sight.
  const layout = useScreenLayout('pos');
  const showButton = (key: string) => isShown(layout, 'buttons', key);
  const showSection = (key: string) => isShown(layout, 'columns', key);
  const [memberQuery, setMemberQuery] = useState('');
  const [memberResults, setMemberResults] = useState<MemberOption[] | null>(null);
  const [discountType, setDiscountType] = useState<DiscountType>('AMOUNT');
  const [discountValue, setDiscountValue] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState<SaleSummary | null>(null);
  const [notSold, setNotSold] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [heldOpen, setHeldOpen] = useState(false);
  const [held, setHeld] = useState<HeldOrdersRead>({ orders: [], unreadable: false });
  const [heldLoading, setHeldLoading] = useState(false);
  const [heldNotice, setHeldNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [heldRecoveryPending, setHeldRecoveryPending] = useState(false);
  const heldRecoveryRef = useRef<HeldOrderRecovery | null>(null);
  const heldRecoveryInFlight = useRef<Set<string>>(new Set());
  // Claims this cashier still holds on held orders that could not be resumed because nothing in them
  // can be sold. The server lease lasts two minutes; keeping the token lets this cashier delete or
  // retry the order at once instead of waiting for it to expire. Not an active recovery.
  const unresumedClaims = useRef<Map<string, string>>(new Map());

  const t = {
    eyebrow: isArabic ? 'المتجر' : 'Store',
    title: isArabic ? 'نقطة البيع' : 'Point of sale',
    description: isArabic
      ? 'أضف المنتجات إلى السلة بالاسم أو الباركود، ثم اختر طريقة الدفع وأتمّ البيع. تُسجَّل الفاتورة والدفعة ويُخصم المخزون معًا.'
      : 'Add products by name or barcode, choose how the customer pays and complete the sale. The invoice, payment and stock are recorded together.',
    orders: isArabic ? 'الطلبات' : 'Orders',
    search: isArabic ? 'ابحث بالاسم أو الكود أو امسح الباركود' : 'Search by name or code, or scan a barcode',
    searchButton: isArabic ? 'بحث' : 'Search',
    allCategories: isArabic ? 'الكل' : 'All',
    categories: isArabic ? 'الفئات' : 'Categories',
    loading: isArabic ? 'جارٍ تحميل المنتجات…' : 'Loading products…',
    empty: isArabic ? 'لا توجد منتجات معروضة في نقطة البيع.' : 'No products are shown at the point of sale.',
    emptySearch: isArabic ? 'لا توجد منتجات مطابقة.' : 'No matching products.',
    noBranch: isArabic ? 'اختر فرعًا لبدء البيع.' : 'Select a branch to start selling.',
    add: (name: string) => (isArabic ? `إضافة ${name} إلى السلة` : `Add ${name} to the cart`),
    cart: isArabic ? 'السلة' : 'Cart',
    cartEmpty: isArabic ? 'السلة فارغة. اختر منتجًا لإضافته.' : 'The cart is empty. Pick a product to add it.',
    quantity: isArabic ? 'الكمية' : 'Quantity',
    more: isArabic ? 'زيادة' : 'More',
    less: isArabic ? 'إنقاص' : 'Less',
    removeLine: (name: string) => (isArabic ? `إزالة ${name}` : `Remove ${name}`),
    clear: isArabic ? 'تفريغ السلة' : 'Clear cart',
    customer: isArabic ? 'العميل' : 'Customer',
    walkIn: isArabic ? 'زبون عابر' : 'Walk-in customer',
    findMember: isArabic ? 'ابحث عن عضو بالاسم أو الرقم أو الهاتف' : 'Find a member by name, number or phone',
    noMembers: isArabic ? 'لا يوجد عضو مطابق.' : 'No matching member.',
    removeMember: isArabic ? 'بيع لزبون عابر' : 'Sell to a walk-in customer',
    discount: isArabic ? 'خصم على الفاتورة' : 'Sale discount',
    amount: isArabic ? 'مبلغ' : 'Amount',
    percent: isArabic ? 'نسبة %' : 'Percent %',
    payment: isArabic ? 'طريقة الدفع' : 'Payment method',
    subtotal: isArabic ? 'المجموع' : 'Subtotal',
    discountLine: isArabic ? 'الخصم' : 'Discount',
    total: isArabic ? 'الإجمالي' : 'Total',
    badDiscount: isArabic ? 'قيمة الخصم غير صالحة، ولا يمكن أن تغطي الفاتورة كلها.' : 'The discount is not valid and cannot cover the whole sale.',
    badQuantity: isArabic ? 'تحقق من الكميات.' : 'Check the quantities.',
    complete: isArabic ? 'إتمام البيع' : 'Complete sale',
    cashNote: isArabic ? 'الدفع النقدي يحتاج جلسة صندوق مفتوحة في الفرع.' : 'Cash needs an open cash session at the branch.',
    done: isArabic ? 'تم البيع' : 'Sale completed',
    invoice: isArabic ? 'رقم الفاتورة' : 'Invoice',
    receipt: isArabic ? 'رقم الإيصال' : 'Receipt',
    newSale: isArabic ? 'بيع جديد' : 'New sale',
    failed: isArabic ? 'تعذر إتمام البيع.' : 'The sale could not be completed.',
    pendingSale: isArabic ? 'هناك محاولة بيع سابقة لم تُحسم نتيجتها.' : 'A previous sale attempt has an unresolved result.',
    pendingSaleHelp: isArabic
      ? 'لن نغيّر محتوى الطلب أو مفتاحه. أعد المحاولة، أو اطلب من الخادم حسم نتيجتها قبل بدء بيع آخر.'
      : 'The original sale details and key are preserved. Retry it, or ask the server to settle its result before starting another sale.',
    attemptKey: isArabic ? 'رقم المحاولة' : 'Attempt',
    menu: isArabic ? 'قائمة نقطة البيع' : 'Point-of-sale menu',
    hold: isArabic ? 'تعليق الطلب' : 'Hold order',
    held: isArabic ? 'الطلبات المعلقة' : 'Held orders',
    heldHelp: isArabic
      ? 'تظهر لموظفي نقطة البيع المصرّح لهم في هذا الفرع على أجهزتهم. الطلب المعلّق ليس بيعًا: لا فاتورة ولا دفع ولا حجز مخزون، والسعر يُحسب عند إتمام البيع.'
      : 'Shared with authorized point-of-sale staff across this branch’s devices. A held order is not a sale: no invoice, payment or stock reservation; prices are set when it is sold.',
    heldEmpty: isArabic ? 'لا توجد طلبات معلقة.' : 'No held orders.',
    heldSaved: isArabic ? 'عُلّق الطلب. تجده في «الطلبات المعلقة».' : 'Order held. Find it under Held orders.',
    heldResumed: isArabic ? 'استُؤنف الطلب المعلّق بالأسعار الحالية.' : 'Held order resumed at current prices.',
    heldResumeFailed: isArabic ? 'تعذّر التحقق من المنتجات الآن. بقي الطلب المعلق محفوظًا؛ حاول مرة أخرى.' : 'Could not verify products right now. The held order is still saved; please try again.',
    heldDropped: (names: string) => (isArabic ? `استُؤنف الطلب. لم يعد متاحًا للبيع: ${names}` : `Order resumed. No longer for sale: ${names}`),
    heldAllUnavailable: (names: string) => (isArabic
      ? `لم يُستأنف الطلب لأن كل منتجاته غير متاحة للبيع الآن: ${names}. بقي الطلب في القائمة، ويمكن حذفه يدويًا.`
      : `The order was not resumed because none of its products can be sold now: ${names}. It stays on the list and can be deleted by hand.`),
    heldFull: isArabic ? `وصل الفرع إلى الحد الأقصى وهو ${MAX_HELD_ORDERS} طلبًا معلقًا.` : `This branch has reached its limit of ${MAX_HELD_ORDERS} held orders.`,
    heldStorageFailed: isArabic ? 'تعذّر الاتصال بالخادم لحفظ أو تحديث الطلبات المعلقة.' : 'Could not reach the server to save or update held orders.',
    heldRetry: isArabic
      ? 'لم يصل رد الخادم، وربما حُفظ الطلب. اضغط «تعليق الطلب» مرة أخرى؛ ستُرسل العملية نفسها ولن يتكرر الطلب.'
      : 'No answer from the server; the order may have been saved. Press Hold again: the same request is resent and the order is not duplicated.',
    heldPendingUnresolved: isArabic
      ? 'طلب معلّق سابق لم يصل رده بعد. أعد المحاولة عند عودة الاتصال قبل تعليق سلة أخرى.'
      : 'An earlier hold has not been answered yet. Try again when the connection is back before holding another cart.',
    memberHidden: isArabic ? 'عضو مرتبط (البيانات مخفية لعدم وجود صلاحية عرض الأعضاء)' : 'Linked member (details hidden: no member.read permission)',
    heldConflict: isArabic ? 'تم استئناف الطلب أو حذفه من جهاز آخر. حدّث القائمة.' : 'This order was already resumed or deleted on another device. Refresh the list.',
    heldConfirmPending: isArabic ? 'هناك عملية استعادة طلب معلّق لم تُحسم بعد. لا تُتم البيع الآن؛ أعد المحاولة.' : 'There is an unresolved held-order recovery. Do not complete a sale yet; retry the recovery.',
    heldRecoveryRetry: isArabic ? 'إعادة تأكيد الاستئناف' : 'Retry resume confirmation',
    heldRecoveryActive: isArabic ? 'أكمل البيع أو أفرغ السلة قبل تعليق هذا الطلب مرة أخرى.' : 'Complete the sale or clear the cart before holding this restored order again.',
    heldClaimed: isArabic ? 'هذا الطلب قيد الاستئناف على جهاز آخر. حاول بعد قليل.' : 'This order is being resumed on another device. Try again shortly.',
    heldDiscountPermission: isArabic ? 'هذا الطلب يحتوي على خصم. يجب أن يستأنفه موظف لديه صلاحية الخصم.' : 'This order includes a discount. A staff member with discount permission must resume it.',
    heldUnreadable: isArabic
      ? 'تعذّر تحميل الطلبات المعلقة من الخادم. لم نعرض قائمة فارغة حتى لا تختفي الطلبات بسبب انقطاع الاتصال.'
      : 'Held orders could not be loaded from the server. The list is not shown as empty because the connection may be unavailable.',
    resume: isArabic ? 'استئناف' : 'Resume',
    resumeNeedsEmptyCart: isArabic ? 'أفرغ السلة أو علّقها قبل الاستئناف.' : 'Empty or hold the cart before resuming.',
    remove: isArabic ? 'حذف' : 'Delete',
    confirmRemove: isArabic ? 'تأكيد الحذف' : 'Confirm delete',
    recoveryAvailable: isArabic ? 'قابل للاسترداد من جهاز آخر' : 'Recoverable from another device',
    closeHeld: isArabic ? 'إغلاق' : 'Close',
    lines: (n: number) => (isArabic ? `${n} صنف` : `${n} items`),
    heldByLabel: isArabic ? 'بواسطة' : 'by',
    soldThenCancelled: isArabic
      ? 'نُفّذت هذه المحاولة كبيع، لكنه أُلغي لاحقًا من الطلبات.'
      : 'This attempt made a sale, which was later cancelled from Orders.',
    settleSale: isArabic ? 'التحقق من نتيجة البيع' : 'Check the sale result',
    notSold: isArabic
      ? 'تأكد الخادم أن المحاولة السابقة لم تُنفَّذ، ولن تُنفَّذ لاحقًا. يمكنك البيع من جديد.'
      : 'The server confirmed the previous attempt did not sell, and it never will. You can sell again.',
    retrySale: isArabic ? 'إعادة محاولة البيع السابق' : 'Retry previous sale',
    corruptPendingSale: isArabic
      ? 'تعذّرت قراءة سجل محاولة بيع سابقة: إما أن السجل تالف، أو أن المتصفح يمنع الوصول إلى التخزين المحلي. أوقفنا البيع لحماية السجلات المالية؛ لا تبدأ بيعًا جديدًا، واطلب من المالك أو الدعم فحص الأمر.'
      : 'A previous sale attempt could not be read: the record is damaged, or this browser blocks local storage. Sales are blocked to protect financial records. Do not start another sale; ask the owner or support to check.',
    storageFailed: isArabic ? 'تعذر حفظ محاولة البيع بأمان في هذا المتصفح؛ لم يُرسل الطلب.' : 'The pending sale could not be saved safely in this browser; the request was not sent.',
    out: isArabic ? 'نفذت الكمية' : 'Out of stock',
    moreProducts: isArabic ? 'عرض المزيد من المنتجات' : 'Show more products',
  };

  useEffect(() => {
    if (previousBranchIdRef.current === branchId) return;
    previousBranchIdRef.current = branchId;
    // A cart restored in one branch must never remain sellable after switching to another.
    setCart([]);
    setMember(null);
    setMemberResults(null);
    setDiscountValue('');
    setReference('');
    setHeldRecoveryPending(false);
  }, [branchId]);

  useEffect(() => {
    if (previousCashierIdRef.current === cashierId) return;
    previousCashierIdRef.current = cashierId;
    // A cart restored by a different cashier must not remain active in this cashier's workspace.
    setCart([]);
    setMember(null);
    setMemberResults(null);
    setDiscountValue('');
    setReference('');
    setHeldRecoveryPending(false);
  }, [cashierId]);

  useEffect(() => {
    const recovery = heldRecoveryRef.current;
    if (!recovery || recovery.branchId !== branchId || recovery.cashierId !== cashierId ||
        heldRecoveryPending || pendingSaleRef.current || cart.length > 0) return;
    // An intentionally emptied restored cart is finalized centrally, not just forgotten by this browser.
    void posApi.deleteHeldOrder(recovery.orderId, recovery.branchId, recovery.claimToken).then(() => {
      clearHeldRecovery(recovery);
    }).catch((cause) => {
      setHeldRecoveryPending(true);
      setError(messageOf(cause, t.heldStorageFailed));
    });
  }, [branchId, cashierId, cart.length, heldRecoveryPending]);

  useEffect(() => {
    const recovery = readHeldOrderRecovery(branchId, cashierId);
    if (!recovery) {
      heldRecoveryRef.current = null;
      setHeldRecoveryPending(false);
      return;
    }
    heldRecoveryRef.current = recovery;
    setHeldRecoveryPending(true);
    const saleRecovery = readPendingSale(branchId, cashierId);
    if (saleRecovery.kind !== 'none') {
      // The durable sale attempt is authoritative; do not restore a cart while its outcome is unresolved.
      setHeldRecoveryPending(false);
      return;
    }
    void restoreHeldClaim(recovery);
  }, [branchId, cashierId]);
  useEffect(() => {
    let live = true;
    // Never keep the previous branch's held orders visible while the new branch list loads.
    setHeld({ orders: [], unreadable: false });
    if (!branchId) {
      setHeldLoading(false);
      return () => { live = false; };
    }
    setHeldLoading(true);
    posApi.heldOrders(branchId).then((result) => {
      if (live) setHeld({ orders: result.orders, unreadable: false });
    }).catch(() => {
      if (live) setHeld({ orders: [], unreadable: true });
    }).finally(() => { if (live) setHeldLoading(false); });
    return () => { live = false; };
  }, [branchId]);
  const load = useCallback(async () => {
    if (!branchId) {
      setLoading(false);
      return;
    }
    const version = ++requestVersion.current;
    setLoading(true);
    setError(null);
    try {
      const [page, categoryList] = await Promise.all([
        catalogApi.products(branchId, { search: appliedSearch, categoryId: categoryId || undefined, status: 'ACTIVE' }),
        catalogApi.categories(branchId),
      ]);
      if (version !== requestVersion.current) return;
      setProducts(page.items.filter((item) => item.showInPos));
      setNextPage(page.page * page.pageSize < page.total ? page.page + 1 : null);
      setCategories(categoryList);
    } catch (cause) {
      if (version === requestVersion.current) setError(messageOf(cause, isArabic ? 'تعذر تحميل المنتجات.' : 'Could not load products.'));
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [appliedSearch, branchId, categoryId, isArabic]);

  useEffect(() => {
    const stored = readPendingSale(branchId, cashierId);
    pendingSaleRef.current = stored.kind === 'pending' ? stored.sale : null;
    setPendingSaleState(stored);
  }, [branchId, cashierId]);

  useEffect(() => {
    void load();
    return () => { requestVersion.current += 1; };
  }, [load]);

  function addToCart(product: ProductListItem) {
    if (pendingSaleRef.current || saleRecoveryBlocked) return;
    setCompleted(null);
    setNotSold(false);
    setCart((lines) => {
      const existing = lines.find((line) => line.product.id === product.id);
      if (existing) return lines.map((line) => (line === existing ? { ...line, quantity: addQuantity(line.quantity, 1) } : line));
      return [...lines, { product, quantity: '1' }];
    });
  }

  function setLineQuantity(productId: string, quantity: string) {
    if (pendingSaleRef.current) return;
    setCart((lines) => lines.map((line) => (line.product.id === productId ? { ...line, quantity } : line)));
  }

  // The catalog is paged (50 a page); more pages are appended on demand.
  async function loadMore() {
    if (!branchId || nextPage === null) return;
    const version = requestVersion.current;
    setLoadingMore(true);
    try {
      const page = await catalogApi.products(branchId, { search: appliedSearch, categoryId: categoryId || undefined, status: 'ACTIVE', page: nextPage });
      if (version !== requestVersion.current) return;
      setProducts((current) => [...current, ...page.items.filter((item) => item.showInPos && !current.some((known) => known.id === item.id))]);
      setNextPage(page.page * page.pageSize < page.total ? page.page + 1 : null);
    } catch (cause) {
      if (version === requestVersion.current) setError(messageOf(cause, isArabic ? 'تعذر تحميل المنتجات.' : 'Could not load products.'));
    } finally {
      setLoadingMore(false);
    }
  }

  // A scanned barcode that matches exactly one sellable product goes straight into the cart, whether or not
  // that product is on screen; anything else becomes an ordinary search.
  async function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = search.trim();
    const byBarcode = (items: ProductListItem[]) =>
      items.filter((product) => product.showInPos && product.stock?.status !== 'OUT' && product.barcodes.some((barcode) => barcode.value === value));
    let scanned = value ? byBarcode(products) : [];
    if (value && scanned.length === 0 && branchId) {
      try {
        scanned = byBarcode((await catalogApi.products(branchId, { search: value, status: 'ACTIVE' })).items);
      } catch {
        scanned = [];
      }
    }
    if (scanned.length === 1 && scanned[0]) {
      addToCart(scanned[0]);
      setSearch('');
      return;
    }
    setAppliedSearch(value);
  }

  async function findMembers(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!branchId || !memberQuery.trim()) return;
    const version = ++memberVersion.current;
    try {
      const result = await posApi.members(branchId, memberQuery.trim());
      if (version === memberVersion.current) setMemberResults(result.items);
    } catch (cause) {
      if (version === memberVersion.current) setError(messageOf(cause, t.failed));
    }
  }

  const totals = useMemo(() => {
    const lines = cart.map((line) => ({ ...line, cents: lineCents(line.quantity, line.product.price) }));
    const valid = lines.every((line) => line.cents !== null && line.cents > 0n);
    const subtotal = lines.reduce((sum, line) => sum + (line.cents ?? 0n), 0n);
    const discount = can.discount && discountValue.trim() ? discountCentsFor(subtotal, { type: discountType, value: discountValue.trim() }) : 0n;
    return { lines, valid, subtotal, discount, total: subtotal - (discount ?? 0n) };
  }, [can.discount, cart, discountType, discountValue]);

  const currency = branch?.currency ?? cart[0]?.product.currency ?? '';
  // SMALL-01: only the ways this branch takes, and its reference number where it asks for one. A sale that waits to be
  // sent again keeps what it was.
  const ways = usePaymentWays(branchId);
  const paymentLocked = Boolean(pendingSale) || heldRecoveryPending;
  useEffect(() => { if (!paymentLocked && !ways.isOn(method)) setMethod(ways.first); }, [ways, method, paymentLocked]);
  const referenceMissing = ways.missesReference([{ method, reference }]);
  const ready = Boolean(branchId) && cart.length > 0 && totals.valid && totals.discount !== null && totals.total > 0n &&
    !busy && !pendingSale && !saleRecoveryBlocked && !heldRecoveryPending;

  function clearPendingSale(owner: { branchId: string; cashierId: string }) {
    try { localStorage.removeItem(pendingSaleStorageKey(owner.branchId, owner.cashierId)); } catch { /* Replaying or re-settling this key remains safe. */ }
    pendingSaleRef.current = null;
    setPendingSaleState({ kind: 'none' });
  }

  async function refreshHeldOrders() {
    const requestedBranchId = branchId;
    if (!requestedBranchId) return;
    setHeldLoading(true);
    try {
      const result = await posApi.heldOrders(requestedBranchId);
      if (branchIdRef.current === requestedBranchId) setHeld({ orders: result.orders, unreadable: false });
    } catch {
      if (branchIdRef.current === requestedBranchId) {
        setHeld({ orders: [], unreadable: true });
        setError(t.heldStorageFailed);
      }
    } finally {
      if (branchIdRef.current === requestedBranchId) setHeldLoading(false);
    }
  }

  // Sets the current cart aside on the server for this branch. Nothing is sold, charged or reserved.
  async function holdCart() {
    if (!branchId || cart.length === 0 || pendingSaleRef.current || saleRecoveryBlocked || busy) return;
    if (heldRecoveryRef.current) { setError(t.heldRecoveryActive); return; }
    if (!totals.valid || totals.discount === null || totals.total <= 0n) {
      setError(totals.discount === null ? t.badDiscount : t.badQuantity);
      return;
    }
    if (held.orders.length >= MAX_HELD_ORDERS) {
      setError(t.heldFull);
      return;
    }
    if (!cashierId) return;
    const requestedBranchId = branchId;
    const content: Omit<HoldRequest, 'id'> = {
      branchId: requestedBranchId,
      lines: cart.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
      // A restored cart cannot be held again (see heldRecoveryActive), so a hidden member never reaches here.
      ...(member?.id ? { memberId: member.id } : {}),
      ...(can.discount && discountValue.trim() ? { discount: { type: discountType, value: discountValue.trim() } } : {}),
      method,
      reference: method !== 'CASH' ? reference.trim() : '',
    };
    setBusy(true);
    try {
      // An earlier hold whose answer never arrived is settled first, with its own id and content: the
      // server either returns the order it already saved or saves it now, never a second copy.
      const earlier = readPendingHold(requestedBranchId, cashierId);
      if (earlier && !sameHoldContent(earlier.request, content)) {
        const settled = await sendHold(earlier.request, requestedBranchId, cashierId);
        if (branchIdRef.current !== requestedBranchId) return;
        if (settled === 'lost') { setError(t.heldPendingUnresolved); return; }
        if (settled !== 'rejected') setHeld((current) => ({ orders: [settled, ...current.orders.filter((item) => item.id !== settled.id)], unreadable: false }));
      }
      // This cart: reuse the pending id when it is a retry of the same cart, otherwise a new id.
      const request: HoldRequest = earlier && sameHoldContent(earlier.request, content) ? earlier.request : { id: newHeldOrderId(), ...content };
      if (!writePendingHold({ branchId: requestedBranchId, cashierId, request })) {
        setError(t.heldStorageFailed);
        return;
      }
      const order = await sendHold(request, requestedBranchId, cashierId, true);
      if (branchIdRef.current !== requestedBranchId) return;
      if (order === 'lost' || order === 'rejected') return;
      setHeld((current) => ({ orders: [order, ...current.orders.filter((item) => item.id !== order.id)], unreadable: false }));
      setHeldNotice(t.heldSaved);
      setError(null);
      setCompleted(null);
      await resetCart();
    } finally {
      setBusy(false);
    }
  }

  // Sends one hold request. The pending copy is cleared only when the server has answered:
  // with the saved order, or with a 4xx refusal (nothing was saved). A network failure or a 5xx keeps
  // it, so the next attempt resends the same id and content.
  async function sendHold(request: HoldRequest, requestedBranchId: string, requestedCashierId: string, report = false): Promise<HeldOrder | 'lost' | 'rejected'> {
    try {
      const order = await posApi.holdOrder(request);
      clearPendingHold(requestedBranchId, requestedCashierId);
      return order;
    } catch (cause) {
      const status = cause instanceof ApiError ? cause.status : 0;
      const refused = status >= 400 && status < 500;
      if (refused) clearPendingHold(requestedBranchId, requestedCashierId);
      if (report && branchIdRef.current === requestedBranchId) {
        const limit = status === 409 && cause instanceof Error && cause.message.includes('held-order limit');
        setError(refused ? (limit ? t.heldFull : messageOf(cause, t.heldStorageFailed)) : t.heldRetry);
      }
      return refused ? 'rejected' : 'lost';
    }
  }

  async function removeHeld(id: string, requestedBranchId = branchId) {
    if (!requestedBranchId) return false;
    const claimKey = unresumedClaimKey(requestedBranchId, cashierId, id);
    try {
      // A recovery record for this order is left only when storage refused its unresumed claim token.
      const leftover = readHeldOrderRecovery(requestedBranchId, cashierId);
      const leftoverToken = leftover?.orderId === id && heldRecoveryRef.current?.orderId !== id ? leftover.claimToken : undefined;
      const claimToken = unresumedClaims.current.get(claimKey) ?? readUnresumedClaim(requestedBranchId, cashierId, id) ?? leftoverToken;
      await posApi.deleteHeldOrder(id, requestedBranchId, claimToken);
      unresumedClaims.current.delete(claimKey);
      clearUnresumedClaim(requestedBranchId, cashierId, id);
      if (leftover && leftoverToken) clearHeldRecovery(leftover);
      if (branchIdRef.current === requestedBranchId) setHeld((current) => ({ orders: current.orders.filter((order) => order.id !== id), unreadable: false }));
      return true;
    } catch (cause) {
      if (branchIdRef.current === requestedBranchId) {
        setError(cause instanceof ApiError && cause.status === 404 ? t.heldConflict : messageOf(cause, t.heldStorageFailed));
        await refreshHeldOrders();
      }
      return false;
    }
  }
  // Brings a held cart back with today's product data: the price shown and charged is the current one,
  // and products that can no longer be sold here are left out and named.
  function saveHeldRecovery(recovery: HeldOrderRecovery): boolean {
    try {
      localStorage.setItem(heldOrderRecoveryStorageKey(recovery.branchId, recovery.cashierId), JSON.stringify(recovery));
      heldRecoveryRef.current = recovery;
      return true;
    } catch {
      setError(t.heldStorageFailed);
      return false;
    }
  }

  function clearHeldRecovery(recovery: HeldOrderRecovery): boolean {
    try {
      localStorage.removeItem(heldOrderRecoveryStorageKey(recovery.branchId, recovery.cashierId));
    } catch {
      setHeldRecoveryPending(true);
      setError(t.heldStorageFailed);
      return false;
    }
    if (heldRecoveryRef.current?.claimToken === recovery.claimToken) heldRecoveryRef.current = null;
    setHeldRecoveryPending(false);
    return true;
  }

  async function restoreHeldClaim(recovery: HeldOrderRecovery) {
    const recoveryKey = recovery.branchId + ':' + recovery.orderId + ':' + recovery.claimToken;
    if (heldRecoveryInFlight.current.has(recoveryKey)) return;
    if (!cashierId || recovery.cashierId !== cashierId || recovery.branchId !== branchIdRef.current) return;
    heldRecoveryInFlight.current.add(recoveryKey);
    let cartRestored = false;
    setBusy(true);
    setHeldRecoveryPending(true);
    setError(null);
    try {
      const order = await posApi.claimHeldOrder(recovery.orderId, recovery.branchId, recovery.claimToken);
      if (branchIdRef.current !== recovery.branchId) return;
      if (order.discount && !can.discount) {
        if (!clearHeldRecovery(recovery)) return;
        setError(t.heldDiscountPermission);
        return;
      }
      const results = await Promise.allSettled(order.lines.map((line) => catalogApi.product(line.productId)));
      const lines: CartLine[] = [];
      const dropped: string[] = [];
      results.forEach((result, index) => {
        const line = order.lines[index];
        if (!line) return;
        if (result.status === 'rejected') {
          if (result.reason instanceof ApiError && result.reason.status === 404) { dropped.push(line.name); return; }
          throw result.reason;
        }
        const product = result.value;
        if (product && product.branchId === recovery.branchId && product.currency === branch?.currency && product.status === 'ACTIVE' && product.showInPos && product.stock?.status !== 'OUT') {
          lines.push({ product, quantity: line.quantity });
        } else dropped.push(line.name);
      });
      if (branchIdRef.current !== recovery.branchId) return;
      if (lines.length === 0) {
        // Nothing in it can be sold now. Do not restore or confirm it: an empty restored cart would read
        // as one the cashier cleared and be discarded. The held order stays on the list until a cashier
        // deletes it on purpose. This cashier keeps the claim token, so «حذف» or «استئناف» works at once
        // rather than after the two-minute server lease expires. The token is stored too, so a reload keeps it.
        unresumedClaims.current.set(unresumedClaimKey(recovery.branchId, recovery.cashierId, recovery.orderId), recovery.claimToken);
        if (saveUnresumedClaim(recovery.branchId, recovery.cashierId, recovery.orderId, recovery.claimToken)) {
          if (!clearHeldRecovery(recovery)) return;
        } else if (heldRecoveryRef.current?.claimToken === recovery.claimToken) {
          // Storage refused the token, so the recovery record stays as its only durable copy: a reload
          // reclaims this order with the same token. Only this tab lets go of the active recovery, so the
          // empty cart is not taken for one the cashier cleared.
          heldRecoveryRef.current = null;
        }
        setHeldRecoveryPending(false);
        setError(t.heldAllUnavailable(dropped.join('، ')));
        void refreshHeldOrders();
        return;
      }
      setCart(lines);
      setMember(order.member ? { id: order.member.id, memberNo: order.member.memberNo, fullName: order.member.fullName } : null);
      if (order.discount && can.discount) { setDiscountType(order.discount.type); setDiscountValue(order.discount.value); }
      else setDiscountValue('');
      setMethod(order.method);
      setReference(order.reference);
      setCompleted(null);
      setNotSold(false);
      cartRestored = true;
      setHeldOpen(false);
      setConfirmDelete(null);
      await posApi.confirmHeldOrder(recovery.orderId, recovery.branchId, recovery.claimToken);
      if (branchIdRef.current !== recovery.branchId) return;
      // Keep the same token locally until the cashier completes the sale or explicitly clears the cart.
      // If the tab closes after confirmation, the server's retained tombstone can restore the cart again.
      setHeldRecoveryPending(false);
      setHeld((current) => ({ orders: current.orders.filter((item) => item.id !== recovery.orderId), unreadable: false }));
      setHeldNotice(dropped.length > 0 ? t.heldDropped(dropped.join('، ')) : t.heldResumed);
      setError(null);
      void refreshHeldOrders();
    } catch (cause) {
      if (branchIdRef.current === recovery.branchId) {
        if (cause instanceof ApiError && (cause.status === 404 || cause.status === 409)) {
          if (cartRestored) {
            setHeldRecoveryPending(true);
            setError(t.heldConfirmPending);
          } else {
            if (!clearHeldRecovery(recovery)) return;
            setError(cause.status === 409 ? t.heldClaimed : t.heldConflict);
          }
          void refreshHeldOrders();
        } else if (cartRestored) {
          setHeldRecoveryPending(true);
          setError(t.heldConfirmPending);
        } else {
          setHeldRecoveryPending(true);
          setError(t.heldResumeFailed);
        }
      }
    } finally {
      heldRecoveryInFlight.current.delete(recoveryKey);
      setBusy(false);
    }
  }

  async function resumeHeld(order: HeldOrder) {
    if (!branchId || cart.length > 0 || pendingSaleRef.current || saleRecoveryBlocked || busy || heldRecoveryPending) return;
    if (order.discount && !can.discount) { setError(t.heldDiscountPermission); return; }
    const existing = readHeldOrderRecovery(branchId, cashierId);
    if (!cashierId) return;
    // Retrying an order this cashier could not resume reuses its claim, which the server accepts at once.
    const keptKey = unresumedClaimKey(branchId, cashierId, order.id);
    const kept = unresumedClaims.current.get(keptKey) ?? readUnresumedClaim(branchId, cashierId, order.id);
    const token = existing?.orderId === order.id ? existing.claimToken : kept ?? newHeldOrderClaimToken();
    if (!token) { setError(t.heldStorageFailed); return; }
    const recovery = existing?.orderId === order.id ? existing : { orderId: order.id, branchId, cashierId, claimToken: token };
    if (existing && existing.orderId !== order.id) { setError(t.heldConfirmPending); return; }
    if (!existing && !saveHeldRecovery(recovery)) return;
    if (existing) heldRecoveryRef.current = existing;
    // The kept claim now lives in the recovery record, which the resume path keeps or clears.
    unresumedClaims.current.delete(keptKey);
    clearUnresumedClaim(branchId, cashierId, order.id);
    await restoreHeldClaim(recovery);
  }

  async function retryHeldRecovery() {
    const recovery = heldRecoveryRef.current ?? readHeldOrderRecovery(branchId, cashierId);
    if (!recovery || busy) return;
    heldRecoveryRef.current = recovery;
    await restoreHeldClaim(recovery);
  }
  async function resetCart(finalizedBySale = false): Promise<boolean> {
    const recovery = heldRecoveryRef.current ?? readHeldOrderRecovery(branchId, cashierId);
    // Discard is a server-side terminal state. Never clear the only recovery token if the server did not confirm it.
    if (recovery && !finalizedBySale) {
      try {
        await posApi.deleteHeldOrder(recovery.orderId, recovery.branchId, recovery.claimToken);
      } catch (cause) {
        setError(messageOf(cause, t.heldStorageFailed));
        return false;
      }
    }
    const recoveryCleared = !recovery || clearHeldRecovery(recovery);
    if (!recoveryCleared) return false;
    setCart([]);
    setMember(null);
    setMemberResults(null);
    setMemberQuery('');
    setDiscountValue('');
    setReference('');
    return true;
  }

  // Only the server decides an attempt's fate: it waits for any request of the attempt still running, then
  // returns the sale it made, or records it as never sold. The screen clears the attempt only on that answer.
  async function settleSale() {
    const pending = pendingSaleRef.current;
    if (!pending || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await posApi.resolveAttempt(pending.key, pending.branchId);
      if (result.outcome === 'SOLD') {
        trackPosSaleCompleted(result.sale.id);
        setCompleted(result.sale);
        if (await resetCart(true)) clearPendingSale(pending);
        else setError(t.heldStorageFailed);
        void load();
      } else {
        clearPendingSale(pending);
        setNotSold(true);
        const recovery = heldRecoveryRef.current ?? readHeldOrderRecovery(branchId, cashierId);
        if (recovery) {
          setHeldRecoveryPending(true);
          void restoreHeldClaim(recovery);
        }
      }
    } catch (cause) {
      setError(messageOf(cause, t.failed));
    } finally {
      setBusy(false);
    }
  }

  async function completeSale() {
    if (!branchId || !cashierId || saleRecoveryBlocked || heldRecoveryPending || (!ready && !pendingSaleRef.current)) return;
    let pending = pendingSaleRef.current;
    if (!pending) {
      const recovery = heldRecoveryRef.current ?? readHeldOrderRecovery(branchId, cashierId);
      const body: SaleInput = {
        branchId,
        ...(recovery ? { heldOrderId: recovery.orderId, heldOrderClaimToken: recovery.claimToken } : {}),
        // A member whose id the server hid stays on the sale through the held order it came from.
        ...(member?.id ? { memberId: member.id } : member && recovery ? { keepHeldMember: true } : {}),
        items: cart.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
        ...(can.discount && discountValue.trim() ? { discount: { type: discountType, value: discountValue.trim() } } : {}),
        method,
        ...(method !== 'CASH' && reference.trim() ? { reference: reference.trim() } : {}),
      };
      const key = newIdempotencyKey();
      pending = { branchId, cashierId, body, key, fingerprint: pendingSaleFingerprint({ branchId, cashierId, key, body }) };
      // Persist the exact payload and key before sending: a reload or lost response must retry the same intent.
      try {
        localStorage.setItem(pendingSaleStorageKey(branchId, cashierId), JSON.stringify(pending));
      } catch {
        setError(t.storageFailed);
        return;
      }
      pendingSaleRef.current = pending;
      setPendingSaleState({ kind: 'pending', sale: pending });
    }
    setBusy(true);
    setError(null);
    setNotSold(false);
    try {
      const sale = await posApi.sell(pending.body, pending.key);
      trackPosSaleCompleted(sale.id);
      setCompleted(sale);
      if (await resetCart(true)) clearPendingSale(pending);
      else setError(t.heldStorageFailed);
      void load();
    } catch (cause) {
      // Keep the original body and key. Do not let an edited cart become a second sale.
      setError(messageOf(cause, t.failed));
    } finally {
      setBusy(false);
    }
  }

  const money = (cents: bigint) => formatCurrency(formatCents(cents), currency);

  return (
    <div className="flex flex-col gap-6">
      <section aria-label={t.title} className="relative overflow-hidden rounded-3xl border border-slate-800 bg-linear-to-br from-slate-950 via-slate-900 to-slate-800 px-5 py-6 text-white sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="flex min-w-0 flex-[1_1_320px] items-start gap-4">
            <AppIcon className="grid size-14 shrink-0 place-items-center rounded-2xl border border-slate-700 bg-slate-900" iconClassName="h-7 w-7" name="pos" variant="badge" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-400">{t.eyebrow}{branch ? ` · ${branch.name}` : ''}</p>
              <h1 className="mt-1 text-2xl font-black sm:text-3xl">{t.title}</h1>
              <p className="mt-2 max-w-[60ch] text-sm leading-7 text-slate-400">{t.description}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {branchId && (
              <button aria-label={t.menu} className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border border-slate-600 px-4 text-sm font-extrabold text-white hover:bg-slate-800" onClick={() => setMenuOpen(true)} type="button">
                <Menu aria-hidden="true" className="h-[18px] w-[18px]" />{t.menu}
                {held.orders.length > 0 && <span aria-hidden="true" className="rounded-full bg-amber-200 px-2 text-xs font-black text-amber-950" dir="ltr">{held.orders.length}</span>}
              </button>
            )}
            {onOpenOrders && showButton('orders') && (
              <button className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border border-slate-600 px-4 text-sm font-extrabold text-white hover:bg-slate-800" onClick={onOpenOrders} type="button">
                <ReceiptText aria-hidden="true" className="h-[18px] w-[18px]" />{t.orders}
              </button>
            )}
          </div>
        </div>
      </section>

      {!branchId ? <EmptyState icon={<Building2 className="h-6 w-6" />}>{t.noBranch}</EmptyState> : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
          <div className="flex min-w-0 flex-col gap-4">
            <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4">
              <form className="grid gap-3 md:grid-cols-[1fr_auto]" onSubmit={(event) => void submitSearch(event)} role="search">
                <div className="relative"><label>
                  <span className="sr-only">{t.search}</span>
                  <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                  <input autoFocus autoComplete="off" className="kit-search form-control ps-11! pe-10!" enterKeyHint="search" onChange={(event) => setSearch(event.target.value)} placeholder={t.search} type="search" value={search} />
                </label><ClearSearchButton label={isArabic ? 'مسح النص' : 'Clear text'} onClear={() => setSearch('')} shown={search !== ''} /></div>
                <button className="primary-button" type="submit">{t.searchButton}</button>
              </form>
              {/* Owner-approved POS direction (APP-007 decision 22): categories as horizontal buttons; choosing one shows its products at once. */}
              {categories.length > 0 && (
                <div aria-label={t.categories} className="flex gap-2 overflow-x-auto pb-1" role="group">
                  {[{ id: '', name: t.allCategories }, ...categoryTree(categories).map(({ category }) => category)].map((category) => (
                    <button
                      aria-pressed={categoryId === category.id}
                      className={`min-h-10 shrink-0 rounded-full border px-4 text-sm font-bold ${categoryId === category.id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'}`}
                      key={category.id || 'all'}
                      onClick={() => setCategoryId(category.id)}
                      type="button"
                    >
                      {category.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {error && <InlineAlert message={error} />}

            {loading ? <LoadingState label={t.loading} /> : products.length === 0 ? (
              <EmptyState icon={<Package className="h-6 w-6" />}>{appliedSearch || categoryId ? t.emptySearch : t.empty}</EmptyState>
            ) : (
              <ul aria-label={t.title} className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-3">
                {products.map((product) => {
                  const out = product.stock?.status === 'OUT';
                  return (
                    <li key={product.id}>
                      <button
                        aria-label={t.add(product.name)}
                        className="flex h-full w-full flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-start hover:border-slate-400 disabled:cursor-not-allowed disabled:opacity-60"
                        disabled={out || Boolean(pendingSale) || saleRecoveryBlocked || heldRecoveryPending}
                        onClick={() => addToCart(product)}
                        type="button"
                      >
                        <ProductImage alt="" className="aspect-square w-full rounded-xl" imageId={product.primaryImageId} productId={product.id} />
                        <span className="line-clamp-2 font-extrabold text-slate-900">{product.name}</span>
                        <span className="text-sm font-bold text-slate-700">{formatCurrency(product.price, product.currency)} <span className="text-xs font-normal text-slate-500">/ {unitName(product.baseUnit, isArabic)}</span></span>
                        {product.stock && (
                          <StatusBadge className="self-start" tone={STOCK_BADGE[product.stock.status]}>
                            {out ? t.out : stockLabel(product.stock, isArabic)}
                          </StatusBadge>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {!loading && nextPage !== null && (
              <button className={`${SECONDARY_BUTTON} self-center`} disabled={loadingMore} onClick={() => void loadMore()} type="button">
                {loadingMore && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}{t.moreProducts}
              </button>
            )}
          </div>

          <aside aria-label={t.cart} className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 xl:sticky xl:top-4">
            {heldNotice && (
              <div className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800" role="status">
                <p>{heldNotice}</p>
                <button aria-label={t.closeHeld} className="icon-button" onClick={() => setHeldNotice(null)} type="button"><X aria-hidden="true" className="h-4 w-4" /></button>
              </div>
            )}
            {heldRecoveryPending && (
              <div className="grid gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" role="alert">
                <p className="font-extrabold">{t.heldConfirmPending}</p>
                <button className={SECONDARY_BUTTON} disabled={busy} onClick={() => void retryHeldRecovery()} type="button">{busy && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}{t.heldRecoveryRetry}</button>
              </div>
            )}
            {saleRecoveryBlocked && (
              <div className="grid gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-950" role="alert">
                <p className="font-extrabold">{t.corruptPendingSale}</p>
              </div>
            )}
            {pendingSale && (
              <div className="grid gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" role="alert">
                <p className="font-extrabold">{t.pendingSale}</p>
                <p>{t.pendingSaleHelp}</p>
                <p className="text-xs">{t.attemptKey}: <bdi dir="ltr">{pendingSale.key}</bdi></p>
                <button className={`${SECONDARY_BUTTON} justify-self-start`} disabled={busy} onClick={() => void settleSale()} type="button">{t.settleSale}</button>
              </div>
            )}
            {notSold && !pendingSale && (
              <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800" role="status">
                <p className="font-bold">{t.notSold}</p>
              </div>
            )}

            {completed?.status === 'CANCELLED' && (
              <div className="grid gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" role="status">
                <p className="font-extrabold">{t.soldThenCancelled}</p>
                <p>{t.invoice}: <b dir="ltr">{completed.invoiceNo}</b> · {t.receipt}: <b dir="ltr">{completed.receiptNo}</b> · {formatCurrency(completed.total, completed.currency)}</p>
                <button className={`${SECONDARY_BUTTON} justify-self-start`} onClick={() => setCompleted(null)} type="button">{t.newSale}</button>
              </div>
            )}
            {completed && completed.status !== 'CANCELLED' && (
              <div className="grid gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900" role="status">
                <p className="flex items-center gap-2 font-extrabold"><CheckCircle2 aria-hidden="true" className="h-5 w-5" />{t.done} — {formatCurrency(completed.total, completed.currency)}</p>
                <p>{t.invoice}: <b dir="ltr">{completed.invoiceNo}</b> · {t.receipt}: <b dir="ltr">{completed.receiptNo}</b> · <PaymentMethodMark isArabic={isArabic} method={completed.method} /></p>
                <button className={`${SECONDARY_BUTTON} justify-self-start`} onClick={() => setCompleted(null)} type="button">{t.newSale}</button>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-black text-slate-900">{t.cart}</h2>
              {cart.length > 0 && (
                <div className="flex items-center gap-3">
                  {showButton('hold') && <button className="inline-flex items-center gap-1 text-sm font-bold text-slate-700 underline disabled:no-underline disabled:opacity-50" disabled={!ready || Boolean(heldRecoveryRef.current)} onClick={holdCart} type="button"><CirclePause aria-hidden="true" className="h-4 w-4" />{t.hold}</button>}
                  {showButton('clear') && <button className="text-sm font-bold text-slate-500 underline" disabled={Boolean(pendingSale) || heldRecoveryPending} onClick={() => void resetCart()} type="button">{t.clear}</button>}
                </div>
              )}
            </div>

            {cart.length === 0 ? <EmptyState icon={<ShoppingCart className="h-6 w-6" />}>{t.cartEmpty}</EmptyState> : (
              <ul className="divide-y divide-slate-100">
                {totals.lines.map((line) => (
                  <li className="grid gap-2 py-3" key={line.product.id}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-slate-900">{line.product.name}</span>
                      <button aria-label={t.removeLine(line.product.name)} className="icon-button" disabled={Boolean(pendingSale) || heldRecoveryPending} onClick={() => setCart((lines) => lines.filter((item) => item.product.id !== line.product.id))} type="button"><Trash2 aria-hidden="true" className="h-4 w-4" /></button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button aria-label={`${t.less}: ${line.product.name}`} className="icon-button" disabled={Boolean(pendingSale) || heldRecoveryPending} onClick={() => setLineQuantity(line.product.id, addQuantity(line.quantity, -1))} type="button"><Minus aria-hidden="true" className="h-4 w-4" /></button>
                        <label>
                          <span className="sr-only">{`${t.quantity}: ${line.product.name}`}</span>
                          <input
                            aria-invalid={line.cents === null || line.cents <= 0n}
                            className="form-control w-20! text-center"
                            disabled={Boolean(pendingSale) || heldRecoveryPending}
                            dir="ltr"
                            inputMode="decimal"
                            onChange={(event) => setLineQuantity(line.product.id, event.target.value.trim())}
                            value={line.quantity}
                          />
                        </label>
                        <button aria-label={`${t.more}: ${line.product.name}`} className="icon-button" disabled={Boolean(pendingSale)} onClick={() => setLineQuantity(line.product.id, QUANTITY.test(line.quantity) ? addQuantity(line.quantity, 1) : '1')} type="button"><Plus aria-hidden="true" className="h-4 w-4" /></button>
                      </div>
                      <span className="font-bold text-slate-900" dir="ltr">{line.cents !== null ? money(line.cents) : '—'}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {(showSection('customer') || member) && <section aria-label={t.customer} className="grid gap-2 border-t border-slate-100 pt-4">
              <p className="text-sm font-bold text-slate-700">{t.customer}</p>
              {member ? (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <span className="flex items-center gap-2"><UserRound aria-hidden="true" className="h-4 w-4 text-slate-500" />{member.fullName ? <bdi>{member.memberNo} — {member.fullName}</bdi> : <span>{t.memberHidden}</span>}</span>
                  <button aria-label={t.removeMember} className="icon-button" disabled={Boolean(pendingSale) || heldRecoveryPending} onClick={() => setMember(null)} type="button"><X aria-hidden="true" className="h-4 w-4" /></button>
                </div>
              ) : (
                <>
                  <p className="text-sm text-slate-600">{t.walkIn}</p>
                  {can.members && (
                    <form className="flex gap-2" onSubmit={(event) => void findMembers(event)} role="search">
                      <label className="flex-1">
                        <span className="sr-only">{t.findMember}</span>
                        <input autoComplete="off" className="form-control" enterKeyHint="search" disabled={Boolean(pendingSale) || heldRecoveryPending} onChange={(event) => setMemberQuery(event.target.value)} placeholder={t.findMember} type="search" value={memberQuery} />
                      </label>
                      <button aria-label={t.searchButton} className={SECONDARY_BUTTON} disabled={Boolean(pendingSale) || heldRecoveryPending} type="submit"><Search aria-hidden="true" className="h-4 w-4" /></button>
                    </form>
                  )}
                  {memberResults && (memberResults.length === 0 ? <p className="text-sm text-slate-500">{t.noMembers}</p> : (
                    <ul className="grid gap-1">
                      {memberResults.map((option) => (
                        <li key={option.id}>
                          <button className="w-full rounded-xl border border-slate-200 px-3 py-2 text-start text-sm hover:bg-slate-50" disabled={Boolean(pendingSale)} onClick={() => { setMember(option); setMemberResults(null); setMemberQuery(''); }} type="button">
                            <bdi>{option.memberNo} — {option.fullName}</bdi> <span className="text-xs text-slate-500" dir="ltr">{option.phone}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ))}
                </>
              )}
            </section>}

            {can.discount && (showSection('discount') || discountValue !== '') && (
              <section aria-label={t.discount} className="grid gap-2 border-t border-slate-100 pt-4">
                <p className="text-sm font-bold text-slate-700">{t.discount}</p>
                <div className="grid grid-cols-[8rem_1fr] gap-2">
                  <label>
                    <span className="sr-only">{t.discount}</span>
                    <select className="form-control" disabled={Boolean(pendingSale) || heldRecoveryPending} onChange={(event) => setDiscountType(event.target.value as DiscountType)} value={discountType}>
                      <option value="AMOUNT">{t.amount}</option>
                      <option value="PERCENT">{t.percent}</option>
                    </select>
                  </label>
                  <label>
                    <span className="sr-only">{discountType === 'AMOUNT' ? t.amount : t.percent}</span>
                    <input aria-invalid={totals.discount === null} className="form-control" disabled={Boolean(pendingSale) || heldRecoveryPending} dir="ltr" inputMode="decimal" onChange={(event) => setDiscountValue(event.target.value)} placeholder="0" value={discountValue} />
                  </label>
                </div>
                {totals.discount === null && cart.length > 0 && <p className="text-xs font-bold text-rose-700">{t.badDiscount}</p>}
              </section>
            )}

            <section aria-label={t.payment} className="grid gap-2 border-t border-slate-100 pt-4">
              <p className="text-sm font-bold text-slate-700">{t.payment}</p>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label={t.payment}>
                {(ways.isOn(method) ? ways.on : [method, ...ways.on]).map((value) => (
                  <button
                    aria-pressed={method === value}
                    disabled={Boolean(pendingSale) || heldRecoveryPending}
                    className={`min-h-11 rounded-xl border px-3 text-sm font-bold ${method === value ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600'}`}
                    key={value}
                    onClick={() => setMethod(value)}
                    type="button"
                  >
                    <PaymentMethodMark isArabic={isArabic} method={value} />
                  </button>
                ))}
              </div>
              {method === 'CASH' ? <p className="text-xs text-slate-500">{t.cashNote}</p> : (
                <label className="grid gap-1 text-sm font-bold text-slate-700">{referenceLabel(ways.needsReference(method), isArabic)}
                  <input className="form-control" disabled={paymentLocked} maxLength={100} onChange={(event) => setReference(event.target.value)} required={ways.needsReference(method)} value={reference} />
                </label>
              )}
            </section>

            <dl className="grid gap-1 border-t border-slate-100 pt-4 text-sm">
              <div className="flex justify-between"><dt className="text-slate-500">{t.subtotal}</dt><dd dir="ltr">{money(totals.subtotal)}</dd></div>
              {totals.discount !== null && totals.discount > 0n && (
                <div className="flex justify-between"><dt className="text-slate-500">{t.discountLine}</dt><dd dir="ltr">-{money(totals.discount)}</dd></div>
              )}
              <div className="flex justify-between text-lg font-black text-slate-950"><dt>{t.total}</dt><dd dir="ltr">{money(totals.total > 0n ? totals.total : 0n)}</dd></div>
            </dl>
            {cart.length > 0 && !totals.valid && <p className="text-xs font-bold text-rose-700">{t.badQuantity}</p>}

            {ready && referenceMissing && <p className="text-xs font-bold text-amber-700" role="status">{missingReferenceText(isArabic)}</p>}
            <button className="primary-button min-h-12 justify-center text-base" disabled={busy || saleRecoveryBlocked || heldRecoveryPending || (!pendingSale && (!ready || referenceMissing))} onClick={() => void completeSale()} type="button">
              {busy && <LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin" />}{pendingSale ? t.retrySale : t.complete}
            </button>
          </aside>
        </div>
      )}

      {menuOpen && branchId && (
        <PosMenu
          branchId={branchId}
          branchName={branch?.name ?? null}
          canSeeCash={auth.hasPermission('cash.session')}
          canSeeStock={can.stock}
          currency={branch?.currency ?? ''}
          heldCount={held.orders.length}
          isArabic={isArabic}
          onClose={() => setMenuOpen(false)}
          onOpenCash={onOpenCash}
          onOpenOrders={onOpenOrders}
          onOpenProducts={onOpenProducts}
          onShowHeld={() => { setHeldOpen(true); void refreshHeldOrders(); }}
          userName={auth.user?.fullName ?? null}
        />
      )}

      {heldOpen && (
        <Modal closeLabel={t.closeHeld} onClose={() => { setHeldOpen(false); setConfirmDelete(null); }} title={t.held} wide>
          <div className="grid gap-3">
            <p className="text-sm text-slate-600">{t.heldHelp}</p>
            {held.unreadable && <InlineAlert message={t.heldUnreadable} />}
            {cart.length > 0 && held.orders.length > 0 && <p className="text-sm font-bold text-amber-800">{t.resumeNeedsEmptyCart}</p>}
            {heldLoading ? <LoadingState label={t.loading} /> : held.unreadable ? null : held.orders.length === 0 ? <EmptyState icon={<CirclePause className="h-6 w-6" />}>{t.heldEmpty}</EmptyState> : (
              <ul className="grid gap-2">
                {held.orders.map((order) => (
                  <li className="grid gap-2 rounded-2xl border border-slate-200 p-3" key={order.id}>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="font-extrabold text-slate-900">{new Date(order.heldAt).toLocaleString(isArabic ? 'ar' : 'en')}</span>
                      <span className="text-slate-500">{t.lines(order.lines.length)}{order.heldBy.name ? ` · ${t.heldByLabel} ${order.heldBy.name}` : ''}</span>
                    </div>
                    <p className="text-sm text-slate-700">{order.lines.map((line) => `${line.name} × ${line.quantity}`).join('، ')}</p>
                    {order.recoveryAvailable && <p className="text-xs font-bold text-amber-700">{t.recoveryAvailable}</p>}
                    {order.member && <p className="text-xs text-slate-500">{order.member.fullName ?? t.memberHidden}</p>}
                    <div className="flex flex-wrap gap-2">
                      <button className="primary-button" disabled={busy || cart.length > 0 || Boolean(pendingSale) || saleRecoveryBlocked || heldRecoveryPending || Boolean(order.discount && !can.discount)} onClick={() => void resumeHeld(order)} type="button">{t.resume}</button>
                      {!order.recoveryAvailable && (confirmDelete === order.id ? (
                        <button className={SECONDARY_BUTTON} disabled={busy} onClick={() => { void removeHeld(order.id).then((removed) => { if (removed) setConfirmDelete(null); }); }} type="button">{t.confirmRemove}</button>
                      ) : (
                        <button className={SECONDARY_BUTTON} disabled={busy} onClick={() => setConfirmDelete(order.id)} type="button">{t.remove}</button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
