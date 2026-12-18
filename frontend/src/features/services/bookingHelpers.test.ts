import { describe, expect, it } from 'vitest';
import { shiftDate, sumMoney } from './servicesShared';

describe('booking helpers', () => {
  it('adds money in cents, so split payments match the amount due', () => {
    expect(sumMoney(['10000.00', '5000.10', '0.20'])).toBe('15000.30');
    expect(sumMoney(['15000.00', '-5000.00'])).toBe('10000.00');
    expect(sumMoney(['', 'x'])).toBe('0.00');
  });

  it('moves a date by whole days across month and year ends', () => {
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28');
  });
});
