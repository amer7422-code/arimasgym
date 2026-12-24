import { Prisma } from '@prisma/client';
import {
  daysLate, dueNowRemaining, evenSchedule, instalmentSettingsOf, instalmentStates, minFirstPayment, rescheduleProblem, scheduleProblem,
  standingOf, type InstalmentSettings, type StoredInstalment,
} from './instalment-rules';

const d = (value: string | number) => new Prisma.Decimal(value);
const settings = (change: Partial<InstalmentSettings> = {}): InstalmentSettings => ({ ...instalmentSettingsOf(null), enabled: true, ...change });
const noOwn = { instalmentMinFirstType: null, instalmentMinFirstValue: null };
const today = '2026-12-24';

describe('SUB-INST-01 instalment rules', () => {
  it('starts off with early payment allowed and no minimum', () => {
    expect(instalmentSettingsOf(null)).toMatchObject({ enabled: false, maxCount: 3, intervalDays: 30, minFirstType: 'FIXED', earlyPay: true, bell: false, remindDays: 3, overdueBanner: false });
    expect(minFirstPayment(instalmentSettingsOf(null), noOwn, d('15000')).toFixed(2)).toBe('0.00');
  });

  it('takes the package minimum over the settings, as an amount or a percent, never above the price', () => {
    expect(minFirstPayment(settings({ minFirstType: 'PERCENT', minFirstValue: d(20) }), noOwn, d('15000')).toFixed(2)).toBe('3000.00');
    expect(minFirstPayment(settings({ minFirstType: 'PERCENT', minFirstValue: d(20) }), { instalmentMinFirstType: 'FIXED', instalmentMinFirstValue: d('1000') }, d('15000')).toFixed(2)).toBe('1000.00');
    expect(minFirstPayment(settings({ minFirstValue: d('20000') }), noOwn, d('15000')).toFixed(2)).toBe('15000.00');
  });

  it('splits a price equally, the last part taking the cents left over', () => {
    const rows = evenSchedule(d('10000'), 3, today, 30);
    expect(rows.map((r) => [r.dueDate, r.amount.toFixed(2)])).toEqual([[today, '3333.33'], ['2027-01-23', '3333.33'], ['2027-02-22', '3333.34']]);
    const withFirst = evenSchedule(d('15000'), 3, today, 30, d('5000'));
    expect(withFirst.map((r) => r.amount.toFixed(2))).toEqual(['5000.00', '5000.00', '5000.00']);
  });

  it('checks a new schedule: count, sum, first part today and at least the minimum, dates in order', () => {
    const s = settings();
    const ok = evenSchedule(d('15000'), 3, today, 30);
    expect(scheduleProblem(ok, d('15000'), s, d('3000'), today)).toBeNull();
    expect(scheduleProblem(ok.slice(0, 1), d('15000'), s, d(0), today)).toContain('at least two');
    expect(scheduleProblem(evenSchedule(d('15000'), 4, today, 30), d('15000'), s, d(0), today)).toContain('At most 3');
    expect(scheduleProblem(ok, d('14000'), s, d(0), today)).toContain('add up to 14000.00');
    expect(scheduleProblem(ok, d('15000'), s, d('6000'), today)).toContain('at least 6000.00');
    expect(scheduleProblem(ok, d('15000'), s, d(0), '2026-12-25')).toContain('sale day');
    const swapped = [ok[0]!, ok[2]!, ok[1]!];
    expect(scheduleProblem(swapped, d('15000'), s, d(0), today)).toContain('after the one before');
  });

  it('settles instalments oldest first and works out what is due now', () => {
    const rows: StoredInstalment[] = [
      { seq: 1, dueDate: '2026-12-01', amount: d('3000') },
      { seq: 2, dueDate: today, amount: d('6000') },
      { seq: 3, dueDate: '2027-01-24', amount: d('6000') },
    ];
    const states = instalmentStates(rows, d('4000'), today);
    expect(states.map((r) => [r.state, r.paid.toFixed(2), r.remaining.toFixed(2)])).toEqual([['PAID', '3000.00', '0.00'], ['DUE', '1000.00', '5000.00'], ['UPCOMING', '0.00', '6000.00']]);
    expect(instalmentStates(rows, d('1000'), today)[0]!.state).toBe('OVERDUE');
    expect(instalmentStates(rows, d('10000'), today)[2]).toMatchObject({ state: 'PARTIAL' });
    expect(dueNowRemaining(rows, d('4000'), today).toFixed(2)).toBe('5000.00');
    expect(dueNowRemaining(rows, d('9000'), today).toFixed(2)).toBe('0.00');
  });

  it('reschedules only what is owed, from today on and after the last paid instalment', () => {
    const rows: StoredInstalment[] = [
      { seq: 1, dueDate: '2026-12-01', amount: d('3000') },
      { seq: 2, dueDate: '2027-01-01', amount: d('6000') },
      { seq: 3, dueDate: '2027-02-01', amount: d('6000') },
    ];
    const states = instalmentStates(rows, d('4000'), today);
    const plan = (amounts: string[], days: string[]) => amounts.map((amount, i) => ({ dueDate: days[i]!, amount: d(amount) }));
    expect(rescheduleProblem(states, plan(['4000', '8000'], ['2027-01-05', '2027-02-05']), today)).toBeNull();
    expect(rescheduleProblem(states, plan(['4000', '7000'], ['2027-01-05', '2027-02-05']), today)).toContain('add up to 12000.00');
    expect(rescheduleProblem(states, plan(['12000'], ['2026-12-20']), today)).toContain('before today');
    expect(rescheduleProblem(instalmentStates(rows, d('15000'), today), plan(['1'], ['2027-01-05']), today)).toBe('Every instalment is paid');
  });
});

describe('SUB-INST-02 late instalments', () => {
  it('starts with every late step off, after three grace days', () => {
    expect(instalmentSettingsOf(null)).toMatchObject({
      graceDays: 3, followUp: false, followUpDays: 1, bookingBlock: false, bookingBlockDays: 7, entryStop: false, entryStopDays: 14,
    });
  });

  it('counts late days after the grace days, never below zero', () => {
    expect(daysLate('2026-12-24', today, 3)).toBe(0);
    expect(daysLate('2026-12-21', today, 3)).toBe(0);
    expect(daysLate('2026-12-20', today, 3)).toBe(1);
    expect(daysLate('2026-12-10', today, 0)).toBe(14);
    expect(daysLate('2027-01-10', today, 0)).toBe(0);
  });

  it('takes the instalments not yet due off per currency, and finds the most overdue one', () => {
    const rows: StoredInstalment[] = [
      { seq: 1, dueDate: '2026-12-01', amount: d('5000') },
      { seq: 2, dueDate: '2026-12-14', amount: d('5000') },
      { seq: 3, dueDate: '2027-01-14', amount: d('5000') },
    ];
    // 7000 paid: the first instalment is paid, the second is 3000 short and late, the third is not due yet.
    const standing = standingOf([
      { currency: 'SDG', states: instalmentStates(rows, d('7000'), today) },
      { currency: 'USD', states: instalmentStates([{ seq: 1, dueDate: '2027-02-01', amount: d('50') }], d('0'), today) },
    ], today, 3);
    expect(standing.notYetDue.get('SDG')?.toFixed(2)).toBe('5000.00');
    expect(standing.notYetDue.get('USD')?.toFixed(2)).toBe('50.00');
    expect(standing.mostDaysLate).toBe(7);
    expect(standingOf([{ currency: 'SDG', states: instalmentStates(rows, d('15000'), today) }], today, 3)).toEqual({ notYetDue: new Map(), mostDaysLate: 0 });
  });
});
