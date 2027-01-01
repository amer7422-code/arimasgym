import type { Prisma } from "@prisma/client";
import type { PrismaService } from "../prisma/prisma.service";
import {
  ASSIGNMENT_RESOLUTION_SELECT,
  settingsFor,
  toAssignmentLike,
} from "./staff-loader";
import {
  needsAllBranchIds,
  resolveStaffContext,
  type AssignmentLike,
  type StaffContext,
} from "./staff-scope";

export interface BranchStaffMember {
  id: string;
  name: string;
  /** What they may do, so a screen lists only who can take its work. */
  context: StaffContext;
}

/** Active staff of a branch by name, without the kiosk: whom work there can be given to. */
export async function branchStaff(
  db: PrismaService | Prisma.TransactionClient,
  branchId: string,
): Promise<BranchStaffMember[]> {
  const rows = await db.staffAssignment.findMany({
    where: {
      OR: [{ branchId: null }, { branchId }],
      role: { not: "KIOSK" },
      user: { status: "ACTIVE" },
    },
    select: {
      ...ASSIGNMENT_RESOLUTION_SELECT,
      user: { select: { id: true, fullName: true, phone: true } },
    },
  });
  const people = new Map<
    string,
    { id: string; name: string; assignments: AssignmentLike[] }
  >();
  for (const row of rows) {
    const found = people.get(row.user.id) ?? {
      id: row.user.id,
      name: row.user.fullName ?? row.user.phone,
      assignments: [],
    };
    found.assignments.push(toAssignmentLike(row));
    people.set(row.user.id, found);
  }
  const all = [...people.values()];
  const assignments = all.flatMap((one) => one.assignments);
  const settings = await settingsFor(
    db as Prisma.TransactionClient,
    assignments,
  );
  const allBranchIds = needsAllBranchIds(assignments, settings)
    ? (await db.branch.findMany({ select: { id: true } })).map((b) => b.id)
    : undefined;
  return all
    .map((one) => ({
      id: one.id,
      name: one.name,
      context: resolveStaffContext(one.id, one.assignments, {
        settings,
        allBranchIds,
      }),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));
}
