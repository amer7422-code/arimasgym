import type { Prisma } from '@prisma/client';
import { toDbDate } from '../common/dates';
import type { PrismaService } from '../prisma/prisma.service';

type Db = Prisma.TransactionClient | PrismaService;

export const PERMIT_KINDS = ['LATE', 'EARLY', 'OUT'] as const;
export type PermitKind = (typeof PERMIT_KINDS)[number];

// SHIFT-SWAP-01: one approved permit, for the attendance lists, the late alert and the pages that show a day.
export interface ApprovedPermit {
  id: string;
  employeeProfileId: string;
  branchId: string;
  kind: string;
  fromAt: Date;
  toAt: Date;
}

export interface PermitMark {
  id: string;
  kind: PermitKind;
  fromAt: string;
  toAt: string;
}

export function toPermitMark(p: ApprovedPermit): PermitMark {
  return { id: p.id, kind: p.kind as PermitKind, fromAt: p.fromAt.toISOString(), toAt: p.toAt.toISOString() };
}

export async function approvedPermits(db: Db, employeeProfileIds: string[], from: string, to: string): Promise<ApprovedPermit[]> {
  if (employeeProfileIds.length === 0) return [];
  return db.timePermit.findMany({
    where: { employeeProfileId: { in: employeeProfileIds }, status: 'APPROVED', workDate: { gte: toDbDate(from), lte: toDbDate(to) } },
    select: { id: true, employeeProfileId: true, branchId: true, kind: true, fromAt: true, toAt: true },
    orderBy: { fromAt: 'asc' },
  });
}
