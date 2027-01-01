import { Prisma } from "@prisma/client";
import {
  commissionOf,
  isBlank,
  monthsStillOpen,
  ratesFor,
  startOf,
  type CommissionEvent,
  type RateRow,
} from "./commissions.rules";

const d = (value: string) => new Prisma.Decimal(value);
const rate = (change: Partial<RateRow> = {}): RateRow => ({
  branchId: "b1",
  userId: null,
  fromMonth: "2027-01",
  active: true,
  subscriptions: d("10"),
  renewals: d("5"),
  shop: null,
  services: null,
  sessionAmount: d("50"),
  currency: "SDG",
  ...change,
});
const nothing = {
  subscriptions: null,
  renewals: null,
  shop: null,
  services: null,
  sessionAmount: null,
};
const event = (change: Partial<CommissionEvent> = {}): CommissionEvent => ({
  source: "ALLOCATION",
  sourceId: "a1",
  kind: "SUBSCRIPTION",
  branchId: "b1",
  userId: "u1",
  month: "2027-01",
  at: new Date("2027-01-10T10:00:00Z"),
  rateMonth: "2027-01",
  saleMonth: "2027-01",
  base: d("1000"),
  currency: "SDG",
  given: null,
  ...change,
});
const worth = (one: CommissionEvent, rows: RateRow[]) => {
  const found = commissionOf(one, rows);
  return found && `${found.amount.toFixed(2)} ${found.currency}`;
};

describe("COMM-01 commissions on collected money", () => {
  it("pays a percentage of what was collected, by what was sold", () => {
    const rows = [rate()];
    expect(worth(event(), rows)).toBe("100.00 SDG");
    expect(worth(event({ kind: "RENEWAL" }), rows)).toBe("50.00 SDG");
    // No rate for the shop, so nothing at all and not a line of zero.
    expect(worth(event({ kind: "SHOP" }), rows)).toBeNull();
    expect(worth(event({ base: d("0.04") }), rows)).toBeNull();
  });

  it("pays an amount for each session, in the currency of the rate", () => {
    const session = {
      kind: "SESSION",
      source: "SESSION",
      base: null,
      currency: null,
    } as const;
    expect(worth(event(session), [rate()])).toBe("50.00 SDG");
    expect(worth(event({ ...session, source: "SESSION_BACK" }), [rate()])).toBe(
      "-50.00 SDG",
    );
  });

  it("takes back exactly what was given, whatever the rates are now", () => {
    const back = event({ source: "RELEASE", base: d("-333.33") });
    const given = { rate: d("10"), amount: d("33.33"), currency: "SDG" };
    expect(worth(back, [rate()])).toBe("-33.33 SDG");
    expect(worth({ ...back, given }, [rate({ subscriptions: d("90") })])).toBe(
      "-33.33 SDG",
    );
    expect(worth({ ...back, given }, [])).toBe("-33.33 SDG");
    // Half a cent goes the same way both times.
    const half = d("0.05");
    expect(worth(event({ base: half }), [rate()])).toBe("0.01 SDG");
    expect(
      worth(event({ source: "RELEASE", base: half.negated() }), [rate()]),
    ).toBe("-0.01 SDG");
  });

  it("starts with the first month that is on, and leaves what was sold before it", () => {
    const rows = [rate({ fromMonth: "2026-12", active: false }), rate()];
    expect(startOf(rows, "b1")).toBe("2027-01");
    expect(startOf(rows, "b2")).toBeNull();
    expect(worth(event({ saleMonth: "2026-12" }), rows)).toBeNull();
    // Paid before the start, settled after it.
    expect(worth(event({ rateMonth: "2026-12" }), rows)).toBeNull();
    expect(worth(event({ branchId: "b2" }), rows)).toBeNull();
  });

  it("follows the rates of the month the money was paid in", () => {
    const rows = [
      rate(),
      rate({ fromMonth: "2027-03", subscriptions: d("20") }),
      rate({ fromMonth: "2027-05", active: false }),
    ];
    expect(worth(event({ rateMonth: "2027-02" }), rows)).toBe("100.00 SDG");
    expect(worth(event({ rateMonth: "2027-04" }), rows)).toBe("200.00 SDG");
    expect(worth(event({ rateMonth: "2027-05" }), rows)).toBeNull();
  });

  it("lets one person have other rates, or none, and the branch's wherever theirs is blank", () => {
    const own = rate({
      ...nothing,
      userId: "u1",
      subscriptions: d("15"),
    });
    const mine = ratesFor([rate(), own], "b1", "u1", "2027-01");
    expect(mine?.subscriptions?.toFixed(2)).toBe("15.00");
    expect(mine?.renewals?.toFixed(2)).toBe("5.00");
    expect(mine?.sessionAmount?.toFixed(2)).toBe("50.00");
    expect(mine?.own).toBe(true);
    expect(ratesFor([rate(), own], "b1", "u2", "2027-01")?.own).toBe(false);
    const none = { ...own, active: false };
    expect(ratesFor([rate(), none], "b1", "u1", "2027-01")).toBeNull();
    // A zero of their own is a zero, not the branch's rate.
    expect(
      worth(event(), [rate(), { ...own, subscriptions: d("0") }]),
    ).toBeNull();
    // Taken off again from a later month: back to the branch's.
    const off = rate({ ...nothing, userId: "u1", fromMonth: "2027-02" });
    expect(isBlank(off)).toBe(true);
    const later = ratesFor([rate(), own, off], "b1", "u1", "2027-02");
    expect(later?.subscriptions?.toFixed(2)).toBe("10.00");
    expect(later?.own).toBe(false);
    // Nobody earns at a branch that is off, whatever is written for them.
    expect(ratesFor([own], "b1", "u1", "2027-01")).toBeNull();
  });

  it("leaves to an earlier payroll month what its own payslip still has to hold", () => {
    expect(monthsStillOpen("2027-03", [])).toEqual([]);
    expect(
      monthsStillOpen("2027-03", [
        { month: "2026-12", approved: true },
        { month: "2027-02", approved: false },
        { month: "2027-03", approved: false },
      ]),
    ).toEqual(["2027-02", "2027-01"]);
    // The first payroll of a branch takes everything before it.
    expect(
      monthsStillOpen("2027-03", [{ month: "2027-03", approved: false }]),
    ).toEqual([]);
  });
});
