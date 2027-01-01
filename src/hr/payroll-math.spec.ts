import { Prisma } from '@prisma/client';
import { allowancePay, basePay, lineTotals, monthRange, paySegments, type PayVersion } from './payroll.service';

const d = (v: string) => new Prisma.Decimal(v);
const version = (id: string, startsOn: string, amount: string, endsOn: string | null = null, contractId = 'c1'): PayVersion => ({
  id, contractId, startsOn, endsOn, amount: d(amount), currency: 'SDG', frequency: 'MONTHLY',
});

describe('payroll math (HR-PAYROLL-05)', () => {
  it('knows each month\'s days, February of a leap year included', () => {
    expect(monthRange(2026, 2)).toEqual({ from: '2026-02-01', to: '2026-02-28', days: 28 });
    expect(monthRange(2028, 2)).toEqual({ from: '2028-02-01', to: '2028-02-29', days: 29 });
    expect(monthRange(2026, 12)).toEqual({ from: '2026-12-01', to: '2026-12-31', days: 31 });
  });

  it('splits the month between versions of a contract, ending at the next version or the termination', () => {
    const segments = paySegments([version('v2', '2026-03-16', '4000'), version('v1', '2025-01-01', '3000')], new Map(), '2026-03-01', '2026-03-31');
    expect(segments.map((s) => [s.versionId, s.from, s.to, s.days])).toEqual([['v1', '2026-03-01', '2026-03-15', 15], ['v2', '2026-03-16', '2026-03-31', 16]]);
    const ended = paySegments([version('v1', '2025-01-01', '3000')], new Map([['c1', '2026-03-10']]), '2026-03-01', '2026-03-31');
    expect(ended.map((s) => [s.from, s.to, s.days])).toEqual([['2026-03-01', '2026-03-10', 10]]);
  });

  it('pays the salary for a whole month whatever the divisor, and the day rate for part of one, never more than the salary', () => {
    const whole = paySegments([version('v1', '2025-01-01', '3000')], new Map(), '2026-03-01', '2026-03-31');
    expect(basePay(whole, 31, 30).toFixed(2)).toBe('3000.00');
    const changed = paySegments([version('v1', '2025-01-01', '3000'), version('v2', '2026-03-16', '4000')], new Map(), '2026-03-01', '2026-03-31');
    expect(basePay(changed, 31, 30).toFixed(2)).toBe('3516.13');
    const joined = paySegments([version('v1', '2026-03-22', '3000')], new Map(), '2026-03-01', '2026-03-31');
    expect(basePay(joined, 31, 30).toFixed(2)).toBe('1000.00');
    expect(basePay(joined, 31, 31).toFixed(2)).toBe('967.74');
    const almost = paySegments([version('v1', '2026-03-01', '3000', '2026-03-30')], new Map(), '2026-03-01', '2026-03-31');
    expect(basePay(almost, 31, 28).toFixed(2)).toBe('3000.00');
  });

  it('adds allowances, bonuses and positive adjustments, and takes away the rest unless waived', () => {
    const totals = lineTotals([
      { kind: 'ALLOWANCE', amount: d('150'), waived: false },
      { kind: 'BONUS', amount: d('50'), waived: false },
      { kind: 'ADJUSTMENT', amount: d('-20'), waived: false },
      { kind: 'ADJUSTMENT', amount: d('30'), waived: false },
      { kind: 'DEDUCTION', amount: d('40'), waived: false },
      { kind: 'ABSENCE', amount: d('100'), waived: true },
      { kind: 'UNPAID_LEAVE', amount: d('200'), waived: false },
    ]);
    expect(totals.additions.toFixed(2)).toBe('230.00');
    expect(totals.deductions.toFixed(2)).toBe('260.00');
  });

  it('adds a commission, and takes it away when more was given back than earned (COMM-01)', () => {
    const line = (amount: string, waived = false) => lineTotals([{ kind: 'COMMISSION', amount: d(amount), waived }]);
    expect(line('400').additions.toFixed(2)).toBe('400.00');
    expect(line('400').deductions.toFixed(2)).toBe('0.00');
    expect(line('-500').additions.toFixed(2)).toBe('0.00');
    expect(line('-500').deductions.toFixed(2)).toBe('500.00');
    expect(line('400', true).additions.toFixed(2)).toBe('0.00');
  });

  it('takes a salary advance away, and nothing while it waits for the next month (ADV-01)', () => {
    const line = (waived: boolean) => lineTotals([{ kind: 'ADVANCE', amount: d('600'), waived }]);
    expect(line(false).deductions.toFixed(2)).toBe('600.00');
    expect(line(false).additions.toFixed(2)).toBe('0.00');
    expect(line(true).deductions.toFixed(2)).toBe('0.00');
  });

  it('adds approved overtime unless it was left off the payslip (PAY-EXTRAS-01)', () => {
    const line = (waived: boolean) => lineTotals([{ kind: 'OVERTIME', amount: d('41.94'), waived }]);
    expect(line(false).additions.toFixed(2)).toBe('41.94');
    expect(line(false).deductions.toFixed(2)).toBe('0.00');
    expect(line(true).additions.toFixed(2)).toBe('0.00');
  });

  it('pays a fixed allowance whole for a whole month, and by days for part of one (PAY-EXTRAS-01)', () => {
    expect(allowancePay(d('300'), 31, 31, 30).toFixed(2)).toBe('300.00');
    expect(allowancePay(d('300'), 10, 31, 30).toFixed(2)).toBe('100.00');
  });
});
