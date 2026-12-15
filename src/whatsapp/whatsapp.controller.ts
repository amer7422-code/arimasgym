import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { CreateWhatsappTemplateDto, TemplateListQueryDto, UpdateWhatsappSettingsDto, UpdateWhatsappTemplateDto } from './whatsapp.dto';
import type {
  LoadDefaultTemplatesResponse,
  WhatsappPlaceholderResponse,
  WhatsappSettingsResponse,
  WhatsappTemplateListResponse,
  WhatsappTemplateResponse,
} from './whatsapp.response';
import { WhatsappService } from './whatsapp.service';

// WA-001 phase 1. Organization-wide; OWNER only by default. No route sends a message.

@Controller('whatsapp/templates')
export class WhatsappTemplatesController {
  constructor(private readonly whatsapp: WhatsappService) {}

  @Get()
  @RequirePermission('whatsapp.template.manage', { scope: 'org' })
  list(@Query() query: TemplateListQueryDto): Promise<WhatsappTemplateListResponse> {
    return this.whatsapp.listTemplates(query);
  }

  @Get('placeholders')
  @RequirePermission('whatsapp.template.manage', { scope: 'org' })
  placeholders(): WhatsappPlaceholderResponse[] {
    return this.whatsapp.listPlaceholders();
  }

  @Post()
  @RequirePermission('whatsapp.template.manage', { scope: 'org' })
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateWhatsappTemplateDto): Promise<WhatsappTemplateResponse> {
    return this.whatsapp.createTemplate(staff, dto);
  }

  @Post('defaults')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('whatsapp.template.manage', { scope: 'org' })
  loadDefaults(@CurrentStaff() staff: StaffContext): Promise<LoadDefaultTemplatesResponse> {
    return this.whatsapp.loadDefaultTemplates(staff);
  }

  @Get(':id')
  @RequirePermission('whatsapp.template.manage', { scope: 'org' })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<WhatsappTemplateResponse> {
    return this.whatsapp.getTemplate(id);
  }

  @Patch(':id')
  @RequirePermission('whatsapp.template.manage', { scope: 'org' })
  update(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWhatsappTemplateDto): Promise<WhatsappTemplateResponse> {
    return this.whatsapp.updateTemplate(staff, id, dto);
  }

  @Post(':id/duplicate')
  @RequirePermission('whatsapp.template.manage', { scope: 'org' })
  duplicate(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<WhatsappTemplateResponse> {
    return this.whatsapp.duplicateTemplate(staff, id);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('whatsapp.template.manage', { scope: 'org' })
  archive(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<WhatsappTemplateResponse> {
    return this.whatsapp.archiveTemplate(staff, id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('whatsapp.template.manage', { scope: 'org' })
  restore(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<WhatsappTemplateResponse> {
    return this.whatsapp.restoreTemplate(staff, id);
  }
}

@Controller('whatsapp/settings')
export class WhatsappSettingsController {
  constructor(private readonly whatsapp: WhatsappService) {}

  @Get()
  @RequirePermission('whatsapp.settings.manage', { scope: 'org' })
  get(): Promise<WhatsappSettingsResponse> {
    return this.whatsapp.getSettings();
  }

  @Put()
  @RequirePermission('whatsapp.settings.manage', { scope: 'org' })
  update(@CurrentStaff() staff: StaffContext, @Body() dto: UpdateWhatsappSettingsDto): Promise<WhatsappSettingsResponse> {
    return this.whatsapp.updateSettings(staff, dto);
  }
}
