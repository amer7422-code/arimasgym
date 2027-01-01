import type { Prisma } from "@prisma/client";
import {
  addTo,
  countFunnel,
  emptyTally,
  isPeriod,
  medianDays,
  onTimePercent,
  punctuality,
  reachesLead,
  readSteps,
  SITUATIONS,
  STARTER_TEMPLATES,
  stepDueAt,
  stepsInOrder,
  unknownPlaceholders,
  type FunnelLead,
} from "./follow-up.rules";

// FOLLOW-UP-01. Khartoum is two hours ahead of UTC all year.
const ZONE = "Africa/Khartoum";
const at = (text: string) => new Date(text);

describe("ready texts", () => {
  it("names the words between braces that no screen can fill in", () => {
    expect(unknownPlaceholders("أهلاً {first_name} من {club}")).toEqual([]);
    expect(unknownPlaceholders("{nmae} {nmae} {} {branch}")).toEqual([
      "{nmae}",
      "{}",
    ]);
  });

  it("comes with texts that hold known words only, one for a situation", () => {
    for (const one of STARTER_TEMPLATES) {
      expect(unknownPlaceholders(one.body)).toEqual([]);
      expect(SITUATIONS).toContain(one.situation);
    }
    expect(new Set(STARTER_TEMPLATES.map((one) => one.situation)).size).toBe(
      STARTER_TEMPLATES.length,
    );
  });
});

describe("contacts", () => {
  it("moves a new lead on unless nobody answered or the number is wrong", () => {
    expect(
      [null, "ANSWERED", "MESSAGE_SENT", "NOT_INTERESTED"].map(reachesLead),
    ).toEqual([true, true, true, true]);
    expect(["NO_ANSWER", "WRONG_NUMBER"].map(reachesLead)).toEqual([
      false,
      false,
    ]);
  });
});

describe("steps", () => {
  it("reads what is stored and leaves out what is not a step", () => {
    const stored: Prisma.JsonValue = [
      { afterDays: 2, channel: "FAX", templateId: 5, note: "x" },
      "no",
      { channel: "CALL" },
    ];
    expect(readSteps(stored)).toEqual([
      { afterDays: 2, channel: "CALL", templateId: null, note: "x" },
    ]);
    expect(readSteps({ afterDays: 1 })).toEqual([]);
  });

  it("asks for days that never go back", () => {
    const days = (...list: number[]) =>
      stepsInOrder(list.map((afterDays) => ({ afterDays })));
    expect([days(0, 0, 3), days(0, 3, 2), days()]).toEqual([true, false, true]);
  });

  it("is due at ten in the morning of its day, or today when that day has passed", () => {
    const now = at("2027-01-10T20:00:00Z");
    expect(stepDueAt("2027-01-09", { afterDays: 3 }, ZONE, now)).toEqual(
      at("2027-01-12T08:00:00Z"),
    );
    expect(stepDueAt("2027-01-01", { afterDays: 3 }, ZONE, now)).toEqual(
      at("2027-01-10T08:00:00Z"),
    );
  });
});

describe("on time or not", () => {
  const due = at("2027-01-10T08:00:00Z");
  const judge = (
    doneAt: string | null,
    graceDays = 0,
    now = "2027-01-20T08:00:00Z",
  ) => punctuality(due, doneAt ? at(doneAt) : null, ZONE, graceDays, at(now));

  it("counts until the end of the day in the branch’s own time, and the days of grace after it", () => {
    expect(judge("2027-01-10T21:59:00Z")).toBe("ON_TIME");
    expect(judge("2027-01-10T22:00:00Z")).toBe("LATE");
    expect(judge("2027-01-10T22:00:00Z", 1)).toBe("ON_TIME");
    expect(judge("2027-01-08T08:00:00Z")).toBe("ON_TIME");
  });

  it("calls one that was not made missed only once its time is over", () => {
    expect(judge(null, 0, "2027-01-10T21:00:00Z")).toBe("WAITING");
    expect(judge(null, 0, "2027-01-10T22:00:00Z")).toBe("MISSED");
    expect(judge(null, 2, "2027-01-12T21:00:00Z")).toBe("WAITING");
  });

  it("never rounds the percentage up, and leaves out the ones that still have time", () => {
    const tally = emptyTally();
    expect(onTimePercent(tally)).toBeNull();
    for (const outcome of ["ON_TIME", "ON_TIME", "LATE", "WAITING"] as const)
      addTo(tally, outcome);
    expect(tally).toEqual({ onTime: 2, late: 1, missed: 0, waiting: 1 });
    expect(onTimePercent(tally)).toBe(66);
    addTo(tally, "MISSED");
    expect(onTimePercent(tally)).toBe(50);
  });
});

describe("the funnel", () => {
  const lead = (over: Partial<FunnelLead>): FunnelLead => ({
    status: "NEW",
    createdAt: at("2027-01-01T00:00:00Z"),
    contactedAt: null,
    trialAt: null,
    convertedAt: null,
    ...over,
  });

  it("counts how far each lead came and where the others stopped", () => {
    const contactedAt = at("2027-01-02T00:00:00Z");
    const trialAt = at("2027-01-04T00:00:00Z");
    const convertedAt = at("2027-01-06T12:00:00Z");
    const count = countFunnel([
      lead({}),
      lead({ status: "CONTACTED", contactedAt }),
      lead({ status: "LOST" }),
      lead({ status: "LOST", contactedAt, trialAt }),
      lead({ status: "CONVERTED", contactedAt, trialAt, convertedAt }),
      // Became a member at the desk on the first visit, with nothing written before it.
      lead({ status: "CONVERTED", convertedAt: at("2027-01-01T00:00:00Z") }),
    ]);
    expect(count).toEqual({
      total: 6,
      contacted: 4,
      trial: 2,
      converted: 2,
      convertedAfterTrial: 1,
      convertedWithoutTrial: 1,
      lost: 2,
      lostAt: { NEW: 1, CONTACTED: 0, TRIAL: 1 },
      openAt: { NEW: 1, CONTACTED: 1, TRIAL: 0 },
      days: { toContact: 1, toTrial: 3, toMember: 2.8 },
    });
  });

  it("gives the middle number of days, and none for nobody", () => {
    const from = at("2027-01-01T00:00:00Z");
    const after = (days: number): readonly [Date, Date] => [
      from,
      new Date(from.getTime() + days * 86_400_000),
    ];
    expect(medianDays([after(1), after(365), after(2)])).toBe(2);
    expect(medianDays([after(-1)])).toBe(0);
    expect(medianDays([[from, null]])).toBeNull();
  });
});

describe("periods", () => {
  it("accepts a year at most, with the first day not after the last", () => {
    expect(isPeriod("2027-01-01", "2027-01-01")).toBe(true);
    expect(isPeriod("2028-01-01", "2028-12-31")).toBe(true);
    expect(isPeriod("2027-01-01", "2028-01-02")).toBe(false);
    expect(isPeriod("2027-01-02", "2027-01-01")).toBe(false);
  });
});
