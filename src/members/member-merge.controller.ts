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
import {
  DismissDuplicateDto,
  DuplicatesQueryDto,
  ExportMembersQueryDto,
  MemberPairDto,
  MergeMembersDto,
  OverlapsQueryDto,
} from "./member-merge.dto";
import type {
  DuplicatesResponse,
  MembersExportResponse,
  MergePreviewResponse,
  MergeResponse,
  OverlapsResponse,
} from "./member-merge.response";
import { MemberMergeService } from "./member-merge.service";

// SMALL-01. Registered before MembersController: its GET members/:id would otherwise take these paths.
@Controller("members")
export class MemberMergeController {
  constructor(private readonly merging: MemberMergeService) {}

  @Get("duplicates")
  @RequirePermission("member.merge", { scope: "branch" })
  duplicates(
    @CurrentStaff() staff: StaffContext,
    @Query() query: DuplicatesQueryDto,
  ): Promise<DuplicatesResponse> {
    return this.merging.duplicates(staff, query.branchId);
  }

  @Post("duplicates/dismiss")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("member.merge", { scope: "branch" })
  dismiss(
    @CurrentStaff() staff: StaffContext,
    @Body() dto: DismissDuplicateDto,
  ): Promise<{ dismissed: boolean }> {
    return this.merging.dismiss(staff, dto);
  }

  @Get("merge-preview")
  @RequirePermission("member.merge", { scope: "branch" })
  preview(
    @CurrentStaff() staff: StaffContext,
    @Query() query: MemberPairDto,
  ): Promise<MergePreviewResponse> {
    return this.merging.preview(staff, query);
  }

  @Post("merge")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("member.merge", { scope: "branch" })
  merge(
    @CurrentStaff() staff: StaffContext,
    @Body() dto: MergeMembersDto,
  ): Promise<MergeResponse> {
    return this.merging.merge(staff, dto);
  }

  // Two subscriptions of one member on the same days.
  @Get("subscription-overlaps")
  @RequirePermission("member.read", { scope: "branch" })
  overlaps(
    @CurrentStaff() staff: StaffContext,
    @Query() query: OverlapsQueryDto,
  ): Promise<OverlapsResponse> {
    return this.merging.overlaps(staff, query.branchId);
  }

  @Get("export")
  @RequirePermission("member.export", { scope: "branch" })
  export(
    @CurrentStaff() staff: StaffContext,
    @Query() query: ExportMembersQueryDto,
  ): Promise<MembersExportResponse> {
    return this.merging.export(staff, query);
  }
}
