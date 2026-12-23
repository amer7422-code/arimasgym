import { ApiError, apiRequest } from '../../api/client';

// SRV-01: services, categories, the services switch and form layout, services included in packages, and their use.
// The layout keys and defaults mirror src/services/service-layout.ts on the server; a field or button added there is
// added here too, so it appears in Settings by itself.

export type FieldMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
export type ButtonMode = 'SHOWN' | 'HIDDEN';
export type ServiceKind = 'SESSION' | 'FREEZE_DAYS';
export type ServiceField = 'category' | 'description' | 'image' | 'sessionMinutes' | 'bufferMinutes' | 'capacity' | 'eligibleGender'
  | 'bookingSpecialist' | 'bookingNote';
export type ServiceButton = 'timesPreview' | 'quickActionsSwitch' | 'memberAppSwitch' | 'branchPrices' | 'redeemOnProfile' | 'dashboardCard'
  | 'bookingsDashboardCard' | 'bookingDiscount' | 'bookingSplitPayment' | 'bookingWalkIn' | 'bookingFreeUnit' | 'freezeSale' | 'bookingsReport';
export type ServiceRule = 'useNoteRequired' | 'paymentAtBooking' | 'memberAppBooking' | 'memberAppCancel';
// SET-SRV-LIMITS-03: numbers for the member app, set in Settings (were fixed at 30 days and 3 bookings).
export type ServiceLimit = 'memberAppDaysAhead' | 'memberAppOpenLimit';

export type ServiceLayout = {
  fields: Record<ServiceField, FieldMode>;
  buttons: Record<ServiceButton, ButtonMode>;
  rules: Record<ServiceRule, boolean>;
  limits: Record<ServiceLimit, number>;
};

export type ServiceSettings = { enabled: boolean; layout: ServiceLayout };

export const FIELD_MODES: Record<ServiceField, FieldMode[]> = {
  category: ['HIDDEN', 'OPTIONAL', 'REQUIRED'],
  description: ['HIDDEN', 'OPTIONAL', 'REQUIRED'],
  image: ['HIDDEN', 'OPTIONAL', 'REQUIRED'],
  sessionMinutes: ['HIDDEN', 'OPTIONAL'],
  bufferMinutes: ['HIDDEN', 'OPTIONAL'],
  capacity: ['HIDDEN', 'OPTIONAL'],
  eligibleGender: ['HIDDEN', 'OPTIONAL'],
  bookingSpecialist: ['HIDDEN', 'OPTIONAL', 'REQUIRED'],
  bookingNote: ['HIDDEN', 'OPTIONAL', 'REQUIRED'],
};

export const DEFAULT_LAYOUT: ServiceLayout = {
  fields: { category: 'OPTIONAL', description: 'OPTIONAL', image: 'OPTIONAL', sessionMinutes: 'OPTIONAL', bufferMinutes: 'OPTIONAL', capacity: 'OPTIONAL', eligibleGender: 'OPTIONAL', bookingSpecialist: 'OPTIONAL', bookingNote: 'OPTIONAL' },
  buttons: { timesPreview: 'SHOWN', quickActionsSwitch: 'SHOWN', memberAppSwitch: 'SHOWN', branchPrices: 'SHOWN', redeemOnProfile: 'SHOWN', dashboardCard: 'SHOWN',
    bookingsDashboardCard: 'SHOWN', bookingDiscount: 'SHOWN', bookingSplitPayment: 'SHOWN', bookingWalkIn: 'SHOWN', bookingFreeUnit: 'SHOWN', freezeSale: 'SHOWN', bookingsReport: 'SHOWN' },
  rules: { useNoteRequired: false, paymentAtBooking: false, memberAppBooking: false, memberAppCancel: true },
  limits: { memberAppDaysAhead: 30, memberAppOpenLimit: 3 },
};

// Same ranges as SERVICE_LIMITS on the server.
export const LIMIT_RANGES: Record<ServiceLimit, { min: number; max: number }> = {
  memberAppDaysAhead: { min: 1, max: 180 },
  memberAppOpenLimit: { min: 1, max: 20 },
};

export const FIELD_LABELS: Record<ServiceField, { ar: string; en: string }> = {
  category: { ar: 'الفئة', en: 'Category' },
  description: { ar: 'الوصف', en: 'Description' },
  image: { ar: 'صورة الخدمة', en: 'Picture' },
  sessionMinutes: { ar: 'مدة جلسة العميل', en: 'Session length' },
  bufferMinutes: { ar: 'وقت التجهيز بعد الجلسة', en: 'Time kept free after a session' },
  capacity: { ar: 'عدد الأشخاص في الموعد', en: 'People per appointment' },
  eligibleGender: { ar: 'الجنس المسموح', en: 'Allowed gender' },
  bookingSpecialist: { ar: 'الأخصائي في نموذج الحجز', en: 'Specialist on the booking form' },
  bookingNote: { ar: 'ملاحظة الحجز', en: 'Booking note' },
};

export const BUTTON_LABELS: Record<ServiceButton, { ar: string; en: string }> = {
  timesPreview: { ar: 'معاينة المواعيد في نموذج الخدمة', en: 'Appointment times preview on the service form' },
  quickActionsSwitch: { ar: 'مفتاح «إظهار في الإجراءات السريعة»', en: '"Show in quick actions" switch' },
  memberAppSwitch: { ar: 'مفتاح «إظهار في تطبيق العضو»', en: '"Show in the member app" switch' },
  branchPrices: { ar: 'أسعار الفروع للخدمات العامة', en: 'Branch prices of services for every branch' },
  redeemOnProfile: { ar: 'زر «تسجيل استخدام» في ملف العضو', en: '"Record a use" on the member profile' },
  dashboardCard: { ar: 'بطاقة الخدمات في لوحة التحكم', en: 'Services card on the dashboard' },
  bookingsDashboardCard: { ar: 'بطاقة الحجوزات في لوحة التحكم', en: 'Bookings card on the dashboard' },
  bookingDiscount: { ar: 'الخصم في نموذج الحجز', en: 'Discount on the booking form' },
  bookingSplitPayment: { ar: 'تقسيم الدفع على أكثر من طريقة', en: 'Split payment across methods' },
  bookingWalkIn: { ar: 'حجز لزائر غير مشترك', en: 'Booking for a walk-in' },
  bookingFreeUnit: { ar: 'استخدام رصيد الباقة المجاني عند الحجز', en: 'Use a free unit from the package' },
  freezeSale: { ar: 'زر «بيع أيام تجميد» في ملف العضو', en: '"Sell freeze days" on the member profile' },
  bookingsReport: { ar: 'تقرير الحجوزات في صفحة الحجوزات', en: 'Bookings report on the bookings page' },
};

export const RULE_LABELS: Record<ServiceRule, { ar: string; en: string }> = {
  useNoteRequired: { ar: 'ملاحظة إلزامية عند تسجيل استخدام خدمة', en: 'A note is required when recording a use' },
  paymentAtBooking: { ar: 'الدفع عند الحجز (عند الإيقاف: الدفع عند الحضور)', en: 'Pay when booking (off: pay at arrival)' },
  memberAppBooking: { ar: 'الحجز من تطبيق العضو (ينتظر تأكيد الاستقبال)', en: 'Booking in the member app (waits for reception)' },
  memberAppCancel: { ar: 'إلغاء العضو لحجزه من التطبيق قبل الفوترة', en: 'Members cancel their own booking in the app before it is invoiced' },
};

export const LIMIT_LABELS: Record<ServiceLimit, { ar: string; en: string }> = {
  memberAppDaysAhead: { ar: 'أقصى عدد أيام للحجز مقدماً من التطبيق', en: 'How many days ahead members may book in the app' },
  memberAppOpenLimit: { ar: 'أقصى عدد حجوزات قادمة للعضو من التطبيق', en: 'Most upcoming app bookings one member may hold' },
};

export const MODE_LABELS: Record<FieldMode, { ar: string; en: string }> = {
  HIDDEN: { ar: 'مخفي', en: 'Hidden' },
  OPTIONAL: { ar: 'اختياري', en: 'Optional' },
  REQUIRED: { ar: 'إلزامي', en: 'Required' },
};

export const KIND_LABELS: Record<ServiceKind, { ar: string; en: string }> = {
  SESSION: { ar: 'جلسة بموعد', en: 'Session' },
  FREEZE_DAYS: { ar: 'أيام تجميد إضافية', en: 'Extra freeze days' },
};

export const BLOCK_LABELS: Record<string, { ar: string; en: string }> = {
  NO_VALID_SUBSCRIPTION: { ar: 'الاشتراك غير ساري اليوم', en: 'The subscription is not valid today' },
  SUBSCRIPTION_FROZEN: { ar: 'الاشتراك مجمّد', en: 'The subscription is frozen' },
  BRANCH_NOT_ALLOWED: { ar: 'الاشتراك لا يشمل هذا الفرع', en: 'The subscription does not cover this branch' },
  NO_SESSIONS_LEFT: { ar: 'انتهت جلسات الدخول في الاشتراك', en: 'No entry sessions are left' },
  SERVICE_OTHER_BRANCH: { ar: 'هذه الخدمة تُستخدم في فرعها فقط', en: 'This service is used at its own branch only' },
  NO_UNITS_LEFT: { ar: 'انتهى الرصيد', en: 'Nothing is left' },
};

// SRV-02: bookings.
export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
export type PaymentMethod = 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'MOBILE_WALLET';

export const STATUS_LABELS: Record<BookingStatus, { ar: string; en: string }> = {
  PENDING: { ar: 'بانتظار التأكيد', en: 'Waiting to confirm' },
  CONFIRMED: { ar: 'مؤكد', en: 'Confirmed' },
  COMPLETED: { ar: 'تم', en: 'Done' },
  CANCELLED: { ar: 'ملغى', en: 'Cancelled' },
  NO_SHOW: { ar: 'لم يحضر', en: 'No-show' },
};

export const METHOD_LABELS: Record<PaymentMethod, { ar: string; en: string }> = {
  CASH: { ar: 'نقداً', en: 'Cash' },
  CARD: { ar: 'بطاقة', en: 'Card' },
  BANK_TRANSFER: { ar: 'تحويل بنكي', en: 'Bank transfer' },
  MOBILE_WALLET: { ar: 'محفظة إلكترونية', en: 'Mobile wallet' },
};

export const SLOT_REASON_LABELS: Record<'PAST' | 'FULL' | 'SPECIALIST_BUSY' | 'SPECIALIST_AWAY', { ar: string; en: string }> = {
  PAST: { ar: 'مضى', en: 'Past' },
  FULL: { ar: 'مكتمل', en: 'Full' },
  SPECIALIST_BUSY: { ar: 'الأخصائي مشغول', en: 'Specialist busy' },
  SPECIALIST_AWAY: { ar: 'الأخصائي في إجازة', en: 'Specialist on leave' },
};

export type Booking = {
  id: string;
  bookingNo: string;
  branchId: string;
  service: { id: string; name: string };
  member: { id: string; memberNo: number; fullName: string; phone: string | null } | null;
  lead: { id: string; fullName: string; phone: string } | null;
  specialist: { id: string; fullName: string | null } | null;
  date: string;
  start: string;
  end: string;
  startsAt: string;
  endsAt: string;
  status: BookingStatus;
  source: 'RECEPTION' | 'MEMBER_APP';
  freeUnit: { subscriptionId: string; planName: string } | null;
  price: string;
  discount: string;
  total: string;
  paid: string;
  due: string;
  credited: string;
  currency: string;
  invoiceNo: string | null;
  note: string | null;
  cancelReason: string | null;
  createdAt: string;
};

export type Slot = { start: string; end: string; startsAt: string; available: boolean; placesLeft: number; reason: 'PAST' | 'FULL' | 'SPECIALIST_BUSY' | null };
export type Availability = { date: string; open: boolean; closedReason: 'CLOSURE' | 'OUTSIDE_HOURS' | null; slots: Slot[] };
export type BookingCounts = { today: number; upcoming: number };

// A payment is split only into whole parts that add up to the amount due; the server checks the same.
export function sumMoney(values: string[]): string {
  const cents = values.reduce((total, v) => total + Math.round((Number.parseFloat(v) || 0) * 100), 0);
  return (cents / 100).toFixed(2);
}

// Today's date where the browser is; the page then asks the server, which uses the branch's own time zone.
export function localToday(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftDate(date: string, days: number): string {
  const t = new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

export type ServiceCategory = { id: string; name: string; color: string; sortOrder: number; isActive: boolean; activeServices: number };

export type Service = {
  id: string;
  branchId: string | null;
  categoryId: string | null;
  category: { id: string; name: string; color: string } | null;
  name: string;
  kind: ServiceKind;
  description: string | null;
  slotIntervalMinutes: number;
  sessionMinutes: number | null;
  effectiveSessionMinutes: number;
  bufferMinutes: number;
  capacity: number;
  freezeDays: number | null;
  price: string;
  currency: string;
  image: string | null;
  eligibleGender: 'MALE' | 'FEMALE' | null;
  isActive: boolean;
  bookable: boolean;
  showInQuickActions: boolean;
  showInApp: boolean;
  sortOrder: number;
  branchPrices: { branchId: string; price: string; currency: string }[];
  priceAtBranch: { branchId: string; price: string; currency: string } | null;
  includedInPlans: number;
};

export type ServicesSummary = {
  enabled: boolean;
  activeServices: number;
  inactiveServices: number;
  activeCategories: number;
  plansWithServices: number;
  quickActions: { id: string; name: string; price: string | null; currency: string | null }[];
};

export type PlanServices = { planId: string; services: { serviceId: string; name: string; kind: ServiceKind; quantity: number; isActive: boolean }[] };

export type ServiceUse = {
  id: string;
  subscriptionId: string;
  serviceId: string;
  serviceName: string;
  branchId: string;
  usedAt: string;
  recordedById: string;
  recordedByName: string | null;
  note: string | null;
  reversedAt: string | null;
  reversedByName: string | null;
  reversalReason: string | null;
};

export type MemberServiceBalances = {
  memberId: string;
  branchId: string;
  enabled: boolean;
  can: { redeem: boolean; reverse: boolean };
  redeemOnProfile: boolean;
  useNoteRequired: boolean;
  subscriptions: {
    subscriptionId: string;
    planName: string;
    state: string;
    startDate: string;
    endDate: string;
    services: { serviceId: string; name: string; kind: ServiceKind; total: number; used: number; reserved?: number; remaining: number; blockedReason: string | null }[];
  }[];
  recentUses: ServiceUse[];
};

export const errorText = (error: unknown, fallback: string) => (error instanceof ApiError || error instanceof Error ? error.message : fallback);

export function query(params: Record<string, string | undefined>): string {
  const entries = Object.entries(params).filter((entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== '');
  return entries.length ? `?${new URLSearchParams(entries).toString()}` : '';
}

export function layoutOf(value: Partial<ServiceLayout> | null | undefined): ServiceLayout {
  return {
    fields: { ...DEFAULT_LAYOUT.fields, ...(value?.fields ?? {}) },
    buttons: { ...DEFAULT_LAYOUT.buttons, ...(value?.buttons ?? {}) },
    rules: { ...DEFAULT_LAYOUT.rules, ...(value?.rules ?? {}) },
    limits: { ...DEFAULT_LAYOUT.limits, ...(value?.limits ?? {}) },
  };
}

// Same rule as the server's slotStarts: a start every interval while the session still ends inside the window.
export function slotStarts(openMinute: number, closeMinute: number, intervalMinutes: number, sessionMinutes: number | null): { start: number; end: number }[] {
  const length = sessionMinutes ?? intervalMinutes;
  if (intervalMinutes < 1 || length < 1 || closeMinute <= openMinute) return [];
  const out: { start: number; end: number }[] = [];
  for (let start = openMinute; start + length <= closeMinute && out.length < 500; start += intervalMinutes) out.push({ start, end: start + length });
  return out;
}

export function clock(minute: number): string {
  const h = Math.floor(minute / 60) % 24;
  const m = minute % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export async function fetchServiceSettings(): Promise<ServiceSettings> {
  const loaded = await apiRequest<{ enabled: boolean; layout?: Partial<ServiceLayout> }>('/service-settings');
  return { enabled: loaded.enabled, layout: layoutOf(loaded.layout) };
}

export const MAX_IMAGE_BYTES = 1_000_000;
