import type { WhatsappMediaType, WhatsappProvider, WhatsappTemplateCategory } from '@prisma/client';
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
  accessTokenConfigured: boolean;
  status: 'NOT_CONFIGURED' | 'CONFIGURED_NOT_CONNECTED';
  sendingAvailable: false;
  updatedAt: string | null;
}
