import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import { SaveGuideDto } from "./guides.dto";
import type { GuideResponse, GuidesResponse } from "./guides.response";
import { GuidesService } from "./guides.service";

// SMALL-01. Every staff member reads the library; one club has one library, so writing it is an organization-level right.
@Controller("guides")
export class GuidesController {
  constructor(private readonly guides: GuidesService) {}

  @Get()
  list(@CurrentStaff() staff: StaffContext): Promise<GuidesResponse> {
    return this.guides.list(staff);
  }

  @Post()
  @RequirePermission("guide.manage", { scope: "org" })
  create(
    @CurrentStaff() staff: StaffContext,
    @Body() dto: SaveGuideDto,
  ): Promise<GuideResponse> {
    return this.guides.create(staff, dto);
  }

  @Put(":id")
  @RequirePermission("guide.manage", { scope: "org" })
  update(
    @CurrentStaff() staff: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SaveGuideDto,
  ): Promise<GuideResponse> {
    return this.guides.update(staff, id, dto);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission("guide.manage", { scope: "org" })
  remove(@Param("id", ParseUUIDPipe) id: string): Promise<void> {
    return this.guides.remove(id);
  }
}
