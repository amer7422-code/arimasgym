import type {
  WhatsappAccountStatus,
  WhatsappConsentKind,
  WhatsappConsentSource,
  WhatsappConsentStatus,
  WhatsappMediaType,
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
  summary: { total: number; connected: number; disconnected: number; notLinked: number };
  items: WhatsappAccountResponse[];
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
