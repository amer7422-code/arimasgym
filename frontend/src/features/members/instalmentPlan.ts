// SUB-INST-01: the dated parts of a sale on instalments, worked out on the screen the way the server checks them.
// Money is counted in cents so the parts always add up to the price.

export type InstalmentRow = { dueDate: string; amount: string };

export type InstalmentOffer = {
  allowed: boolean;
  maxCount: number;
  intervalDays: number;
  minFirst: string | null;
  today: string;
};

export const toCents = (value: string): number | null => (/^\d{1,10}(\.\d{1,2})?$/.test(value.trim()) ? Math.round(Number(value.trim()) * 100) : null);
export const fromCents = (cents: number): string => (cents / 100).toFixed(2);

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Equal parts every intervalDays from today; the last part takes the cents left over. With a first payment, the
// rest is split over the other parts.
export function evenRows(priceCents: number, count: number, today: string, intervalDays: number, firstCents: number | null = null): InstalmentRow[] {
  const rows: InstalmentRow[] = [];
  const split = (total: number, parts: number, from: number) => {
    const each = Math.floor(total / parts);
    for (let i = 0; i < parts; i += 1) {
      rows.push({ dueDate: addDays(today, (from + i) * intervalDays), amount: fromCents(i === parts - 1 ? total - each * (parts - 1) : each) });
    }
  };
  if (firstCents !== null) {
    rows.push({ dueDate: today, amount: fromCents(firstCents) });
    split(priceCents - firstCents, count - 1, 1);
  } else {
    split(priceCents, count, 0);
  }
  return rows;
}

export type RowsProblem = 'count' | 'amount' | 'sum' | 'first' | 'firstDay' | 'order' | null;

// What is wrong with the parts, or null: the same rules the server checks before the sale.
export function rowsProblem(rows: InstalmentRow[], priceCents: number, offer: InstalmentOffer): RowsProblem {
  if (rows.length < 2 || rows.length > offer.maxCount) return 'count';
  const cents = rows.map((row) => toCents(row.amount));
  if (cents.some((value) => value === null || value <= 0)) return 'amount';
  if ((cents as number[]).reduce((sum, value) => sum + value, 0) !== priceCents) return 'sum';
  const min = offer.minFirst ? toCents(offer.minFirst) ?? 0 : 0;
  if ((cents[0] as number) < Math.min(min, priceCents)) return 'first';
  if (rows[0]!.dueDate !== offer.today) return 'firstDay';
  for (let i = 1; i < rows.length; i += 1) if (!rows[i]!.dueDate || rows[i]!.dueDate <= rows[i - 1]!.dueDate) return 'order';
  return null;
}
