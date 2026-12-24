import { Prisma } from '@prisma/client';
import {
  buildRevenueGlance,
  glancePeriods,
  percentChange,
  type GlanceRow,
} from './dashboard-look.rules';

const d = (value: string) => new Prisma.Decimal(value);
const row = (
  day: string,
  type: 'REVENUE' | 'EXPENSE',
  amount: string,
  currency = 'SDG',
): GlanceRow => ({ day, type, currency, amount: d(amount) });

describe('dashboard look rules (DASH-LOOK-01)', () => {
  it('compares a month in progress with the same days of last month', () => {
    expect(glancePeriods('2026-12-24')).toEqual({
      monthStart: '2026-12-01',
      today: '2026-12-24',
      previousStart: '2026-11-01',
      previousEnd: '2026-11-24',
    });
    expect(glancePeriods('2027-01-01')).toEqual({
      monthStart: '2027-01-01',
      today: '2027-01-01',
      previousStart: '2026-12-01',
      previousEnd: '2026-12-01',
    });
  });

  it('stops at the end of a shorter last month', () => {
    expect(glancePeriods('2027-03-31').previousEnd).toBe('2027-02-28');
    expect(glancePeriods('2028-03-30').previousEnd).toBe('2028-02-29');
  });

  it('gives the change in percent, and none without an amount to compare with', () => {
    expect(percentChange(d('643'), d('1000'))).toBe(-35.7);
    expect(percentChange(d('150'), d('100'))).toBe(50);
    expect(percentChange(d('150'), d('0'))).toBeNull();
    // From a loss of 100 to a profit of 50 is a rise.
    expect(percentChange(d('50'), d('-100'))).toBe(150);
  });

  it('adds up today, the month, last month and each day, in the branch currency only', () => {
    const glance = buildRevenueGlance(
      { id: 'b1', currency: 'SDG' },
      '2026-12-03',
      [
        row('2026-12-01', 'REVENUE', '1000.10'),
        row('2026-12-03', 'REVENUE', '500.20'),
        row('2026-12-03', 'EXPENSE', '200.00'),
        row('2026-11-02', 'REVENUE', '1000.00'),
        // After the same day of last month: not compared.
        row('2026-11-20', 'REVENUE', '7777.00'),
        row('2026-12-02', 'REVENUE', '90.00', 'USD'),
        row('2026-11-02', 'REVENUE', '90.00', 'EUR'),
      ],
    );
    expect(glance.today).toEqual({
      date: '2026-12-03',
      revenue: '500.20',
      expenses: '200.00',
      net: '300.20',
    });
    expect(glance.month).toEqual({
      from: '2026-12-01',
      to: '2026-12-03',
      revenue: '1500.30',
      expenses: '200.00',
      net: '1300.30',
    });
    expect(glance.previous).toEqual({
      from: '2026-11-01',
      to: '2026-11-03',
      revenue: '1000.00',
      expenses: '0.00',
      net: '1000.00',
    });
    expect(glance.change).toEqual({ revenue: 50, expenses: null, net: 30 });
    expect(glance.daily).toEqual([
      { date: '2026-12-01', revenue: '1000.10' },
      { date: '2026-12-02', revenue: '0.00' },
      { date: '2026-12-03', revenue: '500.20' },
    ]);
    expect(glance.otherCurrencies).toEqual(['USD']);
  });

  it('shows zeros for a branch with nothing posted', () => {
    const glance = buildRevenueGlance(
      { id: 'b1', currency: 'SDG' },
      '2026-12-01',
      [],
    );
    expect(glance.month.net).toBe('0.00');
    expect(glance.change).toEqual({ revenue: null, expenses: null, net: null });
    expect(glance.daily).toEqual([{ date: '2026-12-01', revenue: '0.00' }]);
  });
});
