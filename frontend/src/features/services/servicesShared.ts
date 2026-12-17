import { ApiError, apiRequest } from '../../api/client';

// SRV-01: services, categories, the services switch and form layout, services included in packages, and their use.
// The layout keys and defaults mirror src/services/service-layout.ts on the server; a field or button added there is
// added here too, so it appears in Settings by itself.

export type FieldMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
export type ButtonMode = 'SHOWN' | 'HIDDEN';
export type ServiceKind = 'SESSION' | 'FREEZE_DAYS';
export type ServiceField = 'category' | 'description' | 'image' | 'sessionMinutes' | 'bufferMinutes' | 'capacity' | 'eligibleGender';
export type ServiceButton = 'timesPreview' | 'quickActionsSwitch' | 'memberAppSwitch' | 'branchPrices' | 'redeemOnProfile' | 'dashboardCard';
export type ServiceRule = 'useNoteRequired';

export type ServiceLayout = {
  fields: Record<ServiceField, FieldMode>;
  buttons: Record<ServiceButton, ButtonMode>;
  rules: Record<ServiceRule, boolean>;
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
};

export const DEFAULT_LAYOUT: ServiceLayout = {
  fields: { category: 'OPTIONAL', description: 'OPTIONAL', image: 'OPTIONAL', sessionMinutes: 'OPTIONAL', bufferMinutes: 'OPTIONAL', capacity: 'OPTIONAL', eligibleGender: 'OPTIONAL' },
  buttons: { timesPreview: 'SHOWN', quickActionsSwitch: 'SHOWN', memberAppSwitch: 'SHOWN', branchPrices: 'SHOWN', redeemOnProfile: 'SHOWN', dashboardCard: 'SHOWN' },
  rules: { useNoteRequired: false },
};

export const FIELD_LABELS: Record<ServiceField, { ar: string; en: string }> = {
  category: { ar: 'الفئة', en: 'Category' },
  description: { ar: 'الوصف', en: 'Description' },
  image: { ar: 'صورة الخدمة', en: 'Picture' },
  sessionMinutes: { ar: 'مدة جلسة العميل', en: 'Session length' },
  bufferMinutes: { ar: 'وقت التجهيز بعد الجلسة', en: 'Time kept free after a session' },
  capacity: { ar: 'عدد الأشخاص في الموعد', en: 'People per appointment' },
  eligibleGender: { ar: 'الجنس المسموح', en: 'Allowed gender' },
};

export const BUTTON_LABELS: Record<ServiceButton, { ar: string; en: string }> = {
  timesPreview: { ar: 'معاينة المواعيد في نموذج الخدمة', en: 'Appointment times preview on the service form' },
  quickActionsSwitch: { ar: 'مفتاح «إظهار في الإجراءات السريعة»', en: '"Show in quick actions" switch' },
  memberAppSwitch: { ar: 'مفتاح «إظهار في تطبيق العضو»', en: '"Show in the member app" switch' },
  branchPrices: { ar: 'أسعار الفروع للخدمات العامة', en: 'Branch prices of services for every branch' },
  redeemOnProfile: { ar: 'زر «تسجيل استخدام» في ملف العضو', en: '"Record a use" on the member profile' },
  dashboardCard: { ar: 'بطاقة الخدمات في لوحة التحكم', en: 'Services card on the dashboard' },
};

export const RULE_LABELS: Record<ServiceRule, { ar: string; en: string }> = {
  useNoteRequired: { ar: 'ملاحظة إلزامية عند تسجيل استخدام خدمة', en: 'A note is required when recording a use' },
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
    services: { serviceId: string; name: string; kind: ServiceKind; total: number; used: number; remaining: number; blockedReason: string | null }[];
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
