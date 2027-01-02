import { Prisma } from "@prisma/client";
import { budgetState, monthsOfYear, usedPercent } from "./budgets.rules";

const money = (value: string | number) => new Prisma.Decimal(value);

describe("budget rules (FIN-PAGES-01)", () => {
  it("warns from the percent the branch chose, and says it is passed only above it", () => {
    const state = (spent: number, warn = 80) =>
      budgetState(money(1000), money(spent), warn);
    expect(state(799)).toBe("UNDER");
    expect(state(800)).toBe("NEAR");
    expect(state(1000)).toBe("NEAR");
    expect(state(1000.01)).toBe("OVER");
    expect(state(899, 90)).toBe("UNDER");
  });

  it("says nothing about a category without a budget", () => {
    expect(budgetState(null, money(50), 80)).toBe("NONE");
    expect(usedPercent(null, money(50))).toBeNull();
    expect(usedPercent(money(0), money(50))).toBeNull();
  });

  it("rounds the used part down, so 100 is said only once it is spent", () => {
    expect(usedPercent(money(1000), money("999.99"))).toBe(99);
    expect(usedPercent(money(1000), money(1000))).toBe(100);
    expect(usedPercent(money(1000), money(1234))).toBe(123);
  });

  it("lists the months of a year", () => {
    const months = monthsOfYear("2027-05");
    expect(months).toHaveLength(12);
    expect([months[0], months[11]]).toEqual(["2027-01", "2027-12"]);
  });
});
