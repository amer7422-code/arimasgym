import { Prisma } from '@prisma/client';

const CENTS = new Prisma.Decimal(100);
const ZERO = new Prisma.Decimal(0);

export type DiscountInput = { type: 'AMOUNT' | 'PERCENT'; value: Prisma.Decimal };

export interface PricedItem {
  productId: string;
  quantity: Prisma.Decimal; // base units, up to 3 decimals
  unitPrice: Prisma.Decimal; // per base unit, 2 decimals
}

export interface SaleLine extends PricedItem {
  net: Prisma.Decimal; // quantity x unit price, rounded to the cent
  discount: Prisma.Decimal; // this line's share of the sale discount
  total: Prisma.Decimal; // net - discount
}

export interface SaleTotals {
  lines: SaleLine[];
  subtotal: Prisma.Decimal;
  discountTotal: Prisma.Decimal;
  total: Prisma.Decimal;
}

// Column limits: invoice_lines.quantity is NUMERIC(10,3); invoice and line money is NUMERIC(12,2).
// Larger values are refused here (400) instead of failing in the database (500).
export const MAX_LINE_QUANTITY = new Prisma.Decimal('9999999.999');
const MAX_MONEY_CENTS = new Prisma.Decimal('999999999999');

const toCents = (value: Prisma.Decimal) => value.mul(CENTS).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
const fromCents = (cents: Prisma.Decimal) => cents.div(CENTS);

// Same product twice in one cart counts as one line; order of first appearance is kept.
export function mergeItems<T extends { productId: string; quantity: Prisma.Decimal }>(items: T[]): T[] {
  const merged = new Map<string, T>();
  for (const item of items) {
    const existing = merged.get(item.productId);
    merged.set(item.productId, existing ? { ...existing, quantity: existing.quantity.plus(item.quantity) } : { ...item });
  }
  return [...merged.values()];
}

// Whole-sale discount in cents. A sale is always paid, so the discount must leave at least one cent.
export function discountCents(subtotalCents: Prisma.Decimal, discount: DiscountInput | null): Prisma.Decimal {
  if (!discount) return ZERO;
  if (!discount.value.greaterThan(0)) throw new RangeError('The discount must be greater than zero');
  const cents = discount.type === 'AMOUNT'
    ? toCents(discount.value)
    : subtotalCents.mul(discount.value).div(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
  if (discount.type === 'PERCENT' && !discount.value.lessThan(100)) throw new RangeError('A percentage discount must be under 100');
  if (!cents.lessThan(subtotalCents)) throw new RangeError('The discount cannot cover the whole sale');
  return cents;
}

// Prices the cart and spreads the sale discount over the lines in proportion to their value
// (largest remainder, to the cent), so the line totals always add up to the sale total exactly.
export function priceSale(items: PricedItem[], discount: DiscountInput | null): SaleTotals {
  if (!items.length) throw new RangeError('The cart is empty');
  if (items.some((item) => item.quantity.greaterThan(MAX_LINE_QUANTITY))) throw new RangeError('A line quantity is too large');
  const nets = items.map((item) => toCents(item.quantity.mul(item.unitPrice)));
  if (nets.some((cents) => !cents.greaterThan(0))) throw new RangeError('Every line must be worth at least one cent');
  const subtotalCents = nets.reduce((sum, cents) => sum.plus(cents), ZERO);
  if (subtotalCents.greaterThan(MAX_MONEY_CENTS)) throw new RangeError('The sale total is too large');
  const totalDiscount = discountCents(subtotalCents, discount);

  const exact = nets.map((cents) => totalDiscount.mul(cents).div(subtotalCents));
  const shares = exact.map((value) => value.floor());
  let left = totalDiscount.minus(shares.reduce((sum, cents) => sum.plus(cents), ZERO));
  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value.minus(shares[index] as Prisma.Decimal) }))
    .sort((a, b) => b.remainder.comparedTo(a.remainder) || a.index - b.index);
  for (const { index } of byRemainder) {
    if (!left.greaterThan(0)) break;
    shares[index] = (shares[index] as Prisma.Decimal).plus(1);
    left = left.minus(1);
  }

  const lines = items.map((item, index) => {
    const net = nets[index] as Prisma.Decimal;
    const share = shares[index] as Prisma.Decimal;
    return { ...item, net: fromCents(net), discount: fromCents(share), total: fromCents(net.minus(share)) };
  });
  return {
    lines,
    subtotal: fromCents(subtotalCents),
    discountTotal: fromCents(totalDiscount),
    total: fromCents(subtotalCents.minus(totalDiscount)),
  };
}
