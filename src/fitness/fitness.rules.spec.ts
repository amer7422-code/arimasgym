import {
  calorieBands,
  countByMonth,
  dailyAverage,
  dayTotals,
  endOfWeeks,
  lastMonths,
  linesProblem,
  planState,
  saleMayAssign,
} from "./fitness.rules";

const today = "2026-12-25";

describe("lines of a plan", () => {
  it("takes exercises in a workout plan and meals in a meal plan", () => {
    expect(
      linesProblem("WORKOUT", 3, [{ dayNo: 3, exerciseId: "e", sets: 4 }]),
    ).toBeNull();
    expect(
      linesProblem("MEAL", 1, [{ dayNo: 1, mealId: "m", slot: "LUNCH" }]),
    ).toBeNull();
  });

  it("refuses an empty plan, a day out of range and the other kind", () => {
    expect(linesProblem("WORKOUT", 3, [])).toMatch(/at least one/);
    expect(linesProblem("WORKOUT", 3, [{ dayNo: 4, exerciseId: "e" }])).toMatch(
      /does not have/,
    );
    expect(linesProblem("WORKOUT", 3, [{ dayNo: 1, mealId: "m" }])).toMatch(
      /exercises only/,
    );
    expect(linesProblem("MEAL", 3, [{ dayNo: 1, exerciseId: "e" }])).toMatch(
      /meals only/,
    );
    expect(
      linesProblem("MEAL", 3, [{ dayNo: 1, exerciseId: "e", mealId: "m" }]),
    ).toMatch(/meals only/);
  });

  it("keeps sets out of meals and meal times out of workouts", () => {
    expect(
      linesProblem("MEAL", 1, [{ dayNo: 1, mealId: "m", sets: 3 }]),
    ).toMatch(/workout plan/);
    expect(
      linesProblem("WORKOUT", 1, [
        { dayNo: 1, exerciseId: "e", slot: "LUNCH" },
      ]),
    ).toMatch(/meal plan/);
  });
});

describe("state of a plan", () => {
  const plan = (
    startsOn: string,
    endsOn: string | null,
    status = "ACTIVE",
  ) => ({ status, startsOn, endsOn });

  it("follows its dates until somebody ends it", () => {
    expect(planState(plan("2026-12-26", null), today)).toBe("UPCOMING");
    expect(planState(plan("2026-12-25", null), today)).toBe("CURRENT");
    expect(planState(plan("2026-12-01", "2027-01-02"), today)).toBe("CURRENT");
    expect(planState(plan("2026-12-01", "2027-01-01"), today)).toBe("ENDING");
    expect(planState(plan("2026-12-01", "2026-12-25"), today)).toBe("ENDING");
    expect(planState(plan("2026-12-01", "2026-12-24"), today)).toBe("DONE");
    expect(planState(plan("2026-12-01", null, "ENDED"), today)).toBe("ENDED");
  });

  it("counts whole weeks with both ends", () => {
    expect(endOfWeeks("2026-12-25", 1)).toBe("2026-12-31");
    expect(endOfWeeks("2026-12-25", 4)).toBe("2027-01-21");
    expect(endOfWeeks("2026-12-25", null)).toBeNull();
  });

  it("lets a sale give a plan only when nothing is running", () => {
    expect(saleMayAssign(null, today)).toBe(true);
    expect(saleMayAssign(plan("2026-12-01", "2026-12-24"), today)).toBe(true);
    expect(saleMayAssign(plan("2026-12-01", null), today)).toBe(false);
    expect(saleMayAssign(plan("2026-12-30", null), today)).toBe(false);
  });
});

describe("totals of a day of meals", () => {
  it("adds each day and says when a figure is missing", () => {
    const meal = (dayNo: number, calories: number | null) => ({
      dayNo,
      calories,
      proteinG: 10,
      carbsG: null,
      fatG: 5,
    });
    expect(
      dayTotals([meal(2, 400), meal(1, 300), meal(1, 200), meal(2, null)]),
    ).toEqual([
      {
        dayNo: 1,
        calories: 500,
        proteinG: 20,
        carbsG: 0,
        fatG: 10,
        incomplete: false,
      },
      {
        dayNo: 2,
        calories: 400,
        proteinG: 20,
        carbsG: 0,
        fatG: 10,
        incomplete: true,
      },
    ]);
  });
});

describe("FIT-PLANS-02: figures over the plans", () => {
  const day = (dayNo: number, calories: number) => ({
    dayNo,
    calories,
    proteinG: 0,
    carbsG: 0,
    fatG: 0,
    incomplete: false,
  });

  it("averages the days whose meals have figures", () => {
    expect(dailyAverage([day(1, 1500), day(2, 1800), day(3, 0)])).toBe(1650);
    expect(dailyAverage([day(1, 0)])).toBeNull();
    expect(dailyAverage([])).toBeNull();
  });

  it("puts every plan in one band", () => {
    const bands = calorieBands([900, 1200, 1499, 1500, 2200, 4000]);
    expect(bands.map((b) => b.count)).toEqual([1, 2, 1, 0, 2]);
    expect(bands[1]).toMatchObject({ from: 1200, to: 1499 });
    expect(bands.at(-1)).toMatchObject({ from: 2200, to: null });
  });

  it("counts by month across the new year", () => {
    const months = lastMonths("2027-02-03", 4);
    expect(months).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(
      countByMonth(months, ["2026-12-31", "2027-02-01", "2027-02-03"]),
    ).toEqual([
      { month: "2026-11", count: 0 },
      { month: "2026-12", count: 1 },
      { month: "2027-01", count: 0 },
      { month: "2027-02", count: 2 },
    ]);
  });
});
