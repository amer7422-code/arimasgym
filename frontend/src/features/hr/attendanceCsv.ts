import { PERMIT_KINDS, say } from '../shiftRequests/shiftRequestsShared';
import { STATUS_LABELS, type AttendanceDay } from './hrShared';

// HR-SHIFTS-03: the attendance rows on screen as a CSV file, made in the browser. Times are written in the branch's
// clock, as the table shows them.

function cell(value: string | number): string {
  const text = String(value);
  // A leading = + - @ would run as a formula in a spreadsheet, so such a cell starts with an apostrophe.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function clock(iso: string | null, timeZone: string): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone }).format(new Date(iso));
}

export function attendanceCsv(rows: AttendanceDay[], timeZone: string, isArabic: boolean): string {
  const header = isArabic
    ? ['رقم الموظف', 'الموظف', 'التاريخ', 'الوردية', 'بداية الوردية', 'نهاية الوردية', 'الحضور', 'الانصراف', 'الحالة', 'تأخير (د)', 'خروج مبكر (د)', 'إضافي (د)', 'ساعات العمل (د)', 'الأذونات']
    : ['Employee no.', 'Employee', 'Date', 'Shift', 'Shift start', 'Shift end', 'Clock-in', 'Clock-out', 'Status', 'Late (min)', 'Early leave (min)', 'Overtime (min)', 'Worked (min)', 'Permits'];
  const lines = rows.map((r) => [
    r.employee.employeeNo,
    r.employee.fullName,
    r.workDate,
    r.shift?.name ?? '',
    clock(r.shift?.startsAt ?? null, timeZone),
    clock(r.shift?.endsAt ?? null, timeZone),
    clock(r.firstIn, timeZone),
    clock(r.lastOut, timeZone),
    isArabic ? STATUS_LABELS[r.status].ar : STATUS_LABELS[r.status].en,
    r.lateMinutes,
    r.earlyLeaveMinutes,
    r.overtimeMinutes,
    r.workedMinutes,
    // SHIFT-SWAP-01: why a late arrival or an early leave of the day is not counted.
    r.permits.map((permit) => `${say(PERMIT_KINDS[permit.kind], isArabic)} ${clock(permit.fromAt, timeZone)}-${clock(permit.toAt, timeZone)}`).join(isArabic ? '، ' : ', '),
  ].map(cell).join(','));
  // The byte order mark lets spreadsheet programs read Arabic names correctly.
  return `\uFEFF${[header.map(cell).join(','), ...lines].join('\n')}`;
}

export function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
