import { Prisma } from "@prisma/client";
import {
  costAfterCancel,
  costAfterReceipt,
  formatCost,
} from "../catalog/inventory.rules";
import {
  baseUnitCost,
  lineAmounts,
  purchaseMoney,
  purchasedOnProblem,
} from "./purchasing.rules";

const d = (value: string) => new Prisma.Decimal(value);

describe("INV-01 purchase sums", () => {
  it("turns a carton's price into the cost of one piece", () => {
    const line = lineAmounts(d("2"), d("12"), d("1000"));
    expect(line.lineTotal.toFixed(2)).toBe("2000.00");
    expect(line.baseQuantity.toString()).toBe("24");
    expect(formatCost(baseUnitCost(line))).toBe("83.3333");
  });

  it("takes payments that wait or stand off what is owed, and no others", () => {
    expect(
      purchaseMoney(d("100"), [
        { status: "APPROVED", amount: d("30") },
        { status: "PENDING", amount: d("20") },
        { status: "REJECTED", amount: d("50") },
        { status: "CANCELLED", amount: d("50") },
        { status: "REVERSED", amount: d("50") },
      ]),
    ).toEqual({
      total: "100.00",
      paid: "30.00",
      waiting: "20.00",
      owed: "50.00",
    });
  });

  it("accepts a day on the invoice from a year back to today", () => {
    expect(purchasedOnProblem("2026-12-25", "2026-12-25")).toBeNull();
    expect(purchasedOnProblem("2025-12-25", "2026-12-25")).toBeNull();
    expect(purchasedOnProblem("2026-12-26", "2026-12-25")).toMatch(/future/);
    expect(purchasedOnProblem("2025-01-01", "2026-12-25")).toMatch(/days ago/);
    expect(purchasedOnProblem("2026-02-30", "2026-12-25")).toMatch(/real date/);
  });
});

describe("INV-01 average cost", () => {
  it("moves with each purchase by how much came in", () => {
    // 10 at 100, then 10 at 200.
    expect(
      costAfterReceipt(d("10"), d("100"), d("10"), d("200"))?.toString(),
    ).toBe("150");
    // The first known cost counts for everything there; an empty shelf starts again.
    expect(costAfterReceipt(d("10"), null, d("5"), d("80"))?.toString()).toBe(
      "80",
    );
    expect(
      costAfterReceipt(d("0"), d("100"), d("5"), d("80"))?.toString(),
    ).toBe("80");
    // Goods whose cost nobody knows leave the average alone.
    expect(costAfterReceipt(d("10"), d("100"), d("5"), null)?.toString()).toBe(
      "100",
    );
    expect(costAfterReceipt(d("10"), null, d("5"), null)).toBeNull();
  });

  it("goes back when a purchase is cancelled, and never below zero", () => {
    expect(
      costAfterCancel(d("20"), d("150"), d("10"), d("200"))?.toString(),
    ).toBe("100");
    expect(
      costAfterCancel(d("10"), d("150"), d("10"), d("200"))?.toString(),
    ).toBe("150");
    expect(
      costAfterCancel(d("12"), d("150"), d("10"), d("200"))?.toString(),
    ).toBe("150");
  });
});
