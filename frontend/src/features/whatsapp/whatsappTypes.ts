import { type BadgeTone } from '../../shared/ui/StatusBadge';

// WA-001 phase 1: shapes returned by /whatsapp/templates and /whatsapp/settings.

export type TemplateCategory = 'WELCOME' | 'PAYMENT_CONFIRMATION' | 'RENEWAL_REMINDER' | 'ATTENDANCE' | 'TRAINING_SESSIONS' | 'INVITATION' | 'DAILY_SUMMARY' | 'BOOKING' | 'INSTALMENT' | 'GENERAL';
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
  provider: 'META_CLOUD_API' | 'WEB_QR';
  defaultCountryCode: string;
  phoneNumberId: string | null;
  businessAccountId: string | null;
  displayPhoneNumber: string | null;
  stopKeywords: string[];
  timezone: string;
  quietStartHour: number;
  quietEndHour: number;
  minGapSeconds: number;
  maxGapSeconds: number;
  expiryReminderDays?: number;
  winBackDays?: number;
  inactiveDays?: number;
  automationHour?: number;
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
  BOOKING: { ar: 'حجوزات الخدمات', en: 'Service bookings' },
  INSTALMENT: { ar: 'الأقساط', en: 'Instalments' },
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

// WA-002: shapes returned by /whatsapp/accounts and /whatsapp/consents.

export type AccountStatus = 'NOT_LINKED' | 'LINKING' | 'CONNECTED' | 'DISCONNECTED' | 'LOGGED_OUT';

export type WhatsappAccount = {
  id: string;
  label: string;
  provider: 'META_CLOUD_API' | 'WEB_QR';
  phoneNumber: string | null;
  status: AccountStatus;
  isAutoSend: boolean;
  // WA-008: optional for older servers.
  branchId?: string | null;
  dailyLimit: number;
  lastConnectedAt: string | null;
  lastDisconnectReason: string | null;
  createdAt: string;
  updatedAt: string;
};

export type WhatsappAccountList = {
  linkingAvailable: boolean;
  linkingUnavailableReason: string | null;
  summary: {
    total: number;
    connected: number;
    disconnected: number;
    notLinked: number;
    capacityToday: number;
    sentToday: number;
    heldMessages: number;
  };
  items: (WhatsappAccount & { sentToday: number })[];
};

export type WhatsappLinkState = {
  account: WhatsappAccount;
  qrSvg: string | null;
  pairingCode: string | null;
  lastError: string | null;
  runningHere: boolean;
};

export type ConsentKind = 'SERVICE' | 'MARKETING';
export type ConsentStatus = 'GRANTED' | 'REVOKED';

export type ConsentEntry = {
  id: string;
  kind: ConsentKind;
  status: ConsentStatus;
  source: 'STAFF' | 'STOP_WORD';
  note: string | null;
  recordedAt: string;
};

export type WhatsappConsent = {
  phone: string;
  memberId: string | null;
  memberName: string | null;
  service: ConsentEntry | null;
  marketing: ConsentEntry | null;
};

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, { ar: string; en: string; tone: BadgeTone }> = {
  NOT_LINKED: { ar: 'غير مربوط', en: 'Not linked', tone: 'neutral' },
  LINKING: { ar: 'بانتظار الربط', en: 'Waiting to link', tone: 'warning' },
  CONNECTED: { ar: 'متصل', en: 'Connected', tone: 'success' },
  DISCONNECTED: { ar: 'منقطع', en: 'Disconnected', tone: 'danger' },
  LOGGED_OUT: { ar: 'خرج من الهاتف', en: 'Logged out', tone: 'danger' },
};

// ---------- WA-003: send queue ----------

export type MessageStatus = 'QUEUED' | 'HELD' | 'SENDING' | 'SENT' | 'FAILED' | 'CANCELLED';

export type WhatsappMessage = {
  id: string;
  accountId: string | null;
  accountLabel: string | null;
  toPhone: string;
  consentKind: ConsentKind;
  source: 'MANUAL' | 'TEST' | 'AUTOMATION' | 'SUMMARY' | 'REPLY';
  templateId: string | null;
  body: string;
  status: MessageStatus;
  reason: string | null;
  attempts: number;
  notBefore: string;
  sentAt: string | null;
  createdAt: string;
};

export type WhatsappMessageList = {
  counts: Record<MessageStatus, number>;
  items: WhatsappMessage[];
};

export const MESSAGE_STATUS_LABELS: Record<MessageStatus, { ar: string; en: string; tone: BadgeTone }> = {
  QUEUED: { ar: 'في الطابور', en: 'Queued', tone: 'info' },
  HELD: { ar: 'معلقة', en: 'Held', tone: 'warning' },
  SENDING: { ar: 'يجري الإرسال', en: 'Sending', tone: 'info' },
  SENT: { ar: 'أُرسلت', en: 'Sent', tone: 'success' },
  FAILED: { ar: 'فشلت', en: 'Failed', tone: 'danger' },
  CANCELLED: { ar: 'أُلغيت', en: 'Cancelled', tone: 'neutral' },
};

export const MESSAGE_REASON_LABELS: Record<string, { ar: string; en: string }> = {
  NO_AUTO_SEND_ACCOUNT: { ar: 'لا يوجد رقم للإرسال التلقائي', en: 'No automatic-send number' },
  ACCOUNT_DISCONNECTED: { ar: 'رقم الإرسال غير متصل', en: 'The sending number is not connected' },
  RETRYING: { ar: 'تُعاد المحاولة', en: 'Retrying' },
  SEND_FAILED: { ar: 'تعذر الإرسال بعد 3 محاولات', en: 'Could not send after 3 tries' },
  INTERRUPTED: { ar: 'انقطع الخادم أثناء الإرسال، وقد تكون وصلت', en: 'The server stopped mid-send; it may have arrived' },
  CONSENT_WITHDRAWN: { ar: 'سحب صاحب الرقم موافقته', en: 'The contact withdrew consent' },
  NO_CONSENT: { ar: 'لم يسجّل صاحب الرقم موافقته', en: 'The contact has no recorded consent' },
  CANCELLED_BY_STAFF: { ar: 'ألغاها موظف', en: 'Cancelled by staff' },
};

// WA-004: automatic messages on club events.
export type AutomationTrigger =
  | 'MEMBER_CREATED'
  | 'SUBSCRIPTION_SOLD'
  | 'SUBSCRIPTION_EXPIRING'
  | 'SUBSCRIPTION_EXPIRED'
  | 'MEMBER_WIN_BACK'
  | 'MEMBER_INACTIVE'
  | 'MEMBER_BIRTHDAY'
  | 'BOOKING_CONFIRMED'
  | 'BOOKING_REMINDER'
  // SUB-TRANSFER-01: a subscription moved between members (to the giver, and to the receiver).
  | 'SUBSCRIPTION_TRANSFERRED_OUT'
  | 'SUBSCRIPTION_TRANSFERRED_IN'
  // SUB-CHANGE-01: a subscription changed to another package.
  | 'SUBSCRIPTION_CHANGED'
  // SUB-CANCEL-01: a subscription cancelled.
  | 'SUBSCRIPTION_CANCELLED'
  | 'INSTALMENT_DUE_SOON'
  | 'INSTALMENT_OVERDUE'
  // SUB-INVITES-02: the pass to the guest, a word to the inviting member, and the visit rating link.
  | 'INVITE_CREATED'
  | 'INVITE_VISITED'
  | 'INVITE_RATING';

export type WhatsappAutomation = {
  trigger: AutomationTrigger;
  kind: 'EVENT' | 'SCHEDULE';
  eventType: string | null;
  category: TemplateCategory;
  enabled: boolean;
  enabledAt: string | null;
  delayMinutes: number;
  // WA-006: the welcome can send the member's number as a QR image. Optional for older servers.
  supportsMemberCode?: boolean;
  attachMemberCode?: boolean;
  templateId: string | null;
  templateName: string | null;
  templateArchived: boolean;
  sentLast30Days: number;
  waiting: number;
  updatedAt: string | null;
};

// WA-007: the club's daily summary to chosen staff.
export type WhatsappDailySummaryRecipient = {
  userId: string;
  fullName: string;
  roles: string[];
  branchNames: string[];
  allBranches: boolean;
  phoneEnding: string;
  selected: boolean;
};

export type WhatsappDailySummary = {
  enabled: boolean;
  hour: number;
  timezone: string;
  day: string;
  preview: string;
  recipients: WhatsappDailySummaryRecipient[];
  sentLast30Days: number;
  waiting: number;
};
