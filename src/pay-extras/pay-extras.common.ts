import { NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { todayIn } from "../common/dates";
import type { PrismaService } from "../prisma/prisma.service";

// PAY-EXTRAS-01: what the overtime and the allowances share.

export type Tx = Prisma.TransactionClient;
export type Db = Tx | PrismaService;

export interface BranchFacts {
  id: string;
  name: string;
  currency: string;
  timezone: string;
  isActive: boolean;
}

export async function branchFacts(db: Db, id: string): Promise<BranchFacts> {
  const branch = await db.branch.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      currency: true,
      timezone: true,
      isActive: true,
    },
  });
  if (!branch) throw new NotFoundException("Branch not found");
  return branch;
}

/** YYYY-MM on the branch's own clock. */
export const monthAt = (branch: { timezone: string }, now: Date): string =>
  todayIn(branch.timezone, now).slice(0, 7);

/** Names for the people a list mentions. */
export async function namer(
  db: Db,
  ids: readonly (string | null)[],
): Promise<(id: string) => { id: string; name: string | null }> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  const people =
    wanted.length === 0
      ? []
      : await db.user.findMany({
          where: { id: { in: wanted } },
          select: { id: true, fullName: true, phone: true },
        });
  const names = new Map(
    people.map((one) => [one.id, one.fullName ?? one.phone]),
  );
  return (id) => ({ id, name: names.get(id) ?? null });
}
