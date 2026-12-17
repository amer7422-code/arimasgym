import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CatalogStatus, Prisma, StockMovementReason } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, type StaffContext } from '../auth/staff-scope';
import { pageResult, pageWindow, type PageResult } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import type { AdjustStockDto, LowStockQueryDto, MovementListQueryDto, OpenStockDto, SetThresholdDto } from './inventory.dto';
import { checkAdjustment, formatQuantity, stockSummary, type StockSummary } from './inventory.rules';

type Tx = Prisma.TransactionClient;

export interface StockResponse extends StockSummary {
  productId: string;
  branchId: string;
  updatedAt: string;
}

export interface StockMovementResponse {
  id: string;
  reason: StockMovementReason;
  delta: string;
  balanceAfter: string;
  note: string | null;
  actor: { id: string; name: string | null };
  createdAt: string;
}

export interface LowStockItem extends StockSummary {
  productId: string;
  name: string;
}

export interface LowStockResponse {
  count: number;
  items: LowStockItem[];
}

const LOW_STOCK_LIMIT = 200;

// Inventory owns product_stocks and stock_movements and is their only writer. A balance changes only
// together with an append-only movement in the same transaction, and can never go below zero.
@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async lowStock(staff: StaffContext, query: LowStockQueryDto): Promise<LowStockResponse> {
    assertBranch(staff, query.branchId);
    const ids = await this.lowStockProductIds(this.prisma, query.branchId);
    const rows = await this.prisma.productStock.findMany({
      where: { productId: { in: ids.slice(0, LOW_STOCK_LIMIT) } },
      include: { product: { select: { name: true } } },
    });
    const items = rows
      .map((row) => ({ productId: row.productId, name: row.product.name, ...stockSummary(row) }))
      .sort((a, b) => Number(a.quantity) - Number(b.quantity) || a.name.localeCompare(b.name));
    return { count: ids.length, items };
  }

  // Active, stock-tracked products of a branch that are out of stock or at/under their threshold.
  async lowStockProductIds(db: Pick<Tx, '$queryRaw'>, branchId: string, only?: 'LOW' | 'OUT'): Promise<string[]> {
    return lowStockProductIdsIn(db, branchId, only);
  }

  async movements(staff: StaffContext, productId: string, query: MovementListQueryDto): Promise<PageResult<StockMovementResponse>> {
    const product = await this.prisma.product.findUnique({ where: { id: productId }, select: { branchId: true } });
    if (!product) throw new NotFoundException('Product not found');
    assertBranch(staff, product.branchId);
    const { page, pageSize, skip, take } = pageWindow(query);
    const [rows, total] = await Promise.all([
      this.prisma.stockMovement.findMany({ where: { productId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip, take }),
      this.prisma.stockMovement.count({ where: { productId } }),
    ]);
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(rows.map((row) => row.actorUserId))] } },
      select: { id: true, fullName: true },
    });
    const names = new Map(users.map((user) => [user.id, user.fullName]));
    return pageResult(rows.map((row) => ({
      id: row.id,
      reason: row.reason,
      delta: formatQuantity(row.delta),
      balanceAfter: formatQuantity(row.balanceAfter),
      note: row.note,
      actor: { id: row.actorUserId, name: names.get(row.actorUserId) ?? null },
      createdAt: row.createdAt.toISOString(),
    })), total, page, pageSize);
  }

  async open(staff: StaffContext, productId: string, dto: OpenStockDto): Promise<StockResponse> {
    return this.prisma.$transaction(async (tx) => {
      const product = await this.activeProduct(tx, staff, productId);
      const existing = await tx.productStock.findUnique({ where: { productId }, select: { productId: true } });
      if (existing) throw new ConflictException('Stock tracking has already started for this product');
      const quantity = new Prisma.Decimal(dto.quantity);
      const threshold = dto.lowStockThreshold === undefined || dto.lowStockThreshold === null
        ? null
        : new Prisma.Decimal(dto.lowStockThreshold);
      let stock;
      try {
        stock = await tx.productStock.create({ data: { productId, branchId: product.branchId, quantity, lowStockThreshold: threshold } });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException('Stock tracking has already started for this product');
        }
        throw error;
      }
      await tx.stockMovement.create({
        data: {
          branchId: product.branchId, productId, reason: StockMovementReason.OPENING, delta: quantity, balanceAfter: quantity,
          note: dto.note ?? null, actorUserId: staff.userId,
        },
      });
      await this.record(tx, staff, 'STOCK_OPENED', productId, product.branchId, {
        quantity: formatQuantity(quantity), lowStockThreshold: threshold === null ? null : formatQuantity(threshold),
      });
      return this.response(stock);
    });
  }

  async adjust(staff: StaffContext, productId: string, dto: AdjustStockDto): Promise<StockResponse> {
    const delta = new Prisma.Decimal(dto.delta);
    const problem = checkAdjustment(dto.reason, delta, dto.note);
    if (problem) throw new BadRequestException(problem);
    return this.prisma.$transaction(async (tx) => {
      const product = await this.activeProduct(tx, staff, productId);
      // Atomic, race-free: the row only changes if the result stays at or above zero.
      const updated = await tx.$queryRaw<{ quantity: Prisma.Decimal }[]>`
        UPDATE product_stocks SET quantity = quantity + ${delta}::numeric, updated_at = CURRENT_TIMESTAMP
        WHERE product_id = ${productId}::uuid AND quantity + ${delta}::numeric >= 0
        RETURNING quantity`;
      const row = updated[0];
      if (!row) {
        const stock = await tx.productStock.findUnique({ where: { productId }, select: { quantity: true } });
        if (!stock) throw new ConflictException('Set an opening balance before adjusting stock');
        throw new ConflictException(`Not enough stock: the balance is ${formatQuantity(stock.quantity)}`);
      }
      const balanceAfter = new Prisma.Decimal(row.quantity);
      await tx.stockMovement.create({
        data: { branchId: product.branchId, productId, reason: dto.reason, delta, balanceAfter, note: dto.note ?? null, actorUserId: staff.userId },
      });
      await this.record(tx, staff, 'STOCK_ADJUSTED', productId, product.branchId, {
        reason: dto.reason, delta: formatQuantity(delta), balanceAfter: formatQuantity(balanceAfter), note: dto.note ?? null,
      });
      const stock = await tx.productStock.findUniqueOrThrow({ where: { productId } });
      return this.response(stock);
    });
  }

  async setThreshold(staff: StaffContext, productId: string, dto: SetThresholdDto): Promise<StockResponse> {
    return this.prisma.$transaction(async (tx) => {
      const product = await this.activeProduct(tx, staff, productId);
      const stock = await tx.productStock.findUnique({ where: { productId } });
      if (!stock) throw new ConflictException('Set an opening balance before setting a low-stock level');
      const threshold = dto.lowStockThreshold === null ? null : new Prisma.Decimal(dto.lowStockThreshold);
      const updated = await tx.productStock.update({ where: { productId }, data: { lowStockThreshold: threshold } });
      await this.record(tx, staff, 'STOCK_THRESHOLD_SET', productId, product.branchId, {
        previous: stock.lowStockThreshold === null ? null : formatQuantity(stock.lowStockThreshold),
        lowStockThreshold: threshold === null ? null : formatQuantity(threshold),
      });
      return this.response(updated);
    });
  }

  // Point of sale, inside the sale's own transaction. Tracked products go down by the sold quantity
  // (never below zero); products without stock tracking are sold without a movement. Rows are updated
  // in product-id order, a fixed lock order, so two sales of the same products cannot deadlock.
  // Returns the ids of the products whose stock moved.
  async recordSale(
    tx: Tx,
    input: { branchId: string; saleId: string; actorUserId: string; items: { productId: string; name: string; quantity: Prisma.Decimal }[] },
  ): Promise<string[]> {
    const moved: string[] = [];
    for (const item of [...input.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
      const updated = await tx.$queryRaw<{ quantity: Prisma.Decimal }[]>`
        UPDATE product_stocks SET quantity = quantity - ${item.quantity}::numeric, updated_at = CURRENT_TIMESTAMP
        WHERE product_id = ${item.productId}::uuid AND quantity - ${item.quantity}::numeric >= 0
        RETURNING quantity`;
      const row = updated[0];
      if (!row) {
        const stock = await tx.productStock.findUnique({ where: { productId: item.productId }, select: { quantity: true } });
        if (!stock) continue; // not stock-tracked
        throw new ConflictException(`Not enough stock for ${item.name}: the balance is ${formatQuantity(stock.quantity)}`);
      }
      await tx.stockMovement.create({
        data: {
          branchId: input.branchId, productId: item.productId, reason: StockMovementReason.SALE, delta: item.quantity.negated(),
          balanceAfter: new Prisma.Decimal(row.quantity), posSaleId: input.saleId, actorUserId: input.actorUserId,
        },
      });
      moved.push(item.productId);
    }
    return moved;
  }

  // Cancelling a sale puts back exactly what that sale took, from its own SALE movements.
  async reverseSale(tx: Tx, input: { branchId: string; saleId: string; actorUserId: string; note: string }): Promise<void> {
    const sold = await tx.stockMovement.findMany({
      where: { posSaleId: input.saleId, reason: StockMovementReason.SALE },
      orderBy: { productId: 'asc' },
    });
    for (const movement of sold) {
      const quantity = movement.delta.negated();
      const updated = await tx.$queryRaw<{ quantity: Prisma.Decimal }[]>`
        UPDATE product_stocks SET quantity = quantity + ${quantity}::numeric, updated_at = CURRENT_TIMESTAMP
        WHERE product_id = ${movement.productId}::uuid
        RETURNING quantity`;
      const row = updated[0];
      if (!row) throw new ConflictException('The stock record of a sold product is missing');
      await tx.stockMovement.create({
        data: {
          branchId: input.branchId, productId: movement.productId, reason: StockMovementReason.SALE_CANCELLED, delta: quantity,
          balanceAfter: new Prisma.Decimal(row.quantity), posSaleId: input.saleId, note: input.note.slice(0, 300), actorUserId: input.actorUserId,
        },
      });
    }
  }

  private async activeProduct(tx: Tx, staff: StaffContext, productId: string) {
    const product = await tx.product.findUnique({ where: { id: productId }, select: { id: true, branchId: true, status: true } });
    if (!product) throw new NotFoundException('Product not found');
    assertBranch(staff, product.branchId);
    if (product.status !== CatalogStatus.ACTIVE) throw new ConflictException('Restore the product before changing its stock');
    return product;
  }

  private response(stock: { productId: string; branchId: string; quantity: Prisma.Decimal; lowStockThreshold: Prisma.Decimal | null; updatedAt: Date }): StockResponse {
    return { productId: stock.productId, branchId: stock.branchId, ...stockSummary(stock), updatedAt: stock.updatedAt.toISOString() };
  }

  private async record(tx: Tx, staff: StaffContext, action: string, productId: string, branchId: string, data: Prisma.InputJsonValue) {
    await this.audit.record({ action, entity: 'product', entityId: productId, actorUserId: staff.userId, actorRoles: staff.roles, branchId, data }, tx);
  }
}

// The same list for the bell's low-stock alert (NOTIF-HUB-01), so the alert and the stock screen count alike.
export async function lowStockProductIdsIn(db: Pick<Tx, '$queryRaw'>, branchId: string, only?: 'LOW' | 'OUT'): Promise<string[]> {
  const rows = await db.$queryRaw<{ product_id: string }[]>`
    SELECT s.product_id
    FROM product_stocks s JOIN products p ON p.id = s.product_id
    WHERE s.branch_id = ${branchId}::uuid AND p.status = 'ACTIVE'
      AND (
        (${only ?? null}::text IS NULL AND (s.quantity <= 0 OR (s.low_stock_threshold IS NOT NULL AND s.quantity <= s.low_stock_threshold)))
        OR (${only ?? null}::text = 'OUT' AND s.quantity <= 0)
        OR (${only ?? null}::text = 'LOW' AND s.quantity > 0 AND s.low_stock_threshold IS NOT NULL AND s.quantity <= s.low_stock_threshold)
      )`;
  return rows.map((row) => row.product_id);
}
