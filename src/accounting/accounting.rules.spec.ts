import type { AccountType } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { postedAtFor } from "./accounting.common";
import {
  addMonths,
  cashFlowSection,
  closesByItself,
  isMonth,
  journalDayProblem,
  journalLinesProblem,
  journalWaits,
  lastDay,
  naturalAmount,
  nextMonthToClose,
  previousPeriod,
  withOpeningBalance,
  type JournalAccount,
  type JournalLineInput,
} from "./accounting.rules";
import { entryLink } from "./accounting-reports.service";
import { coveredMonths, monthState } from "./months.service";

const money = (value: string | number) => new Prisma.Decimal(value);
const line = (
  accountCode: string,
  debit: string | number,
  credit: string | number = 0,
): JournalLineInput => ({
  accountCode,
  debit: money(debit),
  credit: money(credit),
  description: null,
});
const account = (
  code: string,
  type: AccountType,
  over: Partial<JournalAccount> = {},
): [string, JournalAccount] => [
  code,
  { code, type, isPosting: true, isActive: true, ...over },
];
const CHART = new Map<string, JournalAccount>([
  account("1", "ASSET", { isPosting: false }),
  account("1000", "ASSET"),
  account("1020", "ASSET"),
  account("1100", "ASSET"),
  account("1110", "ASSET"),
  account("1200", "ASSET", { isActive: false }),
  account("2300", "LIABILITY"),
  account("3000", "EQUITY"),
  account("3100", "EQUITY"),
  account("4300", "REVENUE"),
  account("5300", "EXPENSE"),
]);

describe("ACC-02 the days of a month", () => {
  it("knows a month, its neighbours and its last day", () => {
    expect(["2026-12", "2026-13", "2026-1", "x"].map(isMonth)).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -2)).toBe("2026-11");
    expect(lastDay("2028-02")).toBe("2028-02-29");
  });

  it("compares whole months with whole months, and other days with as many days", () => {
    expect(previousPeriod("2027-01-01", "2027-03-31")).toEqual({
      from: "2026-10-01",
      to: "2026-12-31",
    });
    expect(previousPeriod("2027-03-01", "2027-03-10")).toEqual({
      from: "2027-02-19",
      to: "2027-02-28",
    });
  });
});

describe("ACC-02 which side an amount stands on", () => {
  it("counts assets and expenses on the debit side, the rest on the credit side", () => {
    expect(naturalAmount("ASSET", money(70), money(20)).toFixed(2)).toBe(
      "50.00",
    );
    expect(naturalAmount("REVENUE", money(20), money(70)).toFixed(2)).toBe(
      "50.00",
    );
    expect(naturalAmount("EXPENSE", money(0), money(5)).toFixed(2)).toBe(
      "-5.00",
    );
  });

  it("puts each other side of a cash movement in its part of the cash flow", () => {
    expect(cashFlowSection("REVENUE", "4000")).toBe("OPERATING");
    expect(cashFlowSection("LIABILITY", "2100")).toBe("OPERATING");
    expect(cashFlowSection("LIABILITY", "2300")).toBe("FINANCING");
    expect(cashFlowSection("EQUITY", "3100")).toBe("FINANCING");
    expect(cashFlowSection("ASSET", "1500")).toBe("INVESTING");
    expect(cashFlowSection("ASSET", "1100")).toBe("OPERATING");
  });
});

describe("ACC-02 the lines of a journal", () => {
  const problem = (
    lines: JournalLineInput[],
    kind: "GENERAL" | "OPENING" = "GENERAL",
  ) => journalLinesProblem(kind, lines, CHART);

  it("takes a journal whose two sides are equal", () => {
    expect(
      problem([line("1020", "1000.10"), line("3100", 0, "1000.10")]),
    ).toBeNull();
    expect(
      problem([line("1020", 60), line("1000", 40), line("2300", 0, 100)]),
    ).toBeNull();
  });

  it("refuses what would leave the books wrong, and says why", () => {
    expect(problem([line("1020", 10)])).toMatch(/two lines/);
    expect(problem([line("1020", 10), line("3100", 0, 9)])).toMatch(/equal/);
    expect(problem([line("1020", 10, 10), line("3100", 0, 10)])).toMatch(
      /either a debit or a credit/,
    );
    expect(problem([line("1020", -5), line("3100", 0, -5)])).toMatch(
      /below zero/,
    );
    expect(problem([line("1", 10), line("3100", 0, 10)])).toMatch(
      /cannot be used/,
    );
    expect(problem([line("1200", 10), line("3100", 0, 10)])).toMatch(
      /cannot be used/,
    );
    expect(problem([line("9999", 10), line("3100", 0, 10)])).toMatch(
      /cannot be used/,
    );
    expect(problem([line("1100", 10), line("3100", 0, 10)])).toMatch(
      /What members owe/,
    );
    // ADV-01: the same for what the staff owe.
    expect(problem([line("1110", 10), line("3100", 0, 10)])).toMatch(
      /only through their advances/,
    );
  });

  it("sends what the opening balances leave over to their own account", () => {
    const lines = withOpeningBalance([
      line("1020", 900),
      line("2300", 0, 250),
      line("3000", 0, 1),
    ]);
    expect(
      lines.map((l) => [
        l.accountCode,
        l.debit.toFixed(2),
        l.credit.toFixed(2),
      ]),
    ).toEqual([
      ["1020", "900.00", "0.00"],
      ["2300", "0.00", "250.00"],
      ["3000", "0.00", "650.00"],
    ]);
    expect(problem(lines, "OPENING")).toBeNull();
    // More owed than owned: the difference stands on the other side.
    expect(withOpeningBalance([line("2300", 0, 80)])[1].debit.toFixed(2)).toBe(
      "80.00",
    );
    expect(
      withOpeningBalance([line("1020", 80), line("2300", 0, 80)]),
    ).toHaveLength(2);
  });

  it("keeps revenue, expenses and a second figure for an account out of the opening balances", () => {
    expect(
      problem(withOpeningBalance([line("4300", 0, 10)]), "OPENING"),
    ).toMatch(/owns and owes/);
    expect(
      problem(
        withOpeningBalance([line("1020", 10), line("1020", 5)]),
        "OPENING",
      ),
    ).toMatch(/one opening balance/);
  });
});

describe("ACC-02 the day of a journal and who posts it", () => {
  it("takes today and as many days back as the branch allows", () => {
    expect(journalDayProblem("2027-01-10", "2027-01-10", 0)).toBeNull();
    expect(journalDayProblem("2027-01-08", "2027-01-10", 2)).toBeNull();
    expect(journalDayProblem("2027-01-07", "2027-01-10", 2)).toMatch(
      /at most 2 days/,
    );
    expect(journalDayProblem("2027-01-11", "2027-01-10", 31)).toMatch(/future/);
    expect(journalDayProblem("2027-02-30", "2027-03-10", 31)).toMatch(
      /real date/,
    );
  });

  it("posts an approver's own journal unless the branch asks for a second person", () => {
    expect(journalWaits(true, false)).toBe(false);
    expect(journalWaits(true, true)).toBe(true);
    expect(journalWaits(false, false)).toBe(true);
  });

  it("dates an entry of a past day in the middle of it, and today's now", () => {
    const now = new Date("2027-01-10T20:30:00Z");
    expect(postedAtFor("2027-01-10", "2027-01-10", "Africa/Cairo", now)).toBe(
      now,
    );
    expect(
      postedAtFor(
        "2027-01-05",
        "2027-01-10",
        "Africa/Cairo",
        now,
      ).toISOString(),
    ).toBe("2027-01-05T10:00:00.000Z");
  });
});

describe("ACC-02 closing months", () => {
  const next = (closed: string[], first: string | null = "2026-10") =>
    nextMonthToClose({
      firstEntryMonth: first,
      closedMonths: new Set(closed),
      currentMonth: "2027-01",
    });

  it("closes in order, from the first entry, and never the month that runs", () => {
    expect(next([])).toBe("2026-10");
    expect(next(["2026-10"])).toBe("2026-11");
    expect(next(["2026-10", "2026-12"])).toBe("2026-11");
    expect(next(["2026-10", "2026-11", "2026-12"])).toBeNull();
    expect(next([], "2027-01")).toBeNull();
    expect(next([], null)).toBeNull();
  });

  it("closes by itself only once the days the branch asked for have passed", () => {
    expect(closesByItself("2026-12", "2027-01-05", 5)).toBe(false);
    expect(closesByItself("2026-12", "2027-01-06", 5)).toBe(true);
  });

  it("names the state of each month", () => {
    expect(monthState("2026-12", "2027-01", false, false)).toBe("OPEN");
    expect(monthState("2027-01", "2027-01", false, false)).toBe("CURRENT");
    expect(monthState("2027-02", "2027-01", false, false)).toBe("FUTURE");
    expect(monthState("2026-12", "2027-01", true, false)).toBe("CLOSED");
    expect(monthState("2026-12", "2027-01", false, true)).toBe("OTHER");
  });

  it("counts the months that lie wholly inside a closed period", () => {
    const day = (value: string) => new Date(`${value}T00:00:00Z`);
    expect([
      ...coveredMonths([
        { startsOn: day("2026-09-15"), endsOn: day("2026-11-30") },
      ]),
    ]).toEqual(["2026-10", "2026-11"]);
  });
});

describe("ACC-02 the document behind an entry", () => {
  it("opens the member when the reader may, and the page of the document otherwise", () => {
    expect(entryLink("PAYMENT", "m1")).toEqual({
      kind: "member",
      memberId: "m1",
    });
    expect(entryLink("PAYMENT", null)).toEqual({ kind: "invoices" });
    expect(entryLink("EXPENSE_REVERSAL", null)).toEqual({ kind: "expenses" });
    expect(entryLink("PAYROLL_PAYMENT", null)).toEqual({ kind: "payroll" });
    expect(entryLink("CASH_OVER_SHORT", null)).toEqual({ kind: "cash" });
    expect(entryLink("SALARY_ADVANCE", null)).toEqual({ kind: "advances" });
    expect(entryLink("SALARY_ADVANCE_RETURN", null)).toEqual({
      kind: "advances",
    });
    expect(entryLink("MANUAL_JOURNAL_REVERSAL", null)).toEqual({
      kind: "journals",
    });
    expect(entryLink("OTHER_INCOME", null)).toEqual({ kind: "income" });
    expect(entryLink("SUBSCRIPTION_CANCEL", null)).toBeNull();
  });
});
