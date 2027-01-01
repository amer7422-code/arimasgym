import { todayIn, toDbDate } from '../../common/dates';
import { approvedPermits } from '../../hr/permits';
import { dueTimes } from '../../hr/shift-math';
import { DAY_PATTERN, MS_PATTERN, UUID_PATTERN, type NotificationCard, type NotificationSource } from './types';

// HR-SHIFTS-03: per branch and day, staff whose strict shift started past the grace minutes without a clock-in, or
// who clocked in late (after any permit to arrive late, SHIFT-SWAP-01); and per branch, attendance corrections waiting for a decision (keyed by the newest one).
export const staffAttendanceSource: NotificationSource = {
  id: 'attendance',
  receiveKind: 'attendance',
  screen: 'hr.attendance.read',
  keyPattern: `attendance\\.(?:late_today:${UUID_PATTERN}:${DAY_PATTERN}|correction_pending:${UUID_PATTERN}:${MS_PATTERN})`,
  async collect({ prisma, now, branches }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const grace = (await prisma.attendanceSettings.findUnique({ where: { branchId: branch.id }, select: { lateGraceMinutes: true } }))?.lateGraceMinutes ?? 10;
      const shifts = await prisma.employeeShift.findMany({
        where: { branchId: branch.id, workDate: toDbDate(today), kind: 'STRICT', startsAt: { lt: new Date(now.getTime() - grace * 60_000) } },
        select: { employeeProfileId: true, startsAt: true, endsAt: true },
        orderBy: { startsAt: 'asc' },
      });
      if (shifts.length > 0) {
        const events = await prisma.employeeAttendanceEvent.findMany({
          where: {
            branchId: branch.id, type: 'IN', voidedAt: null, employeeProfileId: { in: [...new Set(shifts.map((s) => s.employeeProfileId))] },
            occurredAt: { gte: new Date(Math.min(...shifts.map((s) => s.startsAt.getTime())) - 4 * 3_600_000), lte: now },
          },
          select: { employeeProfileId: true, occurredAt: true },
        });
        const permits = (await approvedPermits(prisma, [...new Set(shifts.map((s) => s.employeeProfileId))], today, today)).filter((p) => p.branchId === branch.id);
        const late = shifts.filter((s) => {
          const due = dueTimes(s, permits.filter((p) => p.employeeProfileId === s.employeeProfileId)).startsAt.getTime() + grace * 60_000;
          if (due >= now.getTime()) return false;
          const firstIn = events
            .filter((e) => e.employeeProfileId === s.employeeProfileId && e.occurredAt.getTime() >= s.startsAt.getTime() - 4 * 3_600_000 && e.occurredAt <= s.endsAt)
            .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())[0];
          return !firstIn || firstIn.occurredAt.getTime() > due;
        });
        const people = new Set(late.map((s) => s.employeeProfileId));
        if (people.size > 0) {
          items.push({
            key: `attendance.late_today:${branch.id}:${today}`, kind: 'attendance.late_today', category: 'team',
            branchId: branch.id, branchName: branch.name, at: (late[0]?.startsAt ?? now).toISOString(), count: people.size,
          });
        }
      }
      const [count, newest] = await Promise.all([
        prisma.employeeAttendanceCorrection.count({ where: { branchId: branch.id, status: 'PENDING' } }),
        prisma.employeeAttendanceCorrection.findFirst({ where: { branchId: branch.id, status: 'PENDING' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
      ]);
      if (count > 0 && newest) {
        items.push({
          key: `attendance.correction_pending:${branch.id}:${newest.createdAt.getTime()}`, kind: 'attendance.correction_pending', category: 'team',
          branchId: branch.id, branchName: branch.name, at: newest.createdAt.toISOString(), count,
        });
      }
    }
    return items;
  },
};
