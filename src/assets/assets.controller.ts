import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import { Idempotent } from "../common/idempotency";
import {
  AddAssetDto,
  AddMaintenanceDto,
  AssetBranchDto,
  AssetExpensesDto,
  AssetReasonDto,
  DisposeAssetDto,
  ListAssetsDto,
  PostDepreciationDto,
  UpdateAssetDto,
  UpdateMaintenanceDto,
} from "./assets.dto";
import type {
  AssetDetailResponse,
  AssetExpenseResponse,
  AssetOptionsResponse,
  AssetPageResponse,
  AssetResponse,
  DepreciationResponse,
} from "./assets.response";
import { AssetsService } from "./assets.service";
import { DepreciationService } from "./depreciation.service";

// FIN-PAGES-01: the assets of a branch and their depreciation. Every step has its own permission, and the services check it
// again for the asset's own branch.
@Controller("assets")
export class AssetsController {
  constructor(
    private readonly assets: AssetsService,
    private readonly months: DepreciationService,
  ) {}

  @Get()
  @RequirePermission("asset.read", { scope: "branch" })
  list(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ListAssetsDto,
  ): Promise<AssetPageResponse> {
    return this.assets.list(actor, q);
  }

  @Get("options")
  @RequirePermission("asset.read", { scope: "branch" })
  options(
    @CurrentStaff() actor: StaffContext,
    @Query() q: AssetBranchDto,
  ): Promise<AssetOptionsResponse> {
    return this.assets.options(actor, q.branchId);
  }

  @Get("expenses")
  @RequirePermission("asset.manage", "expense.read", { scope: "branch" })
  expenses(
    @CurrentStaff() actor: StaffContext,
    @Query() q: AssetExpensesDto,
  ): Promise<AssetExpenseResponse[]> {
    return this.assets.expenses(actor, q);
  }

  @Get("depreciation")
  @RequirePermission("asset.read", { scope: "branch" })
  depreciation(
    @CurrentStaff() actor: StaffContext,
    @Query() q: AssetBranchDto,
  ): Promise<DepreciationResponse> {
    return this.months.read(actor, q.branchId);
  }

  @Post("depreciation")
  @HttpCode(200)
  @Idempotent()
  @RequirePermission("asset.read", "asset.depreciate", { scope: "branch" })
  postDepreciation(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: PostDepreciationDto,
  ): Promise<DepreciationResponse> {
    return this.months.post(actor, dto);
  }

  @Post("depreciation/:id/reverse")
  @HttpCode(200)
  @Idempotent()
  @RequirePermission("asset.depreciate", { scope: "branch" })
  reverseDepreciation(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AssetReasonDto,
  ): Promise<DepreciationResponse> {
    return this.months.reverse(actor, id, dto.reason);
  }

  @Get(":id")
  @RequirePermission("asset.read", { scope: "branch" })
  get(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<AssetDetailResponse> {
    return this.assets.get(actor, id);
  }

  @Post()
  @Idempotent()
  @RequirePermission("asset.read", "asset.manage", { scope: "branch" })
  add(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: AddAssetDto,
  ): Promise<AssetResponse> {
    return this.assets.add(actor, dto);
  }

  @Patch(":id")
  @RequirePermission("asset.manage", { scope: "branch" })
  update(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateAssetDto,
  ): Promise<AssetResponse> {
    return this.assets.update(actor, id, dto);
  }

  // Written down by mistake; nothing is deleted.
  @Post(":id/remove")
  @HttpCode(200)
  @Idempotent()
  @RequirePermission("asset.manage", { scope: "branch" })
  remove(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AssetReasonDto,
  ): Promise<AssetResponse> {
    return this.assets.remove(actor, id, dto.reason);
  }

  @Post(":id/maintenance")
  @Idempotent()
  @RequirePermission("asset.read", "asset.manage", { scope: "branch" })
  addMaintenance(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AddMaintenanceDto,
  ): Promise<AssetDetailResponse> {
    return this.assets.addMaintenance(actor, id, dto);
  }

  @Patch(":id/maintenance/:maintenanceId")
  @RequirePermission("asset.read", "asset.manage", { scope: "branch" })
  updateMaintenance(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("maintenanceId", ParseUUIDPipe) maintenanceId: string,
    @Body() dto: UpdateMaintenanceDto,
  ): Promise<AssetDetailResponse> {
    return this.assets.updateMaintenance(actor, id, maintenanceId, dto);
  }

  @Post(":id/dispose")
  @HttpCode(200)
  @Idempotent()
  @RequirePermission("asset.dispose", { scope: "branch" })
  dispose(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: DisposeAssetDto,
  ): Promise<AssetResponse> {
    return this.assets.dispose(actor, id, dto);
  }

  @Post(":id/disposal/reverse")
  @HttpCode(200)
  @Idempotent()
  @RequirePermission("asset.dispose", { scope: "branch" })
  undoDisposal(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AssetReasonDto,
  ): Promise<AssetResponse> {
    return this.assets.undoDisposal(actor, id, dto.reason);
  }
}
