import { Prisma } from '@prisma/client';
import { addDays, daysBetween } from '../common/dates';
import { fmt, ZERO } from '../common/money';
import type { GlanceAmounts, RevenueGlanceResponse } from './reports.response';

// DASH-LOOK-01: the calendar and arithmetic behind the dashboard's revenue card and stat cards. No database here.

export interface GlancePeriods {
  monthStart: string;
  today: string;
  // The same days of last month, so a month in progress is never compared with a whole one.
  previousStart: string;
  previousEnd: string;
}

export function glancePeriods(today: string): GlancePeriods {
  const monthStart = `${today.slice(0, 7)}-01`;
  const lastOfPrevious = addDays(monthStart, -1);
  const previousStart = `${lastOfPrevious.slice(0, 7)}-01`;
  const sameDay = addDays(previousStart, daysBetween(monthStart, today));
  // On 31 March, February ends first: compare with the whole of February.
  return {
    monthStart,
    today,
    previousStart,
    previousEnd: sameDay > lastOfPrevious ? lastOfPrevious : sameDay,
  };
}

// Percent change with one decimal; null when there is nothing to compare with.
export function percentChange(
  current: Prisma.Decimal,
  previous: Prisma.Decimal,
): number | null {
  if (previous.isZero()) return null;
  return current
    .minus(previous)
    .dividedBy(previous.abs())
    .times(100)
    .toDecimalPlaces(1)
    .toNumber();
}

// One posted total: a local calendar day, a currency, and money earned (REVENUE) or spent (EXPENSE).
export interface GlanceRow {
  day: string;
  currency: string;
  type: string;
  amount: Prisma.Decimal | string | number;
}

type Totals = { revenue: Prisma.Decimal; expenses: Prisma.Decimal };

function sum(rows: readonly GlanceRow[], from: string, to: string): Totals {
  const totals: Totals = { revenue: ZERO, expenses: ZERO };
  for (const row of rows) {
    if (row.day < from || row.day > to) continue;
    if (row.type === 'REVENUE')
      totals.revenue = totals.revenue.plus(row.amount);
    if (row.type === 'EXPENSE')
      totals.expenses = totals.expenses.plus(row.amount);
  }
  return totals;
}

function amounts(totals: Totals): GlanceAmounts {
  return {
    revenue: fmt(totals.revenue),
    expenses: fmt(totals.expenses),
    net: fmt(totals.revenue.minus(totals.expenses)),
  };
}

// Amounts of different currencies are never added together: the card shows the branch currency and names the others.
export function buildRevenueGlance(
  branch: { id: string; currency: string },
  today: string,
  rows: readonly GlanceRow[],
): RevenueGlanceResponse {
  const periods = glancePeriods(today);
  const own = rows.filter((row) => row.currency === branch.currency);
  const month = sum(own, periods.monthStart, today);
  const previous = sum(own, periods.previousStart, periods.previousEnd);
  const days = daysBetween(periods.monthStart, today) + 1;
  return {
    branchId: branch.id,
    currency: branch.currency,
    today: { date: today, ...amounts(sum(own, today, today)) },
    month: { from: periods.monthStart, to: today, ...amounts(month) },
    previous: {
      from: periods.previousStart,
      to: periods.previousEnd,
      ...amounts(previous),
    },
    change: {
      revenue: percentChange(month.revenue, previous.revenue),
      expenses: percentChange(month.expenses, previous.expenses),
      net: percentChange(
        month.revenue.minus(month.expenses),
        previous.revenue.minus(previous.expenses),
      ),
    },
    daily: Array.from({ length: days }, (_, index) => {
      const date = addDays(periods.monthStart, index);
      return { date, revenue: fmt(sum(own, date, date).revenue) };
    }),
    otherCurrencies: [
      ...new Set(
        rows
          .filter(
            (row) =>
              row.currency !== branch.currency && row.day >= periods.monthStart,
          )
          .map((row) => row.currency),
      ),
    ].sort(),
  };
}
