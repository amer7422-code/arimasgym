import {
  averageOf,
  keepFacts,
  monthInReach,
  rightsOn,
  stateOf,
  toldState,
  type ReviewFacts,
  type ReviewReader,
  type ReviewState,
} from "./reviews.rules";

const reader = (over: Partial<ReviewReader>): ReviewReader => ({
  own: false,
  ownRight: true,
  read: false,
  write: false,
  ...over,
});
const nothing = {
  see: false,
  seePrivate: false,
  write: false,
  reopen: false,
  remove: false,
  acknowledge: false,
};

describe("REVIEWS-01 monthly reviews", () => {
  it("averages the scores with one decimal", () => {
    expect(averageOf([])).toBeNull();
    expect(averageOf([4])).toBe(4);
    expect(averageOf([5, 4, 4])).toBe(4.3);
    expect(averageOf([3, 4])).toBe(3.5);
  });

  it("reaches this month and the twelve before it", () => {
    expect(monthInReach("2026-12", "2026-12-26")).toBe(true);
    expect(monthInReach("2025-12", "2026-12-26")).toBe(true);
    expect(monthInReach("2025-11", "2026-12-26")).toBe(false);
    expect(monthInReach("2027-01", "2026-12-31")).toBe(false);
  });

  it("says how far a review is", () => {
    const at = new Date();
    expect(stateOf(null)).toBe("NONE");
    expect(stateOf({ status: "DRAFT", acknowledgedAt: null })).toBe("DRAFT");
    expect(stateOf({ status: "SHARED", acknowledgedAt: null })).toBe("SHARED");
    expect(stateOf({ status: "SHARED", acknowledgedAt: at })).toBe("READ");
    expect(toldState(true, "DRAFT")).toBe("NONE");
    expect(toldState(false, "DRAFT")).toBe("DRAFT");
  });

  it("lets a writer work on a draft, and take a shared one back until it is read", () => {
    const writer = reader({ read: true, write: true });
    const on = (state: ReviewState) => rightsOn(writer, state);
    expect(on("NONE")).toEqual({ ...nothing, seePrivate: true, write: true });
    expect(on("DRAFT")).toEqual({
      ...nothing,
      see: true,
      seePrivate: true,
      write: true,
      remove: true,
    });
    expect(on("SHARED")).toEqual({
      ...nothing,
      see: true,
      seePrivate: true,
      reopen: true,
    });
    expect(on("READ")).toEqual({ ...nothing, see: true, seePrivate: true });
  });

  it("shows a reader the shared ones only", () => {
    const only = reader({ read: true });
    expect(rightsOn(only, "DRAFT").see).toBe(false);
    expect(rightsOn(only, "SHARED")).toEqual({
      ...nothing,
      see: true,
      seePrivate: true,
    });
    expect(rightsOn(reader({}), "READ")).toEqual(nothing);
  });

  it("never lets anybody write, or read the private note of, their own", () => {
    const owner = reader({ own: true, read: true, write: true });
    expect(rightsOn(owner, "NONE")).toEqual(nothing);
    expect(rightsOn(owner, "DRAFT")).toEqual(nothing);
    expect(rightsOn(owner, "SHARED")).toEqual({
      ...nothing,
      see: true,
      acknowledge: true,
    });
    expect(rightsOn(owner, "READ")).toEqual({ ...nothing, see: true });
    expect(rightsOn({ ...owner, ownRight: false }, "SHARED")).toEqual(nothing);
  });

  it("leaves out the figures that are not for this reader", () => {
    const facts: ReviewFacts = {
      through: "2026-12-31",
      attendance: null,
      tasks: { done: 3, withDay: 2, onTime: 1, overdue: 0 },
      target: { percent: 80, reached: false },
      sessions: 12,
      warnings: 1,
    };
    expect(keepFacts(facts, (part) => part === "tasks")).toEqual({
      ...facts,
      target: null,
      sessions: null,
      warnings: null,
    });
    // What is kept with the review is not touched.
    expect(facts.sessions).toBe(12);
  });
});
