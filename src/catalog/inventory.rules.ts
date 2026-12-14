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
  if (delta.isZero()) return 'Quantity change must not be zero';
  if (INCREASE.includes(reason) && delta.isNegative()) return 'This reason can only add stock';
  if (DECREASE.includes(reason) && !delta.isNegative()) return 'This reason can only remove stock';
  if (reason === StockMovementReason.OTHER && !note) return 'A note is required for this reason';
  return null;
}
