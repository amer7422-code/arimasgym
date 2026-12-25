import { assigneeWhere, mayAssign, withAssignee } from "./lead-assign.service";
import { groupStaff } from "./lead-views.service";

describe("LEADS-02 a staff member for each lead", () => {
  it("lets a person without lead.assign take a free lead or give back their own, and nothing else", () => {
    expect(mayAssign(false, "me", null, "me")).toBe(true);
    expect(mayAssign(false, "me", "me", null)).toBe(true);
    expect(mayAssign(false, "me", null, "other")).toBe(false);
    expect(mayAssign(false, "me", "other", "me")).toBe(false);
    expect(mayAssign(false, "me", "other", null)).toBe(false);
    expect(mayAssign(false, "me", "me", "other")).toBe(false);
    expect(mayAssign(true, "me", "other", "third")).toBe(true);
  });

  it("reads the filter: everyone, nobody, or one staff member", () => {
    expect(assigneeWhere(undefined)).toEqual({});
    expect(assigneeWhere("none")).toEqual({ assignedToId: null });
    expect(assigneeWhere("u1")).toEqual({ assignedToId: "u1" });
  });

  it("names the staff member, by phone when there is no name, and never sends both", () => {
    expect(
      withAssignee({
        id: "l1",
        assignedTo: { id: "u1", fullName: "سارة", phone: "+249911000001" },
      }),
    ).toEqual({ id: "l1", assignedTo: { id: "u1", name: "سارة" } });
    expect(
      withAssignee({
        id: "l1",
        assignedTo: { id: "u1", fullName: null, phone: "+249911000001" },
      }).assignedTo,
    ).toEqual({ id: "u1", name: "+249911000001" });
    expect(withAssignee({ id: "l1", assignedTo: null }).assignedTo).toBeNull();
  });

  it("compares staff, with the leads nobody has at the end", () => {
    const rows = groupStaff({
      people: [
        { id: "a", name: "أحمد" },
        { id: "b", name: "بدر" },
        { id: "c", name: "جنى" },
      ],
      leads: [
        { assignedToId: null, status: "NEW", count: 9 },
        { assignedToId: "a", status: "NEW", count: 1 },
        { assignedToId: "b", status: "CONVERTED", count: 2 },
        { assignedToId: "b", status: "LOST", count: 1 },
      ],
      contacted: [{ assignedToId: "b", count: 3 }],
      followUps: [{ assignedToId: "c", count: 4 }],
      open: [
        { assignedToId: "a", count: 5 },
        { assignedToId: null, count: 9 },
      ],
      overdue: [{ assignedToId: "a", count: 2 }],
    });
    expect(rows.map((row) => row.id)).toEqual(["b", "a", "c", null]);
    expect(rows[0]).toEqual({
      id: "b",
      name: "بدر",
      total: 3,
      contacted: 3,
      converted: 2,
      lost: 1,
      followUps: 0,
      open: 0,
      overdue: 0,
    });
    expect(rows[1]).toMatchObject({ total: 1, open: 5, overdue: 2 });
    expect(rows[2]).toMatchObject({ name: "جنى", total: 0, followUps: 4 });
    expect(rows[3]).toMatchObject({ name: null, total: 9, open: 9 });
  });
});
