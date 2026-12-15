import type {
  WhatsappAccountStatus,
  WhatsappAutomationTrigger,
  WhatsappConsentKind,
  WhatsappConsentSource,
  WhatsappConsentStatus,
  WhatsappMediaType,
  WhatsappMessageSource,
  WhatsappMessageStatus,
  WhatsappProvider,
  WhatsappTemplateCategory,
} from '@prisma/client';
import type { PlaceholderSource } from './placeholders';

export interface WhatsappPlaceholderResponse {
  key: string;
  source: PlaceholderSource;
  labelAr: string;
  labelEn: string;
  sample: string;
  categories: WhatsappTemplateCategory[];
}

export interface WhatsappTemplateResponse {
  id: string;
  name: string;
  category: WhatsappTemplateCategory;
  body: string;
  defaultKey: string | null;
  providerTemplateName: string | null;
  language: string;
  mediaType: WhatsappMediaType;
  headerVariables: string[];
  bodyVariables: string[];
  characterCount: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsappTemplateListResponse {
  items: WhatsappTemplateResponse[];
  total: number;
}

export interface LoadDefaultTemplatesResponse {
  created: number;
  total: number;
}

// The connection is never live in phase 1: sendingAvailable is always false and status says why.
export interface WhatsappSettingsResponse {
  provider: WhatsappProvider;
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
  // WA-005: days before a subscription ends for the reminder, days after it ended for the come-back message,
  // days without a visit for the absence message, and the local hour the scheduled messages are queued.
  expiryReminderDays: number;
  winBackDays: number;
  inactiveDays: number;
  automationHour: number;
  accessTokenConfigured: boolean;
  status: 'NOT_CONFIGURED' | 'CONFIGURED_NOT_CONNECTED';
  sendingAvailable: false;
  updatedAt: string | null;
}

// ---------- WA-002 ----------

export interface WhatsappAccountResponse {
  id: string;
  label: string;
  provider: WhatsappProvider;
  phoneNumber: string | null;
  status: WhatsappAccountStatus;
  isAutoSend: boolean;
  // WA-008: the branch whose automatic messages this number sends, or null.
  branchId: string | null;
  dailyLimit: number;
  lastConnectedAt: string | null;
  lastDisconnectReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsappAccountListResponse {
  // Whether numbers can be linked by QR scan or pairing code on this server, and why not.
  linkingAvailable: boolean;
  linkingUnavailableReason: string | null;
  summary: {
    total: number;
    connected: number;
    disconnected: number;
    notLinked: number;
    // WA-003: daily capacity of the connected numbers, messages sent by them today, and messages held.
    capacityToday: number;
    sentToday: number;
    heldMessages: number;
  };
  items: WhatsappAccountListItemResponse[];
}

export interface WhatsappAccountListItemResponse extends WhatsappAccountResponse {
  sentToday: number;
}

export interface WhatsappLinkStateResponse {
  account: WhatsappAccountResponse;
  // An SVG image of the QR to scan from WhatsApp > Linked devices; null when none is waiting.
  qrSvg: string | null;
  pairingCode: string | null;
  lastError: string | null;
  // False when this server does not hold the connection (another instance does, or it is not running).
  runningHere: boolean;
}

export interface WhatsappTestMessageResponse {
  sent: true;
  providerMessageId: string | null;
  sentToday: number;
  dailyLimit: number;
}

export interface WhatsappConsentEntryResponse {
  id: string;
  kind: WhatsappConsentKind;
  status: WhatsappConsentStatus;
  source: WhatsappConsentSource;
  note: string | null;
  recordedAt: string;
}

export interface WhatsappConsentResponse {
  phone: string;
  memberId: string | null;
  memberName: string | null;
  service: WhatsappConsentEntryResponse | null;
  marketing: WhatsappConsentEntryResponse | null;
}

// ---------- WA-003 ----------

export interface WhatsappMessageResponse {
  id: string;
  accountId: string | null;
  accountLabel: string | null;
  toPhone: string;
  consentKind: WhatsappConsentKind;
  source: WhatsappMessageSource;
  templateId: string | null;
  body: string;
  status: WhatsappMessageStatus;
  // Why a message is held, failed or cancelled, e.g. ACCOUNT_DISCONNECTED, CONSENT_WITHDRAWN.
  reason: string | null;
  attempts: number;
  notBefore: string;
  sentAt: string | null;
  createdAt: string;
}

export interface WhatsappMessageListResponse {
  counts: Record<WhatsappMessageStatus, number>;
  items: WhatsappMessageResponse[];
}

export interface WhatsappReleaseResponse {
  queued: number;
  stillHeld: number;
}

// ---------- WA-004 ----------

export interface WhatsappAutomationResponse {
  trigger: WhatsappAutomationTrigger;
  // EVENT: started by an outbox event (eventType). SCHEDULE: checked daily at the automation hour (WA-005).
  kind: 'EVENT' | 'SCHEDULE';
  eventType: string | null;
  // The template category it needs.
  category: WhatsappTemplateCategory;
  enabled: boolean;
  // Only events from this moment on send a message.
  enabledAt: string | null;
  delayMinutes: number;
  // WA-006: whether this automation can send the member's number as a QR image, and whether it does.
  supportsMemberCode: boolean;
  attachMemberCode: boolean;
  templateId: string | null;
  templateName: string | null;
  templateArchived: boolean;
  // WA-005: messages of this automation sent in the last 30 days, and those waiting (queued or held) now.
  sentLast30Days: number;
  waiting: number;
  updatedAt: string | null;
}

// WA-007: a staff member who can receive the daily summary.
export interface WhatsappDailySummaryRecipient {
  userId: string;
  fullName: string;
  // Role names (custom role name where one is set).
  roles: string[];
  // Branches they are assigned to; empty with allBranches true for an organization-wide assignment.
  branchNames: string[];
  allBranches: boolean;
  // Last four digits of their phone, to tell people apart without showing the whole number.
  phoneEnding: string;
  selected: boolean;
}

export interface WhatsappDailySummaryResponse {
  enabled: boolean;
  hour: number;
  timezone: string;
  // The day the preview covers (yesterday, YYYY-MM-DD in timezone).
  day: string;
  // The text for that day across every active branch.
  preview: string;
  recipients: WhatsappDailySummaryRecipient[];
  sentLast30Days: number;
  waiting: number;
}
