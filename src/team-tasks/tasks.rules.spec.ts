import {
  checkStatusChange,
  isOverdue,
  nextDueOn,
  rightsOn,
  type Reader,
  type TaskOwners,
} from "./tasks.rules";

const row: TaskOwners = {
  status: "TODO",
  createdById: "writer",
  assignedToId: null,
};
const reader = (userId: string, more: Partial<Reader> = {}): Reader => ({
  userId,
  create: true,
  read: false,
  manage: false,
  ...more,
});
const manager = reader("manager", { read: true, manage: true });
const NOTHING = {
  see: false,
  edit: false,
  assign: false,
  work: false,
  cancel: false,
  reopen: false,
  note: false,
};

describe("who may do what with a task", () => {
  it("shows a task that nobody has to the whole team, who may take it but not change it", () => {
    expect(rightsOn(reader("other"), row)).toEqual({
      ...NOTHING,
      see: true,
      work: true,
      note: true,
    });
    expect(rightsOn(reader("other", { create: false }), row)).toEqual(NOTHING);
  });

  it("lets whoever wrote a task change it until somebody else has it", () => {
    expect(rightsOn(reader("writer"), row)).toMatchObject({
      edit: true,
      cancel: true,
      assign: false,
    });
    const given = { ...row, assignedToId: "coach" };
    expect(rightsOn(reader("writer"), given)).toEqual({
      ...NOTHING,
      see: true,
      note: true,
    });
    const own = { ...row, assignedToId: "writer" };
    expect(rightsOn(reader("writer"), own)).toMatchObject({
      edit: true,
      work: true,
      cancel: true,
    });
  });

  it("lets whoever was given a task work on it, and hides it from the rest", () => {
    const given = { ...row, assignedToId: "coach" };
    expect(rightsOn(reader("coach"), given)).toEqual({
      ...NOTHING,
      see: true,
      work: true,
      note: true,
    });
    expect(rightsOn(reader("other"), given)).toEqual(NOTHING);
    // Their role lost the section since.
    expect(rightsOn(reader("coach", { create: false }), given)).toEqual(
      NOTHING,
    );
  });

  it("lets the branch's list be read without changing anything", () => {
    const given = { ...row, assignedToId: "coach" };
    expect(
      rightsOn(reader("other", { create: false, read: true }), given),
    ).toEqual({ ...NOTHING, see: true });
  });

  it("gives the manager every step on an open task, and reopening once it is closed", () => {
    expect(rightsOn(manager, row)).toEqual({
      see: true,
      edit: true,
      assign: true,
      work: true,
      cancel: true,
      reopen: false,
      note: true,
    });
    expect(rightsOn(manager, { ...row, status: "DONE" })).toEqual({
      ...NOTHING,
      see: true,
      reopen: true,
      note: true,
    });
  });

  it("lets a person reopen what they finished, but not what was cancelled over them", () => {
    const mine = { ...row, assignedToId: "coach" };
    expect(rightsOn(reader("coach"), { ...mine, status: "DONE" }).reopen).toBe(
      true,
    );
    expect(
      rightsOn(reader("coach"), { ...mine, status: "CANCELLED" }).reopen,
    ).toBe(false);
  });
});

describe("the steps of a task", () => {
  it("asks why a task is cancelled, and nothing else", () => {
    expect(checkStatusChange("TODO", "DONE", null)).toEqual({
      ok: true,
      reopens: false,
    });
    expect(checkStatusChange("TODO", "CANCELLED", null).ok).toBe(false);
    expect(checkStatusChange("TODO", "CANCELLED", "لم تعد لازمة").ok).toBe(
      true,
    );
  });

  it("reopens a closed task before anything else", () => {
    expect(checkStatusChange("DONE", "CANCELLED", "لماذا").ok).toBe(false);
    expect(checkStatusChange("DONE", "DONE", null).ok).toBe(false);
    expect(checkStatusChange("CANCELLED", "IN_PROGRESS", null)).toEqual({
      ok: true,
      reopens: true,
    });
  });

  it("is late only while it is open and after its day", () => {
    expect(isOverdue("TODO", "2026-12-24", "2026-12-25")).toBe(true);
    expect(isOverdue("TODO", "2026-12-25", "2026-12-25")).toBe(false);
    expect(isOverdue("DONE", "2026-12-24", "2026-12-25")).toBe(false);
    expect(isOverdue("IN_PROGRESS", null, "2026-12-25")).toBe(false);
  });
});

describe("the next day of a repeating task", () => {
  it("is the day after the one that was due", () => {
    expect(nextDueOn("DAILY", null, "2026-12-25", "2026-12-25")).toBe(
      "2026-12-26",
    );
    expect(nextDueOn("WEEKLY", null, "2026-12-25", "2026-12-23")).toBe(
      "2027-01-01",
    );
    expect(nextDueOn("MONTHLY", 25, "2026-12-25", "2026-12-25")).toBe(
      "2027-01-25",
    );
  });

  it("skips the days that passed, so being away leaves one task", () => {
    expect(nextDueOn("DAILY", null, "2026-12-18", "2026-12-25")).toBe(
      "2026-12-25",
    );
    // Still the same day of the week.
    expect(nextDueOn("WEEKLY", null, "2026-12-01", "2026-12-25")).toBe(
      "2026-12-29",
    );
    expect(nextDueOn("MONTHLY", 5, "2026-09-05", "2026-12-25")).toBe(
      "2027-01-05",
    );
  });

  it("goes back to the 31st after a shorter month", () => {
    expect(nextDueOn("MONTHLY", 31, "2027-01-31", "2027-01-31")).toBe(
      "2027-02-28",
    );
    expect(nextDueOn("MONTHLY", 31, "2027-02-28", "2027-02-28")).toBe(
      "2027-03-31",
    );
    expect(nextDueOn("MONTHLY", 31, "2028-01-31", "2028-01-31")).toBe(
      "2028-02-29",
    );
  });
});
