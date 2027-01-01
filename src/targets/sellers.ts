import type { Prisma } from "@prisma/client";
import { branchStaff, type BranchStaffMember } from "../auth/branch-staff";
import { hasPermission } from "../auth/staff-scope";
import type { PrismaService } from "../prisma/prisma.service";

/** Any of these makes a sale with one's own name on it. */
const SELLING = ["subscription.sell", "pos.sell", "service.sell"] as const;

/** Active staff of the branch whose role can make a sale, by name. */
export async function sellersAt(
  db: PrismaService | Prisma.TransactionClient,
  branchId: string,
): Promise<BranchStaffMember[]> {
  return (await branchStaff(db, branchId)).filter(({ context }) =>
    SELLING.some((code) => hasPermission(context, code, branchId)),
  );
}
