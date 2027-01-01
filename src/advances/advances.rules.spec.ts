import { Prisma } from "@prisma/client";
import {
  advanceLimit,
  advanceProblem,
  advanceRoom,
  DEFAULT_ADVANCE_RULES,
  isExpired,
  type AdvanceRules,
} from "./advances.rules";

const d = (value: string) => new Prisma.Decimal(value);
const on: AdvanceRules = { ...DEFAULT_ADVANCE_RULES, enabled: true };
const room = (rules: AdvanceRules, ...amounts: string[]) =>
  advanceRoom(
    d("3000"),
    rules,
    amounts.map((amount) => ({ amount: d(amount) })),
  );

describe("ADV-01 what a month allows", () => {
  it("is a share of the base pay, never rounded up", () => {
    expect(advanceLimit(d("3000"), d("30")).toFixed(2)).toBe("900.00");
    expect(advanceLimit(d("3333.33"), d("33.33")).toFixed(2)).toBe("1110.99");
    expect(advanceLimit(d("0"), d("30")).toFixed(2)).toBe("0.00");
  });

  it("counts every advance of the month, and never falls below nothing", () => {
    const twice = { ...on, maxPerMonth: 2 };
    const left = room(twice, "500");
    expect(left.used.toFixed(2)).toBe("500.00");
    expect(left.left.toFixed(2)).toBe("400.00");
    expect(left.timesLeft).toBe(1);
    // The percentage was lowered after these were given.
    expect(room(twice, "500", "600").left.toFixed(2)).toBe("0.00");
    expect(room(on, "500", "100").timesLeft).toBe(0);
  });
});

describe("ADV-01 why nobody can ask now", () => {
  it("is off until the owner switches it on", () => {
    expect(advanceProblem(DEFAULT_ADVANCE_RULES, 10, room(on))).toBe("OFF");
    expect(advanceProblem(on, 10, room(on))).toBeNull();
  });

  it("keeps to the days of the month", () => {
    const days = { ...on, fromDay: 10, untilDay: 20 };
    expect(
      [9, 10, 20, 21].map((day) => advanceProblem(days, day, room(on))),
    ).toEqual(["DAYS", null, null, "DAYS"]);
  });

  it("needs a salary, a time left and money left, in that order", () => {
    expect(advanceProblem(on, 10, null)).toBe("NO_SALARY");
    expect(advanceProblem(on, 10, advanceRoom(d("0"), on, []))).toBe(
      "NO_SALARY",
    );
    expect(advanceProblem(on, 10, room(on, "100"))).toBe("TIMES");
    const twice = { ...on, maxPerMonth: 2 };
    expect(advanceProblem(twice, 10, room(twice, "900"))).toBe("FULL");
  });
});

describe("ADV-01 a month that is over", () => {
  it("ends what nobody paid, and leaves the rest as it is", () => {
    expect(isExpired("PENDING", "2026-12", "2027-01")).toBe(true);
    expect(isExpired("APPROVED", "2026-12", "2027-01")).toBe(true);
    expect(isExpired("PAID", "2026-12", "2027-01")).toBe(false);
    expect(isExpired("PENDING", "2027-01", "2027-01")).toBe(false);
  });
});
