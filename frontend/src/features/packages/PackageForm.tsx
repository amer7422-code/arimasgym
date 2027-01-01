import { Stepper } from '../../shared/ui/Stepper';
import { PageIcon } from '../../shared/ui/PageIcon';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AppIcon } from '../../shared/ui/AppIcon';
import { ArrowRight, LoaderCircle, SlidersHorizontal } from 'lucide-react';
import { CalendarDays, Info, Wallet, Tags, Save } from '../../shared/ui/solidGlyphs';
import { ApiError } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { SECONDARY_BUTTON } from '../store/ProductEditor';
import PlanServicesEditor from '../services/PlanServicesEditor';
import PackageTemplatesEditor from '../fitness/PackageTemplatesEditor';
import { SettingToggleRow } from '../../shared/ui/SettingToggleRow';
import { mostVisitDays, visitDaysPeriodName, type VisitDaysPeriod } from '../../shared/visitDays';
import { DURATION_CHIPS, packagesApi, type FirstVisitPolicy, type Package, type PackageAccess, type PackageType } from './packagesApi';

export type PackageFormMode = { kind: 'create'; from?: Package } | { kind: 'edit'; pkg: Package };

type Props = {
  isArabic: boolean;
  mode: PackageFormMode;
  onSaved: (message: string) => void;
  onCancel: () => void;
};

// Same limit as the server's MONEY_PATTERN: up to 10 integer digits and 2 decimals, ASCII digits.
const MONEY = '^\\d{1,10}(\\.\\d{1,2})?$';
const messageOf = (error: unknown, fallback: string) => (error instanceof ApiError || error instanceof Error ? error.message : fallback);

function Card({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-950">{icon}{title}</h2>
      {children}
    </section>
  );
}

// Create and edit a package. Editing changes new subscriptions only: a subscription keeps the price, sessions
// and freeze limit it was sold with. Duration, sessions, access and currency are fixed after creation
// (the API does not change them); duplicate the package to change them.
export default function PackageForm({ isArabic, mode, onSaved, onCancel }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const branch = auth.branches.find((item) => item.id === branchId);
  const editing = mode.kind === 'edit' ? mode.pkg : null;
  const from = mode.kind === 'create' ? mode.from : undefined;

  const t = {
    createTitle: isArabic ? 'إنشاء باقة' : 'Create package',
    duplicateTitle: isArabic ? 'تكرار باقة' : 'Duplicate package',
    editTitle: isArabic ? 'تعديل باقة' : 'Edit package',
    back: isArabic ? 'العودة إلى الباقات' : 'Back to packages',
    editRule: isArabic
      ? 'تنطبق تعديلات الباقة على الاشتراكات الجديدة فقط. لا تتم إعادة كتابة سجلات الاشتراكات الحالية؛ ويظل السعر والأرصدة والجدول والاستخدام المحفوظ فيها دون تغيير.'
      : 'Package changes apply to new subscriptions only. Existing subscriptions are not rewritten; their price, balances, schedule and recorded usage stay unchanged.',
    fixedAfterCreate: isArabic
      ? 'المدة والجلسات ونطاق الوصول والعملة لا تتغير بعد الإنشاء. لتغييرها استخدم «تكرار الباقة».'
      : 'Duration, sessions, access and currency do not change after creation. Duplicate the package to change them.',
    details: isArabic ? 'تفاصيل الباقة' : 'Package details',
    features: isArabic ? 'ميزات الباقة وحدودها' : 'Features & limits',
    pricing: isArabic ? 'السعر والمدة' : 'Price & duration',
    name: isArabic ? 'اسم الباقة' : 'Package name',
    namePlaceholder: isArabic ? 'مثال: شهر VIP' : 'e.g. VIP month',
    packageType: isArabic ? 'نوع الباقة' : 'Package type',
    noType: isArabic ? 'بدون نوع' : 'No type',
    loadingTypes: isArabic ? 'جارٍ تحميل أنواع الباقات…' : 'Loading package types…',
    noTypesAvailable: isArabic ? 'لا توجد أنواع نشطة. أضف نوعاً من إدارة أنواع الباقات.' : 'No active types. Add one from Package types management.',
    showInApp: isArabic ? 'إظهار الباقة في تطبيق الأعضاء (عرض فقط)' : 'Show package in member app (display only)',
    guardianRequired: isArabic ? 'تتطلب بيانات ولي الأمر' : 'Needs a guardian',
    firstVisitPolicy: isArabic ? 'بدء الاشتراك بأول حضور' : 'Start on the first attendance',
    firstVisitPolicyHint: isArabic ? 'تتبع السياسة: كما في إعدادات الاشتراكات > البداية وأول حضور (باقات التدريب الشخصي لا تتبعها). ويمكن للبائع تغيير الاختيار عند البيع.' : 'Follow the policy: as in Subscription settings > Start and first attendance (personal training packages do not follow it). The seller can change it at sale.',
    firstVisitInherit: isArabic ? 'تتبع السياسة' : 'Follow the policy',
    firstVisitOn: isArabic ? 'مفعّلة' : 'On',
    firstVisitOff: isArabic ? 'معطّلة' : 'Off',
    guardianRequiredHint: isArabic ? 'تظهر بيانات ولي الأمر عند اختيار الباقة ويلزم إدخال اسمه وهاتفه، مثل باقات الأطفال.' : "The guardian details open when this package is chosen, and a name and phone are needed, as for children's packages.",
    ownership: isArabic ? 'ملكية الباقة' : 'Ownership',
    orgWide: isArabic ? 'باقة عامة للمؤسسة' : 'Organization-wide package',
    access: isArabic ? 'نطاق الوصول' : 'Access scope',
    accessHome: isArabic ? 'الفرع الأساسي للعضو' : 'Member home branch',
    accessSelected: isArabic ? 'فروع محددة' : 'Selected branches',
    accessAll: isArabic ? 'كل الفروع' : 'All branches',
    allowedBranches: isArabic ? 'الفروع المسموحة' : 'Allowed branches',
    sessions: isArabic ? 'عدد مرات الحضور' : 'Attendance count',
    sessionsHelp: isArabic ? 'اتركه فارغًا لحضور غير محدود طوال مدة الاشتراك.' : 'Leave empty for unlimited check-ins during the subscription.',
    attendanceLimitToggle: isArabic ? 'إيقاف تسجيل الحضور بعد الوصول إلى العدد المحدد' : 'Stop check-ins when this attendance count is reached',
    trainerSessions: isArabic ? 'رصيد جلسات المدرب' : 'Trainer-session balance',
    trainerSessionsHelp: isArabic ? 'رصيد مستقل عن مرات الحضور. اتركه فارغًا إذا لم تتضمن الباقة جلسات مدرب.' : 'Separate from attendance. Leave empty when no trainer sessions are included.',
    trainerDeduction: isArabic ? 'متى تخصم جلسة المدرب؟' : 'When should a trainer session be deducted?',
    completionHelp: isArabic ? 'تُخصم الجلسة عندما يضغط المدرب أو الاستقبال «اكتملت الجلسة». تسجيل الحضور وحده لا يخصمها.' : 'A session is deducted when the trainer or reception presses “Session completed”. A check-in alone does not deduct it.',
    eachCheckIn: isArabic ? 'عند كل تسجيل حضور' : 'On every check-in',
    onCompletion: isArabic ? 'عند اكتمال جلسة التدريب' : 'When training is completed',
    onceDaily: isArabic ? 'عند الحضور مرة واحدة يومياً' : 'Once per day on attendance',
    attendanceDays: isArabic ? 'أيام الحضور الأسبوعية' : 'Weekly attendance days',
    visitDays: isArabic ? 'تحديد عدد أيام الحضور' : 'Limit attendance days',
    visitDaysHint: isArabic ? 'يُحسب اليوم مرة واحدة مهما تكرر الدخول فيه. يبدأ الأسبوع والشهر من تاريخ بداية الاشتراك، ويسري الحد على الاشتراكات الجديدة.' : 'A day counts once, however many entries it has. Weeks and months run from the subscription start date, and the limit applies to new subscriptions.',
    visitDaysCount: isArabic ? 'عدد أيام الحضور' : 'Attendance days',
    visitDaysPeriod: isArabic ? 'الفترة' : 'Period',
    daysEnabled: isArabic ? 'تفعيل جدول أيام الحضور' : 'Enable attendance-day schedule',
    daysEnforced: isArabic ? 'السماح بالحضور فقط في الأيام المجدولة' : 'Allow check-in only on scheduled days',
    timesEnabled: isArabic ? 'تفعيل أوقات الجدول' : 'Enable attendance time schedule',
    timesEnforced: isArabic ? 'السماح بالحضور فقط خلال الأوقات المحددة' : 'Allow check-in only during scheduled times',
    weekdays: isArabic ? ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'] : ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'],
    timeStart: isArabic ? 'من' : 'From',
    timeEnd: isArabic ? 'إلى' : 'To',
    unlimited: isArabic ? 'غير محدود' : 'Unlimited',
    freeze: isArabic ? 'أقصى أيام تجميد' : 'Maximum freeze days',
    freezeDefault: isArabic ? 'من إعدادات الاشتراكات' : 'From the subscription settings',
    guestPasses: isArabic ? 'عدد الدعوات الممنوحة' : 'Invitations granted',
    points: isArabic ? 'نقاط المكافآت عند البيع' : 'Reward points on sale',
    pointsHint: isArabic ? 'يكسبها العضو حين تُباع الباقة بسعر أعلى من صفر، إذا كانت المكافآت والنقاط مشغّلة. صفر يعني بلا نقاط.' : 'The member earns them when the package is sold for more than 0, while rewards and points are on. 0 means none.',
    guestPassesHint: isArabic ? 'عدد الأصدقاء الذين يدعوهم العضو خلال الاشتراك الواحد. صفر يعني بلا دعوات. يسري على الاشتراكات الجديدة.' : 'Friends a member may invite during one subscription. Zero means none. Applies to new subscriptions.',
    price: isArabic ? 'السعر الأساسي' : 'Base price',
    discountCap: isArabic ? 'أقصى خصم مسموح (%)' : 'Highest discount allowed (%)',
    discountCapHint: isArabic ? 'اتركه فارغًا لعدم وضع حد. من لديه صلاحية الخصم المفتوح يتجاوزه.' : 'Leave empty for no cap. Staff with the unlimited discount right can go above it.',
    returningPrice: isArabic ? 'سعر العميل العائد' : 'Returning customer price',
    minFirstType: isArabic ? 'الحد الأدنى للدفعة الأولى عند التقسيط' : 'Minimum first payment on instalments',
    minFirstSettings: isArabic ? 'حسب إعدادات الاشتراكات' : 'As in the subscription settings',
    minFirstFixed: isArabic ? 'مبلغ ثابت لهذه الباقة' : 'A fixed amount for this package',
    minFirstPercent: isArabic ? 'نسبة من السعر لهذه الباقة' : 'A percent of the price for this package',
    minFirstAmount: isArabic ? 'المبلغ' : 'Amount',
    minFirstPercentValue: isArabic ? 'النسبة %' : 'Percent',
    minFirstHint: isArabic ? 'يُستخدم حين تبيع هذه الباقة بالتقسيط في إعدادات الاشتراكات > الأقساط والمديونية. 0 يعني بلا حد لهذه الباقة.' : 'Used when this package is sold on instalments, in Subscription settings > Instalments and debt. 0 means no minimum for this package.',
    returningPriceHint: isArabic ? 'اختياري وأقل من سعر الباقة. يُستخدم للعضو العائد بعد انقطاع حين تفعّل أيام العميل العائد في إعدادات الاشتراكات > التجديدات والعملاء العائدون، ويُباع به دون صلاحية الخصم.' : 'Optional, below the base price. Used for a member coming back after a break once the returning days are set in Subscription settings > Renewals and returning customers; staff sell at it without the discount right.',
    currency: isArabic ? 'العملة' : 'Currency',
    duration: isArabic ? 'المدة بالأيام' : 'Duration in days',
    chip: (days: number) => (isArabic
      ? ({ 30: 'شهر واحد', 90: '3 أشهر', 180: '6 أشهر', 365: 'سنة واحدة' } as Record<number, string>)[days] ?? `${days}`
      : ({ 30: '1 month', 90: '3 months', 180: '6 months', 365: '1 year' } as Record<number, string>)[days] ?? `${days}`),
    days: isArabic ? 'يوم' : 'days',
    durationChips: isArabic ? 'اختصارات المدة' : 'Duration shortcuts',
    status: isArabic ? 'الحالة' : 'Status',
    active: isArabic ? 'نشطة' : 'Active',
    inactive: isArabic ? 'غير نشطة' : 'Inactive',
    branchPrices: isArabic ? 'أسعار الباقة حسب الفرع' : 'Branch prices',
    branchPricesHelp: isArabic
      ? 'كل سعر خاص يُحفظ بعملة الفرع. اترك الحقل فارغًا لإزالة السعر الخاص؛ لا يحدث تحويل تلقائي للعملات.'
      : 'Each override is stored in the branch currency. Clear a value to remove the override; currencies are never converted.',
    branchPriceSaved: isArabic ? 'تم حفظ سعر الفرع.' : 'Branch price saved.',
    branchPriceRemoved: isArabic ? 'أزيل السعر الخاص وعاد الفرع للسعر الأساسي إن تطابقت العملة.' : 'Branch override removed; the base price applies when currencies match.',
    save: isArabic ? 'حفظ' : 'Save',
    create: isArabic ? 'إنشاء الباقة' : 'Create package',
    cancel: isArabic ? 'إلغاء' : 'Cancel',
    created: isArabic ? 'تم إنشاء الباقة.' : 'Package created.',
    updated: isArabic ? 'تم تحديث الباقة.' : 'Package updated.',
    copySuffix: isArabic ? ' - نسخة' : ' - copy',
    selectBranch: isArabic ? 'اختر فرعًا واحدًا على الأقل.' : 'Select at least one allowed branch.',
    failed: isArabic ? 'تعذر تنفيذ العملية.' : 'The operation failed.',
    invalidPrice: isArabic
      ? 'أدخل السعر بأرقام إنجليزية حتى 10 خانات ورقمين بعد الفاصلة، مثل 1500.00.'
      : 'Enter the price in digits, up to 10 digits and 2 decimals, for example 1500.00.',
  };

  const [name, setName] = useState(editing?.name ?? (from ? `${from.name}${t.copySuffix}`.slice(0, 100) : ''));
  // A non-owner's duplicate belongs to their branch, so it is priced in the branch currency: take the
  // branch sale price when its currency matches, otherwise leave the price for the user to enter.
  const branchOwnedCopy = Boolean(from) && !auth.isOwner;
  const copyPrice = branchOwnedCopy
    ? (from?.priceAtBranch && from.priceAtBranch.currency === branch?.currency ? from.priceAtBranch.price : '')
    : from?.price;
  const [price, setPrice] = useState(editing?.price ?? copyPrice ?? '');
  const [currency, setCurrency] = useState((branchOwnedCopy ? branch?.currency : from?.currency) ?? branch?.currency ?? 'SDG');
  const [duration, setDuration] = useState(String(from?.durationDays ?? 30));
  const [sessions, setSessions] = useState(String(editing?.sessions ?? from?.sessions ?? ''));
  const [attendanceLimitEnabled, setAttendanceLimitEnabled] = useState(typeof (editing?.sessions ?? from?.sessions) === 'number');
  const [trainerSessions, setTrainerSessions] = useState(String(editing?.trainerSessions ?? from?.trainerSessions ?? ''));
  const [trainerSessionDeductionMode, setTrainerSessionDeductionMode] = useState<'ON_EACH_CHECK_IN' | 'ON_TRAINING_COMPLETION' | 'ONCE_PER_DAY'>(editing?.trainerSessionDeductionMode ?? from?.trainerSessionDeductionMode ?? 'ON_TRAINING_COMPLETION');
  const [attendanceDays, setAttendanceDays] = useState<number[]>(editing?.attendanceDays ?? from?.attendanceDays ?? []);
  const [attendanceDaysEnabled, setAttendanceDaysEnabled] = useState(editing?.attendanceDaysEnabled ?? from?.attendanceDaysEnabled ?? false);
  const [attendanceDaysEnforced, setAttendanceDaysEnforced] = useState(editing?.attendanceDaysEnforced ?? from?.attendanceDaysEnforced ?? false);
  const [attendanceTimesEnabled, setAttendanceTimesEnabled] = useState(editing?.attendanceTimesEnabled ?? from?.attendanceTimesEnabled ?? false);
  const [attendanceTimesEnforced, setAttendanceTimesEnforced] = useState(editing?.attendanceTimesEnforced ?? from?.attendanceTimesEnforced ?? false);
  const [accessWindows, setAccessWindows] = useState<{ weekday: number; openMinute: number; closeMinute: number }[]>(editing?.accessWindows ?? from?.accessWindows ?? []);
  // PKG-DAYS-01: how many days the member may attend; the field shows while the package policy allows it, or while this
  // package already has a limit.
  const startingVisitLimit = editing?.visitDaysLimit ?? from?.visitDaysLimit ?? null;
  const startingVisitPeriod = editing?.visitDaysPeriod ?? from?.visitDaysPeriod ?? null;
  const [visitDaysOffered, setVisitDaysOffered] = useState(startingVisitLimit !== null);
  const [visitDaysOn, setVisitDaysOn] = useState(startingVisitLimit !== null);
  const [visitDaysLimit, setVisitDaysLimit] = useState(String(startingVisitLimit ?? 3));
  const [visitDaysPeriod, setVisitDaysPeriod] = useState<VisitDaysPeriod>(startingVisitPeriod ?? 'WEEK');
  // SUB-FREEZE-01: a new package left empty starts with the freeze days of the subscription settings.
  const [freeze, setFreeze] = useState(editing ? String(editing.maxFreezeDays) : from ? String(from.maxFreezeDays) : '');
  const [guestPasses, setGuestPasses] = useState(String(editing?.guestPasses ?? from?.guestPasses ?? 0));
  // SUB-POINTS-01: a copied package keeps its points too.
  const [points, setPoints] = useState(String(editing?.points ?? from?.points ?? 0));
  const [isActive, setIsActive] = useState(editing?.isActive ?? true);
  const startingDiscountCap = editing?.maxDiscountPercent ?? from?.maxDiscountPercent ?? '';
  const [discountCap, setDiscountCap] = useState(startingDiscountCap);
  // SUB-RENEW-01: the price for a returning customer; empty = none.
  const startingReturningPrice = editing?.returningPrice ?? from?.returningPrice ?? '';
  const [returningPrice, setReturningPrice] = useState(startingReturningPrice);
  // SUB-INST-01: the package's own minimum first payment for an instalment sale; empty type = the settings' minimum.
  const startingMinFirstType = editing?.instalmentMinFirstType ?? from?.instalmentMinFirstType ?? '';
  const startingMinFirstValue = editing?.instalmentMinFirstValue ?? from?.instalmentMinFirstValue ?? '';
  const [minFirstType, setMinFirstType] = useState<'' | 'FIXED' | 'PERCENT'>(startingMinFirstType);
  const [minFirstValue, setMinFirstValue] = useState(startingMinFirstValue);
  const [types, setTypes] = useState<PackageType[]>([]);
  const [typesLoading, setTypesLoading] = useState(true);
  const [typeId, setTypeId] = useState(editing?.typeId ?? from?.typeId ?? '');
  const [showInApp, setShowInApp] = useState(editing?.showInApp ?? from?.showInApp ?? false);
  const [guardianRequired, setGuardianRequired] = useState(editing?.guardianRequired ?? from?.guardianRequired ?? false);
  const [firstVisitPolicy, setFirstVisitPolicy] = useState<FirstVisitPolicy>(editing?.firstVisitPolicy ?? from?.firstVisitPolicy ?? 'INHERIT');
  const [ownerBranchId, setOwnerBranchId] = useState(auth.isOwner ? (from?.branchId ?? '') : (branchId ?? ''));
  const [access, setAccess] = useState<PackageAccess>(auth.isOwner ? (from?.access ?? 'HOME_BRANCH') : 'HOME_BRANCH');
  const [allowed, setAllowed] = useState<string[]>(from?.access === 'SELECTED_BRANCHES' ? from.allowedBranchIds : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [branchPrices, setBranchPrices] = useState(editing?.branchPrices ?? []);
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const heading = useRef<HTMLHeadingElement>(null);
  const weekOrder = [6, 0, 1, 2, 3, 4, 5];

  useEffect(() => {
    let active = true;
    void packagesApi.types().then((result) => { if (active) setTypes(result); }).catch((cause) => {
      if (active) setError(messageOf(cause, t.failed));
    }).finally(() => { if (active) setTypesLoading(false); });
    void packagesApi.visitDaysEnabled().then((enabled) => { if (active && enabled) setVisitDaysOffered(true); });
    return () => { active = false; };
  }, []);

  const accessLabel = (value: PackageAccess) => ({ HOME_BRANCH: t.accessHome, SELECTED_BRANCHES: t.accessSelected, ALL_BRANCHES: t.accessAll })[value];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!editing && access === 'SELECTED_BRANCHES' && allowed.length === 0) {
      setError(t.selectBranch);
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        // The discount cap is sent only when it changed, so other edits leave it as it is.
        const capChanged = discountCap.trim() !== (editing.maxDiscountPercent ?? '');
        const returningChanged = returningPrice.trim() !== (editing.returningPrice ?? '');
        const minFirstChanged = minFirstType !== (editing.instalmentMinFirstType ?? '') || (minFirstType !== '' && minFirstValue.trim() !== (editing.instalmentMinFirstValue ?? ''));
        const visitChanged = (visitDaysOn ? Number(visitDaysLimit) : null) !== startingVisitLimit || (visitDaysOn ? visitDaysPeriod : null) !== startingVisitPeriod;
        await packagesApi.update(editing.id, { name: name.trim(), price: price.trim(), maxFreezeDays: Number(freeze), isActive, typeId: typeId || null, showInApp, guardianRequired, firstVisitPolicy, guestPasses: Number(guestPasses || 0), points: Number(points || 0), trainerSessions: trainerSessions.trim() ? Number(trainerSessions) : null, trainerSessionDeductionMode, attendanceDays, attendanceDaysEnabled, attendanceDaysEnforced, attendanceTimesEnabled, attendanceTimesEnforced, accessWindows, ...(visitChanged ? { visitDaysLimit: visitDaysOn ? Number(visitDaysLimit) : null, visitDaysPeriod: visitDaysOn ? visitDaysPeriod : null } : {}), ...(capChanged ? { maxDiscountPercent: discountCap.trim() || null } : {}), ...(returningChanged ? { returningPrice: returningPrice.trim() || null } : {}), ...(minFirstChanged ? (minFirstType ? { instalmentMinFirstType: minFirstType, instalmentMinFirstValue: minFirstValue.trim() || '0' } : { instalmentMinFirstType: null, instalmentMinFirstValue: null }) : {}) });
        onSaved(t.updated);
      } else {
        await packagesApi.create({
          name: name.trim(),
          durationDays: Number(duration),
          ...(sessions.trim() ? { sessions: Number(sessions) } : {}),
          ...(trainerSessions.trim() ? { trainerSessions: Number(trainerSessions) } : {}),
          trainerSessionDeductionMode,
          attendanceDays,
          attendanceDaysEnabled,
          attendanceDaysEnforced,
          attendanceTimesEnabled,
          attendanceTimesEnforced,
          accessWindows,
          ...(visitDaysOn ? { visitDaysLimit: Number(visitDaysLimit), visitDaysPeriod } : {}),
          price: price.trim(),
          currency: currency.trim().toUpperCase(),
          access,
          ...(freeze.trim() ? { maxFreezeDays: Number(freeze) } : {}),
          ...(typeId ? { typeId } : {}),
          showInApp,
          guardianRequired,
          firstVisitPolicy,
          guestPasses: Number(guestPasses || 0),
          points: Number(points || 0),
          ...(discountCap.trim() ? { maxDiscountPercent: discountCap.trim() } : {}),
          ...(returningPrice.trim() ? { returningPrice: returningPrice.trim() } : {}),
          ...(minFirstType ? { instalmentMinFirstType: minFirstType, instalmentMinFirstValue: minFirstValue.trim() || '0' } : {}),
          ...(ownerBranchId ? { branchId: ownerBranchId } : {}),
          ...(access === 'SELECTED_BRANCHES' ? { allowedBranchIds: allowed } : {}),
        });
        onSaved(t.created);
      }
    } catch (cause) {
      setError(messageOf(cause, t.failed));
    } finally {
      setBusy(false);
    }
  }

  async function saveBranchPrice(target: { id: string }) {
    if (!editing) return;
    const key = target.id;
    const value = (priceDrafts[key] ?? branchPrices.find((item) => item.branchId === key)?.price ?? '').trim();
    setError(null);
    setNotice(null);
    if (value && !new RegExp(MONEY).test(value)) {
      setError(t.invalidPrice);
      return;
    }
    setBusy(true);
    try {
      if (value) {
        const result = await packagesApi.setBranchPrice(editing.id, key, value);
        setBranchPrices(result.branchPrices);
        setNotice(t.branchPriceSaved);
      } else if (branchPrices.some((item) => item.branchId === key)) {
        // The server answers 204 with no body; drop the override locally once it succeeds.
        await packagesApi.removeBranchPrice(editing.id, key);
        setBranchPrices((items) => items.filter((item) => item.branchId !== key));
        setPriceDrafts((drafts) => {
          const next = { ...drafts };
          delete next[key];
          return next;
        });
        setNotice(t.branchPriceRemoved);
      }
    } catch (cause) {
      setError(messageOf(cause, t.failed));
    } finally {
      setBusy(false);
    }
  }

  const title = editing ? t.editTitle : from ? t.duplicateTitle : t.createTitle;

  // Move focus to the form heading when the form opens, so screen readers announce the change of view.
  useEffect(() => { heading.current?.focus(); }, []);

  return (
    <div className="grid gap-5" dir={isArabic ? 'rtl' : 'ltr'}>
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-500"><AppIcon iconClassName="h-4 w-4" name="plans" variant="duotone" />{isArabic ? 'الباقات' : 'Packages'}</p>
          <h1 className="mt-1 text-2xl font-black text-slate-950 focus:outline-none" ref={heading} tabIndex={-1}><PageIcon name="packageCreate" />{title}</h1>
          {editing && <p className="mt-1 text-sm text-slate-500">{editing.name}</p>}
        </div>
        <button className={SECONDARY_BUTTON} onClick={onCancel} type="button"><ArrowRight aria-hidden="true" className="h-4 w-4 ltr:rotate-180" />{t.back}</button>
      </header>

      {editing && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-7 text-amber-950" role="note">
          <Info aria-hidden="true" className="mt-1 h-5 w-5 shrink-0" />
          <div><p className="font-extrabold">{t.editRule}</p><p>{t.fixedAfterCreate}</p></div>
        </div>
      )}
      {error && <p className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">{error}</p>}
      {notice && <p className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-800" role="status">{notice}</p>}

      <form className="grid gap-5 lg:grid-cols-2" onSubmit={(event) => void submit(event)}>
        <Card icon={<Tags aria-hidden="true" className="h-5 w-5 text-slate-500" />} title={t.details}>
          <label className="grid gap-1 text-sm font-bold text-slate-700">{t.name}
            <input className="form-control" maxLength={100} minLength={2} name="name" onChange={(event) => setName(event.target.value)} placeholder={t.namePlaceholder} required value={name} />
          </label>
          <label className="grid gap-1 text-sm font-bold text-slate-700">{t.packageType}
            <select className="form-control" name="typeId" onChange={(event) => setTypeId(event.target.value)} value={typeId}>
              <option value="">{typesLoading ? t.loadingTypes : types.some((item) => item.isActive || item.id === typeId) ? t.noType : t.noTypesAvailable}</option>
              {types.filter((item) => item.isActive || item.id === typeId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm font-bold text-slate-700">
            <input checked={showInApp} onChange={(event) => setShowInApp(event.target.checked)} role="switch" type="checkbox" />
            {t.showInApp}
          </label>
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm font-bold text-slate-700">
            <input checked={guardianRequired} className="mt-1" onChange={(event) => setGuardianRequired(event.target.checked)} role="switch" type="checkbox" />
            <span>{t.guardianRequired}<span className="block text-xs font-normal text-slate-500">{t.guardianRequiredHint}</span></span>
          </label>
          <label className="grid gap-1 rounded-xl border border-slate-200 p-3 text-sm font-bold text-slate-700">{t.firstVisitPolicy}
            <select className="form-control" name="firstVisitPolicy" onChange={(event) => setFirstVisitPolicy(event.target.value === 'ON' ? 'ON' : event.target.value === 'OFF' ? 'OFF' : 'INHERIT')} value={firstVisitPolicy}>
              <option value="INHERIT">{t.firstVisitInherit}</option>
              <option value="ON">{t.firstVisitOn}</option>
              <option value="OFF">{t.firstVisitOff}</option>
            </select>
            <span className="text-xs font-normal text-slate-500">{t.firstVisitPolicyHint}</span>
          </label>
          {editing ? (
            <dl className="grid gap-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-slate-500">{t.ownership}</dt><dd className="font-bold">{editing.branchId ? (auth.branches.find((item) => item.id === editing.branchId)?.name ?? '—') : t.orgWide}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">{t.access}</dt><dd className="font-bold">{accessLabel(editing.access)}</dd></div>
            </dl>
          ) : (
            <>
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.ownership}
                <select className="form-control" disabled={!auth.isOwner} name="branchId" onChange={(event) => setOwnerBranchId(event.target.value)} value={ownerBranchId}>
                  {auth.isOwner && <option value="">{t.orgWide}</option>}
                  {branch && <option value={branch.id}>{branch.name}</option>}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.access}
                <select className="form-control" name="access" onChange={(event) => setAccess(event.target.value as PackageAccess)} value={access}>
                  <option value="HOME_BRANCH">{t.accessHome}</option>
                  {auth.isOwner && <><option value="SELECTED_BRANCHES">{t.accessSelected}</option><option value="ALL_BRANCHES">{t.accessAll}</option></>}
                </select>
              </label>
              {access === 'SELECTED_BRANCHES' && auth.isOwner && (
                <fieldset className="grid gap-2 rounded-xl border border-slate-200 p-3">
                  <legend className="px-1 text-sm font-bold">{t.allowedBranches}</legend>
                  {auth.branches.map((item) => (
                    <label className="flex items-center gap-2 text-sm" key={item.id}>
                      <input checked={allowed.includes(item.id)} onChange={(event) => setAllowed((list) => (event.target.checked ? [...list, item.id] : list.filter((id) => id !== item.id)))} type="checkbox" />{item.name}
                    </label>
                  ))}
                </fieldset>
              )}
            </>
          )}
          {editing && (
            <label className="grid gap-1 text-sm font-bold text-slate-700">{t.status}
              <select className="form-control" name="isActive" onChange={(event) => setIsActive(event.target.value === 'true')} value={String(isActive)}>
                <option value="true">{t.active}</option>
                <option value="false">{t.inactive}</option>
              </select>
            </label>
          )}
        </Card>

        <Card icon={<SlidersHorizontal aria-hidden="true" className="h-5 w-5 text-slate-500" />} title={t.features}>
          {editing ? (
            <dl className="grid gap-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-slate-500">{t.sessions}</dt><dd className="font-bold">{editing.sessions ?? t.unlimited}</dd></div>
            </dl>
          ) : (
            <>
              <label className="flex items-center gap-3 text-sm font-bold text-slate-700">
                <input checked={attendanceLimitEnabled} onChange={(event) => { setAttendanceLimitEnabled(event.target.checked); setSessions(event.target.checked ? (sessions || '1') : ''); }} role="switch" type="checkbox" />
                {t.attendanceLimitToggle}
              </label>
              {attendanceLimitEnabled && <label className="grid gap-1 text-sm font-bold text-slate-700">{t.sessions}
                <Stepper><input className="form-control" inputMode="numeric" max={10000} min={1} name="sessions" onChange={(event) => setSessions(event.target.value)} type="number" value={sessions} /></Stepper>
                <span className="text-xs font-normal text-slate-500">{t.sessionsHelp}</span>
              </label>}
            </>
          )}
          {visitDaysOffered && (
            <div className="rounded-xl border border-slate-200 px-3">
              <SettingToggleRow checked={visitDaysOn} description={t.visitDaysHint} isArabic={isArabic} label={t.visitDays} onChange={setVisitDaysOn}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-sm font-bold text-slate-700">{t.visitDaysCount}
                    <Stepper><input className="form-control" inputMode="numeric" max={mostVisitDays(visitDaysPeriod, editing?.durationDays ?? (Number(duration) || 1))} min={1} name="visitDaysLimit" onChange={(event) => setVisitDaysLimit(event.target.value)} required type="number" value={visitDaysLimit} /></Stepper>
                  </label>
                  <label className="grid gap-1 text-sm font-bold text-slate-700">{t.visitDaysPeriod}
                    <select className="form-control" name="visitDaysPeriod" onChange={(event) => setVisitDaysPeriod(event.target.value as VisitDaysPeriod)} value={visitDaysPeriod}>
                      {(['WEEK', 'MONTH', 'SUBSCRIPTION'] as const).map((period) => <option key={period} value={period}>{visitDaysPeriodName(period, isArabic)}</option>)}
                    </select>
                  </label>
                </div>
              </SettingToggleRow>
            </div>
          )}
          <label className="grid gap-1 text-sm font-bold text-slate-700">{t.trainerSessions}
            <Stepper><input className="form-control" inputMode="numeric" max={10000} min={1} name="trainerSessions" onChange={(event) => setTrainerSessions(event.target.value)} type="number" value={trainerSessions} /></Stepper>
            <span className="text-xs font-normal text-slate-500">{t.trainerSessionsHelp}</span>
          </label>
          <label className="grid gap-1 text-sm font-bold text-slate-700">{t.trainerDeduction}
            <select className="form-control" name="trainerSessionDeductionMode" onChange={(event) => setTrainerSessionDeductionMode(event.target.value as typeof trainerSessionDeductionMode)} value={trainerSessionDeductionMode}>
              <option value="ON_EACH_CHECK_IN">{t.eachCheckIn}</option><option value="ON_TRAINING_COMPLETION">{t.onCompletion}</option><option value="ONCE_PER_DAY">{t.onceDaily}</option>
            </select>
            {trainerSessionDeductionMode === 'ON_TRAINING_COMPLETION' && <span className="text-xs font-normal text-slate-500">{t.completionHelp}</span>}
          </label>
          <div className="grid gap-3 rounded-xl border border-slate-200 p-3">
            <h3 className="text-sm font-extrabold text-slate-800">{t.attendanceDays}</h3>
            <label className="flex items-center gap-3 text-sm font-bold text-slate-700"><input checked={attendanceDaysEnabled} onChange={(event) => { setAttendanceDaysEnabled(event.target.checked); if (!event.target.checked) setAttendanceDaysEnforced(false); }} role="switch" type="checkbox" />{t.daysEnabled}</label>
            {attendanceDaysEnabled && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{weekOrder.map((weekday) => <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm" key={weekday}><span>{t.weekdays[weekday]}</span><input aria-label={t.weekdays[weekday]} checked={attendanceDays.includes(weekday)} className="kit-switch" onChange={(event) => setAttendanceDays((items) => event.target.checked ? [...items, weekday].sort() : items.filter((item) => item !== weekday))} role="switch" type="checkbox" /></label>)}</div>}
            <label className="flex items-center gap-3 text-sm font-bold text-slate-700"><input checked={attendanceDaysEnforced} disabled={!attendanceDaysEnabled} onChange={(event) => setAttendanceDaysEnforced(event.target.checked)} role="switch" type="checkbox" />{t.daysEnforced}</label>
          </div>
          <div className="grid gap-3 rounded-xl border border-slate-200 p-3">
            <label className="flex items-center gap-3 text-sm font-bold text-slate-700"><input checked={attendanceTimesEnabled} onChange={(event) => { setAttendanceTimesEnabled(event.target.checked); if (!event.target.checked) setAttendanceTimesEnforced(false); }} role="switch" type="checkbox" />{t.timesEnabled}</label>
            {attendanceTimesEnabled && <div className="grid gap-2">{weekOrder.map((weekday) => {
              const day = t.weekdays[weekday];
              const window = accessWindows.find((item) => item.weekday === weekday);
              const toTime = (minute: number | undefined) => minute === undefined ? '' : minute >= 1440 ? '23:59' : `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
              const toMinute = (value: string) => { const parts = value.split(':'); return Number(parts[0] ?? 0) * 60 + Number(parts[1] ?? 0); };
              return <div className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_1fr]" key={weekday}><span className="text-sm font-semibold">{day}</span>
                <label className="grid gap-1 text-xs text-slate-500">{t.timeStart}<input aria-label={`${day} ${t.timeStart}`} className="form-control" onChange={(event) => setAccessWindows((items) => { const current = items.find((item) => item.weekday === weekday); if (!event.target.value) return items.filter((item) => item.weekday !== weekday); return [...items.filter((item) => item.weekday !== weekday), { weekday, openMinute: toMinute(event.target.value), closeMinute: current?.closeMinute ?? 1439 }]; })} type="time" value={toTime(window?.openMinute)} /></label>
                <label className="grid gap-1 text-xs text-slate-500">{t.timeEnd}<input aria-label={`${day} ${t.timeEnd}`} className="form-control" onChange={(event) => setAccessWindows((items) => { const current = items.find((item) => item.weekday === weekday); if (!event.target.value) return items.filter((item) => item.weekday !== weekday); return [...items.filter((item) => item.weekday !== weekday), { weekday, openMinute: current?.openMinute ?? 0, closeMinute: toMinute(event.target.value) }]; })} type="time" value={toTime(window?.closeMinute)} /></label>
              </div>;
            })}</div>}
            <label className="flex items-center gap-3 text-sm font-bold text-slate-700"><input checked={attendanceTimesEnforced} disabled={!attendanceTimesEnabled} onChange={(event) => setAttendanceTimesEnforced(event.target.checked)} role="switch" type="checkbox" />{t.timesEnforced}</label>
          </div>
          <label className="grid gap-1 text-sm font-bold text-slate-700">{t.freeze}
            <Stepper><input className="form-control" max={365} min={0} name="maxFreezeDays" onChange={(event) => setFreeze(event.target.value)} placeholder={editing ? undefined : t.freezeDefault} required={Boolean(editing)} type="number" value={freeze} /></Stepper>
          </label>
          <label className="grid gap-1 text-sm font-bold text-slate-700">{t.guestPasses}
            <Stepper><input className="form-control" inputMode="numeric" max={100} min={0} name="guestPasses" onChange={(event) => setGuestPasses(event.target.value)} type="number" value={guestPasses} /></Stepper>
            <span className="text-xs font-normal text-slate-500">{t.guestPassesHint}</span>
          </label>
          <label className="grid gap-1 text-sm font-bold text-slate-700">{t.points}
            <Stepper><input className="form-control" inputMode="numeric" max={100000} min={0} name="points" onChange={(event) => setPoints(event.target.value)} type="number" value={points} /></Stepper>
            <span className="text-xs font-normal text-slate-500">{t.pointsHint}</span>
          </label>
          <label className="grid gap-1 text-sm font-bold text-slate-700">{t.discountCap}
            <input className="form-control" dir="ltr" inputMode="decimal" name="maxDiscountPercent" onChange={(event) => setDiscountCap(event.target.value)} pattern="(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)" placeholder="20" value={discountCap} />
            <span className="text-xs font-normal text-slate-500">{t.discountCapHint}</span>
          </label>
        </Card>

        <Card icon={<Wallet aria-hidden="true" className="h-5 w-5 text-slate-500" />} title={t.pricing}>
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <label className="grid gap-1 text-sm font-bold text-slate-700">{t.price}
              <input className="form-control" dir="ltr" inputMode="decimal" name="price" onChange={(event) => setPrice(event.target.value)} pattern={MONEY} placeholder="1500.00" required value={price} />
            </label>
            {editing ? (
              <div className="grid gap-1 text-sm font-bold text-slate-700">{t.currency}<p className="form-control bg-slate-50" dir="ltr">{editing.currency}</p></div>
            ) : (
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.currency}
                <input className="form-control" dir="ltr" maxLength={3} minLength={3} name="currency" onChange={(event) => setCurrency(event.target.value)} pattern="[A-Za-z]{3}" required value={currency} />
              </label>
            )}
          </div>
          <label className="grid gap-1 text-sm font-bold text-slate-700">{t.returningPrice}
            <input className="form-control" dir="ltr" inputMode="decimal" name="returningPrice" onChange={(event) => setReturningPrice(event.target.value)} pattern={MONEY} placeholder="1200.00" value={returningPrice} />
            <span className="text-xs font-normal text-slate-500">{t.returningPriceHint}</span>
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-bold text-slate-700">{t.minFirstType}
              <select className="form-control" name="instalmentMinFirstType" onChange={(event) => setMinFirstType(event.target.value === 'FIXED' || event.target.value === 'PERCENT' ? event.target.value : '')} value={minFirstType}>
                <option value="">{t.minFirstSettings}</option>
                <option value="FIXED">{t.minFirstFixed}</option>
                <option value="PERCENT">{t.minFirstPercent}</option>
              </select>
            </label>
            {minFirstType && (
              <label className="grid gap-1 text-sm font-bold text-slate-700">{minFirstType === 'PERCENT' ? t.minFirstPercentValue : t.minFirstAmount}
                <input className="form-control" dir="ltr" inputMode="decimal" name="instalmentMinFirstValue" onChange={(event) => setMinFirstValue(event.target.value)} pattern={MONEY} placeholder={minFirstType === 'PERCENT' ? '25' : '100000.00'} required value={minFirstValue} />
              </label>
            )}
            <span className="text-xs font-normal text-slate-500 sm:col-span-2">{t.minFirstHint}</span>
          </div>
          {editing ? (
            <dl className="grid gap-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-slate-500">{t.duration}</dt><dd className="font-bold">{editing.durationDays} {t.days}</dd></div>
            </dl>
          ) : (
            <div className="grid gap-2">
              <label className="grid gap-1 text-sm font-bold text-slate-700">{t.duration}
                <Stepper><input className="form-control" max={3660} min={1} name="durationDays" onChange={(event) => setDuration(event.target.value)} required type="number" value={duration} /></Stepper>
              </label>
              <div className="flex flex-wrap gap-2" role="group" aria-label={t.durationChips}>
                {DURATION_CHIPS.map((days) => (
                  <button aria-pressed={duration === String(days)} className={`rounded-full border px-3 py-1.5 text-sm font-bold ${duration === String(days) ? 'border-slate-950 bg-slate-950 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`} key={days} onClick={() => setDuration(String(days))} type="button">
                    <CalendarDays aria-hidden="true" className="me-1 inline h-4 w-4" />{t.chip(days)} ({days})
                  </button>
                ))}
              </div>
            </div>
          )}
        </Card>

        <div className="flex flex-wrap items-center gap-2 lg:col-span-2">
          <button className="primary-button" disabled={busy || !branchId} type="submit">
            {busy ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Save aria-hidden="true" className="h-4 w-4" />}{editing ? t.save : t.create}
          </button>
          <button className={SECONDARY_BUTTON} disabled={busy} onClick={onCancel} type="button">{t.cancel}</button>
        </div>
      </form>

      {/* SRV-01: free services in the package; hidden while services are off in Settings. */}
      {editing && auth.hasPermission('service.read') && <PlanServicesEditor isArabic={isArabic} planBranchId={editing.branchId} planId={editing.id} />}
      {/* FIT-PLANS-01: the workout and meal template that come with the package. */}
      {editing && <PackageTemplatesEditor isArabic={isArabic} planId={editing.id} />}

      {editing && !editing.branchId && auth.isOwner && (
        <Card icon={<Wallet aria-hidden="true" className="h-5 w-5 text-slate-500" />} title={t.branchPrices}>
          <p className="text-xs text-slate-500">{t.branchPricesHelp}</p>
          {auth.branches.map((target) => (
            <div className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_auto]" key={target.id}>
              <span className="text-sm">{target.name} · {target.currency}</span>
              <input
                aria-label={`${editing.name} — ${target.name}`}
                className="form-control"
                dir="ltr"
                inputMode="decimal"
                onChange={(event) => setPriceDrafts((drafts) => ({ ...drafts, [target.id]: event.target.value }))}
                pattern={MONEY}
                placeholder={editing.currency === target.currency ? editing.price : ''}
                value={priceDrafts[target.id] ?? branchPrices.find((item) => item.branchId === target.id)?.price ?? ''}
              />
              <button className={SECONDARY_BUTTON} disabled={busy} onClick={() => void saveBranchPrice(target)} type="button">{t.save}</button>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
