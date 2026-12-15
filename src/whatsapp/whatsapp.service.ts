import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type WhatsappSettings, type WhatsappTemplate } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { StaffContext } from '../auth/staff-scope';
import { isValidTimeZone } from '../common/dates';
import { APP_ENV } from '../config/env.module';
import type { AppEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { DEFAULT_TEMPLATES } from './default-templates';
import { CATEGORY_SOURCES, PLACEHOLDERS, placeholderAllowed, templateProblems } from './placeholders';
import { AUTOMATION_TIMING_DEFAULTS, DEFAULT_SEND_RULES } from './send-rules';
import { DEFAULT_STOP_KEYWORDS } from './stop-words';
import type { CreateWhatsappTemplateDto, TemplateListQueryDto, UpdateWhatsappSettingsDto, UpdateWhatsappTemplateDto } from './whatsapp.dto';
import type {
  LoadDefaultTemplatesResponse,
  WhatsappPlaceholderResponse,
  WhatsappSettingsResponse,
  WhatsappTemplateListResponse,
  WhatsappTemplateResponse,
} from './whatsapp.response';

type Tx = Prisma.TransactionClient;

const SETTINGS_ID = 1;
const CATEGORIES = Object.keys(CATEGORY_SOURCES) as (keyof typeof CATEGORY_SOURCES)[];

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function toResponse(row: WhatsappTemplate): WhatsappTemplateResponse {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    body: row.body,
    defaultKey: row.defaultKey,
    providerTemplateName: row.providerTemplateName,
    language: row.language,
    mediaType: row.mediaType,
    headerVariables: row.headerVariables,
    bodyVariables: row.bodyVariables,
    characterCount: [...row.body].length,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function assertValid(draft: Parameters<typeof templateProblems>[0]): void {
  const problems = templateProblems(draft);
  if (problems.length > 0) throw new BadRequestException({ message: problems, error: 'Bad Request' });
}

// A name not yet used by a live template: the base, then "base (2)", "base (3)"... within 80 characters.
async function freeName(tx: Tx, base: string): Promise<string> {
  for (let n = 1; n <= 50; n += 1) {
    const suffix = n === 1 ? '' : ` (${n})`;
    const candidate = `${base.slice(0, 80 - suffix.length)}${suffix}`;
    const taken = await tx.whatsappTemplate.findFirst({
      where: { archivedAt: null, name: { equals: candidate, mode: 'insensitive' } },
      select: { id: true },
    });
    if (!taken) return candidate;
  }
  throw new ConflictException('Could not find a free template name');
}

// WA-001 phase 1: the template library and the WhatsApp Cloud API connection settings. Nothing here sends a
// message, calls Meta or reads member data. Every change is audited in the same transaction.
@Injectable()
export class WhatsappService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  // ---------- Placeholders ----------

  listPlaceholders(): WhatsappPlaceholderResponse[] {
    return PLACEHOLDERS.map((p) => ({ ...p, categories: CATEGORIES.filter((category) => placeholderAllowed(category, p.key)) }));
  }

  // ---------- Templates ----------

  async listTemplates(query: TemplateListQueryDto): Promise<WhatsappTemplateListResponse> {
    const where: Prisma.WhatsappTemplateWhereInput = {
      ...(query.includeArchived ? {} : { archivedAt: null }),
      ...(query.search
        ? { OR: [{ name: { contains: query.search, mode: 'insensitive' } }, { body: { contains: query.search, mode: 'insensitive' } }] }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.whatsappTemplate.findMany({ where, orderBy: [{ archivedAt: { sort: 'asc', nulls: 'first' } }, { updatedAt: 'desc' }], take: 500 }),
      this.prisma.whatsappTemplate.count({ where }),
    ]);
    return { items: rows.map(toResponse), total };
  }

  async getTemplate(id: string): Promise<WhatsappTemplateResponse> {
    const row = await this.prisma.whatsappTemplate.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Template not found');
    return toResponse(row);
  }

  async createTemplate(staff: StaffContext, dto: CreateWhatsappTemplateDto): Promise<WhatsappTemplateResponse> {
    const draft = {
      category: dto.category,
      body: dto.body,
      providerTemplateName: dto.providerTemplateName ?? null,
      headerVariables: dto.headerVariables ?? [],
      bodyVariables: dto.bodyVariables ?? [],
    };
    assertValid(draft);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.whatsappTemplate.create({
          data: {
            ...draft,
            name: dto.name,
            language: dto.language ?? 'ar',
            mediaType: dto.mediaType ?? 'NONE',
            createdById: staff.userId,
            updatedById: staff.userId,
          },
        });
        await this.record(tx, staff, 'WHATSAPP_TEMPLATE_CREATED', 'whatsapp_template', row.id, { category: row.category });
        return toResponse(row);
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('A template with this name already exists');
      throw error;
    }
  }

  async updateTemplate(staff: StaffContext, id: string, dto: UpdateWhatsappTemplateDto): Promise<WhatsappTemplateResponse> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await tx.whatsappTemplate.findUnique({ where: { id } });
        if (!current) throw new NotFoundException('Template not found');
        if (current.archivedAt) throw new ConflictException('Restore the template before editing it');
        const next = {
          category: dto.category ?? current.category,
          body: dto.body ?? current.body,
          providerTemplateName: dto.providerTemplateName === undefined ? current.providerTemplateName : dto.providerTemplateName,
          headerVariables: dto.headerVariables ?? current.headerVariables,
          bodyVariables: dto.bodyVariables ?? current.bodyVariables,
        };
        assertValid(next);
        const row = await tx.whatsappTemplate.update({
          where: { id },
          data: {
            ...next,
            name: dto.name ?? current.name,
            language: dto.language ?? current.language,
            mediaType: dto.mediaType ?? current.mediaType,
            updatedById: staff.userId,
          },
        });
        await this.record(tx, staff, 'WHATSAPP_TEMPLATE_UPDATED', 'whatsapp_template', id, { changed: Object.keys(dto) });
        return toResponse(row);
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('A template with this name already exists');
      throw error;
    }
  }

  async duplicateTemplate(staff: StaffContext, id: string): Promise<WhatsappTemplateResponse> {
    return this.prisma.$transaction(async (tx) => {
      const source = await tx.whatsappTemplate.findUnique({ where: { id } });
      if (!source) throw new NotFoundException('Template not found');
      const name = await freeName(tx, `${source.name} - نسخة`);
      // A copy is never a built-in default, and keeps the provider mapping so it can be adjusted.
      const row = await tx.whatsappTemplate.create({
        data: {
          name,
          category: source.category,
          body: source.body,
          providerTemplateName: source.providerTemplateName,
          language: source.language,
          mediaType: source.mediaType,
          headerVariables: source.headerVariables,
          bodyVariables: source.bodyVariables,
          createdById: staff.userId,
          updatedById: staff.userId,
        },
      });
      await this.record(tx, staff, 'WHATSAPP_TEMPLATE_CREATED', 'whatsapp_template', row.id, { category: row.category, duplicatedFrom: id });
      return toResponse(row);
    });
  }

  async archiveTemplate(staff: StaffContext, id: string): Promise<WhatsappTemplateResponse> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.whatsappTemplate.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Template not found');
      if (current.archivedAt) throw new ConflictException('The template is already archived');
      const row = await tx.whatsappTemplate.update({ where: { id }, data: { archivedAt: new Date(), updatedById: staff.userId } });
      await this.record(tx, staff, 'WHATSAPP_TEMPLATE_ARCHIVED', 'whatsapp_template', id, {});
      return toResponse(row);
    });
  }

  async restoreTemplate(staff: StaffContext, id: string): Promise<WhatsappTemplateResponse> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await tx.whatsappTemplate.findUnique({ where: { id } });
        if (!current) throw new NotFoundException('Template not found');
        if (!current.archivedAt) throw new ConflictException('The template is not archived');
        const row = await tx.whatsappTemplate.update({ where: { id }, data: { archivedAt: null, updatedById: staff.userId } });
        await this.record(tx, staff, 'WHATSAPP_TEMPLATE_RESTORED', 'whatsapp_template', id, {});
        return toResponse(row);
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('A live template already uses this name; rename it first');
      throw error;
    }
  }

  // Adds each built-in default that was never loaded (archived copies count as loaded). Safe to repeat.
  async loadDefaultTemplates(staff: StaffContext): Promise<LoadDefaultTemplatesResponse> {
    return this.prisma.$transaction(async (tx) => {
      const existing = new Set(
        (await tx.whatsappTemplate.findMany({ where: { defaultKey: { not: null } }, select: { defaultKey: true } })).map((r) => r.defaultKey),
      );
      let created = 0;
      for (const template of DEFAULT_TEMPLATES) {
        if (existing.has(template.key)) continue;
        assertValid({ category: template.category, body: template.body });
        await tx.whatsappTemplate.create({
          data: {
            name: await freeName(tx, template.name),
            category: template.category,
            body: template.body,
            defaultKey: template.key,
            createdById: staff.userId,
            updatedById: staff.userId,
          },
        });
        created += 1;
      }
      if (created > 0) await this.record(tx, staff, 'WHATSAPP_TEMPLATE_DEFAULTS_LOADED', 'whatsapp_template', null, { created });
      const total = await tx.whatsappTemplate.count({ where: { archivedAt: null } });
      return { created, total };
    });
  }

  // ---------- Settings ----------

  async getSettings(): Promise<WhatsappSettingsResponse> {
    const row = await this.prisma.whatsappSettings.findUnique({ where: { id: SETTINGS_ID } });
    return this.settingsResponse(row);
  }

  async updateSettings(staff: StaffContext, dto: UpdateWhatsappSettingsDto): Promise<WhatsappSettingsResponse> {
    if (dto.timezone !== undefined && !isValidTimeZone(dto.timezone)) throw new BadRequestException('timezone is not a valid IANA time zone');
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.whatsappSettings.findUnique({ where: { id: SETTINGS_ID } });
      const minGapSeconds = dto.minGapSeconds ?? before?.minGapSeconds ?? DEFAULT_SEND_RULES.minGapSeconds;
      const maxGapSeconds = dto.maxGapSeconds ?? before?.maxGapSeconds ?? DEFAULT_SEND_RULES.maxGapSeconds;
      if (minGapSeconds > maxGapSeconds) throw new BadRequestException('minGapSeconds must not be more than maxGapSeconds');
      const data = {
        defaultCountryCode: dto.defaultCountryCode,
        phoneNumberId: dto.phoneNumberId === undefined ? (before?.phoneNumberId ?? null) : dto.phoneNumberId,
        businessAccountId: dto.businessAccountId === undefined ? (before?.businessAccountId ?? null) : dto.businessAccountId,
        displayPhoneNumber: dto.displayPhoneNumber === undefined ? (before?.displayPhoneNumber ?? null) : dto.displayPhoneNumber,
        stopKeywords: dto.stopKeywords ?? before?.stopKeywords ?? [...DEFAULT_STOP_KEYWORDS],
        timezone: dto.timezone ?? before?.timezone ?? DEFAULT_SEND_RULES.timezone,
        quietStartHour: dto.quietStartHour ?? before?.quietStartHour ?? DEFAULT_SEND_RULES.quietStartHour,
        quietEndHour: dto.quietEndHour ?? before?.quietEndHour ?? DEFAULT_SEND_RULES.quietEndHour,
        minGapSeconds,
        maxGapSeconds,
        expiryReminderDays: dto.expiryReminderDays ?? before?.expiryReminderDays ?? AUTOMATION_TIMING_DEFAULTS.expiryReminderDays,
        winBackDays: dto.winBackDays ?? before?.winBackDays ?? AUTOMATION_TIMING_DEFAULTS.winBackDays,
        inactiveDays: dto.inactiveDays ?? before?.inactiveDays ?? AUTOMATION_TIMING_DEFAULTS.inactiveDays,
        automationHour: dto.automationHour ?? before?.automationHour ?? AUTOMATION_TIMING_DEFAULTS.automationHour,
        updatedById: staff.userId,
      };
      const row = await tx.whatsappSettings.upsert({ where: { id: SETTINGS_ID }, create: { id: SETTINGS_ID, ...data }, update: data });
      const changed: string[] = (
        [
          'defaultCountryCode',
          'phoneNumberId',
          'businessAccountId',
          'displayPhoneNumber',
          'timezone',
          'quietStartHour',
          'quietEndHour',
          'minGapSeconds',
          'maxGapSeconds',
          'expiryReminderDays',
          'winBackDays',
          'inactiveDays',
          'automationHour',
        ] as const
      ).filter((field) => (before?.[field] ?? null) !== row[field]);
      if ((before?.stopKeywords ?? DEFAULT_STOP_KEYWORDS).join('|') !== row.stopKeywords.join('|')) changed.push('stopKeywords');
      await this.record(tx, staff, 'WHATSAPP_SETTINGS_UPDATED', 'whatsapp_settings', String(SETTINGS_ID), { changed });
      return this.settingsResponse(row);
    });
  }

  private settingsResponse(row: WhatsappSettings | null): WhatsappSettingsResponse {
    const accessTokenConfigured = this.env.whatsappCloudTokenConfigured;
    const identified = Boolean(row?.phoneNumberId && row?.businessAccountId);
    return {
      provider: row?.provider ?? 'META_CLOUD_API',
      defaultCountryCode: row?.defaultCountryCode ?? '249',
      phoneNumberId: row?.phoneNumberId ?? null,
      businessAccountId: row?.businessAccountId ?? null,
      displayPhoneNumber: row?.displayPhoneNumber ?? null,
      stopKeywords: row?.stopKeywords ?? [...DEFAULT_STOP_KEYWORDS],
      timezone: row?.timezone ?? DEFAULT_SEND_RULES.timezone,
      quietStartHour: row?.quietStartHour ?? DEFAULT_SEND_RULES.quietStartHour,
      quietEndHour: row?.quietEndHour ?? DEFAULT_SEND_RULES.quietEndHour,
      minGapSeconds: row?.minGapSeconds ?? DEFAULT_SEND_RULES.minGapSeconds,
      maxGapSeconds: row?.maxGapSeconds ?? DEFAULT_SEND_RULES.maxGapSeconds,
      expiryReminderDays: row?.expiryReminderDays ?? AUTOMATION_TIMING_DEFAULTS.expiryReminderDays,
      winBackDays: row?.winBackDays ?? AUTOMATION_TIMING_DEFAULTS.winBackDays,
      inactiveDays: row?.inactiveDays ?? AUTOMATION_TIMING_DEFAULTS.inactiveDays,
      automationHour: row?.automationHour ?? AUTOMATION_TIMING_DEFAULTS.automationHour,
      accessTokenConfigured,
      status: identified && accessTokenConfigured ? 'CONFIGURED_NOT_CONNECTED' : 'NOT_CONFIGURED',
      sendingAvailable: false,
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }

  private async record(tx: Tx, staff: StaffContext, action: string, entity: string, entityId: string | null, data: Prisma.InputJsonValue): Promise<void> {
    await this.audit.record({ action, entity, entityId, actorUserId: staff.userId, actorRoles: staff.roles, branchId: null, data }, tx);
  }
}
