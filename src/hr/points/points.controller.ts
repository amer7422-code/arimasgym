import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../../auth/decorators";
import type { StaffContext } from "../../auth/staff-scope";
import {
  GiveAwardDto,
  PointsHistoryQueryDto,
  PointsMonthQueryDto,
  SavePointRulesDto,
} from "./points.dto";
import type {
  PointRulesResponse,
  PointsHistoryResponse,
  PointsMonthResponse,
} from "./points.response";
import { PointsService } from "./points.service";

// POINTS-01. The two reading routes give an employee their own points and whoever holds hr.points.read everybody's, which one
// permission on a route cannot say, so they ask for a staff account and PointsService decides. A staff app needs only these.
@Controller("hr/points")
export class PointsController {
  constructor(private readonly points: PointsService) {}

  @Get()
  month(
    @CurrentStaff() actor: StaffContext,
    @Query() q: PointsMonthQueryDto,
  ): Promise<PointsMonthResponse> {
    return this.points.month(actor, q);
  }

  @Get("one")
  history(
    @CurrentStaff() actor: StaffContext,
    @Query() q: PointsHistoryQueryDto,
  ): Promise<PointsHistoryResponse> {
    return this.points.history(actor, q);
  }

  @Get("rules")
  @RequirePermission("hr.points.rules", { scope: "org" })
  rules(): Promise<PointRulesResponse> {
    return this.points.rules();
  }

  @Put("rules")
  @RequirePermission("hr.points.rules", { scope: "org" })
  saveRules(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: SavePointRulesDto,
  ): Promise<PointRulesResponse> {
    return this.points.saveRules(actor, dto);
  }

  @Post("awards")
  @RequirePermission("hr.points.give", { scope: "branch" })
  give(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: GiveAwardDto,
  ): Promise<PointsMonthResponse> {
    return this.points.give(actor, dto);
  }

  @Post("awards/:id/cancel")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("hr.points.give", { scope: "branch" })
  cancel(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<PointsMonthResponse> {
    return this.points.cancel(actor, id);
  }
}
