import {
  WhatsappAutomationTrigger,
  WhatsappConsentKind,
  WhatsappConsentStatus,
  WhatsappMediaType,
  WhatsappMessageStatus,
  WhatsappProvider,
  WhatsappTemplateCategory,
} from '@prisma/client';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
// Optional text that may be cleared: '' or null becomes null.
const trimOrNull = ({ value }: { value: unknown }) => {
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};
const trimList = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? value.map((item) => (typeof item === 'string' ? item.trim() : item)).filter((item) => item !== '') : value;

const PROVIDER_NAME = /^[a-z0-9_]{1,512}$/;
const LANGUAGE = /^[a-z]{2,3}(_[A-Z]{2})?$/;
const PLACEHOLDER_KEY = /^[a-z_]{1,40}$/;
const DIGITS_ID = /^[0-9]{5,32}$/;

export class TemplateListQueryDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  search?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeArchived?: boolean;
}

export class CreateWhatsappTemplateDto {
  @Transform(trim)
  @Length(1, 80)
  name!: string;

  @IsEnum(WhatsappTemplateCategory)
  category!: WhatsappTemplateCategory;

  @Transform(trim)
  @Length(1, 1024)
  body!: string;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_o, value) => value !== null)
  @Matches(PROVIDER_NAME, { message: 'providerTemplateName must use lower-case letters, digits and underscores' })
  providerTemplateName?: string | null;

  @IsOptional()
  @Transform(trim)
  @Matches(LANGUAGE, { message: 'language must look like ar or en_US' })
  language?: string;

  @IsOptional()
  @IsEnum(WhatsappMediaType)
  mediaType?: WhatsappMediaType;

  @IsOptional()
  @Transform(trimList)
  @IsArray()
  @ArrayMaxSize(1)
  @Matches(PLACEHOLDER_KEY, { each: true })
  headerVariables?: string[];

  @IsOptional()
  @Transform(trimList)
  @IsArray()
  @ArrayMaxSize(30)
  @Matches(PLACEHOLDER_KEY, { each: true })
  bodyVariables?: string[];
}

export class UpdateWhatsappTemplateDto {
  @IsOptional()
  @Transform(trim)
  @Length(1, 80)
  name?: string;

  @IsOptional()
  @IsEnum(WhatsappTemplateCategory)
  category?: WhatsappTemplateCategory;

  @IsOptional()
  @Transform(trim)
  @Length(1, 1024)
  body?: string;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_o, value) => value !== null)
  @Matches(PROVIDER_NAME, { message: 'providerTemplateName must use lower-case letters, digits and underscores' })
  providerTemplateName?: string | null;

  @IsOptional()
  @Transform(trim)
  @Matches(LANGUAGE, { message: 'language must look like ar or en_US' })
  language?: string;

  @IsOptional()
  @IsEnum(WhatsappMediaType)
  mediaType?: WhatsappMediaType;

  @IsOptional()
  @Transform(trimList)
  @IsArray()
  @ArrayMaxSize(1)
  @Matches(PLACEHOLDER_KEY, { each: true })
  headerVariables?: string[];

  @IsOptional()
  @Transform(trimList)
  @IsArray()
  @ArrayMaxSize(30)
  @Matches(PLACEHOLDER_KEY, { each: true })
  bodyVariables?: string[];
}

// Only non-secret identifiers. There is deliberately no field for the access token: it is set in the
// server environment (WHATSAPP_CLOUD_ACCESS_TOKEN), and a request carrying one is rejected as an unknown field.
export class UpdateWhatsappSettingsDto {
  @Transform(trim)
  @Matches(/^[1-9][0-9]{0,3}$/, { message: 'defaultCountryCode must be 1 to 4 digits without +, e.g. 249' })
  defaultCountryCode!: string;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_o, value) => value !== null)
  @Matches(DIGITS_ID, { message: 'phoneNumberId must be the digits Meta shows for the phone number' })
  phoneNumberId?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_o, value) => value !== null)
  @Matches(DIGITS_ID, { message: 'businessAccountId must be the digits Meta shows for the WhatsApp Business Account' })
  businessAccountId?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_o, value) => value !== null)
  @Matches(/^\+?[0-9 ]{6,19}$/, { message: 'displayPhoneNumber must be a phone number' })
  displayPhoneNumber?: string | null;

  // WA-002: an incoming message that is exactly one of these words withdraws the sender's consent.
  @IsOptional()
  @Transform(trimList)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @Length(1, 30, { each: true })
  stopKeywords?: string[];

  // WA-003: sending rules. No message leaves in quiet hours (local time in timezone); each number waits a
  // random gap between two messages.
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(3, 64)
  timezone?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  quietStartHour?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  quietEndHour?: number;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(600)
  minGapSeconds?: number;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(600)
  maxGapSeconds?: number;

  // WA-005: timing of the scheduled automatic messages.
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  expiryReminderDays?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  winBackDays?: number;

  @IsOptional()
  @IsInt()
  @Min(3)
  @Max(90)
  inactiveDays?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  automationHour?: number;
}

// ---------- WA-002: accounts, linking and consent ----------

export class CreateWhatsappAccountDto {
  @Transform(trim)
  @IsString()
  @Length(1, 60)
  label!: string;

  @IsOptional()
  @IsEnum(WhatsappProvider)
  provider?: WhatsappProvider;

  @IsOptional()
  @IsBoolean()
  isAutoSend?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  dailyLimit?: number;

  // WA-008: the branch whose automatic messages this number sends. null or absent: no branch.
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @IsUUID()
  branchId?: string | null;
}

export class UpdateWhatsappAccountDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 60)
  label?: string;

  @IsOptional()
  @IsBoolean()
  isAutoSend?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  dailyLimit?: number;

  // WA-008: the branch whose automatic messages this number sends; null removes it.
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @IsUUID()
  branchId?: string | null;
}

export class StartWhatsappLinkDto {
  @IsIn(['QR', 'PAIRING_CODE'])
  method!: 'QR' | 'PAIRING_CODE';

  // The number to pair, as staff type it. Required for PAIRING_CODE.
  @ValidateIf((o: StartWhatsappLinkDto) => o.method === 'PAIRING_CODE')
  @Transform(trim)
  @IsString()
  @Length(6, 20)
  phoneNumber?: string;
}

export class SendWhatsappTestMessageDto {
  @Transform(trim)
  @IsString()
  @Length(6, 20)
  to!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 1000)
  text!: string;
}

export class WhatsappConsentQueryDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(6, 20)
  phone?: string;

  @IsOptional()
  @IsUUID()
  memberId?: string;
}

export class SetWhatsappConsentDto {
  // One of phone or memberId; with memberId the member's phone is used.
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(6, 20)
  phone?: string;

  @IsOptional()
  @IsUUID()
  memberId?: string;

  @IsEnum(WhatsappConsentKind)
  kind!: WhatsappConsentKind;

  @IsEnum(WhatsappConsentStatus)
  status!: WhatsappConsentStatus;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_o, value) => value !== null)
  @IsString()
  @MaxLength(200)
  note?: string | null;
}

// ---------- WA-003: send queue ----------

export class CreateWhatsappMessageDto {
  @Transform(trim)
  @IsString()
  @Length(6, 20)
  to!: string;

  // Which consent the message relies on: SERVICE for a reminder or confirmation, MARKETING for an offer.
  @IsEnum(WhatsappConsentKind)
  kind!: WhatsappConsentKind;

  @Transform(trim)
  @IsString()
  @Length(1, 4096)
  text!: string;

  // The template the text was started from, kept for the log.
  @IsOptional()
  @IsUUID()
  templateId?: string;
}

export class WhatsappMessageListQueryDto {
  @IsOptional()
  @IsEnum(WhatsappMessageStatus)
  status?: WhatsappMessageStatus;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' && value !== '' ? Number(value) : value))
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export class ReleaseWhatsappMessagesDto {
  // Held or failed messages to send again; without ids every held and failed message is released.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  ids?: string[];
}

// ---------- WA-004: automatic messages ----------

export class WhatsappAutomationParamsDto {
  @IsEnum(WhatsappAutomationTrigger)
  trigger!: WhatsappAutomationTrigger;
}

export class UpdateWhatsappAutomationDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  // null clears the template, which also needs enabled false.
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @IsUUID()
  templateId?: string | null;

  // How long after the event the message becomes due, so staff can record consent first.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1440)
  delayMinutes?: number;

  // WA-006: send the member's number as a QR image with the message. Welcome message only.
  @IsOptional()
  @IsBoolean()
  attachMemberCode?: boolean;
}

// WA-007: the club's daily summary on WhatsApp.
export class UpdateWhatsappDailySummaryDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  // Local hour (WhatsApp settings time zone) from which the summary of the day before is sent.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  hour?: number;

  // The staff members who receive it; replaces the whole list.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  userIds?: string[];
}
