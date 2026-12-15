// WA-001 phase 1: shapes returned by /whatsapp/templates and /whatsapp/settings.

export type TemplateCategory = 'WELCOME' | 'PAYMENT_CONFIRMATION' | 'RENEWAL_REMINDER' | 'ATTENDANCE' | 'TRAINING_SESSIONS' | 'INVITATION' | 'DAILY_SUMMARY' | 'GENERAL';
export type MediaType = 'NONE' | 'IMAGE' | 'DOCUMENT' | 'VIDEO';

export type WhatsappTemplate = {
  id: string;
  name: string;
  category: TemplateCategory;
  body: string;
  defaultKey: string | null;
  providerTemplateName: string | null;
  language: string;
  mediaType: MediaType;
  headerVariables: string[];
  bodyVariables: string[];
  characterCount: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Placeholder = {
  key: string;
  labelAr: string;
  labelEn: string;
  sample: string;
  categories: TemplateCategory[];
};

export type WhatsappSettings = {
  provider: 'META_CLOUD_API';
  defaultCountryCode: string;
  phoneNumberId: string | null;
  businessAccountId: string | null;
  displayPhoneNumber: string | null;
  accessTokenConfigured: boolean;
  status: 'NOT_CONFIGURED' | 'CONFIGURED_NOT_CONNECTED';
  sendingAvailable: false;
  updatedAt: string | null;
};

export const CATEGORY_LABELS: Record<TemplateCategory, { ar: string; en: string }> = {
  WELCOME: { ar: 'ترحيب', en: 'Welcome' },
  PAYMENT_CONFIRMATION: { ar: 'تأكيد دفع واشتراك', en: 'Payment confirmation' },
  RENEWAL_REMINDER: { ar: 'تذكير تجديد', en: 'Renewal reminder' },
  ATTENDANCE: { ar: 'حضور وانصراف', en: 'Attendance' },
  TRAINING_SESSIONS: { ar: 'جلسات تدريب', en: 'Training sessions' },
  INVITATION: { ar: 'دعوات', en: 'Invitations' },
  DAILY_SUMMARY: { ar: 'ملخص يومي', en: 'Daily summary' },
  GENERAL: { ar: 'عام', en: 'General' },
};

export const MEDIA_LABELS: Record<MediaType, { ar: string; en: string }> = {
  NONE: { ar: 'بدون', en: 'None' },
  IMAGE: { ar: 'صورة', en: 'Image' },
  DOCUMENT: { ar: 'مستند', en: 'Document' },
  VIDEO: { ar: 'فيديو', en: 'Video' },
};

const PLACEHOLDER_PATTERN = /\{([a-z_]+)\}/g;

// Distinct {keys} in order of first appearance; matches the server's rule.
export function placeholdersIn(text: string): string[] {
  const seen: string[] = [];
  for (const match of text.matchAll(PLACEHOLDER_PATTERN)) {
    const key = match[1]!;
    if (!seen.includes(key)) seen.push(key);
  }
  return seen;
}

// Problems the server would also report, shown while typing. The server stays the authority.
export function draftProblems(
  draft: { category: TemplateCategory; body: string; providerTemplateName: string; bodyVariables: string[] },
  placeholders: Placeholder[],
  isArabic: boolean,
): string[] {
  const byKey = new Map(placeholders.map((p) => [p.key, p]));
  const problems: string[] = [];
  const used = placeholdersIn(draft.body);
  for (const key of used) {
    const known = byKey.get(key);
    if (!known) problems.push(isArabic ? `المتغير {${key}} غير مدعوم` : `Unknown placeholder {${key}}`);
    else if (!known.categories.includes(draft.category)) problems.push(isArabic ? `المتغير {${key}} غير متاح لهذا النوع من القوالب` : `{${key}} is not available for this category`);
  }
  if (draft.providerTemplateName.trim()) {
    const expected = [...used].sort().join(',');
    const listed = [...new Set(draft.bodyVariables)].sort().join(',');
    if (expected !== listed) {
      problems.push(isArabic
        ? `متغيرات النص لدى المزوّد (${draft.bodyVariables.length}) لا تطابق المتغيرات المكتوبة في الرسالة (${used.length})`
        : `Provider body variables (${draft.bodyVariables.length}) do not match the placeholders in the text (${used.length})`);
    }
  } else if (draft.bodyVariables.length > 0) {
    problems.push(isArabic ? 'متغيرات المزوّد تحتاج اسم القالب المعتمد' : 'Provider variables need the approved template name');
  }
  return problems;
}

export function renderPreview(body: string, placeholders: Placeholder[]): string {
  const byKey = new Map(placeholders.map((p) => [p.key, p.sample]));
  return body.replace(PLACEHOLDER_PATTERN, (whole, key: string) => byKey.get(key) ?? whole);
}
