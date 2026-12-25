import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { CatalogStatus, Prisma } from "@prisma/client";
import {
  assertBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import {
  addDays,
  daysBetween,
  isDateString,
  localMidnightUtc,
} from "../common/dates";
import { fmt, ZERO } from "../common/money";
import { PrismaService } from "../prisma/prisma.service";
import type { ProductProfitQueryDto } from "./inventory.dto";
import {
  formatCost,
  formatQuantity,
  stockSummary,
  type StockSummary,
} from "./inventory.rules";

export interface StockUnit {
  unitId: string;
  nameAr: string;
  nameEn: string;
  /** How many base units one of it holds; 1 for the base unit itself. */
  factor: string;
}

export interface StockOverviewRow {
  productId: string;
  name: string;
  code: string | null;
  category: { id: string; name: string } | null;
  currency: string;
  price: string;
  unit: { id: string; nameAr: string; nameEn: string };
  /** The base unit first, then the product's other units that are bought in. */
  purchaseUnits: StockUnit[];
  /** Null while the product's stock is not tracked. */
  stock: StockSummary | null;
  /** Null without stock.cost.read, and when the cost is not known. */
  costPrice: string | null;
  value: string | null;
}

export interface StockOverviewResponse {
  /** The branch's currency; a new purchase is in it. */
  currency: string;
  /** Whether the reader may see costs. Without it costPrice, value and totals are null. */
  costs: boolean;
  rows: StockOverviewRow[];
  /** More products than one answer carries. */
  truncated: boolean;
  totals:
    | {
        currency: string;
        value: string;
        saleValue: string;
        withoutCost: number;
      }[]
    | null;
}

export interface ProductProfitRow {
  productId: string;
  name: string;
  currency: string;
  quantity: string;
  revenue: string;
  /** Null when some of the goods were sold before their cost was known. */
  cost: string | null;
  profit: string | null;
}

export interface ProductProfitResponse {
  rows: ProductProfitRow[];
  /** cost and profit add up only the products whose cost is known; revenueWithoutCost is the rest. */
  totals: {
    currency: string;
    revenue: string;
    cost: string;
    profit: string;
    revenueWithoutCost: string;
    losses: string;
  }[];
}

const PRODUCT_LIMIT = 1000;
const MAX_DAYS = 366;

// INV-01: what is on the shelves and what it earned. Reads only.
@Injectable()
export class StockReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(
    staff: StaffContext,
    branchId: string,
  ): Promise<StockOverviewResponse> {
    assertBranch(staff, branchId);
    const branch = await this.branch(branchId);
    const costs = hasPermission(staff, "stock.cost.read", branchId);
    const products = await this.prisma.product.findMany({
      where: { branchId, status: CatalogStatus.ACTIVE },
      select: {
        id: true,
        name: true,
        code: true,
        price: true,
        currency: true,
        stock: true,
        category: { select: { id: true, name: true } },
        baseUnit: { select: { id: true, nameAr: true, nameEn: true } },
        unitOptions: {
          where: { forPurchase: true },
          select: {
            factor: true,
            unit: { select: { id: true, nameAr: true, nameEn: true } },
          },
        },
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: PRODUCT_LIMIT + 1,
    });
    const totals = new Map<
      string,
      { value: Prisma.Decimal; saleValue: Prisma.Decimal; withoutCost: number }
    >();
    const rows = products.slice(0, PRODUCT_LIMIT).map((p): StockOverviewRow => {
      const cost = costs ? (p.stock?.costPrice ?? null) : null;
      const value =
        p.stock && cost !== null ? p.stock.quantity.times(cost) : null;
      if (costs && p.stock) {
        const total = totals.get(p.currency) ?? {
          value: ZERO,
          saleValue: ZERO,
          withoutCost: 0,
        };
        totals.set(p.currency, {
          value: total.value.plus(value ?? ZERO),
          saleValue: total.saleValue.plus(p.stock.quantity.times(p.price)),
          withoutCost:
            total.withoutCost +
            (cost === null && p.stock.quantity.gt(0) ? 1 : 0),
        });
      }
      return {
        productId: p.id,
        name: p.name,
        code: p.code,
        category: p.category,
        currency: p.currency,
        price: fmt(p.price),
        unit: p.baseUnit,
        purchaseUnits: [
          {
            unitId: p.baseUnit.id,
            nameAr: p.baseUnit.nameAr,
            nameEn: p.baseUnit.nameEn,
            factor: "1",
          },
          ...p.unitOptions.map((o) => ({
            unitId: o.unit.id,
            nameAr: o.unit.nameAr,
            nameEn: o.unit.nameEn,
            factor: formatQuantity(o.factor),
          })),
        ],
        stock: p.stock ? stockSummary(p.stock) : null,
        costPrice: cost === null ? null : formatCost(cost),
        value: value === null ? null : fmt(value),
      };
    });
    return {
      currency: branch.currency,
      costs,
      rows,
      truncated: products.length > PRODUCT_LIMIT,
      totals: costs
        ? [...totals].map(([currency, t]) => ({
            currency,
            value: fmt(t.value),
            saleValue: fmt(t.saleValue),
            withoutCost: t.withoutCost,
          }))
        : null,
    };
  }

  // Sales of the period that were not cancelled: what they brought in after discounts, less what the goods cost when
  // they were sold (kept on each SALE movement).
  async profit(
    staff: StaffContext,
    query: ProductProfitQueryDto,
  ): Promise<ProductProfitResponse> {
    assertBranch(staff, query.branchId);
    if (!isDateString(query.from) || !isDateString(query.to))
      throw new BadRequestException("from and to must be real dates");
    const days = daysBetween(query.from, query.to);
    if (days < 0) throw new BadRequestException("from must not be after to");
    if (days >= MAX_DAYS)
      throw new BadRequestException(`Choose at most ${MAX_DAYS} days`);
    const branch = await this.branch(query.branchId);
    const start = localMidnightUtc(query.from, branch.timezone);
    const end = localMidnightUtc(addDays(query.to, 1), branch.timezone);
    const [sold, costs, losses] = await Promise.all([
      this.prisma.$queryRaw<
        {
          product_id: string;
          currency: string;
          quantity: Prisma.Decimal;
          revenue: Prisma.Decimal;
        }[]
      >`
        SELECT l.product_id, i.currency, SUM(l.quantity) AS quantity, SUM(l.net_amount) AS revenue
        FROM pos_sales s JOIN invoices i ON i.pos_sale_id = s.id JOIN invoice_lines l ON l.invoice_id = i.id
        WHERE s.branch_id = ${query.branchId}::uuid AND s.status = 'COMPLETED' AND l.product_id IS NOT NULL
          AND s.created_at >= ${start} AND s.created_at < ${end}
        GROUP BY l.product_id, i.currency`,
      this.prisma.$queryRaw<
        { product_id: string; quantity: Prisma.Decimal; cost: Prisma.Decimal }[]
      >`
        SELECT m.product_id, SUM(-m.delta) AS quantity, SUM(-m.delta * m.unit_cost) AS cost
        FROM stock_movements m JOIN pos_sales s ON s.id = m.pos_sale_id
        WHERE s.branch_id = ${query.branchId}::uuid AND s.status = 'COMPLETED' AND m.reason = 'SALE' AND m.unit_cost IS NOT NULL
          AND s.created_at >= ${start} AND s.created_at < ${end}
        GROUP BY m.product_id`,
      this.prisma.$queryRaw<{ currency: string; amount: Prisma.Decimal }[]>`
        SELECT p.currency, SUM(-m.delta * m.unit_cost) AS amount
        FROM stock_movements m JOIN products p ON p.id = m.product_id
        WHERE m.branch_id = ${query.branchId}::uuid AND m.reason IN ('DAMAGED', 'EXPIRED', 'LOST') AND m.unit_cost IS NOT NULL
          AND m.created_at >= ${start} AND m.created_at < ${end}
        GROUP BY p.currency`,
    ]);
    const products = await this.prisma.product.findMany({
      where: { id: { in: sold.map((s) => s.product_id) } },
      select: { id: true, name: true },
    });
    const names = new Map(products.map((p) => [p.id, p.name]));
    const costed = new Map(
      costs.map((c) => [
        c.product_id,
        {
          quantity: new Prisma.Decimal(c.quantity),
          cost: new Prisma.Decimal(c.cost),
        },
      ]),
    );
    const totals = new Map<
      string,
      {
        revenue: Prisma.Decimal;
        cost: Prisma.Decimal;
        profit: Prisma.Decimal;
        revenueWithoutCost: Prisma.Decimal;
        losses: Prisma.Decimal;
      }
    >();
    const total = (currency: string) => {
      const row = totals.get(currency) ?? {
        revenue: ZERO,
        cost: ZERO,
        profit: ZERO,
        revenueWithoutCost: ZERO,
        losses: ZERO,
      };
      totals.set(currency, row);
      return row;
    };
    const rows = sold.map((s): ProductProfitRow => {
      const quantity = new Prisma.Decimal(s.quantity);
      const revenue = new Prisma.Decimal(s.revenue);
      const known = costed.get(s.product_id);
      const cost = known && known.quantity.gte(quantity) ? known.cost : null;
      const sums = total(s.currency);
      sums.revenue = sums.revenue.plus(revenue);
      if (cost === null)
        sums.revenueWithoutCost = sums.revenueWithoutCost.plus(revenue);
      else {
        sums.cost = sums.cost.plus(cost);
        sums.profit = sums.profit.plus(revenue.minus(cost));
      }
      return {
        productId: s.product_id,
        name: names.get(s.product_id) ?? "",
        currency: s.currency,
        quantity: formatQuantity(quantity),
        revenue: fmt(revenue),
        cost: cost === null ? null : fmt(cost),
        profit: cost === null ? null : fmt(revenue.minus(cost)),
      };
    });
    for (const loss of losses)
      total(loss.currency).losses = new Prisma.Decimal(loss.amount);
    return {
      rows: rows.sort(
        (a, b) =>
          Number(b.revenue) - Number(a.revenue) || a.name.localeCompare(b.name),
      ),
      totals: [...totals].map(([currency, t]) => ({
        currency,
        revenue: fmt(t.revenue),
        cost: fmt(t.cost),
        profit: fmt(t.profit),
        revenueWithoutCost: fmt(t.revenueWithoutCost),
        losses: fmt(t.losses),
      })),
    };
  }

  private async branch(
    id: string,
  ): Promise<{ currency: string; timezone: string }> {
    const branch = await this.prisma.branch.findUnique({
      where: { id },
      select: { currency: true, timezone: true },
    });
    if (!branch) throw new NotFoundException("Branch not found");
    return branch;
  }
}
