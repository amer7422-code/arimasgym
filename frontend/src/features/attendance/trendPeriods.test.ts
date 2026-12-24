import { describe, expect, it } from "vitest";
import { fillTrend, visitsText } from "./trendPeriods";

const visits = (date: string, periodEnd: string, successfulVisits: number) => ({
  date,
  periodEnd,
  successfulVisits,
});

describe("the days of the attendance chart (APPLE-06)", () => {
  it("puts back quiet days and stops at today", () => {
    const filled = fillTrend(
      [
        visits("2026-12-02", "2026-12-02", 5),
        visits("2026-12-04", "2026-12-04", 9),
      ],
      "DAY",
      "2026-12-01",
      "2026-12-31",
      "2026-12-05",
    );
    expect(filled.map((day) => [day.date, day.successfulVisits])).toEqual([
      ["2026-12-01", 0],
      ["2026-12-02", 5],
      ["2026-12-03", 0],
      ["2026-12-04", 9],
      ["2026-12-05", 0],
    ]);
  });

  it("keeps the server's own weeks and cuts the last one at the end of the period", () => {
    const filled = fillTrend(
      [visits("2026-12-07", "2026-12-13", 3)],
      "WEEK",
      "2026-12-01",
      "2026-12-16",
      "2026-12-31",
    );
    expect(filled.map((week) => [week.date, week.periodEnd])).toEqual([
      ["2026-11-30", "2026-12-06"],
      ["2026-12-07", "2026-12-13"],
      ["2026-12-14", "2026-12-16"],
    ]);
  });

  it("steps by whole months, and stays empty when nobody came", () => {
    const filled = fillTrend(
      [visits("2026-03-01", "2026-03-31", 1)],
      "MONTH",
      "2026-01-15",
      "2026-03-31",
      "2026-12-31",
    );
    expect(filled.map((month) => [month.date, month.periodEnd])).toEqual([
      ["2026-01-01", "2026-01-31"],
      ["2026-02-01", "2026-02-28"],
      ["2026-03-01", "2026-03-31"],
    ]);
    expect(
      fillTrend([], "DAY", "2026-01-01", "2026-01-31", "2026-12-31"),
    ).toEqual([]);
  });

  it("counts visits the way each language does", () => {
    expect([0, 1, 2, 5, 31, 100].map((n) => visitsText(n, true, "ar-EG"))).toEqual([
      "لا زيارات",
      "زيارة واحدة",
      "زيارتان",
      "5 زيارات",
      "31 زيارة",
      "100 زيارة",
    ]);
    expect([1, 31].map((n) => visitsText(n, false, "en-GB"))).toEqual(["1 visit", "31 visits"]);
  });
});
