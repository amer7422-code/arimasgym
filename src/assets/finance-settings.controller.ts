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
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import {
  AssetBranchDto,
  CreateAssetCategoryDto,
  UpdateAssetCategoryDto,
  UpdateFinanceSettingsDto,
} from "./assets.dto";
import type {
  AssetCategoryResponse,
  FinanceSettingsResponse,
} from "./assets.response";
import { FinanceSettingsService } from "./finance-settings.service";

// FIN-PAGES-01: Settings > Finance > Assets and budgets.
@Controller("finance-settings")
export class FinanceSettingsController {
  constructor(private readonly settings: FinanceSettingsService) {}

  @Get()
  @RequirePermission("finance.settings.manage", { scope: "org" })
  get(
    @CurrentStaff() actor: StaffContext,
    @Query() q: AssetBranchDto,
  ): Promise<FinanceSettingsResponse> {
    return this.settings.settings(actor, q.branchId);
  }

  @Put()
  @RequirePermission("finance.settings.manage", { scope: "org" })
  update(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: UpdateFinanceSettingsDto,
  ): Promise<FinanceSettingsResponse> {
    return this.settings.update(actor, dto);
  }

  @Get("asset-categories")
  @RequirePermission("finance.settings.manage", { scope: "org" })
  categories(): Promise<AssetCategoryResponse[]> {
    return this.settings.categories();
  }

  @Post("asset-categories")
  @RequirePermission("finance.settings.manage", { scope: "org" })
  createCategory(
    @Body() dto: CreateAssetCategoryDto,
  ): Promise<AssetCategoryResponse> {
    return this.settings.createCategory(dto);
  }

  @Patch("asset-categories/:id")
  @RequirePermission("finance.settings.manage", { scope: "org" })
  updateCategory(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateAssetCategoryDto,
  ): Promise<AssetCategoryResponse> {
    return this.settings.updateCategory(id, dto);
  }
}
