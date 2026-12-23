import { Prisma } from '@prisma/client';
import { cancelCredit, cancelFee } from './cancel-rules';

const d = (v: string | number) => new Prisma.Decimal(v);
const days = { totalDays: 30, remainingDays: 15, totalSessions: null, remainingSessions: null };

describe('SUB-CANCEL-01 cancellation rules', () => {
  it('credits the whole price, the unused part, or nothing, by the settings', () => {
    expect(cancelCredit({ mode: 'FULL', price: d(15000), ...days }).toFixed(2)).toBe('15000.00');
    expect(cancelCredit({ mode: 'UNUSED', price: d(15000), ...days }).toFixed(2)).toBe('7500.00');
    expect(cancelCredit({ mode: 'NONE', price: d(15000), ...days }).toFixed(2)).toBe('0.00');
  });

  it('counts the unused part by sessions when fewer sessions than days are left', () => {
    expect(cancelCredit({ mode: 'UNUSED', price: d(1200), totalDays: 30, remainingDays: 30, totalSessions: 12, remainingSessions: 3 }).toFixed(2)).toBe('300.00');
  });

  it('charges a fixed fee, or a percent of the price rounded to the cent, and nothing at 0', () => {
    expect(cancelFee({ feeType: 'FIXED', feeValue: d(500), price: d(15000) }).toFixed(2)).toBe('500.00');
    expect(cancelFee({ feeType: 'PERCENT', feeValue: d(10), price: d(15000) }).toFixed(2)).toBe('1500.00');
    expect(cancelFee({ feeType: 'PERCENT', feeValue: d('12.5'), price: d('999.99') }).toFixed(2)).toBe('125.00');
    expect(cancelFee({ feeType: 'FIXED', feeValue: d(0), price: d(15000) }).toFixed(2)).toBe('0.00');
  });
});
