import { describe, expect, it } from 'vitest';
import { totalsByCurrency, waitsForApproval } from './expensesShared';

const total = (categoryId: string, currency: string, amount: string) => ({ categoryId, nameAr: categoryId, nameEn: null, currency, amount, count: 1 });

describe('EXP-01: what the form says before sending', () => {
  it('waits only above the limit, and never for someone who approves', () => {
    expect(waitsForApproval('500', { approvalLimit: '500.00', approves: false })).toBe(false);
    expect(waitsForApproval('500.01', { approvalLimit: '500.00', approves: false })).toBe(true);
    expect(waitsForApproval('9000', { approvalLimit: '0.00', approves: true })).toBe(false);
  });
});

describe('EXP-01: totals', () => {
  it('never adds two currencies together and puts the largest first', () => {
    const groups = totalsByCurrency([total('a', 'SDG', '0.10'), total('b', 'SDG', '0.20'), total('c', 'AED', '5.00')]);
    expect(groups.map((g) => [g.currency, g.amount])).toEqual([['SDG', '0.30'], ['AED', '5.00']]);
    expect(groups[0]?.rows.map((r) => r.categoryId)).toEqual(['b', 'a']);
  });
});
