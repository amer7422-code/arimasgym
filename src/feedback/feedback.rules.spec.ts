import {
  averageDays,
  checkStatusChange,
  countByCategory,
  isOverdue,
  rightsOn,
  type CaseOwners,
  type Reader,
} from "./feedback.rules";

const row: CaseOwners = {
  status: "NEW",
  rating: null,
  aboutUserId: null,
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

describe("who may do what with a case", () => {
  it("hides a case from whom it is about, whatever they hold", () => {
    const about = {
      ...row,
      aboutUserId: "manager",
      createdById: "manager",
      assignedToId: "manager",
    };
    expect(rightsOn(manager, about)).toEqual({
      see: false,
      manage: false,
      work: false,
      reopen: false,
      note: false,
      rate: false,
    });
  });

  it("lets whoever recorded a case follow it, and nobody else without the list", () => {
    expect(rightsOn(reader("writer"), row)).toMatchObject({
      see: true,
      manage: false,
      work: false,
      note: true,
    });
    expect(rightsOn(reader("other"), row).see).toBe(false);
    expect(rightsOn(reader("writer", { create: false }), row).see).toBe(false);
  });

  it("lets the list be read without changing anything", () => {
    expect(
      rightsOn(reader("other", { create: false, read: true }), row),
    ).toMatchObject({ see: true, manage: false, work: false, note: false });
  });

  it("lets whoever has a case work on it, and keeps reopening to the manager", () => {
    const given = { ...row, status: "IN_PROGRESS", assignedToId: "handler" };
    expect(rightsOn(reader("handler"), given)).toMatchObject({
      work: true,
      manage: false,
      reopen: false,
    });
    const closed = { ...given, status: "RESOLVED" };
    expect(rightsOn(reader("handler"), closed)).toMatchObject({
      work: false,
      reopen: false,
      rate: true,
    });
    expect(rightsOn(manager, closed)).toMatchObject({
      manage: false,
      work: false,
      reopen: true,
    });
    expect(rightsOn(manager, { ...closed, rating: 4 }).rate).toBe(false);
  });
});

describe("where a case can be taken", () => {
  it("starts without words, closes with an answer and reopens with a reason", () => {
    expect(checkStatusChange("NEW", "IN_PROGRESS", null)).toEqual({
      ok: true,
      reopens: false,
    });
    expect(checkStatusChange("NEW", "RESOLVED", null).ok).toBe(false);
    expect(checkStatusChange("NEW", "DECLINED", "لا يمكن الآن").ok).toBe(true);
    expect(checkStatusChange("RESOLVED", "IN_PROGRESS", null).ok).toBe(false);
    expect(checkStatusChange("RESOLVED", "IN_PROGRESS", "عادت")).toEqual({
      ok: true,
      reopens: true,
    });
  });

  it("refuses the same status and an answer over another", () => {
    expect(checkStatusChange("IN_PROGRESS", "IN_PROGRESS", null).ok).toBe(
      false,
    );
    expect(checkStatusChange("RESOLVED", "DECLINED", "سبب").ok).toBe(false);
  });
});

describe("the figures", () => {
  it("counts an open case as late only after its day", () => {
    expect(isOverdue("NEW", "2026-12-24", "2026-12-25")).toBe(true);
    expect(isOverdue("NEW", "2026-12-25", "2026-12-25")).toBe(false);
    expect(isOverdue("NEW", null, "2026-12-25")).toBe(false);
    expect(isOverdue("RESOLVED", "2026-12-24", "2026-12-25")).toBe(false);
  });

  it("averages only the closed ones", () => {
    const createdAt = new Date("2026-12-20T00:00:00Z");
    expect(averageDays([{ createdAt, closedAt: null }])).toBeNull();
    expect(
      averageDays([
        { createdAt, closedAt: null },
        { createdAt, closedAt: new Date("2026-12-21T00:00:00Z") },
        { createdAt, closedAt: new Date("2026-12-22T12:00:00Z") },
      ]),
    ).toBe(1.8);
  });

  it("lists the categories that have any, the largest first", () => {
    const one = (category: string, kind = "COMPLAINT", status = "NEW") => ({
      category,
      kind,
      status,
    });
    expect(
      countByCategory([
        one("STAFF"),
        one("CLEANLINESS", "SUGGESTION"),
        one("CLEANLINESS", "COMPLAINT", "RESOLVED"),
      ]),
    ).toEqual([
      { category: "CLEANLINESS", complaints: 1, suggestions: 1, open: 1 },
      { category: "STAFF", complaints: 1, suggestions: 0, open: 1 },
    ]);
  });
});
