import type { Prisma } from '@prisma/client';
import { addDays, fromDbDate, toDbDate } from '../common/dates';
import type { PrismaService } from '../prisma/prisma.service';

type Db = Prisma.TransactionClient | PrismaService;

// HR-LEAVES-04: one day of approved leave, for the attendance lists and the shift planner.
export interface LeaveDay {
  requestId: string;
  employeeProfileId: string;
  branchId: string;
  date: string;
  typeName: string;
  color: string;
  paid: boolean;
}

// Approved leave of the given employees, one entry per day between from and to. Leave belongs to the person, so it
// counts at every branch where they work.
export async function approvedLeaveDays(db: Db, employeeProfileIds: string[], from: string, to: string): Promise<LeaveDay[]> {
  if (employeeProfileIds.length === 0) return [];
  const rows = await db.leaveRequest.findMany({
    where: { employeeProfileId: { in: employeeProfileIds }, status: 'APPROVED', startsOn: { lte: toDbDate(to) }, endsOn: { gte: toDbDate(from) } },
    select: { id: true, employeeProfileId: true, branchId: true, startsOn: true, endsOn: true, paid: true, leaveType: { select: { name: true, color: true } } },
  });
  const days: LeaveDay[] = [];
  for (const r of rows) {
    const start = fromDbDate(r.startsOn) < from ? from : fromDbDate(r.startsOn);
    const end = fromDbDate(r.endsOn) > to ? to : fromDbDate(r.endsOn);
    for (let d = start; d <= end; d = addDays(d, 1)) {
      days.push({ requestId: r.id, employeeProfileId: r.employeeProfileId, branchId: r.branchId, date: d, typeName: r.leaveType.name, color: r.leaveType.color, paid: r.paid });
    }
  }
  return days;
}
