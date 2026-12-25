import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CatalogStatus, Prisma, StockMovementReason } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, type StaffContext } from '../auth/staff-scope';
import { pageResult, pageWindow, type PageResult } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import type { AdjustStockDto, LowStockQueryDto, MovementListQueryDto, OpenStockDto, SetCostDto, SetThresholdDto, StockCountDto } from './inventory.dto';
import { checkAdjustment, costAfterCancel, costAfterReceipt, formatCost, formatQuantity, stockSummary, type StockSummary } from './inventory.rules';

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

export interface StockCostResponse {
  productId: string;
  currency: string;
  /** The average cost of one base unit; null when nobody bought it through the app or wrote it. */
  costPrice: string | null;
}

export interface StockCountResponse {
  counted: number;
  /** Only the products whose count differed; the rest have no movement. */
  changed: { productId: string; name: string; delta: string; balanceAfter: string }[];
}

type StockRow = { quantity: Prisma.Decimal; cost_price: Prisma.Decimal | null };
type MovementLink = { purchaseId?: string; transferId?: string };
export interface GoodsIn extends MovementLink {
  branchId: string;
  productId: string;
  name: string;
  quantity: Prisma.Decimal;
  reason: StockMovementReason;
  /** The cost of one base unit; null when it is not known. */
  unitCost: Prisma.Decimal | null;
  /** What was already on the shelf, for a product whose stock is not tracked yet. */
  openingQuantity?: string;
  note: string | null;
  actorUserId: string;
}

const LOW_STOCK_LIMIT = 200;
// A count may correct a thousand products together.
const COUNT_TX = { timeout: 60_000, maxWait: 10_000 } as const;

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
      const updated = await tx.$queryRaw<StockRow[]>`
        UPDATE product_stocks SET quantity = quantity + ${delta}::numeric, updated_at = CURRENT_TIMESTAMP
        WHERE product_id = ${productId}::uuid AND quantity + ${delta}::numeric >= 0
        RETURNING quantity, cost_price`;
      const row = updated[0];
      if (!row) {
        const stock = await tx.productStock.findUnique({ where: { productId }, select: { quantity: true } });
        if (!stock) throw new ConflictException('Set an opening balance before adjusting stock');
        throw new ConflictException(`Not enough stock: the balance is ${formatQuantity(stock.quantity)}`);
      }
      const balanceAfter = new Prisma.Decimal(row.quantity);
      await tx.stockMovement.create({
        data: { branchId: product.branchId, productId, reason: dto.reason, delta, balanceAfter, unitCost: row.cost_price, note: dto.note ?? null, actorUserId: staff.userId },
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
      const updated = await tx.$queryRaw<StockRow[]>`
        UPDATE product_stocks SET quantity = quantity - ${item.quantity}::numeric, updated_at = CURRENT_TIMESTAMP
        WHERE product_id = ${item.productId}::uuid AND quantity - ${item.quantity}::numeric >= 0
        RETURNING quantity, cost_price`;
      const row = updated[0];
      if (!row) {
        const stock = await tx.productStock.findUnique({ where: { productId: item.productId }, select: { quantity: true } });
        if (!stock) continue; // not stock-tracked
        throw new ConflictException(`Not enough stock for ${item.name}: the balance is ${formatQuantity(stock.quantity)}`);
      }
      await tx.stockMovement.create({
        data: {
          branchId: input.branchId, productId: item.productId, reason: StockMovementReason.SALE, delta: item.quantity.negated(),
          balanceAfter: new Prisma.Decimal(row.quantity), unitCost: row.cost_price, posSaleId: input.saleId, actorUserId: input.actorUserId,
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
          balanceAfter: new Prisma.Decimal(row.quantity), unitCost: movement.unitCost, posSaleId: input.saleId, note: input.note.slice(0, 300), actorUserId: input.actorUserId,
        },
      });
    }
  }

  // ---------- INV-01: cost, count, purchases and transfers ----------

  async cost(staff: StaffContext, productId: string): Promise<StockCostResponse> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId }, select: { branchId: true, currency: true, stock: { select: { costPrice: true } } },
    });
    if (!product) throw new NotFoundException('Product not found');
    assertBranch(staff, product.branchId);
    return costView(productId, product.currency, product.stock?.costPrice ?? null);
  }

  // The average cost by hand: a product bought before purchases were recorded, or a mistake. Past movements keep theirs.
  async setCost(staff: StaffContext, productId: string, dto: SetCostDto): Promise<StockCostResponse> {
    return this.prisma.$transaction(async (tx) => {
      const product = await this.activeProduct(tx, staff, productId);
      const before = await this.lockStock(tx, productId);
      if (!before) throw new ConflictException('Set an opening balance before setting a cost price');
      const costPrice = dto.costPrice === null ? null : new Prisma.Decimal(dto.costPrice);
      await tx.productStock.update({ where: { productId }, data: { costPrice } });
      await this.record(tx, staff, 'STOCK_COST_SET', productId, product.branchId, {
        previous: before.costPrice === null ? null : formatCost(before.costPrice), costPrice: costPrice === null ? null : formatCost(costPrice),
      });
      return costView(productId, product.currency, costPrice);
    });
  }

  // A count of the shelves: every difference becomes one COUNT_CORRECTION movement, all together or none.
  async count(staff: StaffContext, dto: StockCountDto): Promise<StockCountResponse> {
    assertBranch(staff, dto.branchId);
    const ids = dto.lines.map((line) => line.productId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('A product is counted once');
    return this.prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { id: { in: ids }, branchId: dto.branchId, status: CatalogStatus.ACTIVE, stock: { isNot: null } }, select: { id: true, name: true },
      });
      const names = new Map(products.map((product) => [product.id, product.name]));
      if (names.size !== ids.length) throw new BadRequestException('Every counted product must be active, in this branch and stock-tracked');
      const changed: StockCountResponse['changed'] = [];
      for (const line of [...dto.lines].sort((a, b) => a.productId.localeCompare(b.productId))) {
        const delta = new Prisma.Decimal(line.counted).minus(line.expected);
        if (delta.isZero()) continue;
        const name = names.get(line.productId) ?? '';
        const updated = await tx.$queryRaw<StockRow[]>`
          UPDATE product_stocks SET quantity = quantity + ${delta}::numeric, updated_at = CURRENT_TIMESTAMP
          WHERE product_id = ${line.productId}::uuid AND quantity + ${delta}::numeric >= 0
          RETURNING quantity, cost_price`;
        const row = updated[0];
        if (!row) throw new ConflictException(`The balance of ${name} changed since it was counted; count it again`);
        const balanceAfter = new Prisma.Decimal(row.quantity);
        await tx.stockMovement.create({
          data: {
            branchId: dto.branchId, productId: line.productId, reason: StockMovementReason.COUNT_CORRECTION, delta, balanceAfter,
            unitCost: row.cost_price, note: dto.note ?? null, actorUserId: staff.userId,
          },
        });
        changed.push({ productId: line.productId, name, delta: formatQuantity(delta), balanceAfter: formatQuantity(balanceAfter) });
      }
      await this.audit.record({
        action: 'STOCK_COUNTED', entity: 'branch', entityId: dto.branchId, actorUserId: staff.userId, actorRoles: staff.roles, branchId: dto.branchId,
        data: { counted: ids.length, changed: changed.length, note: dto.note ?? null },
      }, tx);
      return { counted: ids.length, changed };
    }, COUNT_TX);
  }

  // Goods from a purchase or another branch, inside that feature's transaction. The caller goes through its products in
  // id order, the lock order every stock change uses.
  async goodsIn(tx: Tx, input: GoodsIn): Promise<void> {
    let stock = await this.lockStock(tx, input.productId);
    if (!stock) {
      if (input.openingQuantity === undefined) {
        throw new ConflictException(`Stock of ${input.name} is not tracked yet; write the quantity already on the shelf (0 if none)`);
      }
      const opening = new Prisma.Decimal(input.openingQuantity);
      await tx.productStock.create({ data: { productId: input.productId, branchId: input.branchId, quantity: opening } });
      await tx.stockMovement.create({
        data: {
          branchId: input.branchId, productId: input.productId, reason: StockMovementReason.OPENING, delta: opening, balanceAfter: opening,
          note: input.note, actorUserId: input.actorUserId,
        },
      });
      stock = { quantity: opening, costPrice: null };
    }
    const balanceAfter = stock.quantity.plus(input.quantity);
    await tx.productStock.update({
      where: { productId: input.productId },
      data: { quantity: balanceAfter, costPrice: costAfterReceipt(stock.quantity, stock.costPrice, input.quantity, input.unitCost) },
    });
    await this.moved(tx, input, input.quantity, balanceAfter, input.unitCost);
  }

  // Goods leaving for another branch, or a cancelled purchase going back. Returns the average cost they left at.
  async goodsOut(tx: Tx, input: Omit<GoodsIn, 'openingQuantity'>): Promise<Prisma.Decimal | null> {
    const stock = await this.lockStock(tx, input.productId);
    if (!stock) throw new ConflictException(`Stock of ${input.name} is not tracked yet`);
    const balanceAfter = stock.quantity.minus(input.quantity);
    if (balanceAfter.isNegative()) throw new ConflictException(`Not enough stock for ${input.name}: the balance is ${formatQuantity(stock.quantity)}`);
    const costPrice = input.unitCost === null ? stock.costPrice : costAfterCancel(stock.quantity, stock.costPrice, input.quantity, input.unitCost);
    await tx.productStock.update({ where: { productId: input.productId }, data: { quantity: balanceAfter, costPrice } });
    await this.moved(tx, input, input.quantity.negated(), balanceAfter, input.unitCost ?? stock.costPrice);
    return stock.costPrice;
  }

  private async moved(tx: Tx, input: Omit<GoodsIn, 'openingQuantity'>, delta: Prisma.Decimal, balanceAfter: Prisma.Decimal, unitCost: Prisma.Decimal | null) {
    await tx.stockMovement.create({
      data: {
        branchId: input.branchId, productId: input.productId, reason: input.reason, delta, balanceAfter, unitCost,
        purchaseId: input.purchaseId ?? null, transferId: input.transferId ?? null, note: input.note?.slice(0, 300) ?? null, actorUserId: input.actorUserId,
      },
    });
  }

  private async lockStock(tx: Tx, productId: string): Promise<{ quantity: Prisma.Decimal; costPrice: Prisma.Decimal | null } | null> {
    const rows = await tx.$queryRaw<StockRow[]>`SELECT quantity, cost_price FROM product_stocks WHERE product_id = ${productId}::uuid FOR UPDATE`;
    const row = rows[0];
    return row ? { quantity: new Prisma.Decimal(row.quantity), costPrice: row.cost_price === null ? null : new Prisma.Decimal(row.cost_price) } : null;
  }

  private async activeProduct(tx: Tx, staff: StaffContext, productId: string) {
    const product = await tx.product.findUnique({ where: { id: productId }, select: { id: true, branchId: true, status: true, currency: true } });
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

const costView = (productId: string, currency: string, costPrice: Prisma.Decimal | null): StockCostResponse => ({
  productId, currency, costPrice: costPrice === null ? null : formatCost(costPrice),
});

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
