import { Prisma, StockMovementReason } from '@prisma/client';

export type StockStatus = 'IN_STOCK' | 'LOW' | 'OUT';

export interface StockSummary {
  quantity: string;
  lowStockThreshold: string | null;
  status: StockStatus;
}

const qty = (value: Prisma.Decimal) => value.toFixed(3).replace(/\.?0+$/, '') || '0';

// OUT at zero; LOW at or under the product's threshold (when one is set); otherwise IN_STOCK.
export function stockStatus(quantity: Prisma.Decimal, threshold: Prisma.Decimal | null): StockStatus {
  if (quantity.lte(0)) return 'OUT';
  if (threshold !== null && quantity.lte(threshold)) return 'LOW';
  return 'IN_STOCK';
}

export function stockSummary(stock: { quantity: Prisma.Decimal; lowStockThreshold: Prisma.Decimal | null }): StockSummary {
  return {
    quantity: qty(stock.quantity),
    lowStockThreshold: stock.lowStockThreshold === null ? null : qty(stock.lowStockThreshold),
    status: stockStatus(stock.quantity, stock.lowStockThreshold),
  };
}

export const formatQuantity = qty;

// Which direction each adjustment reason allows. OPENING is only for the first balance.
const INCREASE: StockMovementReason[] = [StockMovementReason.RECEIVED, StockMovementReason.RETURNED];
const DECREASE: StockMovementReason[] = [StockMovementReason.DAMAGED, StockMovementReason.EXPIRED, StockMovementReason.LOST];

export function checkAdjustment(reason: StockMovementReason, delta: Prisma.Decimal, note: string | undefined): string | null {
  if (reason === StockMovementReason.OPENING) return 'Use the opening balance action for the first quantity';
  if (reason === StockMovementReason.SALE || reason === StockMovementReason.SALE_CANCELLED) {
    return 'Sale movements are recorded by the point of sale only';
  }
  if (reason === StockMovementReason.PURCHASE_CANCELLED || reason === StockMovementReason.TRANSFER_OUT || reason === StockMovementReason.TRANSFER_IN) {
    return 'Purchases and transfers record their own movements';
  }
  if (delta.isZero()) return 'Quantity change must not be zero';
  if (INCREASE.includes(reason) && delta.isNegative()) return 'This reason can only add stock';
  if (DECREASE.includes(reason) && !delta.isNegative()) return 'This reason can only remove stock';
  if (reason === StockMovementReason.OTHER && !note) return 'A note is required for this reason';
  return null;
}

// INV-01: the average cost of one base unit after goods arrive. Goods with no known cost leave the average alone, and
// the first known cost counts for everything on the shelf.
export function costAfterReceipt(
  quantity: Prisma.Decimal, cost: Prisma.Decimal | null, received: Prisma.Decimal, unitCost: Prisma.Decimal | null,
): Prisma.Decimal | null {
  if (unitCost === null) return cost;
  if (cost === null || quantity.lte(0)) return unitCost.toDecimalPlaces(4);
  return quantity.times(cost).plus(received.times(unitCost)).dividedBy(quantity.plus(received)).toDecimalPlaces(4);
}

// The average once a cancelled purchase is taken back out. When nothing is left, or the goods sold in between make the
// sum impossible, the average stays as it is.
export function costAfterCancel(
  quantity: Prisma.Decimal, cost: Prisma.Decimal | null, removed: Prisma.Decimal, unitCost: Prisma.Decimal,
): Prisma.Decimal | null {
  const left = quantity.minus(removed);
  if (cost === null || left.lte(0)) return cost;
  const average = quantity.times(cost).minus(removed.times(unitCost)).dividedBy(left).toDecimalPlaces(4);
  return average.isNegative() ? cost : average;
}

/** Up to four decimals, at least two: 12.50, 0.3333. */
export const formatCost = (value: Prisma.Decimal) => (value.decimalPlaces() <= 2 ? value.toFixed(2) : value.toFixed(4).replace(/0+$/, ''));
