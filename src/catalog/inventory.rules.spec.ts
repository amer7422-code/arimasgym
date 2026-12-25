import { Prisma } from '@prisma/client';
import { checkAdjustment, stockStatus, stockSummary } from './inventory.rules';

const d = (value: string) => new Prisma.Decimal(value);

describe('inventory rules', () => {
  it('derives OUT, LOW and IN_STOCK', () => {
    expect(stockStatus(d('0'), d('3'))).toBe('OUT');
    expect(stockStatus(d('3'), d('3'))).toBe('LOW');
    expect(stockStatus(d('3.001'), d('3'))).toBe('IN_STOCK');
    expect(stockStatus(d('1'), null)).toBe('IN_STOCK');
    expect(stockSummary({ quantity: d('12.500'), lowStockThreshold: null })).toEqual({ quantity: '12.5', lowStockThreshold: null, status: 'IN_STOCK' });
  });

  it('enforces the direction and note rules per reason', () => {
    expect(checkAdjustment('RECEIVED', d('5'), undefined)).toBeNull();
    expect(checkAdjustment('RECEIVED', d('-5'), undefined)).toMatch(/only add/);
    expect(checkAdjustment('DAMAGED', d('1'), undefined)).toMatch(/only remove/);
    expect(checkAdjustment('COUNT_CORRECTION', d('-1'), undefined)).toBeNull();
    expect(checkAdjustment('COUNT_CORRECTION', d('0'), undefined)).toMatch(/not be zero/);
    expect(checkAdjustment('OTHER', d('1'), undefined)).toMatch(/note/);
    expect(checkAdjustment('OTHER', d('1'), 'gift to staff')).toBeNull();
    expect(checkAdjustment('OPENING', d('1'), undefined)).toMatch(/opening/);
    // INV-01: these belong to a purchase or a transfer, never to a change by hand.
    for (const reason of ['PURCHASE_CANCELLED', 'TRANSFER_OUT', 'TRANSFER_IN'] as const) {
      expect(checkAdjustment(reason, d('1'), 'note')).toMatch(/record their own/);
    }
  });
});
