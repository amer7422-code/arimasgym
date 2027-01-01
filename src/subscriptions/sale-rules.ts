import { Prisma, type StaffRole } from '@prisma/client';

// MEM-ADD-001: price and eligibility rules shared by the subscription sale and the add-member flow.
// Money stays in Prisma.Decimal; amounts are rounded to two decimals half up, like every money field.

const HUNDRED = new Prisma.Decimal(100);

export function fmtPercent(value: Prisma.Decimal): string {
  return value.toFixed(2);
}

// The lowest price a seller without discount.unlimited may charge on a plan with a discount cap.
export function discountFloor(listPrice: Prisma.Decimal, maxDiscountPercent: Prisma.Decimal): Prisma.Decimal {
  return listPrice.times(HUNDRED.minus(maxDiscountPercent)).dividedBy(HUNDRED).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export interface PriceQuote {
  listPrice: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  discountPercent: Prisma.Decimal;
  finalPrice: Prisma.Decimal;
}

// A discount given either as a percent or as an amount (not both). The other one is derived from it,
// which is how the screen keeps the two fields in step.
export function quotePrice(
  listPrice: Prisma.Decimal,
  discount: { percent?: string; amount?: string },
): PriceQuote {
  if (discount.percent !== undefined && discount.amount !== undefined) throw new RangeError('Give the discount as a percent or as an amount, not both');
  let discountAmount = new Prisma.Decimal(0);
  if (discount.percent !== undefined) {
    const percent = new Prisma.Decimal(discount.percent);
    if (percent.isNegative() || percent.greaterThan(HUNDRED)) throw new RangeError('The discount percent must be between 0 and 100');
    discountAmount = listPrice.times(percent).dividedBy(HUNDRED).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  } else if (discount.amount !== undefined) {
    discountAmount = new Prisma.Decimal(discount.amount);
    if (discountAmount.isNegative() || discountAmount.greaterThan(listPrice)) throw new RangeError('The discount cannot be more than the price');
  }
  const discountPercent = listPrice.isZero()
    ? new Prisma.Decimal(0)
    : discount.percent !== undefined
      ? new Prisma.Decimal(discount.percent).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
      : discountAmount.times(HUNDRED).dividedBy(listPrice).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  return { listPrice, discountAmount, discountPercent, finalPrice: listPrice.minus(discountAmount) };
}

// Whole years between a birth date and a day, both YYYY-MM-DD.
export function ageOn(birthDate: string, day: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const [y, m, d] = day.split('-').map(Number);
  let age = y - by;
  if (m < bm || (m === bm && d < bd)) age -= 1;
  return age;
}

// An active staff member who works at the branch (an all-branch or that-branch assignment). With a role,
// only that base role counts, which includes custom roles built on it. The kiosk never counts.
export async function staffAtBranch(
  tx: Prisma.TransactionClient,
  userId: string,
  branchId: string,
  role?: StaffRole,
): Promise<boolean> {
  const found = await tx.staffAssignment.findFirst({
    where: {
      userId,
      OR: [{ branchId: null }, { branchId }],
      role: role ?? { not: 'KIOSK' },
      user: { status: 'ACTIVE' },
    },
    select: { id: true },
  });
  return found !== null;
}

// HR-STAFF-02: a trainer is an active staff member who works at the branch with the trainer role (or a custom role
// built on it) or who is classified as a trainer on the add-staff screen. The kiosk never counts.
export async function trainerAtBranch(tx: Prisma.TransactionClient, userId: string, branchId: string): Promise<boolean> {
  const found = await tx.staffAssignment.findFirst({
    where: {
      userId,
      role: { not: 'KIOSK' },
      user: { status: 'ACTIVE' },
      AND: [
        { OR: [{ branchId: null }, { branchId }] },
        { OR: [{ role: 'TRAINER' }, { user: { staffClassifications: { has: 'TRAINER' } } }] },
      ],
    },
    select: { id: true },
  });
  return found !== null;
}

// The same people as a list, by id with the name to show: the trainer role here, or classified as a trainer.
export async function trainersAtBranch(db: Pick<Prisma.TransactionClient, 'staffAssignment'>, branchId: string): Promise<Map<string, string>> {
  const rows = await db.staffAssignment.findMany({
    where: {
      role: { not: 'KIOSK' },
      user: { status: 'ACTIVE' },
      AND: [
        { OR: [{ branchId: null }, { branchId }] },
        { OR: [{ role: 'TRAINER' }, { user: { staffClassifications: { has: 'TRAINER' } } }] },
      ],
    },
    select: { user: { select: { id: true, fullName: true, phone: true } } },
  });
  return new Map(rows.map(({ user }) => [user.id, user.fullName ?? user.phone]));
}
