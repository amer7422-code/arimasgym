import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import QRCode from 'qrcode';
import type { AttendanceCorrectionAction, AttendanceCorrectionStatus, AttendanceEventType, AttendanceSource, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { hasPermission, type StaffContext } from '../auth/staff-scope';
import { addDays, fromDbDate, todayIn, toDbDate } from '../common/dates';
import { APP_ENV } from '../config/env.module';
import type { AppEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { buildDayRows, MATCH_AFTER_MS, MATCH_BEFORE_MS, type DayStatus, type EventLike, type ShiftLike } from './shift-math';
import { assertRange, employeesAt, inBranchScope, ShiftsService, toShiftResponse, type PlanEmployee, type PlannedShiftResponse } from './shifts.service';
import { approvedLeaveDays, type LeaveDay } from './leave-days';
import { approvedPermits, toPermitMark, type PermitMark } from './permits';
import { deriveStaffCodeKey, issueStaffCode, verifyStaffCode } from './staff-code';
import type { AttendanceDailyQueryDto, CreateAttendanceCorrectionDto, RecordAttendanceDto, ScanStaffCodeDto } from './shifts.dto';

type Tx = Prisma.TransactionClient;

// A second scan or manual record inside this window returns the first one instead of recording again.
export const STAFF_DUPLICATE_WINDOW_MS = 2 * 60_000;
// Past this long, a clock-in is no longer "still open" when deciding whether the next scan is a clock-out.
const OPEN_FOR_MS = 20 * 60 * 60_000;
// Corrections reach back at most this far.
const CORRECTION_REACH_DAYS = 62;

export interface AttendanceEventResponse {
  id: string;
  type: AttendanceEventType;
  occurredAt: string;
  source: AttendanceSource;
}

// HR-LEAVES-04: a day of approved leave. A planned shift stays as it was; the day shows as leave, not absence.
export interface AttendanceLeave {
  requestId: string;
  typeName: string;
  color: string;
  paid: boolean;
}

export type AttendanceDayStatus = DayStatus | 'ON_LEAVE';

export interface AttendanceDayResponse {
  employee: PlanEmployee;
  workDate: string;
  shift: PlannedShiftResponse | null;
  status: AttendanceDayStatus;
  leave: AttendanceLeave | null;
  // SHIFT-SWAP-01: approved permits of the day; lateness and early leave are counted after them.
  permits: PermitMark[];
  firstIn: string | null;
  lastOut: string | null;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  workedMinutes: number;
  events: AttendanceEventResponse[];
}

export interface AttendanceStats {
  rows: number;
  present: number;
  absent: number;
  late: number;
  earlyLeave: number;
  overtime: number;
  open: number;
  onLeave: number;
  pendingCorrections: number;
}

function emptyDay(): Pick<AttendanceDayResponse, 'permits' | 'firstIn' | 'lastOut' | 'lateMinutes' | 'earlyLeaveMinutes' | 'overtimeMinutes' | 'workedMinutes' | 'events'> {
  return { permits: [], firstIn: null, lastOut: null, lateMinutes: 0, earlyLeaveMinutes: 0, overtimeMinutes: 0, workedMinutes: 0, events: [] };
}

// A day without a clock-in on approved leave shows as leave; a day the person came in anyway keeps what happened.
const LEAVE_REPLACES: readonly DayStatus[] = ['SCHEDULED', 'NOT_IN_YET', 'ABSENT'];

function withLeave(status: DayStatus, leave: LeaveDay | undefined): { status: AttendanceDayStatus; leave: AttendanceLeave | null } {
  if (!leave) return { status, leave: null };
  return {
    status: LEAVE_REPLACES.includes(status) ? 'ON_LEAVE' : status,
    leave: { requestId: leave.requestId, typeName: leave.typeName, color: leave.color, paid: leave.paid },
  };
}

export interface AttendanceDailyResponse {
  branchId: string;
  timeZone: string;
  from: string;
  to: string;
  lateGraceMinutes: number;
  earlyLeaveGraceMinutes: number;
  employees: PlanEmployee[];
  rows: AttendanceDayResponse[];
  stats: AttendanceStats;
}

export interface MyAttendanceResponse {
  employeeProfileId: string;
  fullName: string;
  rows: (Omit<AttendanceDayResponse, 'employee'> & { branchId: string })[];
}

export interface StaffCodeResponse {
  code: string;
  expiresAt: string;
  fullName: string;
  // The same code drawn as a QR code for the staff member's phone screen.
  qrSvg: string;
}

export interface StaffScanResponse {
  employeeProfileId: string;
  fullName: string;
  type: AttendanceEventType;
  occurredAt: string;
  duplicate: boolean;
}

export interface AttendanceCorrectionResponse {
  id: string;
  branchId: string;
  employeeProfileId: string;
  employeeName: string;
  action: AttendanceCorrectionAction;
  eventId: string | null;
  eventType: AttendanceEventType | null;
  eventAt: string | null;
  type: AttendanceEventType | null;
  occurredAt: string | null;
  reason: string;
  status: AttendanceCorrectionStatus;
  requestedById: string;
  requestedByName: string | null;
  decidedById: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
}

const CODE_REASONS = {
  INVALID_CODE: 'رمز الموظف غير صالح',
  CODE_EXPIRED: 'انتهت صلاحية رمز الموظف، اطلب منه فتح رمز جديد',
} as const;

const EVENT_SELECT = { id: true, type: true, occurredAt: true, source: true } as const;

function toEvent(e: { id: string; type: AttendanceEventType; occurredAt: Date; source: AttendanceSource }): AttendanceEventResponse {
  return { id: e.id, type: e.type, occurredAt: e.occurredAt.toISOString(), source: e.source };
}

// HR-SHIFTS-03: staff attendance, apart from member check-in. Clock-ins and clock-outs come from a scanned staff
// code or a manager at the moment they happen; anything in the past is a correction, decided by someone other
// than the person it is about.
@Injectable()
export class StaffAttendanceService {
  private readonly codeKey: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly shifts: ShiftsService,
    @Inject(APP_ENV) env: AppEnv,
  ) {
    this.codeKey = deriveStaffCodeKey(env.jwtAccessSecret);
  }

  // The caller's own code, shown on their phone and scanned at the club.
  async myCode(actor: StaffContext, now = new Date()): Promise<StaffCodeResponse> {
    const profile = await this.ownProfile(actor);
    const issued = issueStaffCode(this.codeKey, profile.id, now.getTime());
    const qrSvg = await QRCode.toString(issued.code, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 });
    return { code: issued.code, expiresAt: issued.expiresAt, fullName: profile.fullName, qrSvg };
  }

  async scan(actor: StaffContext, dto: ScanStaffCodeDto, now = new Date()): Promise<StaffScanResponse> {
    if (!inBranchScope(actor, dto.branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    const check = verifyStaffCode(this.codeKey, dto.code.trim(), now.getTime());
    if (!check.ok) throw new BadRequestException({ message: CODE_REASONS[check.reason], reason: check.reason });
    return this.prisma.$transaction(async (tx) => {
      const branch = await this.branch(tx, dto.branchId);
      const profile = await this.lockProfile(tx, check.payload.p);
      await this.assertWorksAt(tx, profile.id, dto.branchId, todayIn(branch.timezone, now));
      const last = await this.lastEvent(tx, profile.id);
      if (last && now.getTime() - last.occurredAt.getTime() < STAFF_DUPLICATE_WINDOW_MS) {
        return { employeeProfileId: profile.id, fullName: profile.fullName, type: last.type, occurredAt: last.occurredAt.toISOString(), duplicate: true };
      }
      const type: AttendanceEventType = last && last.type === 'IN' && now.getTime() - last.occurredAt.getTime() < OPEN_FOR_MS ? 'OUT' : 'IN';
      const event = await this.addEvent(tx, actor, profile.id, dto.branchId, type, now, 'QR');
      return { employeeProfileId: profile.id, fullName: profile.fullName, type, occurredAt: event.occurredAt.toISOString(), duplicate: false };
    });
  }

  async record(actor: StaffContext, dto: RecordAttendanceDto, now = new Date()): Promise<StaffScanResponse> {
    if (!inBranchScope(actor, dto.branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    return this.prisma.$transaction(async (tx) => {
      const branch = await this.branch(tx, dto.branchId);
      const profile = await this.lockProfile(tx, dto.employeeProfileId);
      if (profile.userId === actor.userId) throw new ForbiddenException('Your own attendance is recorded by scanning your code');
      await this.assertWorksAt(tx, profile.id, dto.branchId, todayIn(branch.timezone, now));
      const last = await this.lastEvent(tx, profile.id);
      if (last && last.type === dto.type && now.getTime() - last.occurredAt.getTime() < STAFF_DUPLICATE_WINDOW_MS) {
        return { employeeProfileId: profile.id, fullName: profile.fullName, type: last.type, occurredAt: last.occurredAt.toISOString(), duplicate: true };
      }
      const event = await this.addEvent(tx, actor, profile.id, dto.branchId, dto.type, now, 'MANUAL');
      return { employeeProfileId: profile.id, fullName: profile.fullName, type: dto.type, occurredAt: event.occurredAt.toISOString(), duplicate: false };
    });
  }

  async daily(actor: StaffContext, q: AttendanceDailyQueryDto, now = new Date()): Promise<AttendanceDailyResponse> {
    if (!inBranchScope(actor, q.branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    assertRange(q.from, q.to);
    const branch = await this.branch(this.prisma, q.branchId);
    const settings = await this.shifts.settingsOf(this.prisma, q.branchId);
    const employees = await employeesAt(this.prisma, q.branchId, q.from, q.to);
    const window = this.window(q.from, q.to);
    const [shiftRows, eventRows, pendingCorrections] = await Promise.all([
      this.prisma.employeeShift.findMany({
        where: { branchId: q.branchId, workDate: { gte: toDbDate(q.from), lte: toDbDate(q.to) }, ...(q.employeeProfileId ? { employeeProfileId: q.employeeProfileId } : {}) },
        select: { id: true, employeeProfileId: true, branchId: true, templateId: true, workDate: true, name: true, color: true, startsAt: true, endsAt: true, breakMinutes: true, kind: true, overtimeAllowed: true },
      }),
      this.prisma.employeeAttendanceEvent.findMany({
        where: { branchId: q.branchId, voidedAt: null, occurredAt: { gte: window.start, lt: window.end }, ...(q.employeeProfileId ? { employeeProfileId: q.employeeProfileId } : {}) },
        select: { ...EVENT_SELECT, employeeProfileId: true },
        orderBy: { occurredAt: 'asc' },
      }),
      this.prisma.employeeAttendanceCorrection.count({ where: { branchId: q.branchId, status: 'PENDING' } }),
    ]);
    const known = new Map(employees.map((e) => [e.employeeProfileId, e]));
    const missing = [...new Set([...shiftRows, ...eventRows].map((r) => r.employeeProfileId))].filter((id) => !known.has(id));
    if (missing.length > 0) {
      const extra = await this.prisma.employeeProfile.findMany({
        where: { id: { in: missing } },
        select: { id: true, employeeNo: true, fullName: true, userId: true, user: { select: { staffPhoto: { select: { userId: true } } } } },
      });
      for (const p of extra) known.set(p.id, { employeeProfileId: p.id, employeeNo: p.employeeNo, fullName: p.fullName, userId: p.userId, hasPhoto: Boolean(p.user?.staffPhoto), title: null });
    }
    const people = q.employeeProfileId ? [...known.values()].filter((e) => e.employeeProfileId === q.employeeProfileId) : [...known.values()];
    const peopleIds = people.map((p) => p.employeeProfileId);
    const [leaveDays, permits] = await Promise.all([
      approvedLeaveDays(this.prisma, peopleIds, q.from, q.to),
      approvedPermits(this.prisma, peopleIds, q.from, q.to),
    ]);
    const rows: AttendanceDayResponse[] = [];
    for (const employee of people) {
      const own = shiftRows.filter((s) => s.employeeProfileId === employee.employeeProfileId);
      const shiftLikes: (ShiftLike & { row: (typeof own)[number] })[] = own.map((s) => ({ ...s, workDate: fromDbDate(s.workDate), row: s }));
      const events: (EventLike & { source: AttendanceSource })[] = eventRows.filter((e) => e.employeeProfileId === employee.employeeProfileId);
      const leaves = new Map(leaveDays.filter((l) => l.employeeProfileId === employee.employeeProfileId).map((l) => [l.date, l]));
      const allowed = permits.filter((p) => p.employeeProfileId === employee.employeeProfileId && p.branchId === q.branchId);
      const seen = new Set<string>();
      for (const day of buildDayRows(shiftLikes, events, { lateMinutes: settings.lateGraceMinutes, earlyLeaveMinutes: settings.earlyLeaveGraceMinutes }, now, (t) => todayIn(branch.timezone, t), allowed)) {
        if (day.workDate < q.from || day.workDate > q.to) continue;
        seen.add(day.workDate);
        const shift = day.shift ? shiftLikes.find((s) => s.id === day.shift?.id)?.row ?? null : null;
        rows.push({
          employee, workDate: day.workDate, shift: shift ? toShiftResponse(shift) : null, ...withLeave(day.status, leaves.get(day.workDate)),
          permits: shift ? allowed.filter((p) => p.fromAt < shift.endsAt && p.toAt > shift.startsAt).map(toPermitMark) : [],
          firstIn: day.firstIn?.toISOString() ?? null, lastOut: day.lastOut?.toISOString() ?? null,
          lateMinutes: day.lateMinutes, earlyLeaveMinutes: day.earlyLeaveMinutes, overtimeMinutes: day.overtimeMinutes, workedMinutes: day.workedMinutes,
          events: day.events.map((e) => toEvent(e as EventLike & { source: AttendanceSource })),
        });
      }
      // Leave days with no shift and no clock-in still show, at the branch where the leave was asked for.
      for (const leave of leaves.values()) {
        if (seen.has(leave.date) || leave.branchId !== q.branchId) continue;
        rows.push({ employee, workDate: leave.date, shift: null, ...withLeave('SCHEDULED', leave), ...emptyDay() });
      }
    }
    rows.sort((a, b) => b.workDate.localeCompare(a.workDate) || (a.shift?.startsAt ?? a.firstIn ?? '').localeCompare(b.shift?.startsAt ?? b.firstIn ?? '') || a.employee.fullName.localeCompare(b.employee.fullName, 'ar'));
    const stats: AttendanceStats = {
      rows: rows.length,
      present: rows.filter((r) => r.firstIn !== null).length,
      absent: rows.filter((r) => r.status === 'ABSENT').length,
      late: rows.filter((r) => r.lateMinutes > 0).length,
      earlyLeave: rows.filter((r) => r.earlyLeaveMinutes > 0).length,
      overtime: rows.filter((r) => r.overtimeMinutes > 0).length,
      open: rows.filter((r) => r.status === 'OPEN' || r.status === 'NO_CHECKOUT').length,
      onLeave: rows.filter((r) => r.status === 'ON_LEAVE').length,
      pendingCorrections,
    };
    return {
      branchId: q.branchId, timeZone: branch.timezone, from: q.from, to: q.to,
      lateGraceMinutes: settings.lateGraceMinutes, earlyLeaveGraceMinutes: settings.earlyLeaveGraceMinutes,
      employees: [...known.values()].sort((a, b) => a.fullName.localeCompare(b.fullName, 'ar')), rows, stats,
    };
  }

  // The caller's own shifts and attendance, at every branch.
  async mine(actor: StaffContext, from: string, to: string, now = new Date()): Promise<MyAttendanceResponse> {
    assertRange(from, to);
    const profile = await this.ownProfile(actor);
    return { employeeProfileId: profile.id, fullName: profile.fullName, rows: await this.rowsFor(profile.id, from, to, 'all', now) };
  }

  // HR-SCREENS-06: one employee's days, for their own page or their employee file. `branchIds` limits the rows to
  // the branches the reader may see ('all' for everything).
  async rowsFor(profileId: string, from: string, to: string, branchIds: readonly string[] | 'all', now = new Date()): Promise<MyAttendanceResponse['rows']> {
    assertRange(from, to);
    const profile = { id: profileId };
    const branchWhere = branchIds === 'all' ? {} : { branchId: { in: [...branchIds] } };
    const window = { start: new Date(toDbDate(from).getTime() - 86_400_000 - MATCH_AFTER_MS), end: new Date(toDbDate(addDays(to, 2)).getTime()) };
    const [shiftRows, eventRows] = await Promise.all([
      this.prisma.employeeShift.findMany({
        where: { employeeProfileId: profile.id, ...branchWhere, workDate: { gte: toDbDate(from), lte: toDbDate(to) } },
        select: { id: true, employeeProfileId: true, branchId: true, templateId: true, workDate: true, name: true, color: true, startsAt: true, endsAt: true, breakMinutes: true, kind: true, overtimeAllowed: true, branch: { select: { timezone: true } } },
      }),
      this.prisma.employeeAttendanceEvent.findMany({
        where: { employeeProfileId: profile.id, ...branchWhere, voidedAt: null, occurredAt: { gte: window.start, lt: window.end } },
        select: { ...EVENT_SELECT, branchId: true, branch: { select: { timezone: true } } },
        orderBy: { occurredAt: 'asc' },
      }),
    ]);
    const [leaveDays, permits] = await Promise.all([
      approvedLeaveDays(this.prisma, [profile.id], from, to),
      approvedPermits(this.prisma, [profile.id], from, to),
    ]);
    const leaves = new Map(leaveDays.map((l) => [l.date, l]));
    const seenBranchIds = [...new Set([...shiftRows, ...eventRows].map((r) => r.branchId))];
    const rows: MyAttendanceResponse['rows'] = [];
    for (const branchId of seenBranchIds) {
      const settings = await this.shifts.settingsOf(this.prisma, branchId);
      const own = shiftRows.filter((s) => s.branchId === branchId);
      const events = eventRows.filter((e) => e.branchId === branchId);
      const timeZone = own[0]?.branch.timezone ?? events[0]?.branch.timezone ?? 'UTC';
      const shiftLikes = own.map((s) => ({ ...s, workDate: fromDbDate(s.workDate), row: s }));
      const allowed = permits.filter((p) => p.branchId === branchId);
      for (const day of buildDayRows(shiftLikes, events, { lateMinutes: settings.lateGraceMinutes, earlyLeaveMinutes: settings.earlyLeaveGraceMinutes }, now, (t) => todayIn(timeZone, t), allowed)) {
        if (day.workDate < from || day.workDate > to) continue;
        const shift = day.shift ? shiftLikes.find((s) => s.id === day.shift?.id)?.row ?? null : null;
        rows.push({
          branchId, workDate: day.workDate, shift: shift ? toShiftResponse(shift) : null, ...withLeave(day.status, leaves.get(day.workDate)),
          permits: shift ? allowed.filter((p) => p.fromAt < shift.endsAt && p.toAt > shift.startsAt).map(toPermitMark) : [],
          firstIn: day.firstIn?.toISOString() ?? null, lastOut: day.lastOut?.toISOString() ?? null,
          lateMinutes: day.lateMinutes, earlyLeaveMinutes: day.earlyLeaveMinutes, overtimeMinutes: day.overtimeMinutes, workedMinutes: day.workedMinutes,
          events: day.events.map((e) => toEvent(e as EventLike & { source: AttendanceSource })),
        });
      }
    }
    const seen = new Set(rows.map((r) => r.workDate));
    for (const leave of leaves.values()) {
      if (branchIds !== 'all' && !branchIds.includes(leave.branchId)) continue;
      if (!seen.has(leave.date)) rows.push({ branchId: leave.branchId, workDate: leave.date, shift: null, ...withLeave('SCHEDULED', leave), ...emptyDay() });
    }
    rows.sort((a, b) => b.workDate.localeCompare(a.workDate));
    return rows;
  }

  // Anyone may ask to correct their own attendance. For someone else's, the caller needs hr.attendance.correct at the
  // branch (and then decides it at once) or hr.attendance.record (and it waits for a decision).
  async createCorrection(actor: StaffContext, dto: CreateAttendanceCorrectionDto, now = new Date()): Promise<AttendanceCorrectionResponse> {
    return this.prisma.$transaction(async (tx) => {
      const branch = await this.branch(tx, dto.branchId);
      const profile = await this.lockProfile(tx, dto.employeeProfileId);
      const own = profile.userId === actor.userId;
      const canDecide = !own && hasPermission(actor, 'hr.attendance.correct', dto.branchId);
      if (!own && !canDecide && !hasPermission(actor, 'hr.attendance.record', dto.branchId)) {
        throw new ForbiddenException('Correcting another person\'s attendance needs hr.attendance.record or hr.attendance.correct');
      }
      if (own) await this.assertWorksAt(tx, profile.id, dto.branchId, todayIn(branch.timezone, now), true);

      let event: { id: string; type: AttendanceEventType; occurredAt: Date } | null = null;
      if (dto.action === 'ADD') {
        if (!dto.type || !dto.occurredAt || dto.eventId) throw new BadRequestException('ADD takes type and occurredAt, and no eventId');
      } else {
        if (!dto.eventId) throw new BadRequestException(`${dto.action} takes eventId`);
        if (dto.action === 'MOVE' && !dto.occurredAt) throw new BadRequestException('MOVE takes occurredAt');
        if (dto.action === 'VOID' && dto.occurredAt) throw new BadRequestException('VOID takes no occurredAt');
        event = await tx.employeeAttendanceEvent.findFirst({
          where: { id: dto.eventId, employeeProfileId: profile.id, branchId: dto.branchId, voidedAt: null },
          select: { id: true, type: true, occurredAt: true },
        });
        if (!event) throw new NotFoundException('Attendance event not found');
      }
      const occurredAt = dto.occurredAt ? new Date(dto.occurredAt) : null;
      if (occurredAt) {
        if (occurredAt.getTime() > now.getTime()) throw new BadRequestException('A correction cannot be in the future');
        if (now.getTime() - occurredAt.getTime() > CORRECTION_REACH_DAYS * 86_400_000) throw new BadRequestException(`A correction reaches back at most ${CORRECTION_REACH_DAYS} days`);
      }

      const created = await tx.employeeAttendanceCorrection.create({
        data: {
          employeeProfileId: profile.id, branchId: dto.branchId, action: dto.action, eventId: event?.id ?? null,
          type: dto.action === 'ADD' ? dto.type ?? null : event?.type ?? null, occurredAt, reason: dto.reason, requestedById: actor.userId,
        },
        select: { id: true },
      });
      await this.audit.record({
        action: 'HR_ATTENDANCE_CORRECTION_REQUESTED', entity: 'employee_attendance_correction', entityId: created.id, branchId: dto.branchId,
        data: { action: dto.action, employeeProfileId: profile.id, own },
      }, tx);
      if (canDecide) await this.apply(tx, actor, created.id, 'APPROVED', null, now);
      return this.correctionResponse(tx, created.id);
    });
  }

  async listCorrections(actor: StaffContext, branchId: string, status?: AttendanceCorrectionStatus): Promise<AttendanceCorrectionResponse[]> {
    if (!inBranchScope(actor, branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    const rows = await this.prisma.employeeAttendanceCorrection.findMany({
      where: { branchId, ...(status ? { status } : {}) },
      select: { id: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return Promise.all(rows.map((r) => this.correctionResponse(this.prisma, r.id)));
  }

  async decide(actor: StaffContext, id: string, decision: 'APPROVED' | 'REJECTED', note: string | null, now = new Date()): Promise<AttendanceCorrectionResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.employeeAttendanceCorrection.findUnique({ where: { id }, select: { branchId: true } });
      if (!row || !inBranchScope(actor, row.branchId)) throw new NotFoundException('Correction not found');
      await this.apply(tx, actor, id, decision, note, now);
      return this.correctionResponse(tx, id);
    });
  }

  private async apply(tx: Tx, actor: StaffContext, id: string, decision: 'APPROVED' | 'REJECTED', note: string | null, now: Date): Promise<void> {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "employee_attendance_corrections" WHERE id = ${id}::uuid FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundException('Correction not found');
    const c = await tx.employeeAttendanceCorrection.findUniqueOrThrow({
      where: { id },
      select: { status: true, action: true, eventId: true, type: true, occurredAt: true, branchId: true, employeeProfile: { select: { id: true, userId: true } } },
    });
    if (c.status !== 'PENDING') throw new BadRequestException('This correction was already decided');
    if (c.employeeProfile.userId === actor.userId) throw new ForbiddenException('Nobody decides a correction of their own attendance');
    let resultEventId: string | null = null;
    if (decision === 'APPROVED') {
      if (c.eventId) {
        const voided = await tx.employeeAttendanceEvent.updateMany({ where: { id: c.eventId, voidedAt: null }, data: { voidedAt: now } });
        if (voided.count === 0) throw new BadRequestException('The event was already corrected');
      }
      if (c.action !== 'VOID' && c.type && c.occurredAt) {
        resultEventId = (await this.addEvent(tx, actor, c.employeeProfile.id, c.branchId, c.type, c.occurredAt, 'CORRECTION')).id;
      }
    }
    await tx.employeeAttendanceCorrection.update({
      where: { id },
      data: { status: decision, decidedById: actor.userId, decidedAt: now, decisionNote: note && note.length > 0 ? note : null, resultEventId },
    });
    await this.audit.record({
      action: decision === 'APPROVED' ? 'HR_ATTENDANCE_CORRECTION_APPROVED' : 'HR_ATTENDANCE_CORRECTION_REJECTED',
      entity: 'employee_attendance_correction', entityId: id, branchId: c.branchId,
      data: { action: c.action, employeeProfileId: c.employeeProfile.id },
    }, tx);
  }

  private async correctionResponse(db: Tx | PrismaService, id: string): Promise<AttendanceCorrectionResponse> {
    const c = await db.employeeAttendanceCorrection.findUniqueOrThrow({
      where: { id },
      select: {
        id: true, branchId: true, employeeProfileId: true, action: true, eventId: true, type: true, occurredAt: true, reason: true, status: true,
        requestedById: true, decidedById: true, decidedAt: true, decisionNote: true, createdAt: true, employeeProfile: { select: { fullName: true } },
      },
    });
    const [event, people] = await Promise.all([
      c.eventId ? db.employeeAttendanceEvent.findUnique({ where: { id: c.eventId }, select: { type: true, occurredAt: true } }) : null,
      db.user.findMany({ where: { id: { in: [c.requestedById, c.decidedById].filter((v): v is string => Boolean(v)) } }, select: { id: true, fullName: true, phone: true } }),
    ]);
    const name = (userId: string | null) => {
      const u = people.find((p) => p.id === userId);
      return u ? u.fullName ?? u.phone : null;
    };
    return {
      id: c.id, branchId: c.branchId, employeeProfileId: c.employeeProfileId, employeeName: c.employeeProfile.fullName, action: c.action,
      eventId: c.eventId, eventType: event?.type ?? null, eventAt: event?.occurredAt.toISOString() ?? null, type: c.type,
      occurredAt: c.occurredAt?.toISOString() ?? null, reason: c.reason, status: c.status, requestedById: c.requestedById,
      requestedByName: name(c.requestedById), decidedById: c.decidedById, decidedByName: name(c.decidedById),
      decidedAt: c.decidedAt?.toISOString() ?? null, decisionNote: c.decisionNote, createdAt: c.createdAt.toISOString(),
    };
  }

  private async addEvent(tx: Tx, actor: StaffContext, employeeProfileId: string, branchId: string, type: AttendanceEventType, occurredAt: Date, source: AttendanceSource) {
    const event = await tx.employeeAttendanceEvent.create({
      data: { employeeProfileId, branchId, type, occurredAt, source, recordedById: actor.userId },
      select: { id: true, occurredAt: true },
    });
    await this.audit.record({
      action: 'HR_ATTENDANCE_RECORDED', entity: 'employee_attendance_event', entityId: event.id, branchId,
      data: { employeeProfileId, type, source },
    }, tx);
    return event;
  }

  private async lastEvent(tx: Tx, employeeProfileId: string) {
    return tx.employeeAttendanceEvent.findFirst({
      where: { employeeProfileId, voidedAt: null },
      orderBy: { occurredAt: 'desc' },
      select: { type: true, occurredAt: true },
    });
  }

  private async lockProfile(tx: Tx, id: string): Promise<{ id: string; fullName: string; userId: string | null }> {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "employee_profiles" WHERE id = ${id}::uuid FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundException('Employee not found');
    return tx.employeeProfile.findUniqueOrThrow({ where: { id }, select: { id: true, fullName: true, userId: true } });
  }

  private async assertWorksAt(db: Tx, employeeProfileId: string, branchId: string, date: string, lookBack = false): Promise<void> {
    const from = lookBack ? addDays(date, -CORRECTION_REACH_DAYS) : date;
    const placement = await db.employmentPlacement.findFirst({
      where: { employeeProfileId, branchId, startsOn: { lte: toDbDate(date) }, OR: [{ endsOn: null }, { endsOn: { gte: toDbDate(from) } }] },
      select: { id: true },
    });
    if (!placement) throw new BadRequestException('This employee does not work at this branch');
  }

  private async ownProfile(actor: StaffContext): Promise<{ id: string; fullName: string }> {
    if (actor.roles.length === 1 && actor.roles[0] === 'KIOSK') throw new ForbiddenException('The kiosk has no attendance of its own');
    const profile = await this.prisma.employeeProfile.findUnique({ where: { userId: actor.userId }, select: { id: true, fullName: true } });
    if (!profile) throw new NotFoundException('Your account has no employee file yet; ask your manager to add one');
    return profile;
  }

  private async branch(db: Tx | PrismaService, branchId: string): Promise<{ id: string; timezone: string }> {
    const branch = await db.branch.findFirst({ where: { id: branchId, isActive: true }, select: { id: true, timezone: true } });
    if (!branch) throw new BadRequestException('Unknown or inactive branch');
    return branch;
  }

  // Events are read with a margin on both sides so a shift that starts or ends across midnight keeps its events.
  private window(from: string, to: string): { start: Date; end: Date } {
    return {
      start: new Date(toDbDate(from).getTime() - 86_400_000 - MATCH_BEFORE_MS),
      end: new Date(toDbDate(addDays(to, 2)).getTime() + MATCH_AFTER_MS),
    };
  }
}
