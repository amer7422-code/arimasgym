import {
  bonusEarned,
  ranked,
  renewalShareOf,
  trainerProgress,
} from "./trainer-targets.rules";

const sessionsOnly = (sessions: number) => ({ sessions, renewalPercent: null });
const did = (sessions: number, ended = 0, renewed = 0) => ({
  sessions,
  ended,
  renewed,
});

describe("TRN-TARGETS-01 trainers' targets", () => {
  // 20 of 30 days are over.
  const day = "2026-11-21";

  it("compares the sessions with an even pace over the days that are over", () => {
    expect(trainerProgress(sessionsOnly(60), did(30), "2026-11", day)).toEqual({
      status: "BEHIND",
      percent: 50,
      sessionsPercent: 50,
      renewalShare: null,
      renewalReached: null,
      remaining: 30,
      expected: 40,
      perDay: 3,
      daysLeft: 10,
    });
    expect(
      trainerProgress(sessionsOnly(60), did(40), "2026-11", day).status,
    ).toBe("ON_TRACK");
    // 7 sessions in 10 days: one decimal, never too little.
    expect(
      trainerProgress(sessionsOnly(60), did(53), "2026-11", day).perDay,
    ).toBe(0.7);
    expect(
      trainerProgress(sessionsOnly(60), did(0), "2026-12", day).status,
    ).toBe("NOT_STARTED");
  });

  it("takes the part that is furthest behind, and never rounds a share up", () => {
    const goal = { sessions: 10, renewalPercent: 67 };
    // Two of three is 66.67%, which is not 67%.
    const near = trainerProgress(goal, did(12, 3, 2), "2026-11", day);
    expect(near).toMatchObject({
      status: "BEHIND",
      percent: 99,
      sessionsPercent: 120,
      renewalShare: 66,
      renewalReached: false,
      remaining: 0,
      perDay: null,
    });
    expect(trainerProgress(goal, did(12, 3, 3), "2026-11", day)).toMatchObject({
      status: "REACHED",
      percent: 120,
      renewalReached: true,
    });
    expect(trainerProgress(goal, did(5, 3, 3), "2026-11", day).percent).toBe(
      50,
    );
  });

  it("lets the sessions decide alone while nobody's subscription has ended", () => {
    expect(
      trainerProgress(
        { sessions: 10, renewalPercent: 50 },
        did(10),
        "2026-11",
        day,
      ),
    ).toMatchObject({
      status: "REACHED",
      renewalShare: null,
      renewalReached: null,
    });
    expect(renewalShareOf(did(4))).toBeNull();
    expect(renewalShareOf(did(4, 8, 5))).toBe(62);
  });

  it("decides a bonus once the month is over, and only when every part is reached", () => {
    const goal = { sessions: 10, renewalPercent: 50 };
    expect(bonusEarned(goal, did(10, 2, 1), "2026-11", "2026-11-30")).toBe(
      false,
    );
    expect(bonusEarned(goal, did(10, 2, 1), "2026-11", "2026-12-01")).toBe(
      true,
    );
    expect(bonusEarned(goal, did(9, 2, 2), "2026-11", "2026-12-01")).toBe(
      false,
    );
    expect(bonusEarned(goal, did(10, 3, 1), "2026-11", "2026-12-01")).toBe(
      false,
    );
    expect(
      trainerProgress(goal, did(9, 2, 2), "2026-11", "2026-12-01").status,
    ).toBe("MISSED");
  });

  it("gives equal work the same place", () => {
    const rows = [
      { name: "ج", percent: 40, sessions: 8 },
      { name: "ب", percent: 90, sessions: 18 },
      { name: "أ", percent: 90, sessions: 18 },
      { name: "د", percent: 90, sessions: 20 },
    ];
    expect(
      ranked(rows, (row) => row).map(({ rank, row }) => [rank, row.name]),
    ).toEqual([
      [1, "د"],
      [2, "أ"],
      [2, "ب"],
      [4, "ج"],
    ]);
  });
});
