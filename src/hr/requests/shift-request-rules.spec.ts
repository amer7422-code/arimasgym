import {
  exchangeObstacle,
  minutesOf,
  monthOf,
  obstacleFor,
  permitRights,
  permitWindow,
  swapProblem,
  swapRights,
  type PersonTime,
  type Slot,
} from "./shift-request-rules";

const at = (iso: string) => new Date(`${iso}:00Z`);
const slot = (id: string, day: string, from: string, to: string): Slot => ({
  id,
  workDate: day,
  startsAt: at(`${day}T${from}`),
  endsAt: at(`${day}T${to}`),
});
const morning = slot("m", "2026-12-20", "06:00", "14:00");
const evening = slot("e", "2026-12-20", "14:00", "20:00");
const noon = slot("n", "2026-12-20", "12:00", "18:00");
const person = (
  shifts: Slot[],
  extra: Partial<PersonTime> = {},
): PersonTime => ({
  shifts,
  placements: [{ startsOn: "2026-01-01", endsOn: null }],
  leaveDates: new Set(),
  ...extra,
});

describe("who can take a shift (SHIFT-SWAP-01)", () => {
  it("needs a placement that day, no leave and no shift at that time", () => {
    expect(obstacleFor(person([]), morning, [])).toBeNull();
    expect(
      obstacleFor(
        person([], {
          placements: [{ startsOn: "2026-01-01", endsOn: "2026-12-19" }],
        }),
        morning,
        [],
      ),
    ).toBe("NOT_PLACED");
    expect(
      obstacleFor(
        person([], { leaveDates: new Set(["2026-12-20"]) }),
        morning,
        [],
      ),
    ).toBe("ON_LEAVE");
    expect(obstacleFor(person([noon]), morning, [])).toBe("BUSY");
    // One shift may start the moment the other ends.
    expect(obstacleFor(person([evening]), morning, [])).toBeNull();
  });

  it("leaves out the shift each gives away, and says who is held back", () => {
    const give = { person: person([morning]), shift: morning };
    expect(
      exchangeObstacle(give, { person: person([noon]), shift: noon }),
    ).toBeNull();
    // Without an exchange the colleague keeps the noon shift, so the morning does not fit.
    expect(
      exchangeObstacle(give, { person: person([noon]), shift: null }),
    ).toEqual({ whose: "COLLEAGUE", obstacle: "BUSY" });
    const other = slot("o", "2026-12-20", "16:00", "22:00");
    expect(
      exchangeObstacle(
        { person: person([morning, other]), shift: morning },
        { person: person([evening]), shift: evening },
      ),
    ).toEqual({ whose: "REQUESTER", obstacle: "BUSY" });
  });
});

describe("an open swap", () => {
  const row = {
    status: "WAITING_MANAGER",
    kind: "SWAP",
    expiresAt: at("2026-12-20T06:00"),
    requesterId: "r",
    colleagueId: "c",
    shift: { employeeProfileId: "r" },
    colleagueShift: { employeeProfileId: "c" },
  };
  const before = at("2026-12-19T06:00");

  it("ends when a shift starts or the plan changes, and only while it is open", () => {
    expect(swapProblem(row, before)).toBeNull();
    expect(swapProblem(row, row.expiresAt)).toBe("EXPIRED");
    expect(swapProblem({ ...row, shift: null }, before)).toBe("CHANGED");
    expect(
      swapProblem(
        { ...row, colleagueShift: { employeeProfileId: "x" } },
        before,
      ),
    ).toBe("CHANGED");
    expect(
      swapProblem({ ...row, kind: "COVER", colleagueShift: null }, before),
    ).toBeNull();
    expect(
      swapProblem({ ...row, status: "APPROVED", shift: null }, before),
    ).toBeNull();
  });

  it("goes from the colleague to a manager who is neither of the two", () => {
    const nobody = { isRequester: false, isColleague: false, approves: false };
    const colleague = { ...nobody, isColleague: true };
    const manager = { ...nobody, approves: true };
    expect(swapRights("WAITING_COLLEAGUE", null, colleague)).toMatchObject({
      accept: true,
      decline: true,
      approve: false,
    });
    expect(swapRights("WAITING_COLLEAGUE", null, manager)).toMatchObject({
      approve: false,
      reject: false,
    });
    expect(swapRights("WAITING_MANAGER", null, manager)).toMatchObject({
      approve: true,
      reject: true,
      cancel: false,
    });
    // A manager who is one of the two may step back as anyone else, and decides nothing.
    expect(
      swapRights("WAITING_MANAGER", null, { ...colleague, approves: true }),
    ).toMatchObject({ accept: false, decline: true, approve: false });
    // What can no longer happen is only refused or withdrawn.
    expect(swapRights("WAITING_MANAGER", "CHANGED", manager)).toMatchObject({
      approve: false,
      reject: true,
    });
    expect(
      swapRights("WAITING_MANAGER", "CHANGED", { ...nobody, isRequester: true })
        .cancel,
    ).toBe(true);
    expect(
      Object.values(swapRights("APPROVED", null, manager)).some(Boolean),
    ).toBe(false);
  });
});

describe("a time permit", () => {
  const shift = {
    startsAt: at("2026-12-20T06:00"),
    endsAt: at("2026-12-20T14:00"),
  };
  const eight = at("2026-12-20T08:00");

  it("starts with the shift, ends with it, or lies inside it", () => {
    const late = permitWindow("LATE", shift, { toAt: eight });
    expect(late).toEqual({ fromAt: shift.startsAt, toAt: eight });
    expect(late && minutesOf(late)).toBe(120);
    expect(permitWindow("EARLY", shift, { fromAt: eight })).toEqual({
      fromAt: eight,
      toAt: shift.endsAt,
    });
    expect(
      permitWindow("OUT", shift, {
        fromAt: eight,
        toAt: at("2026-12-20T09:00"),
      }),
    ).not.toBeNull();
  });

  it("is refused without its time, outside the shift or as long as the shift", () => {
    expect(permitWindow("LATE", shift, {})).toBeNull();
    expect(permitWindow("LATE", shift, { toAt: shift.endsAt })).toBeNull();
    expect(permitWindow("EARLY", shift, { fromAt: shift.startsAt })).toBeNull();
    expect(
      permitWindow("OUT", shift, { fromAt: shift.startsAt, toAt: eight }),
    ).toBeNull();
    expect(
      permitWindow("OUT", shift, {
        fromAt: eight,
        toAt: at("2026-12-20T07:00"),
      }),
    ).toBeNull();
    expect(
      permitWindow("LATE", shift, { toAt: new Date(Number.NaN) }),
    ).toBeNull();
  });

  it("is decided by somebody else, and cancelled after approval only by them", () => {
    const own = { own: true, approves: true };
    const manager = { own: false, approves: true };
    expect(permitRights("PENDING", own)).toEqual({
      approve: false,
      reject: false,
      cancel: true,
    });
    expect(permitRights("APPROVED", own).cancel).toBe(false);
    expect(permitRights("PENDING", manager)).toEqual({
      approve: true,
      reject: true,
      cancel: false,
    });
    expect(permitRights("APPROVED", manager).cancel).toBe(true);
  });

  it("counts in the month of its day", () => {
    expect(monthOf("2026-12-31")).toEqual({
      from: "2026-12-01",
      until: "2027-01-01",
    });
    expect(monthOf("2026-02-10").until).toBe("2026-03-01");
  });
});
