import { Prisma } from "@prisma/client";
import {
  allowanceState,
  coversMonth,
  DEFAULT_PAY_EXTRA_RULES,
  hourRate,
  overtimeAmount,
  splitMinutes,
} from "./pay-extras.rules";

const d = (value: string) => new Prisma.Decimal(value);
const night = DEFAULT_PAY_EXTRA_RULES;

describe("allowances and overtime rules (PAY-EXTRAS-01)", () => {
  it("is off until somebody switches it on", () => {
    expect(DEFAULT_PAY_EXTRA_RULES.overtimeEnabled).toBe(false);
    expect(DEFAULT_PAY_EXTRA_RULES.allowancesEnabled).toBe(false);
  });

  it("splits minutes by the night of the branch's own clock", () => {
    // 18:00 in Cairo in winter is 16:00 UTC; the night starts at 19:00 and ends at 7:00.
    const at = (utc: string) => new Date(`2027-01-10T${utc}:00Z`);
    expect(splitMinutes(at("16:00"), 120, night, "Africa/Cairo")).toEqual({
      day: 60,
      night: 60,
    });
    expect(splitMinutes(at("16:00"), 45, night, "Africa/Cairo")).toEqual({
      day: 45,
      night: 0,
    });
    // Past midnight it is still the same night.
    expect(splitMinutes(at("20:00"), 240, night, "Africa/Cairo")).toEqual({
      day: 0,
      night: 240,
    });
    // From 6:00 to 8:00 in the morning.
    expect(splitMinutes(at("04:00"), 120, night, "Africa/Cairo")).toEqual({
      day: 60,
      night: 60,
    });
  });

  it("knows a night inside one day, and no night at all", () => {
    const from = new Date("2027-01-10T00:00:00Z");
    expect(
      splitMinutes(
        from,
        180,
        { nightFromMinute: 60, nightUntilMinute: 120 },
        "UTC",
      ),
    ).toEqual({ day: 120, night: 60 });
    expect(
      splitMinutes(
        from,
        180,
        { nightFromMinute: 300, nightUntilMinute: 300 },
        "UTC",
      ),
    ).toEqual({ day: 180, night: 0 });
  });

  it("pays an hour of the month's pay with what its time adds", () => {
    const rate = hourRate(d("3000"), 30, d("8"));
    expect(rate.toString()).toBe("12.5");
    expect(
      overtimeAmount(
        { day: 60, night: 60 },
        rate,
        DEFAULT_PAY_EXTRA_RULES,
      ).toFixed(2),
    ).toBe("38.13");
    expect(
      overtimeAmount(
        { day: 0, night: 0 },
        rate,
        DEFAULT_PAY_EXTRA_RULES,
      ).toFixed(2),
    ).toBe("0.00");
  });

  it("pays an allowance from its first month to its last", () => {
    const open = { startsMonth: "2027-01", endsMonth: null };
    const closed = { startsMonth: "2027-01", endsMonth: "2027-03" };
    expect(coversMonth(open, "2026-12")).toBe(false);
    expect(coversMonth(open, "2030-01")).toBe(true);
    expect(coversMonth(closed, "2027-03")).toBe(true);
    expect(coversMonth(closed, "2027-04")).toBe(false);
  });

  it("says where an allowance stands in a month", () => {
    const one = { startsMonth: "2027-02", endsMonth: "2027-03" };
    const state = (status: string, month: string) =>
      allowanceState({ status, ...one }, month);
    expect(state("PENDING", "2027-02")).toBe("WAITING");
    expect(state("APPROVED", "2027-01")).toBe("UPCOMING");
    expect(state("APPROVED", "2027-02")).toBe("ACTIVE");
    expect(state("APPROVED", "2027-04")).toBe("ENDED");
    expect(state("REJECTED", "2027-02")).toBe("REJECTED");
    expect(state("CANCELLED", "2027-02")).toBe("CANCELLED");
  });
});
