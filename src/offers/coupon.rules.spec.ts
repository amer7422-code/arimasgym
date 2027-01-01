import { Prisma } from "@prisma/client";
import {
  couponCode,
  couponDiscount,
  couponInputProblem,
  couponProblem,
  couponState,
  couponValue,
  type CouponSale,
  type CouponTerms,
} from "./coupon.rules";

const money = (value: string) => new Prisma.Decimal(value);
const coupon = (more: Partial<CouponTerms> = {}): CouponTerms => ({
  kind: "PERCENT",
  value: money("15"),
  currency: null,
  startsOn: null,
  endsOn: null,
  maxUses: null,
  maxPerMember: null,
  planIds: [],
  branchIds: [],
  combinable: false,
  isActive: true,
  ...more,
});
const sale = (more: Partial<CouponSale> = {}): CouponSale => ({
  today: "2027-01-10",
  planId: "p1",
  branchId: "b1",
  currency: "SDG",
  price: money("9000.00"),
  discounted: false,
  uses: 0,
  memberUses: 0,
  ...more,
});

describe("SMALL-01 coupons", () => {
  it("reads a code however it was typed", () => {
    expect(couponCode(" new year-27 ")).toBe("NEWYEAR-27");
  });

  it("takes a percent to the cent and never more than the price", () => {
    const off = (kind: string, value: string, price: string) =>
      couponDiscount({ kind, value: money(value) }, money(price)).toFixed(2);
    expect(off("PERCENT", "15", "9000.00")).toBe("1350.00");
    expect(off("PERCENT", "33.33", "10.01")).toBe("3.34");
    expect(off("PERCENT", "100", "9000.00")).toBe("9000.00");
    expect(off("AMOUNT", "500.00", "9000.00")).toBe("500.00");
    expect(off("AMOUNT", "500.00", "300.00")).toBe("300.00");
  });

  it("says why a coupon is refused", () => {
    expect(couponProblem(coupon(), sale())).toBeNull();
    expect(couponProblem(coupon({ isActive: false }), sale())).toBe("OFF");
    expect(couponProblem(coupon({ startsOn: "2027-01-11" }), sale())).toBe(
      "NOT_STARTED",
    );
    expect(couponProblem(coupon({ endsOn: "2027-01-09" }), sale())).toBe(
      "ENDED",
    );
    // The first and the last day both count.
    expect(
      couponProblem(
        coupon({ startsOn: "2027-01-10", endsOn: "2027-01-10" }),
        sale(),
      ),
    ).toBeNull();
    expect(couponProblem(coupon({ branchIds: ["b2"] }), sale())).toBe(
      "OTHER_BRANCH",
    );
    expect(couponProblem(coupon({ planIds: ["p2"] }), sale())).toBe(
      "OTHER_PACKAGE",
    );
    expect(
      couponProblem(
        coupon({ kind: "AMOUNT", value: money("50"), currency: "EGP" }),
        sale(),
      ),
    ).toBe("OTHER_CURRENCY");
    expect(couponProblem(coupon({ maxUses: 3 }), sale({ uses: 3 }))).toBe(
      "USED_UP",
    );
    expect(
      couponProblem(coupon({ maxPerMember: 1 }), sale({ memberUses: 1 })),
    ).toBe("MEMBER_LIMIT");
    expect(couponProblem(coupon(), sale({ price: money("0") }))).toBe(
      "FREE_ALREADY",
    );
  });

  it("comes on top of a staff discount only when it is allowed to", () => {
    const lowered = sale({ discounted: true });
    expect(couponProblem(coupon(), lowered)).toBe("WITH_DISCOUNT");
    expect(couponProblem(coupon({ combinable: true }), lowered)).toBeNull();
  });

  it("shows one state for the list", () => {
    const state = (more: Partial<CouponTerms>, uses = 0) =>
      couponState(coupon(more), uses, "2027-01-10");
    expect(state({})).toBe("ACTIVE");
    expect(state({ startsOn: "2027-02-01" })).toBe("UPCOMING");
    expect(state({ endsOn: "2027-01-09" })).toBe("ENDED");
    expect(state({ maxUses: 2 }, 2)).toBe("USED_UP");
    expect(state({ isActive: false, maxUses: 2 }, 2)).toBe("OFF");
  });

  it("refuses a coupon that makes no sense", () => {
    const wrong = (more: object) =>
      couponInputProblem({ kind: "PERCENT", value: "10", ...more });
    expect(wrong({})).toBeNull();
    expect(wrong({ value: "0" })).toMatch(/more than zero/);
    expect(wrong({ value: "101" })).toMatch(/at most 100/);
    expect(wrong({ kind: "AMOUNT", value: "101" })).toMatch(/currency/);
    expect(wrong({ startsOn: "2027-02-01", endsOn: "2027-01-01" })).toMatch(
      /ends before/,
    );
  });

  it("writes a percent plainly and an amount with its decimals", () => {
    expect(couponValue("PERCENT", money("15.00"))).toBe("15");
    expect(couponValue("AMOUNT", money("50"))).toBe("50.00");
  });
});
