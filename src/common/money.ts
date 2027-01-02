import { Prisma } from '@prisma/client';

export const MONEY_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;
export const ZERO = new Prisma.Decimal(0);

// Amounts travel as strings ("1500.00") and are handled as Decimal, never as float.
export function toMoney(value: string): Prisma.Decimal {
  if (!MONEY_PATTERN.test(value)) throw new Error(`invalid amount: ${value}`);
  return new Prisma.Decimal(value);
}

export const sameMoney = (a: Prisma.Decimal | null, b: Prisma.Decimal | null): boolean => (a && b ? a.equals(b) : a === b);

export function fmt(value: Prisma.Decimal | null | undefined): string {
  return (value ?? ZERO).toFixed(2);
}

// UI-MONEY-01: money inside a sentence that staff read on a screen is written as the screens write it: 10,000.00.
export function moneyText(value: Prisma.Decimal | null | undefined): string {
  return fmt(value).replace(/\B(?=(\d{3})+\.)/g, ',');
}
