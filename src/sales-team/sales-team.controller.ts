import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import { HandoverService } from "./handover.service";
import {
  HandoverBranchDto,
  HandOverDto,
  HandoverListDto,
  SalesCardQueryDto,
  SalesTeamQueryDto,
} from "./sales-team.dto";
import type {
  HandoverListResponse,
  HandoverOptionsResponse,
  HandOverResponse,
  SalesCardResponse,
  SalesTeamResponse,
} from "./sales-team.response";
import { SalesTeamService } from "./sales-team.service";

// SALES-TEAM-01. A seller reads their own month, whoever holds sales.team.read everybody's: one permission on a route cannot
// say that, so the two reading routes ask for a staff account and SalesTeamService decides. They hold no screen of their
// own, so a staff app can use them as they are.
@Controller("sales-team")
export class SalesTeamController {
  constructor(
    private readonly sales: SalesTeamService,
    private readonly handovers: HandoverService,
  ) {}

  @Get()
  team(
    @CurrentStaff() actor: StaffContext,
    @Query() q: SalesTeamQueryDto,
  ): Promise<SalesTeamResponse> {
    return this.sales.team(actor, q);
  }

  @Get("card")
  card(
    @CurrentStaff() actor: StaffContext,
    @Query() q: SalesCardQueryDto,
  ): Promise<SalesCardResponse> {
    return this.sales.card(actor, q);
  }

  @Get("handover")
  @RequirePermission("sales.team.handover", { scope: "branch" })
  options(
    @CurrentStaff() actor: StaffContext,
    @Query() q: HandoverBranchDto,
  ): Promise<HandoverOptionsResponse> {
    return this.handovers.options(actor, q.branchId);
  }

  @Post("handover")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("sales.team.handover", { scope: "branch" })
  handOver(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: HandOverDto,
  ): Promise<HandOverResponse> {
    return this.handovers.handOver(actor, dto);
  }

  @Get("handovers")
  @RequirePermission("sales.team.handover", { scope: "branch" })
  list(
    @CurrentStaff() actor: StaffContext,
    @Query() q: HandoverListDto,
  ): Promise<HandoverListResponse> {
    return this.handovers.list(actor, q);
  }
}
