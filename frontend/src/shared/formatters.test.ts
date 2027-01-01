import { describe, expect, it } from 'vitest';
import { formatAmount, formatCurrency } from './formatters';

// UI-MONEY-01. Owner, 25 Dec: "الافضل ان يظهر بفاصلة 10,000.00".
describe('money on the screens', () => {
  it('has a comma between thousands and two decimals, in both languages', () => {
    expect(formatAmount('10000.00')).toBe('10,000.00');
    expect(formatAmount('10000.00', 'ar-EG')).toBe('10,000.00');
    expect(formatAmount('1234567.5', 'en-GB')).toBe('1,234,567.50');
    expect(formatAmount('950')).toBe('950.00');
    expect(formatAmount('0')).toBe('0.00');
    expect(formatAmount('-1500.05')).toBe('-1,500.05');
  });

  it('never rounds: a long amount and a cost of four decimals stay whole', () => {
    expect(formatAmount('12345678901234567.89')).toBe('12,345,678,901,234,567.89');
    expect(formatAmount('0.0125')).toBe('0.0125');
    expect(formatAmount('12.5000')).toBe('12.50');
  });

  it('leaves what is not a number as it is, and joins the currency with one space', () => {
    expect(formatAmount('—')).toBe('—');
    expect(formatCurrency('15000.00', 'SDG')).toBe('15,000.00 SDG');
    expect(formatCurrency('15000.00', '')).toBe('15,000.00');
  });
});
