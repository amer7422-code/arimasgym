import { Prisma } from "@prisma/client";
import { fmt, toMoney } from "../common/money";

// SMALL-01: what a coupon takes off a sale, and why it may not. Pure, so the rules are tested without the database.

export const COUPON_KINDS = ["PERCENT", "AMOUNT"] as const;
export type CouponKind = (typeof COUPON_KINDS)[number];

export const COUPON_CODE = /^[A-Z0-9_-]{3,24}$/;
/** A code is read the same however it was typed. */
export const couponCode = (raw: string): string =>
  raw.replace(/\s+/g, "").toUpperCase();

export type CouponProblem =
  | "NOT_FOUND"
  | "OFF"
  | "NOT_STARTED"
  | "ENDED"
  | "USED_UP"
  | "MEMBER_LIMIT"
  | "OTHER_PACKAGE"
  | "OTHER_BRANCH"
  | "OTHER_CURRENCY"
  | "WITH_DISCOUNT"
  | "FREE_ALREADY";

/** What the seller reads when the code is refused. */
export const COUPON_PROBLEMS: Record<CouponProblem, string> = {
  NOT_FOUND: "There is no coupon with this code",
  OFF: "This coupon is turned off",
  NOT_STARTED: "This coupon has not started yet",
  ENDED: "This coupon has ended",
  USED_UP: "This coupon reached its number of uses",
  MEMBER_LIMIT: "This member already used this coupon",
  OTHER_PACKAGE: "This coupon is not for this package",
  OTHER_BRANCH: "This coupon is not for this branch",
  OTHER_CURRENCY: "This coupon is in another currency",
  WITH_DISCOUNT: "This coupon does not come on top of another discount",
  FREE_ALREADY: "There is nothing left to take off this price",
};

export interface CouponTerms {
  kind: string;
  value: Prisma.Decimal;
  currency: string | null;
  startsOn: string | null;
  endsOn: string | null;
  maxUses: number | null;
  maxPerMember: number | null;
  planIds: readonly string[];
  branchIds: readonly string[];
  combinable: boolean;
  isActive: boolean;
}

export interface CouponSale {
  today: string;
  planId: string;
  branchId: string;
  currency: string;
  /** What is charged before the coupon. */
  price: Prisma.Decimal;
  /** Staff already took something off. */
  discounted: boolean;
  uses: number;
  memberUses: number;
}

export function couponProblem(
  coupon: CouponTerms,
  sale: CouponSale,
): CouponProblem | null {
  if (!coupon.isActive) return "OFF";
  if (coupon.startsOn && sale.today < coupon.startsOn) return "NOT_STARTED";
  if (coupon.endsOn && sale.today > coupon.endsOn) return "ENDED";
  if (coupon.branchIds.length > 0 && !coupon.branchIds.includes(sale.branchId))
    return "OTHER_BRANCH";
  if (coupon.planIds.length > 0 && !coupon.planIds.includes(sale.planId))
    return "OTHER_PACKAGE";
  if (coupon.kind === "AMOUNT" && coupon.currency !== sale.currency)
    return "OTHER_CURRENCY";
  if (coupon.maxUses !== null && sale.uses >= coupon.maxUses) return "USED_UP";
  if (coupon.maxPerMember !== null && sale.memberUses >= coupon.maxPerMember)
    return "MEMBER_LIMIT";
  if (sale.discounted && !coupon.combinable) return "WITH_DISCOUNT";
  return couponDiscount(coupon, sale.price).greaterThan(0)
    ? null
    : "FREE_ALREADY";
}

/** A percent is rounded to the cent; an amount never takes more than the price. */
export function couponDiscount(
  coupon: Pick<CouponTerms, "kind" | "value">,
  price: Prisma.Decimal,
): Prisma.Decimal {
  const off =
    coupon.kind === "PERCENT"
      ? price
          .times(coupon.value)
          .dividedBy(100)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
      : coupon.value;
  return Prisma.Decimal.min(off, price);
}

export type CouponState = "ACTIVE" | "UPCOMING" | "ENDED" | "USED_UP" | "OFF";

export function couponState(
  coupon: Pick<CouponTerms, "isActive" | "startsOn" | "endsOn" | "maxUses">,
  uses: number,
  today: string,
): CouponState {
  if (!coupon.isActive) return "OFF";
  if (coupon.endsOn && today > coupon.endsOn) return "ENDED";
  if (coupon.maxUses !== null && uses >= coupon.maxUses) return "USED_UP";
  return coupon.startsOn && today < coupon.startsOn ? "UPCOMING" : "ACTIVE";
}

export interface CouponInput {
  kind: CouponKind;
  value: string;
  currency?: string | null;
  startsOn?: string | null;
  endsOn?: string | null;
}

/** What is wrong with a coupon as it was written, or null. */
export function couponInputProblem(input: CouponInput): string | null {
  const value = toMoney(input.value);
  if (!value.greaterThan(0)) return "The discount must be more than zero";
  if (input.kind === "PERCENT" && value.greaterThan(100))
    return "A percent is at most 100";
  if (input.kind === "AMOUNT" && !input.currency)
    return "Choose the currency of the amount";
  if (input.startsOn && input.endsOn && input.startsOn > input.endsOn)
    return "The coupon ends before it starts";
  return null;
}

/** "15%" as 15, and an amount with its two decimals. */
export const couponValue = (kind: string, value: Prisma.Decimal): string =>
  kind === "PERCENT" ? value.toString() : fmt(value);
