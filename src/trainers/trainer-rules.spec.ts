import {
  busyHours,
  certificateState,
  isMonth,
  monthRange,
  monthsBack,
  percent,
  slotProblem,
  weeklyDates,
  type SlotDay,
} from "./trainer-rules";

describe("TRN-FILE-01: certificates", () => {
  it("counts the last day as valid and warns before it", () => {
    expect(certificateState(null, "2027-01-01")).toBe("NO_END");
    expect(certificateState("2026-12-31", "2027-01-01")).toBe("EXPIRED");
    expect(certificateState("2027-01-01", "2027-01-01")).toBe("SOON");
    expect(certificateState("2027-03-02", "2027-01-01")).toBe("SOON");
    expect(certificateState("2027-03-03", "2027-01-01")).toBe("VALID");
  });
});

describe("TRN-FILE-01: planning a session", () => {
  const at = (time: string) => new Date(`2027-01-04T${time}:00.000Z`);
  const slot = (start: string, end: string) => {
    const startsAt = at(start);
    const endsAt = at(end);
    const minute = startsAt.getUTCHours() * 60 + startsAt.getUTCMinutes();
    return {
      startsAt,
      endsAt,
      minute,
      duration: (endsAt.getTime() - startsAt.getTime()) / 60_000,
    };
  };
  const day = (over: Partial<SlotDay> = {}): SlotDay => ({
    windows: [{ openMinute: 480, closeMinute: 1320 }],
    closed: false,
    away: false,
    trainer: [],
    member: [],
    ...over,
  });
  const now = at("09:00");
  const busy = [{ startsAt: at("18:00"), endsAt: at("19:00") }];

  it("fits a free hour, also straight after another session", () => {
    expect(slotProblem(slot("18:00", "19:00"), day(), now)).toBeNull();
    expect(
      slotProblem(
        slot("19:00", "20:00"),
        day({ trainer: busy, member: busy }),
        now,
      ),
    ).toBeNull();
    expect(
      slotProblem(slot("23:00", "23:30"), day({ windows: null }), now),
    ).toBeNull();
  });

  it("says why it does not fit", () => {
    const why = (start: string, end: string, over?: Partial<SlotDay>) =>
      slotProblem(slot(start, end), day(over), now);
    expect(why("08:30", "09:30")).toBe("PAST");
    expect(why("18:00", "19:00", { closed: true })).toBe("BRANCH_CLOSED");
    expect(why("21:30", "22:30")).toBe("OUTSIDE_HOURS");
    expect(why("18:00", "19:00", { windows: [] })).toBe("OUTSIDE_HOURS");
    expect(why("18:00", "19:00", { away: true })).toBe("TRAINER_AWAY");
    expect(why("18:30", "19:30", { trainer: busy })).toBe("TRAINER_BUSY");
    expect(why("17:30", "18:30", { member: busy })).toBe("MEMBER_BUSY");
  });

  it("repeats on the same weekday", () => {
    expect(weeklyDates("2027-01-25", 3)).toEqual([
      "2027-01-25",
      "2027-02-01",
      "2027-02-08",
    ]);
  });
});

describe("TRN-FILE-01: the busy hours and the month", () => {
  it("counts in the branch's own time, over midnight too", () => {
    const starts = [
      new Date("2027-01-03T22:30:00Z"),
      new Date("2027-01-10T22:05:00Z"),
      new Date("2027-01-04T16:00:00Z"),
    ];
    // Cairo is two hours ahead: Sunday 22:30 in UTC is Monday 0:30 there.
    expect(busyHours(starts, "Africa/Cairo")).toEqual([
      { weekday: 1, hour: 0, count: 2 },
      { weekday: 1, hour: 18, count: 1 },
    ]);
  });

  it("knows where a month starts and ends, and the ones before it", () => {
    expect(monthRange("2026-12")).toEqual({
      first: "2026-12-01",
      next: "2027-01-01",
    });
    expect(monthsBack("2027-02", 4)).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
    expect(isMonth("2027-13")).toBe(false);
    expect(percent(2, 3)).toBe(67);
    expect(percent(0, 0)).toBeNull();
  });
});
