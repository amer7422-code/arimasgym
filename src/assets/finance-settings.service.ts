import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type AssetCategory } from "@prisma/client";
import { loadBranch, type Db } from "../accounting/accounting.common";
import { AuditService } from "../audit/audit.service";
import { assertBranch, type StaffContext } from "../auth/staff-scope";
import { fmt, toMoney, ZERO } from "../common/money";
import { PrismaService } from "../prisma/prisma.service";
import type {
  CreateAssetCategoryDto,
  UpdateAssetCategoryDto,
  UpdateFinanceSettingsDto,
} from "./assets.dto";
import type {
  AssetCategoryResponse,
  FinanceSettingsResponse,
} from "./assets.response";

// FIN-PAGES-01: what a branch decides once for its assets and its budgets, and the kinds of assets of the whole club.

export interface FinanceSettingsValues {
  assetMinCost: Prisma.Decimal;
  budgetWarnPercent: number;
}

export const DEFAULT_FINANCE_SETTINGS: FinanceSettingsValues = {
  assetMinCost: ZERO,
  budgetWarnPercent: 80,
};

export async function loadFinanceSettings(
  db: Db,
  branchId: string,
): Promise<FinanceSettingsValues> {
  const row = await db.financeSettings.findUnique({ where: { branchId } });
  return row ?? DEFAULT_FINANCE_SETTINGS;
}

export function assetCategoryView(row: AssetCategory): AssetCategoryResponse {
  return {
    id: row.id,
    nameAr: row.nameAr,
    nameEn: row.nameEn,
    lifeMonths: row.lifeMonths,
    isActive: row.isActive,
  };
}

export const CATEGORY_ORDER = [
  { sortOrder: "asc" },
  { nameAr: "asc" },
] satisfies Prisma.AssetCategoryOrderByWithRelationInput[];

@Injectable()
export class FinanceSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async settings(
    actor: StaffContext,
    branchId: string,
  ): Promise<FinanceSettingsResponse> {
    assertBranch(actor, branchId);
    return this.view(this.prisma, branchId);
  }

  async update(
    actor: StaffContext,
    dto: UpdateFinanceSettingsDto,
  ): Promise<FinanceSettingsResponse> {
    assertBranch(actor, dto.branchId);
    return this.prisma.$transaction(async (tx) => {
      const before = await this.view(tx, dto.branchId);
      const data = {
        ...(dto.assetMinCost !== undefined
          ? { assetMinCost: toMoney(dto.assetMinCost) }
          : {}),
        ...(dto.budgetWarnPercent !== undefined
          ? { budgetWarnPercent: dto.budgetWarnPercent }
          : {}),
        updatedById: actor.userId,
      };
      await tx.financeSettings.upsert({
        where: { branchId: dto.branchId },
        create: { branchId: dto.branchId, ...data },
        update: data,
      });
      const after = await this.view(tx, dto.branchId);
      await this.audit.record(
        {
          action: "FINANCE_SETTINGS_UPDATED",
          entity: "finance_settings",
          entityId: dto.branchId,
          branchId: dto.branchId,
          data: { before: { ...before }, after: { ...after } },
        },
        tx,
      );
      return after;
    });
  }

  async categories(): Promise<AssetCategoryResponse[]> {
    const rows = await this.prisma.assetCategory.findMany({
      orderBy: CATEGORY_ORDER,
    });
    return rows.map(assetCategoryView);
  }

  async createCategory(
    dto: CreateAssetCategoryDto,
  ): Promise<AssetCategoryResponse> {
    return this.prisma.$transaction(async (tx) => {
      const last = await tx.assetCategory.aggregate({
        _max: { sortOrder: true },
      });
      const row = await tx.assetCategory.create({
        data: {
          nameAr: dto.nameAr,
          nameEn: dto.nameEn || null,
          lifeMonths: dto.lifeMonths ?? null,
          sortOrder: (last._max.sortOrder ?? 0) + 10,
        },
      });
      await this.audit.record(
        {
          action: "ASSET_CATEGORY_CREATED",
          entity: "asset_category",
          entityId: row.id,
          data: { ...assetCategoryView(row) },
        },
        tx,
      );
      return assetCategoryView(row);
    });
  }

  // A kind is switched off, never deleted: its assets keep their name. Other years of use count for the assets added from now
  // on.
  async updateCategory(
    id: string,
    dto: UpdateAssetCategoryDto,
  ): Promise<AssetCategoryResponse> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.assetCategory.findUnique({ where: { id } });
      if (!before) throw new NotFoundException("Asset category not found");
      const row = await tx.assetCategory.update({
        where: { id },
        data: {
          ...(dto.nameAr !== undefined ? { nameAr: dto.nameAr } : {}),
          ...(dto.nameEn !== undefined ? { nameEn: dto.nameEn || null } : {}),
          ...(dto.lifeMonths !== undefined
            ? { lifeMonths: dto.lifeMonths }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await this.audit.record(
        {
          action: "ASSET_CATEGORY_UPDATED",
          entity: "asset_category",
          entityId: id,
          data: {
            before: { ...assetCategoryView(before) },
            after: { ...assetCategoryView(row) },
          },
        },
        tx,
      );
      return assetCategoryView(row);
    });
  }

  private async view(
    db: Db,
    branchId: string,
  ): Promise<FinanceSettingsResponse> {
    const [branch, settings] = await Promise.all([
      loadBranch(db, branchId),
      loadFinanceSettings(db, branchId),
    ]);
    return {
      branchId: branch.id,
      currency: branch.currency,
      assetMinCost: fmt(settings.assetMinCost),
      budgetWarnPercent: settings.budgetWarnPercent,
    };
  }
}
