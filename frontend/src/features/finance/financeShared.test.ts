import { describe, expect, it } from "vitest";
import { memoText } from "../accounting/entryNotes";
import { assetsCsv, lifeText, shareLost, suggestedLoss } from "./assetsShared";
import type { Asset } from "./assetsShared";
import { canRead, guessPlaces, readDay, readLines, readRows } from "./bankFile";
import {
  likelyFirst,
  matchSum,
  readMoney,
  readSigned,
  type BookLine,
} from "./bankShared";
import {
  budgetsCsv,
  copyMonths,
  leftAfter,
  type Budgets,
} from "./budgetsShared";

// FIN-PAGES-01: what the browser works out by itself: a bank's file, what is suggested for an older asset, and what is left of a
// budget. Every figure that is posted comes from the server.

describe("amounts as banks write them", () => {
  it.each([
    ["1,500.50", "1500.50"],
    ["(1,500.50)", "-1500.50"],
    ["1,500.50-", "-1500.50"],
    ["−25", "-25"],
    ["+25", "25"],
    ["١٥٠٠٫٥", "1500.5"],
    ["0.00", "0"],
  ])("reads %s", (text, amount) => {
    expect(readSigned(text)).toBe(amount);
  });
  it.each(["", "abc", "1.234", "12-3", "1e5"])("refuses %s", (text) => {
    expect(readSigned(text)).toBeNull();
  });
  it("takes nothing below zero where a sign makes no sense", () => {
    expect(readMoney("-5")).toBeNull();
    expect(readMoney("5")).toBe("5");
  });
});

describe("a bank's file", () => {
  it("reads rows parted by commas, semicolons or tabs, with quotes", () => {
    expect(readRows('\uFEFFa,b\r\n"1,500","say ""hi"""\n\n')).toEqual([
      ["a", "b"],
      ["1,500", 'say "hi"'],
    ]);
    expect(readRows("a;b\n1;2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
    expect(readRows("a\tb\n1\t2")[1]).toEqual(["1", "2"]);
  });
  it("finds the columns by their names, in English and Arabic", () => {
    expect(
      guessPlaces([
        "Date",
        "Description",
        "Ref No",
        "Debit",
        "Credit",
        "Balance",
      ]),
    ).toEqual({ date: 0, description: 1, reference: 2, out: 3, in: 4 });
    expect(guessPlaces(["التاريخ", "البيان", "المبلغ"])).toEqual({
      date: 0,
      description: 1,
      amount: 2,
    });
    expect(canRead({ date: 0 })).toBe(false);
    expect(canRead({ date: 0, out: 1 })).toBe(true);
  });
  it("reads a day either way round, and no day that is not in the calendar", () => {
    expect(readDay("5/1/2027", true)).toBe("2027-01-05");
    expect(readDay("5/1/2027", false)).toBe("2027-05-01");
    expect(readDay("2027-01-05 10:30", true)).toBe("2027-01-05");
    expect(readDay("05.01.27", true)).toBe("2027-01-05");
    expect(readDay("31/2/2027", true)).toBeNull();
    expect(readDay("soon", true)).toBeNull();
  });
  it("turns rows into lines, and says which rows it cannot", () => {
    const { lines, problems } = readLines(
      [
        ["5/1/2027", "Settlement", "", "15,000.00"],
        ["6/1/2027", "Fee", "25", ""],
        ["", "Total", "", ""],
        ["9/2/2027", "Late", "", "10"],
        ["x", "Bad day", "", "10"],
        ["7/1/2027", "Bad amount", "", "ten"],
        ["8/1/2027", "Both", "5", "5"],
      ],
      { date: 0, description: 1, out: 2, in: 3 },
      { dayFirst: true, from: "2027-01-01", to: "2027-01-31" },
    );
    expect(lines).toEqual([
      { bookedOn: "2027-01-05", amount: "15000.00", description: "Settlement" },
      { bookedOn: "2027-01-06", amount: "-25", description: "Fee" },
    ]);
    expect(problems).toEqual([
      { row: 5, why: "OUTSIDE" },
      { row: 6, why: "DATE" },
      { row: 7, why: "AMOUNT" },
      { row: 8, why: "AMOUNT" },
    ]);
  });
});

describe("tying a line to the books", () => {
  it("says equal, what the bank kept, or that more came than was chosen", () => {
    expect(matchSum("100", [{ amount: "60.50" }, { amount: "39.50" }])).toEqual(
      {
        chosen: "100.00",
        apart: "0.00",
        state: "equal",
      },
    );
    expect(matchSum("97.5", [{ amount: "100.00" }])).toMatchObject({
      apart: "2.50",
      state: "charge",
    });
    expect(matchSum("100", [{ amount: "60.00" }]).state).toBe("more");
    // Money that went out: the bank took more than the books expected.
    expect(matchSum("-102", [{ amount: "-100.00" }]).state).toBe("charge");
  });
  it("puts the same amount first, then the nearest day", () => {
    const entry = (id: string, amount: string, day: string) =>
      ({ id, amount, day }) as unknown as BookLine;
    expect(
      likelyFirst({ amount: "50.00", bookedOn: "2027-01-10" }, [
        entry("other", "40.00", "2027-01-10"),
        entry("far", "50.00", "2027-01-01"),
        entry("near", "50.00", "2027-01-09"),
      ]).map((one) => (one as unknown as { id: string }).id),
    ).toEqual(["near", "far", "other"]);
  });
});

describe("assets", () => {
  it("says a length of use in words", () => {
    expect(lifeText(60, true)).toBe("5 سنوات");
    expect(lifeText(14, true)).toBe("سنة وشهران");
    expect(lifeText(30, false)).toBe("2 years and 6 months");
  });
  it("suggests what an older asset lost up to last month", () => {
    const asset = {
      cost: "1200.00",
      residual: "0",
      lifeMonths: 12,
      inUseFrom: "2026-10-15",
      today: "2027-01-02",
    };
    expect(suggestedLoss(asset)).toBe("300.00");
    expect(suggestedLoss({ ...asset, lifeMonths: null })).toBe("0.00");
    expect(suggestedLoss({ ...asset, inUseFrom: "2020-01-01" })).toBe(
      "1200.00",
    );
    expect(suggestedLoss({ ...asset, residual: "1200" })).toBe("0.00");
  });
  it("measures what is gone of what it loses, not of what it cost", () => {
    expect(
      shareLost({ cost: "1000.00", residual: "200.00", accumulated: "400.00" }),
    ).toEqual({ value: 40000, max: 80000 });
  });
  it("writes a file with plain figures", () => {
    const row = {
      assetNo: "AST-1",
      name: "جهاز مشي",
      category: { id: "c", nameAr: "أجهزة", nameEn: null },
      branchName: "الرئيسي",
      location: null,
      serialNo: null,
      quantity: 2,
      acquiredOn: "2026-10-15",
      cost: "1200.00",
      accumulated: "300.00",
      bookValue: "900.00",
      currency: "SDG",
      state: "IN_USE",
    } as unknown as Asset;
    expect(assetsCsv([row], true)).toContain("1200.00");
  });
  it("says the notes of their entries in the reader's language", () => {
    expect(memoText("asset AST-1 sold", true)).toBe("بيع الأصل AST-1");
    expect(memoText("asset AST-1 removed", false)).toBe("Asset AST-1 removed");
    expect(memoText("depreciation 2026-12", true)).toBe("إهلاك 12/2026");
    expect(memoText("depreciation 2026-12 taken back", false)).toBe(
      "Depreciation 12/2026 taken back",
    );
    expect(memoText("bank charge 2027-01-05", true)).toBe(
      "رسوم يوم 05/01/2027",
    );
    expect(memoText("bank charge taken back", true)).toBe("إلغاء رسوم بنكية");
    expect(memoText("salary advance 2027-01 TRX-4401", true)).toBe(
      "سلفة 01/2027، المرجع TRX-4401",
    );
    expect(memoText("salary advance 2027-01", false)).toBe(
      "Advance of 01/2027",
    );
    expect(memoText("salary advance 2027-01 given back", true)).toBe(
      "رد سلفة 01/2027",
    );
  });
});

describe("budgets", () => {
  it("counts the expense being written against what is left", () => {
    expect(leftAfter({ left: "500.00" }, "200")).toBe("300.00");
    expect(leftAfter({ left: "500.00" }, "650.5")).toBe("-150.50");
    expect(leftAfter({ left: "500.00" }, null)).toBe("500.00");
    expect(leftAfter({ left: null }, "10")).toBeNull();
    expect(leftAfter(undefined, "10")).toBeNull();
  });
  it("offers the rest of the year, and next year after December", () => {
    expect(copyMonths("2027-10")).toEqual(["2027-11", "2027-12"]);
    expect(copyMonths("2027-12")).toHaveLength(12);
    expect(copyMonths("2027-12")[0]).toBe("2028-01");
  });
  it("writes what was passed as a state and never as a minus", () => {
    const data = {
      currency: "SDG",
      rows: [
        {
          category: {
            id: "c",
            nameAr: "إيجار",
            nameEn: "Rent",
            isActive: true,
          },
          budget: "100.00",
          spent: "150.00",
          waiting: "0.00",
          left: "-50.00",
          usedPercent: 150,
          state: "OVER",
          previousSpent: "90.00",
        },
      ],
    } as unknown as Budgets;
    const file = budgetsCsv(data, false);
    expect(file).toContain("Over budget");
    expect(file).not.toContain("-50.00");
  });
});
