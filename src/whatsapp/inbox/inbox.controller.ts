import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../../auth/decorators";
import type { StaffContext } from "../../auth/staff-scope";
import {
  InboxListQueryDto,
  InboxReplyDto,
  InboxThreadQueryDto,
  UpdateConversationDto,
  UpdateInboxSettingsDto,
} from "./inbox.dto";
import type {
  InboxListResponse,
  InboxSettingsResponse,
  InboxThreadResponse,
} from "./inbox.response";
import { WhatsappInboxService } from "./inbox.service";

// WA-010: the WhatsApp inbox, branch by branch.
@Controller("whatsapp/inbox")
export class WhatsappInboxController {
  constructor(private readonly inbox: WhatsappInboxService) {}

  @Get()
  @RequirePermission("whatsapp.inbox.read", { scope: "branch" })
  list(
    @CurrentStaff() actor: StaffContext,
    @Query() q: InboxListQueryDto,
  ): Promise<InboxListResponse> {
    return this.inbox.list(actor, q);
  }

  @Get("settings")
  @RequirePermission("whatsapp.settings.manage", { scope: "org" })
  settings(): Promise<InboxSettingsResponse> {
    return this.inbox.getSettings();
  }

  @Put("settings")
  @RequirePermission("whatsapp.settings.manage", { scope: "org" })
  saveSettings(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: UpdateInboxSettingsDto,
  ): Promise<InboxSettingsResponse> {
    return this.inbox.saveSettings(actor, dto);
  }

  @Get(":id")
  @RequirePermission("whatsapp.inbox.read", { scope: "branch" })
  thread(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() q: InboxThreadQueryDto,
  ): Promise<InboxThreadResponse> {
    return this.inbox.thread(actor, id, q);
  }

  @Patch(":id")
  @RequirePermission("whatsapp.inbox.reply", { scope: "branch" })
  update(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateConversationDto,
  ): Promise<InboxThreadResponse> {
    return this.inbox.update(actor, id, dto);
  }

  @Post(":id/messages")
  @RequirePermission("whatsapp.inbox.reply", { scope: "branch" })
  reply(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: InboxReplyDto,
  ): Promise<InboxThreadResponse> {
    return this.inbox.reply(actor, id, dto);
  }
}
