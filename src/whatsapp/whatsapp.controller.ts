import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { WhatsappAccountsService } from './accounts.service';
import { WhatsappAutomationsService } from './automations.service';
import { WhatsappConsentService } from './consent.service';
import { WhatsappDailySummaryService } from './daily-summary.service';
import { WhatsappMessagesService } from './messages.service';
import {
  CreateWhatsappAccountDto,
  CreateWhatsappMessageDto,
  CreateWhatsappTemplateDto,
  ReleaseWhatsappMessagesDto,
  SendWhatsappTestMessageDto,
  SetWhatsappConsentDto,
  StartWhatsappLinkDto,
  UpdateWhatsappAutomationDto,
  UpdateWhatsappDailySummaryDto,
  WhatsappAutomationParamsDto,
  TemplateListQueryDto,
  UpdateWhatsappAccountDto,
  UpdateWhatsappSettingsDto,
  UpdateWhatsappTemplateDto,
  WhatsappConsentQueryDto,
  WhatsappMessageListQueryDto,
} from './whatsapp.dto';
import type {
  LoadDefaultTemplatesResponse,
  WhatsappAccountListResponse,
  WhatsappAccountResponse,
  WhatsappAutomationResponse,
  WhatsappConsentResponse,
  WhatsappDailySummaryResponse,
  WhatsappLinkStateResponse,
  WhatsappMessageListResponse,
  WhatsappMessageResponse,
  WhatsappPlaceholderResponse,
  WhatsappReleaseResponse,
  WhatsappSettingsResponse,
  WhatsappTemplateListResponse,
  WhatsappTemplateResponse,
  WhatsappTestMessageResponse,
} from './whatsapp.response';
import { WhatsappService } from './whatsapp.service';

// WA-001 to WA-003. Organization-wide; OWNER only by default.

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

// WA-002: linked numbers and contact consent. OWNER only by default.

@Controller('whatsapp/accounts')
export class WhatsappAccountsController {
  constructor(private readonly accounts: WhatsappAccountsService) {}

  @Get()
  @RequirePermission('whatsapp.account.manage', { scope: 'org' })
  list(): Promise<WhatsappAccountListResponse> {
    return this.accounts.list();
  }

  @Post()
  @RequirePermission('whatsapp.account.manage', { scope: 'org' })
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateWhatsappAccountDto): Promise<WhatsappAccountResponse> {
    return this.accounts.create(staff, dto);
  }

  @Patch(':id')
  @RequirePermission('whatsapp.account.manage', { scope: 'org' })
  update(
    @CurrentStaff() staff: StaffContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateWhatsappAccountDto,
  ): Promise<WhatsappAccountResponse> {
    return this.accounts.update(staff, id, dto);
  }

  @Post(':id/link')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('whatsapp.account.manage', { scope: 'org' })
  startLink(
    @CurrentStaff() staff: StaffContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: StartWhatsappLinkDto,
  ): Promise<WhatsappLinkStateResponse> {
    return this.accounts.startLink(staff, id, dto);
  }

  @Get(':id/link')
  @RequirePermission('whatsapp.account.manage', { scope: 'org' })
  linkState(@Param('id', new ParseUUIDPipe()) id: string): Promise<WhatsappLinkStateResponse> {
    return this.accounts.linkState(id);
  }

  @Post(':id/unlink')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('whatsapp.account.manage', { scope: 'org' })
  unlink(@CurrentStaff() staff: StaffContext, @Param('id', new ParseUUIDPipe()) id: string): Promise<WhatsappAccountResponse> {
    return this.accounts.unlink(staff, id);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('whatsapp.account.manage', { scope: 'org' })
  archive(@CurrentStaff() staff: StaffContext, @Param('id', new ParseUUIDPipe()) id: string): Promise<WhatsappAccountResponse> {
    return this.accounts.archive(staff, id);
  }

  @Post(':id/test-message')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('whatsapp.account.manage', { scope: 'org' })
  sendTest(
    @CurrentStaff() staff: StaffContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SendWhatsappTestMessageDto,
  ): Promise<WhatsappTestMessageResponse> {
    return this.accounts.sendTest(staff, id, dto);
  }
}

@Controller('whatsapp/consents')
export class WhatsappConsentsController {
  constructor(private readonly consents: WhatsappConsentService) {}

  @Get()
  @RequirePermission('whatsapp.consent.manage', { scope: 'org' })
  get(@Query() query: WhatsappConsentQueryDto): Promise<WhatsappConsentResponse> {
    return this.consents.get(query);
  }

  @Put()
  @RequirePermission('whatsapp.consent.manage', { scope: 'org' })
  set(@CurrentStaff() staff: StaffContext, @Body() dto: SetWhatsappConsentDto): Promise<WhatsappConsentResponse> {
    return this.consents.set(staff, dto);
  }
}

// WA-003: the send queue. Every message waits for the automatic-send number's turn; nothing here sends at once.
@Controller('whatsapp/messages')
export class WhatsappMessagesController {
  constructor(private readonly messages: WhatsappMessagesService) {}

  @Get()
  @RequirePermission('whatsapp.message.manage', { scope: 'org' })
  list(@Query() query: WhatsappMessageListQueryDto): Promise<WhatsappMessageListResponse> {
    return this.messages.list(query);
  }

  @Post()
  @RequirePermission('whatsapp.message.manage', { scope: 'org' })
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateWhatsappMessageDto): Promise<WhatsappMessageResponse> {
    return this.messages.enqueue(staff, dto);
  }

  @Post('release')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('whatsapp.message.manage', { scope: 'org' })
  release(@CurrentStaff() staff: StaffContext, @Body() dto: ReleaseWhatsappMessagesDto): Promise<WhatsappReleaseResponse> {
    return this.messages.release(staff, dto);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('whatsapp.message.manage', { scope: 'org' })
  cancel(@CurrentStaff() staff: StaffContext, @Param('id', new ParseUUIDPipe()) id: string): Promise<WhatsappMessageResponse> {
    return this.messages.cancel(staff, id);
  }
}

// WA-004: automatic messages on events. Settings of the module, so they share whatsapp.settings.manage.
@Controller('whatsapp/automations')
export class WhatsappAutomationsController {
  constructor(private readonly automations: WhatsappAutomationsService) {}

  @Get()
  @RequirePermission('whatsapp.settings.manage', { scope: 'org' })
  list(): Promise<WhatsappAutomationResponse[]> {
    return this.automations.list();
  }

  @Put(':trigger')
  @RequirePermission('whatsapp.settings.manage', { scope: 'org' })
  update(
    @CurrentStaff() staff: StaffContext,
    @Param() params: WhatsappAutomationParamsDto,
    @Body() dto: UpdateWhatsappAutomationDto,
  ): Promise<WhatsappAutomationResponse> {
    return this.automations.update(staff, params.trigger, dto);
  }
}

// WA-007: the club's daily summary to chosen staff. A module setting, so it shares whatsapp.settings.manage.
@Controller('whatsapp/daily-summary')
export class WhatsappDailySummaryController {
  constructor(private readonly summary: WhatsappDailySummaryService) {}

  @Get()
  @RequirePermission('whatsapp.settings.manage', { scope: 'org' })
  get(): Promise<WhatsappDailySummaryResponse> {
    return this.summary.get();
  }

  @Put()
  @RequirePermission('whatsapp.settings.manage', { scope: 'org' })
  update(@CurrentStaff() staff: StaffContext, @Body() dto: UpdateWhatsappDailySummaryDto): Promise<WhatsappDailySummaryResponse> {
    return this.summary.update(staff, dto);
  }
}
