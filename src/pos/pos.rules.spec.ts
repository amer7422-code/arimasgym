import { Prisma } from '@prisma/client';
import { discountCents, mergeItems, priceSale } from './pos.rules';

const d = (value: string | number) => new Prisma.Decimal(value);
const item = (productId: string, quantity: string, unitPrice: string) => ({ productId, quantity: d(quantity), unitPrice: d(unitPrice) });
const money = (value: Prisma.Decimal) => value.toFixed(2);

describe('point-of-sale pricing', () => {
  it('prices lines to the cent and totals them without a discount', () => {
    const sale = priceSale([item('a', '3', '2500'), item('b', '0.5', '1999.99')], null);
    expect(sale.lines.map((line) => money(line.net))).toEqual(['7500.00', '1000.00']);
    expect([money(sale.subtotal), money(sale.discountTotal), money(sale.total)]).toEqual(['8500.00', '0.00', '8500.00']);
  });

  it('spreads an amount discount over the lines so the line totals add up to the sale total exactly', () => {
    const sale = priceSale([item('a', '1', '100'), item('b', '1', '100'), item('c', '1', '100')], { type: 'AMOUNT', value: d('100') });
    expect(sale.lines.map((line) => money(line.discount))).toEqual(['33.34', '33.33', '33.33']);
    expect(money(sale.lines.reduce((sum, line) => sum.plus(line.total), d(0)))).toBe(money(sale.total));
    expect(money(sale.total)).toBe('200.00');
  });

  it('applies a percentage discount to the subtotal, rounded half up to the cent', () => {
    const sale = priceSale([item('a', '1', '10.05')], { type: 'PERCENT', value: d('50') });
    expect([money(sale.discountTotal), money(sale.total)]).toEqual(['5.03', '5.02']);
  });

  it('never gives a line more discount than its own value', () => {
    const sale = priceSale([item('a', '1', '0.01'), item('b', '1', '999.99')], { type: 'AMOUNT', value: d('999.99') });
    for (const line of sale.lines) expect(line.total.isNegative()).toBe(false);
    expect(money(sale.total)).toBe('0.01');
  });

  it('refuses a discount that would leave nothing to pay, and out-of-range percentages', () => {
    expect(() => priceSale([item('a', '1', '50')], { type: 'AMOUNT', value: d('50') })).toThrow('cannot cover the whole sale');
    expect(() => priceSale([item('a', '1', '50')], { type: 'PERCENT', value: d('100') })).toThrow('under 100');
    expect(() => discountCents(d(5000), { type: 'AMOUNT', value: d(0) })).toThrow('greater than zero');
  });

  it('refuses an empty cart and lines worth less than a cent', () => {
    expect(() => priceSale([], null)).toThrow('empty');
    expect(() => priceSale([item('a', '0.001', '1')], null)).toThrow('at least one cent');
  });

  it('refuses quantities and totals the invoice columns cannot hold', () => {
    expect(() => priceSale([item('a', '10000000', '1')], null)).toThrow('quantity is too large');
    expect(() => priceSale([item('a', '9999999.999', '9999999999.99')], null)).toThrow('total is too large');
    expect(money(priceSale([item('a', '9999999.999', '1')], null).total)).toBe('10000000.00');
  });

  it('merges repeated products into one line', () => {
    const merged = mergeItems([
      { productId: 'a', quantity: d('1') },
      { productId: 'b', quantity: d('2') },
      { productId: 'a', quantity: d('0.5') },
    ]);
    expect(merged.map((row) => [row.productId, row.quantity.toString()])).toEqual([['a', '1.5'], ['b', '2']]);
  });
});
