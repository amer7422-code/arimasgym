import { Prisma } from "@prisma/client";
import {
  disposalGain,
  firstDepreciationMonth,
  leftToLose,
  monthlyDepreciation,
  monthsBetween,
  nextDepreciationMonth,
  type AssetFigures,
} from "./assets.rules";

const money = (value: string | number) => new Prisma.Decimal(value);
const asset = (over: Partial<AssetFigures> = {}): AssetFigures => ({
  cost: money(1000),
  residual: money(100),
  accumulated: money(0),
  lifeMonths: 9,
  inUseFrom: "2026-10-15",
  depreciatesFrom: "2026-10-01",
  ...over,
});

describe("asset rules (FIN-PAGES-01)", () => {
  it("counts whole months across years", () => {
    expect(monthsBetween("2026-10", "2026-10")).toBe(0);
    expect(monthsBetween("2026-10", "2027-02")).toBe(4);
  });

  it("shares what is left to lose over the months that are left, from the month it came into use", () => {
    expect(monthlyDepreciation(asset(), "2026-10").toFixed(2)).toBe("100.00");
    expect(
      monthlyDepreciation(
        asset({ accumulated: money(400) }),
        "2027-02",
      ).toFixed(2),
    ).toBe("100.00");
    expect(monthlyDepreciation(asset(), "2026-09").isZero()).toBe(true);
  });

  it("loses exactly its cost less what it keeps, whatever the cents", () => {
    let accumulated = money(0);
    for (const month of ["2026-10", "2026-11", "2026-12"])
      accumulated = accumulated.plus(
        monthlyDepreciation(
          asset({
            cost: money(100),
            residual: money(0),
            lifeMonths: 3,
            accumulated,
          }),
          month,
        ),
      );
    expect(accumulated.toFixed(2)).toBe("100.00");
  });

  it("takes the rest in one month once its life is over, and nothing after that", () => {
    const old = asset({ accumulated: money(650), lifeMonths: 2 });
    expect(monthlyDepreciation(old, "2027-05").toFixed(2)).toBe("250.00");
    expect(
      monthlyDepreciation(
        asset({ accumulated: money(900) }),
        "2027-05",
      ).isZero(),
    ).toBe(true);
    expect(leftToLose(asset({ accumulated: money(950) })).isZero()).toBe(true);
  });

  it("never offers a month that is worth nothing and would block the ones after it", () => {
    expect(
      monthlyDepreciation(
        asset({ cost: money("0.02"), residual: money(0), lifeMonths: 600 }),
        "2026-10",
      ).toFixed(2),
    ).toBe("0.01");
  });

  it("loses nothing while nobody has written how long it is used", () => {
    expect(
      monthlyDepreciation(asset({ lifeMonths: null }), "2026-12").isZero(),
    ).toBe(true);
  });

  it("starts in the month it is written or comes into use, and never in a month already posted", () => {
    const start = (inUseFrom: string, lastPostedMonth: string | null = null) =>
      firstDepreciationMonth({
        inUseFrom,
        today: "2027-01-02",
        lastPostedMonth,
      });
    expect(start("2024-05-01")).toBe("2027-01");
    expect(start("2027-03-10")).toBe("2027-03");
    expect(start("2024-05-01", "2027-01")).toBe("2027-02");
  });

  it("offers months in order, only once they have ended", () => {
    const next = (
      assets: AssetFigures[],
      lastPostedMonth: string | null,
      currentMonth = "2027-01",
    ) => nextDepreciationMonth({ assets, lastPostedMonth, currentMonth });
    expect(next([asset()], null)).toBe("2026-10");
    expect(next([asset()], "2026-11")).toBe("2026-12");
    expect(next([asset()], "2026-12")).toBeNull();
    expect(next([asset()], null, "2026-10")).toBeNull();
    expect(next([asset({ lifeMonths: null })], null)).toBeNull();
    expect(next([asset({ accumulated: money(900) })], null)).toBeNull();
    // A month in which nothing loses value is passed over.
    expect(next([asset({ depreciatesFrom: "2026-12-01" })], "2026-09")).toBe(
      "2026-12",
    );
  });

  it("says what letting it go brings", () => {
    const gain = (amount: number) =>
      disposalGain({
        cost: money(1000),
        accumulated: money(700),
        amount: money(amount),
      }).toFixed(2);
    expect(gain(350)).toBe("50.00");
    expect(gain(300)).toBe("0.00");
    expect(gain(0)).toBe("-300.00");
  });
});
