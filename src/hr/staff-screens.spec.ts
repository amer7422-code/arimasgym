import { summarizeAttendance } from './staff-screens.service';

// HR-SCREENS-06: the attendance summary of the employee file and the monthly attendance report.
describe('summarizeAttendance', () => {
  const day = (status: string, late = 0, early = 0, worked = 0) => ({ status, lateMinutes: late, earlyLeaveMinutes: early, workedMinutes: worked });

  it('counts present, absent and leave days, late and early days, and worked minutes', () => {
    const summary = summarizeAttendance([
      day('PRESENT', 12, 0, 470),
      day('NO_CHECKOUT', 0, 0, 0),
      day('ABSENT'),
      day('ON_LEAVE'),
      day('PRESENT', 0, 20, 400),
      day('SCHEDULED'),
    ]);
    expect(summary).toEqual({ days: 6, present: 3, absent: 1, onLeave: 1, lateDays: 1, lateMinutes: 12, earlyLeaveDays: 1, workedMinutes: 870 });
  });

  it('gives zeros for no days', () => {
    expect(summarizeAttendance([])).toEqual({ days: 0, present: 0, absent: 0, onLeave: 0, lateDays: 0, lateMinutes: 0, earlyLeaveDays: 0, workedMinutes: 0 });
  });
});
