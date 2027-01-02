import {
  earnedBadges,
  FIRST_VALUES,
  NO_WORK,
  partsOf,
  placesOf,
  sumOf,
  taskResult,
  type TaskLike,
} from "./points.rules";

const TODAY = "2027-02-10";

describe("the points of a month", () => {
  it("counts each source with what it is worth, and a review by its average", () => {
    const parts = partsOf(
      { ...NO_WORK, onTimeDays: 20, tasks: 4, targets: 1, review: 4.2 },
      FIRST_VALUES,
    );
    expect(parts).toEqual({ onTimeDay: 40, task: 12, target: 30, review: 21 });
    expect(sumOf(parts, 10)).toBe(113);
  });

  it("gives nothing for a source that is worth nothing, or without a review", () => {
    expect(
      partsOf(
        { ...NO_WORK, onTimeDays: 20, review: null },
        { ...FIRST_VALUES, onTimeDay: 0 },
      ),
    ).toEqual({ onTimeDay: 0, task: 0, target: 0, review: 0 });
  });
});

describe("the badges a month earns", () => {
  const work = {
    attended: 20,
    onTimeDays: 20,
    absent: 0,
    tasks: 5,
    missedTasks: 0,
    targets: 1,
    review: 4.5,
  };

  it("are decided once the month is over", () => {
    expect(earnedBadges(work, "2027-02", TODAY)).toEqual([]);
    expect(earnedBadges(work, "2027-01", TODAY)).toEqual([
      "PUNCTUAL",
      "TASKS",
      "TARGET",
      "REVIEW",
    ]);
  });

  it("are not earned with one late day, an absence, a missed task or too little to judge", () => {
    expect(
      earnedBadges(
        { ...work, onTimeDays: 19, missedTasks: 1, targets: 0, review: 4.4 },
        "2027-01",
        TODAY,
      ),
    ).toEqual([]);
    expect(
      earnedBadges({ ...work, absent: 1 }, "2027-01", TODAY),
    ).not.toContain("PUNCTUAL");
    expect(
      earnedBadges(
        { ...NO_WORK, attended: 9, onTimeDays: 9, tasks: 4 },
        "2027-01",
        TODAY,
      ),
    ).toEqual([]);
  });
});

describe("a task", () => {
  const task: TaskLike = {
    assignedToId: "a",
    createdById: "b",
    status: "DONE",
    dueOn: "2027-02-05",
    closedOn: "2027-02-05",
  };
  const result = (change: Partial<TaskLike>) =>
    taskResult({ ...task, ...change }, "2027-02", TODAY);

  it("counts when it was finished by its day", () => {
    expect(result({})).toBe("DONE");
    expect(result({ dueOn: null })).toBe("DONE");
    // Finished early, in the month before its own.
    expect(result({ closedOn: "2027-01-30" })).toBe("DONE");
  });

  it("is missed when its day passed first", () => {
    expect(result({ closedOn: "2027-02-06" })).toBe("MISSED");
    expect(result({ status: "TODO", closedOn: null })).toBe("MISSED");
  });

  it("says nothing before its day, when it was cancelled, in another month or for one's own", () => {
    expect(
      result({ status: "TODO", closedOn: null, dueOn: "2027-02-20" }),
    ).toBeNull();
    expect(
      result({ status: "TODO", closedOn: null, dueOn: TODAY }),
    ).toBeNull();
    expect(result({ status: "CANCELLED" })).toBeNull();
    expect(result({ dueOn: "2027-01-05" })).toBeNull();
    expect(result({ createdById: "a" })).toBeNull();
    expect(result({ assignedToId: null })).toBeNull();
  });
});

describe("the places", () => {
  it("are shared by equal points, and the next one comes after all of them", () => {
    const rows = [
      { name: "ج", total: 10 },
      { name: "ب", total: 30 },
      { name: "أ", total: 30 },
    ];
    expect(
      placesOf(rows, (row) => row).map(({ rank, row }) => [rank, row.name]),
    ).toEqual([
      [1, "أ"],
      [1, "ب"],
      [3, "ج"],
    ]);
  });
});
