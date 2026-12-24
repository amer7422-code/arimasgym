import type { WhatsappTemplateCategory } from '@prisma/client';

// WA-001: the placeholders a WhatsApp template may use. The server replaces each {key} with the record's real
// value when a message is sent (a later phase); in phase 1 they are used for validation and the live preview.
// Each placeholder belongs to one source, and each template category allows only the sources whose data exists
// when that kind of message is sent, so a template cannot ask for a value its event will never have.

export type PlaceholderSource = 'MEMBER' | 'SUBSCRIPTION' | 'ORGANIZATION' | 'GUARDIAN' | 'SESSION' | 'INVITATION' | 'SUMMARY' | 'BOOKING' | 'INSTALMENT';

export interface PlaceholderDefinition {
  key: string;
  source: PlaceholderSource;
  labelAr: string;
  labelEn: string;
  sample: string;
}

export const PLACEHOLDERS: readonly PlaceholderDefinition[] = [
  { key: 'name', source: 'MEMBER', labelAr: 'الاسم', labelEn: 'Name', sample: 'أحمد' },
  { key: 'client_name', source: 'MEMBER', labelAr: 'اسم العميل الكامل', labelEn: 'Client full name', sample: 'أحمد محمد' },
  { key: 'phone', source: 'MEMBER', labelAr: 'الهاتف', labelEn: 'Phone', sample: '+249912345678' },
  { key: 'barcode', source: 'MEMBER', labelAr: 'باركود', labelEn: 'Barcode', sample: '100245' },
  { key: 'package', source: 'SUBSCRIPTION', labelAr: 'الباقة', labelEn: 'Package', sample: 'الباقة الشهرية' },
  { key: 'start_date', source: 'SUBSCRIPTION', labelAr: 'البداية', labelEn: 'Start date', sample: '2026-12-15' },
  { key: 'end_date', source: 'SUBSCRIPTION', labelAr: 'النهاية', labelEn: 'End date', sample: '2027-01-14' },
  { key: 'days', source: 'SUBSCRIPTION', labelAr: 'الأيام', labelEn: 'Days', sample: '30' },
  { key: 'gym_name', source: 'ORGANIZATION', labelAr: 'النادي', labelEn: 'Gym', sample: 'ARIMAS GYM' },
  { key: 'branch_name', source: 'ORGANIZATION', labelAr: 'الفرع', labelEn: 'Branch', sample: 'فرع الخرطوم' },
  { key: 'staff_name', source: 'ORGANIZATION', labelAr: 'الموظف', labelEn: 'Staff member', sample: 'سارة' },
  { key: 'date', source: 'ORGANIZATION', labelAr: 'التاريخ', labelEn: 'Date', sample: '2026-12-15' },
  { key: 'time', source: 'ORGANIZATION', labelAr: 'الوقت', labelEn: 'Time', sample: '18:30' },
  { key: 'parent_name', source: 'GUARDIAN', labelAr: 'ولي الأمر', labelEn: 'Guardian', sample: 'محمد' },
  { key: 'coach_name', source: 'SESSION', labelAr: 'المدرب', labelEn: 'Coach', sample: 'خالد' },
  { key: 'sessions_taken', source: 'SESSION', labelAr: 'الجلسات المنفذة', labelEn: 'Sessions taken', sample: '4' },
  { key: 'sessions_remaining', source: 'SESSION', labelAr: 'الجلسات المتبقية', labelEn: 'Sessions remaining', sample: '8' },
  { key: 'rate_link', source: 'SESSION', labelAr: 'رابط التقييم', labelEn: 'Rating link', sample: 'https://arimasgym.com/r/abc123' },
  { key: 'friend_name', source: 'INVITATION', labelAr: 'اسم الصديق', labelEn: 'Friend name', sample: 'عمر' },
  // SUB-INVITES-02: the invited guest's pass and rating link.
  { key: 'inviter_name', source: 'INVITATION', labelAr: 'صاحب الدعوة', labelEn: 'Inviting member', sample: 'أحمد محمد' },
  { key: 'invite_code', source: 'INVITATION', labelAr: 'رمز الدعوة', labelEn: 'Invitation code', sample: 'INV-7KQ2M9XP' },
  { key: 'pass_until', source: 'INVITATION', labelAr: 'صلاحية التذكرة حتى', labelEn: 'Pass valid until', sample: '2026-12-31 23:59' },
  { key: 'guest_rate_link', source: 'INVITATION', labelAr: 'رابط تقييم الزيارة', labelEn: 'Visit rating link', sample: 'https://arimasgym.com/#/rate/abc123' },
  // SRV-03: a service booking.
  { key: 'service_name', source: 'BOOKING', labelAr: 'الخدمة', labelEn: 'Service', sample: 'مساج' },
  { key: 'booking_date', source: 'BOOKING', labelAr: 'تاريخ الحجز', labelEn: 'Booking date', sample: '2026-12-20' },
  { key: 'booking_time', source: 'BOOKING', labelAr: 'وقت الحجز', labelEn: 'Booking time', sample: '17:00' },
  { key: 'specialist_name', source: 'BOOKING', labelAr: 'الأخصائي', labelEn: 'Specialist', sample: 'منى' },
  // SUB-INST-01: an instalment of a sale on instalments: what is still unpaid of it, with the currency, and its due day.
  { key: 'instalment_amount', source: 'INSTALMENT', labelAr: 'مبلغ القسط', labelEn: 'Instalment amount', sample: '25000.00 SDG' },
  { key: 'instalment_due_date', source: 'INSTALMENT', labelAr: 'تاريخ استحقاق القسط', labelEn: 'Instalment due date', sample: '2027-01-15' },
  // total_sessions is shared by session messages (one member's package) and the daily summary (all sessions).
  { key: 'total_sessions', source: 'SUMMARY', labelAr: 'إجمالي الجلسات', labelEn: 'Total sessions', sample: '12' },
  { key: 'period', source: 'SUMMARY', labelAr: 'الفترة', labelEn: 'Period', sample: 'اليوم' },
  { key: 'completed_sessions', source: 'SUMMARY', labelAr: 'الجلسات المكتملة', labelEn: 'Completed sessions', sample: '9' },
  { key: 'pending_sessions', source: 'SUMMARY', labelAr: 'الجلسات المعلقة', labelEn: 'Pending sessions', sample: '2' },
  { key: 'cancelled_sessions', source: 'SUMMARY', labelAr: 'الجلسات الملغاة', labelEn: 'Cancelled sessions', sample: '1' },
  { key: 'coaches_count', source: 'SUMMARY', labelAr: 'عدد المدربين', labelEn: 'Coaches', sample: '3' },
  { key: 'coach_breakdown', source: 'SUMMARY', labelAr: 'تفصيل المدربين', labelEn: 'Coach breakdown', sample: 'خالد: 5، منى: 4' },
];

// Which placeholder sources each category may use. total_sessions is also allowed for session messages.
export const CATEGORY_SOURCES: Record<WhatsappTemplateCategory, readonly PlaceholderSource[]> = {
  WELCOME: ['MEMBER', 'ORGANIZATION'],
  PAYMENT_CONFIRMATION: ['MEMBER', 'SUBSCRIPTION', 'ORGANIZATION'],
  RENEWAL_REMINDER: ['MEMBER', 'SUBSCRIPTION', 'ORGANIZATION'],
  ATTENDANCE: ['MEMBER', 'GUARDIAN', 'ORGANIZATION'],
  // The owner's spec (2026-12-15) also lists {package} for session and invitation messages.
  TRAINING_SESSIONS: ['MEMBER', 'SUBSCRIPTION', 'SESSION', 'ORGANIZATION'],
  INVITATION: ['MEMBER', 'SUBSCRIPTION', 'INVITATION', 'ORGANIZATION'],
  DAILY_SUMMARY: ['SUMMARY', 'ORGANIZATION'],
  GENERAL: ['MEMBER', 'SUBSCRIPTION', 'ORGANIZATION'],
  BOOKING: ['MEMBER', 'BOOKING', 'ORGANIZATION'],
  INSTALMENT: ['MEMBER', 'SUBSCRIPTION', 'INSTALMENT', 'ORGANIZATION'],
};

const BY_KEY = new Map(PLACEHOLDERS.map((p) => [p.key, p]));
const PLACEHOLDER_PATTERN = /\{([a-z_]+)\}/g;

export function placeholderAllowed(category: WhatsappTemplateCategory, key: string): boolean {
  const definition = BY_KEY.get(key);
  if (!definition) return false;
  if (CATEGORY_SOURCES[category].includes(definition.source)) return true;
  return key === 'total_sessions' && category === 'TRAINING_SESSIONS';
}

export function placeholdersFor(category: WhatsappTemplateCategory): PlaceholderDefinition[] {
  return PLACEHOLDERS.filter((p) => placeholderAllowed(category, p.key));
}

// The distinct {keys} in a text, in order of first appearance.
export function placeholdersIn(text: string): string[] {
  const seen: string[] = [];
  for (const match of text.matchAll(PLACEHOLDER_PATTERN)) {
    const key = match[1]!;
    if (!seen.includes(key)) seen.push(key);
  }
  return seen;
}

export interface TemplateDraft {
  category: WhatsappTemplateCategory;
  body: string;
  providerTemplateName?: string | null;
  headerVariables?: readonly string[];
  bodyVariables?: readonly string[];
}

// Problems with a template, as plain sentences. Empty when the template is valid.
// Rules: every {key} in the text is known and fits the category; the provider's variable lists use known keys
// that fit the category, without repeats; with a provider template name, the body variables are exactly the
// keys in the text (same set, so the provider's count matches) and at most one header variable is listed.
export function templateProblems(draft: TemplateDraft): string[] {
  const problems: string[] = [];
  const used = placeholdersIn(draft.body);
  for (const key of used) {
    if (!BY_KEY.has(key)) problems.push(`Unknown placeholder {${key}}`);
    else if (!placeholderAllowed(draft.category, key)) problems.push(`Placeholder {${key}} is not available for ${draft.category} templates`);
  }
  const header = draft.headerVariables ?? [];
  const body = draft.bodyVariables ?? [];
  for (const [list, label] of [[header, 'header'], [body, 'body']] as const) {
    if (new Set(list).size !== list.length) problems.push(`The provider ${label} variables repeat a placeholder`);
    for (const key of list) {
      if (!BY_KEY.has(key)) problems.push(`Unknown provider ${label} variable ${key}`);
      else if (!placeholderAllowed(draft.category, key)) problems.push(`Provider ${label} variable ${key} is not available for ${draft.category} templates`);
    }
  }
  if (header.length > 1) problems.push('The provider allows at most one header variable');
  if (draft.providerTemplateName) {
    const expected = [...used].sort();
    const listed = [...new Set(body)].sort();
    if (JSON.stringify(expected) !== JSON.stringify(listed)) {
      problems.push(`The provider body variables (${body.length}) must be exactly the placeholders in the text (${used.length})`);
    }
  } else if (header.length > 0 || body.length > 0) {
    problems.push('Provider variables need an approved provider template name');
  }
  return problems;
}

// The text with every known {key} replaced by its sample value: the live preview's source of truth.
export function renderSample(body: string): string {
  return body.replace(PLACEHOLDER_PATTERN, (whole, key: string) => BY_KEY.get(key)?.sample ?? whole);
}

// WA-004: the text with every {key} replaced by its real value. A key without a value becomes empty, and the
// spaces it leaves are tidied, so a message never shows a raw {key} to a member.
export function renderTemplate(body: string, values: Readonly<Record<string, string | null | undefined>>): string {
  return body
    .replace(PLACEHOLDER_PATTERN, (_whole, key: string) => values[key] ?? '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}
