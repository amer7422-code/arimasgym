import { Prisma } from '@prisma/client';
import { needsApproval, spentOnProblem } from './expenses.service';

const money = (value: string) => new Prisma.Decimal(value);

describe('EXP-01: which expenses wait for approval', () => {
  it('posts an amount at or under the branch limit at once', () => {
    expect(needsApproval(money('500.00'), money('500.00'), false)).toBe(false);
    expect(needsApproval(money('499.99'), money('500.00'), false)).toBe(false);
  });

  it('holds an amount above the limit, and every amount while the limit is 0', () => {
    expect(needsApproval(money('500.01'), money('500.00'), false)).toBe(true);
    expect(needsApproval(money('0.01'), money('0'), false)).toBe(true);
  });

  it('never holds the expense of someone who approves in that branch', () => {
    expect(needsApproval(money('90000'), money('0'), true)).toBe(false);
  });
});

describe('EXP-01: the day on the receipt', () => {
  it('takes today and any day inside the window', () => {
    expect(spentOnProblem('2026-12-25', '2026-12-25', 0)).toBeNull();
    expect(spentOnProblem('2026-11-24', '2026-12-25', 31)).toBeNull();
  });

  it('refuses a day after today, an older day and a day that does not exist', () => {
    expect(spentOnProblem('2026-12-26', '2026-12-25', 31)).toContain('future');
    expect(spentOnProblem('2026-11-23', '2026-12-25', 31)).toContain('31 days');
    expect(spentOnProblem('2026-02-30', '2026-12-25', 366)).toContain('not a real date');
  });
});
