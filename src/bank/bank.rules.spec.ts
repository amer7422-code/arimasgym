import { Prisma } from "@prisma/client";
import {
  autoMatches,
  bankCharge,
  sameReference,
  statementFigures,
  type Movement,
} from "./bank.rules";

const money = (value: string | number) => new Prisma.Decimal(value);
const move = (
  id: string,
  amount: number,
  day = "2026-12-10",
  reference: string | null = null,
): Movement => ({ id, amount: money(amount), day, reference });

describe("bank rules (FIN-PAGES-01)", () => {
  it("reads references without their spaces, dashes and letter case", () => {
    expect(sameReference("TR-9", "tr 9")).toBe(true);
    expect(sameReference("TR-9", "TR-19")).toBe(false);
    expect(sameReference(null, null)).toBe(false);
    expect(sameReference(" - ", "")).toBe(false);
  });

  it("ties the same amount by its reference first, however far the days are", () => {
    expect(
      autoMatches(
        [move("l1", 100, "2026-12-30", "A1"), move("l2", 100, "2026-12-10")],
        [move("b1", 100, "2026-12-01", "a-1"), move("b2", 100, "2026-12-09")],
      ),
    ).toEqual([
      { lineId: "l1", bookId: "b1" },
      { lineId: "l2", bookId: "b2" },
    ]);
  });

  it("ties without a reference only within a few days", () => {
    expect(
      autoMatches([move("l1", 100)], [move("b1", 100, "2026-12-05")]),
    ).toHaveLength(1);
    expect(
      autoMatches([move("l1", 100)], [move("b1", 100, "2026-12-04")]),
    ).toHaveLength(0);
  });

  it("never guesses between two, and never ties money in with money out", () => {
    expect(
      autoMatches([move("l1", 100)], [move("b1", 100), move("b2", 100)]),
    ).toEqual([]);
    expect(
      autoMatches([move("l1", 100), move("l2", 100)], [move("b1", 100)]),
    ).toEqual([]);
    expect(autoMatches([move("l1", -100)], [move("b1", 100)])).toEqual([]);
  });

  it("says what the bank kept, and that nothing explains more money than the books have", () => {
    expect(bankCharge(money(97), money(100))?.toFixed(2)).toBe("3.00");
    expect(bankCharge(money(-102), money(-100))?.toFixed(2)).toBe("2.00");
    expect(bankCharge(money(-5), money(0))?.toFixed(2)).toBe("5.00");
    expect(bankCharge(money(100), money(100))?.toFixed(2)).toBe("0.00");
    expect(bankCharge(money(101), money(100))).toBeNull();
  });

  it("adds up both sides of a statement", () => {
    const figures = statementFigures({
      opening: money(1000),
      closing: money(1200),
      lines: money(150),
      unmatchedLines: money(30),
      outstanding: money(-70),
      book: money(1100),
    });
    expect(figures.missing.toFixed(2)).toBe("50.00");
    expect(figures.expected.toFixed(2)).toBe("1100.00");
    expect(figures.difference.isZero()).toBe(true);
  });
});
