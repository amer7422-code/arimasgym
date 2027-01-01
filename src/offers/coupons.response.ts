import type { CouponKind, CouponProblem, CouponState } from "./coupon.rules";

// SMALL-01.

export interface CouponResponse {
  id: string;
  code: string;
  name: string;
  kind: CouponKind;
  /** A percent as "15", an amount as "50.00". */
  value: string;
  currency: string | null;
  startsOn: string | null;
  endsOn: string | null;
  maxUses: number | null;
  maxPerMember: number | null;
  planIds: string[];
  branchIds: string[];
  combinable: boolean;
  isActive: boolean;
  note: string | null;
  state: CouponState;
  uses: number;
  /** What it took off so far, in each currency. */
  given: { currency: string; amount: string }[];
  /** A coupon that was used is turned off, not deleted. */
  actions: { edit: boolean; remove: boolean };
}

export interface CouponsResponse {
  today: string;
  coupons: CouponResponse[];
  /** The currencies the active branches sell in. */
  currencies: string[];
}

export interface CouponCheckResponse {
  /** Null: the code may be used. */
  problem: CouponProblem | null;
  code: string;
  name: string | null;
  currency: string;
  /** The price before and after the coupon; the discount is null when the code is refused. */
  price: string;
  discount: string | null;
  finalPrice: string;
}
