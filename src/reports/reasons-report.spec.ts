import { Prisma } from '@prisma/client';
import { addUp, cleanReason, reasonRows } from './reasons-report.service';

describe('SUB-REASONS-02 reasons and fees report', () => {
  it('counts a blank reason as no reason', () => {
    expect(cleanReason('  ')).toBeNull();
    expect(cleanReason(null)).toBeNull();
    expect(cleanReason(' عرض ')).toBe('عرض');
  });

  it('joins rows of the same reason and currency, biggest first', () => {
    const rows = reasonRows('DISCOUNT', [
      { reason: 'عرض', currency: 'SDG', count: 1, amount: new Prisma.Decimal('100') },
      { reason: ' عرض ', currency: 'SDG', count: 2, amount: new Prisma.Decimal('50.5') },
      { reason: null, currency: 'SDG', count: 1, amount: new Prisma.Decimal('10') },
      { reason: '', currency: 'SDG', count: 1, amount: new Prisma.Decimal('5') },
      { reason: 'عرض', currency: 'USD', count: 1, amount: new Prisma.Decimal('2') },
    ]);
    expect(rows).toEqual([
      { kind: 'DISCOUNT', reason: 'عرض', count: 3, currency: 'SDG', amount: '150.50' },
      { kind: 'DISCOUNT', reason: null, count: 2, currency: 'SDG', amount: '15.00' },
      { kind: 'DISCOUNT', reason: 'عرض', count: 1, currency: 'USD', amount: '2.00' },
    ]);
  });

  it('keeps steps that move no money without an amount', () => {
    expect(reasonRows('FREEZE', [{ reason: 'سفر', currency: null, count: 4, amount: null }])).toEqual([
      { kind: 'FREEZE', reason: 'سفر', count: 4, currency: null, amount: null },
    ]);
  });

  it('adds up branches without mixing currencies', () => {
    const total = addUp([
      { reasons: [{ kind: 'REFUND', reason: 'خطأ', count: 1, currency: 'SDG', amount: '10.00' }], fees: [{ kind: 'CANCEL', currency: 'SDG', count: 1, amount: '5.00' }] },
      {
        reasons: [{ kind: 'REFUND', reason: 'خطأ', count: 2, currency: 'SDG', amount: '20.00' }, { kind: 'DISCOUNT', reason: null, count: 1, currency: 'EUR', amount: '1.00' }],
        fees: [{ kind: 'CANCEL', currency: 'SDG', count: 2, amount: '7.50' }, { kind: 'TRANSFER', currency: 'EUR', count: 1, amount: '3.00' }],
      },
    ]);
    expect(total.reasons).toEqual([
      { kind: 'DISCOUNT', reason: null, count: 1, currency: 'EUR', amount: '1.00' },
      { kind: 'REFUND', reason: 'خطأ', count: 3, currency: 'SDG', amount: '30.00' },
    ]);
    expect(total.fees).toEqual([
      { kind: 'TRANSFER', currency: 'EUR', count: 1, amount: '3.00' },
      { kind: 'CANCEL', currency: 'SDG', count: 3, amount: '12.50' },
    ]);
  });
});
