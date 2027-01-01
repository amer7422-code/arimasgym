import { Prisma } from '@prisma/client';
import { compareSellers, instalmentTotals } from './report-lists.service';
import type { SellerSale } from './seller-sales';

const money = (value: string) => new Prisma.Decimal(value);

describe('REP-LISTS-01 report lists', () => {
  it('puts what a seller sold of each kind on one row per currency, the highest total first', () => {
    const sale = (kind: SellerSale['kind'], sellerId: string | null, currency: string, amount: string, count: number): SellerSale =>
      ({ kind, sellerId, sellerName: sellerId && `Seller ${sellerId}`, currency, amount: money(amount), count });
    const rows = compareSellers([
      sale('subscriptions', 'a', 'SDG', '100.00', 1),
      sale('shop', 'b', 'SDG', '250.50', 3),
      sale('subscriptions', 'a', 'SDG', '50.25', 1), // the same seller in another branch
      sale('services', 'a', 'SDG', '20.00', 2),
      sale('subscriptions', 'a', 'AED', '5.00', 1),
      sale('subscriptions', null, 'SDG', '250.50', 1),
    ]);
    expect(rows.map((row) => [row.sellerId, row.currency, row.total])).toEqual([
      ['a', 'AED', '5.00'],
      ['b', 'SDG', '250.50'],
      [null, 'SDG', '250.50'],
      ['a', 'SDG', '170.25'],
    ]);
    expect(rows[3]).toMatchObject({ subscriptions: { amount: '150.25', count: 2 }, shop: { amount: '0.00', count: 0 }, services: { amount: '20.00', count: 2 } });
  });

  it('splits instalments into overdue and coming up, and never adds two currencies', () => {
    expect(instalmentTotals([
      { currency: 'SDG', remaining: money('10.50'), daysOverdue: 3 },
      { currency: 'SDG', remaining: money('4.50'), daysOverdue: 1 },
      { currency: 'SDG', remaining: money('7.00'), daysOverdue: 0 },
      { currency: 'AED', remaining: money('1.00'), daysOverdue: 0 },
    ])).toEqual([
      { currency: 'AED', overdue: '0.00', overdueCount: 0, upcoming: '1.00', upcomingCount: 1 },
      { currency: 'SDG', overdue: '15.00', overdueCount: 2, upcoming: '7.00', upcomingCount: 1 },
    ]);
  });
});
