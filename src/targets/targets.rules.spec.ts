import { Prisma } from "@prisma/client";
import type { MonthSale } from "../reports/seller-sales";
import {
  daysLeftIn,
  monthSpan,
  progressOf,
  shiftMonth,
  soldOf,
} from "./targets.rules";

const money = (value: string) => new Prisma.Decimal(value);
const plain = (progress: ReturnType<typeof progressOf>) => ({
  ...progress,
  remaining: progress.remaining.toFixed(2),
  expected: progress.expected.toFixed(2),
  perDay: progress.perDay?.toFixed(2) ?? null,
});

describe("TARGETS-01 sales targets", () => {
  it("counts months and the days left in them, today included", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(monthSpan("2028-02")).toEqual({
      from: "2028-02-01",
      to: "2028-02-29",
      days: 29,
    });
    expect(daysLeftIn("2026-12", "2026-12-01")).toBe(31);
    expect(daysLeftIn("2026-12", "2026-12-31")).toBe(1);
    expect(daysLeftIn("2026-11", "2026-12-01")).toBe(0);
    expect(daysLeftIn("2027-01", "2026-12-31")).toBe(31);
  });

  it("compares with an even pace over the days that are over", () => {
    // 20 of 30 days are over.
    const day = "2026-11-21";
    expect(
      plain(progressOf(money("30000"), money("15000"), "2026-11", day)),
    ).toEqual({
      status: "BEHIND",
      percent: 50,
      remaining: "15000.00",
      expected: "20000.00",
      perDay: "1500.00",
      daysLeft: 10,
    });
    expect(
      progressOf(money("30000"), money("20000"), "2026-11", day).status,
    ).toBe("ON_TRACK");
    // On the first day nothing is expected yet.
    expect(
      progressOf(money("30000"), money("0"), "2026-11", "2026-11-01").status,
    ).toBe("ON_TRACK");
  });

  it("never says 100% before the target is reached, and asks for enough each day", () => {
    const near = plain(
      progressOf(money("100"), money("99.99"), "2026-11", "2026-11-28"),
    );
    expect(near).toMatchObject({ percent: 99, remaining: "0.01", perDay: "0.01" });
    const over = plain(
      progressOf(money("100"), money("130"), "2026-11", "2026-11-28"),
    );
    expect(over).toMatchObject({
      status: "REACHED",
      percent: 130,
      remaining: "0.00",
      perDay: null,
    });
  });

  it("closes a month that is over and does not judge one that has not started", () => {
    expect(
      plain(progressOf(money("100"), money("60"), "2026-11", "2026-12-01")),
    ).toMatchObject({ status: "MISSED", perDay: null, daysLeft: 0 });
    expect(
      progressOf(money("100"), money("100"), "2026-11", "2026-12-01").status,
    ).toBe("REACHED");
    expect(
      progressOf(money("100"), money("0"), "2027-01", "2026-12-01").status,
    ).toBe("NOT_STARTED");
  });

  it("adds up what the target counts, in its currency, for the seller asked about", () => {
    const sale = (
      kind: MonthSale["kind"],
      sellerId: string | null,
      currency: string,
      amount: string,
      month = "2026-12",
    ): MonthSale => ({
      kind,
      sellerId,
      sellerName: sellerId,
      currency,
      amount: money(amount),
      count: 1,
      month,
    });
    const sales = [
      sale("subscriptions", "a", "SDG", "100.00"),
      sale("subscriptions", "a", "SDG", "70.00", "2026-11"),
      sale("shop", "a", "SDG", "20.50"),
      sale("shop", "a", "AED", "9.00"),
      sale("services", "b", "SDG", "5.00"),
      sale("subscriptions", null, "SDG", "40.00"),
    ];
    const all = soldOf(sales, "2026-12", "SDG", "ALL", "a");
    expect(all.counted.toFixed(2)).toBe("120.50");
    expect(all.others.map((one) => [one.currency, one.amount.toFixed(2)])).toEqual(
      [["AED", "9.00"]],
    );
    const subscriptions = soldOf(sales, "2026-12", "SDG", "SUBSCRIPTIONS", "a");
    expect(subscriptions.counted.toFixed(2)).toBe("100.00");
    expect(subscriptions.total.toFixed(2)).toBe("120.50");
    expect(subscriptions.others).toEqual([]);
    // The branch counts every seller, and sales with no seller.
    expect(soldOf(sales, "2026-12", "SDG", "ALL").counted.toFixed(2)).toBe(
      "165.50",
    );
  });
});
