import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, ShiftKind } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { StaffContext } from '../auth/staff-scope';
import { addDays, daysBetween, fromDbDate, isDateString, todayIn, toDbDate } from '../common/dates';
import { PrismaService } from '../prisma/prisma.service';
import { shiftInstants, templateMinutes, weekdayOf } from './shift-math';
import { approvedLeaveDays, type LeaveDay } from './leave-days';
import type {
  AssignShiftsDto,
  ClearShiftsDto,
  CreateShiftTemplateDto,
  GenerateRotationDto,
  UpdateAttendanceSettingsDto,
  UpdateShiftTemplateDto,
} from './shifts.dto';

type Db = Prisma.TransactionClient | PrismaService;

export const MAX_PLAN_DAYS = 62;
const MAX_CELLS = 1500;

export interface ShiftTemplateResponse {
  id: string;
  branchId: string;
  name: string;
  color: string;
  startMinute: number;
  endMinute: number;
  breakMinutes: number;
  kind: ShiftKind;
  overtimeAllowed: boolean;
  weekdays: number[];
  archived: boolean;
  overnight: boolean;
  // Paid minutes of one shift (length minus break), and of one person working it on every usual weekday.
  shiftMinutes: number;
  weeklyMinutesPerPerson: number;
  // People with this shift planned from today on.
  assignedCount: number;
}

export interface PlannedShiftResponse {
  id: string;
  employeeProfileId: string;
  branchId: string;
  templateId: string | null;
  workDate: string;
  name: string;
  color: string;
  startsAt: string;
  endsAt: string;
  breakMinutes: number;
  kind: ShiftKind;
  overtimeAllowed: boolean;
}

export interface PlanEmployee {
  employeeProfileId: string;
  employeeNo: number;
  fullName: string;
  userId: string | null;
  hasPhoto: boolean;
  title: string | null;
}

export interface ShiftPlanResponse {
  branchId: string;
  timeZone: string;
  weekStartsOn: number;
  from: string;
  to: string;
  employees: PlanEmployee[];
  shifts: PlannedShiftResponse[];
  templates: ShiftTemplateResponse[];
  // HR-LEAVES-04: approved leave of these employees in the range, one entry per day, at any branch. Planned shifts on
  // those days stay; the planner warns before more are added.
  leaves: LeaveDay[];
}

export interface ShiftWriteResult {
  created: number;
  removed: number;
}

export interface AttendanceSettingsResponse {
  branchId: string;
  lateGraceMinutes: number;
  earlyLeaveGraceMinutes: number;
  weekStartsOn: number;
  // SHIFT-SWAP-01: null means no limit.
  permitMaxMinutes: number | null;
  permitsPerMonth: number | null;
  swapNoticeHours: number;
}

const TEMPLATE_SELECT = {
  id: true, branchId: true, name: true, color: true, startMinute: true, endMinute: true, breakMinutes: true, kind: true,
  overtimeAllowed: true, weekdays: true, archivedAt: true,
} as const;
type TemplateRow = Prisma.ShiftTemplateGetPayload<{ select: typeof TEMPLATE_SELECT }>;

export const SHIFT_SELECT = {
  id: true, employeeProfileId: true, branchId: true, templateId: true, workDate: true, name: true, color: true,
  startsAt: true, endsAt: true, breakMinutes: true, kind: true, overtimeAllowed: true,
} as const;
export type ShiftRow = Prisma.EmployeeShiftGetPayload<{ select: typeof SHIFT_SELECT }>;

export function toShiftResponse(row: ShiftRow): PlannedShiftResponse {
  return {
    id: row.id, employeeProfileId: row.employeeProfileId, branchId: row.branchId, templateId: row.templateId,
    workDate: fromDbDate(row.workDate), name: row.name, color: row.color, startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(), breakMinutes: row.breakMinutes, kind: row.kind, overtimeAllowed: row.overtimeAllowed,
  };
}

function toTemplateResponse(row: TemplateRow, assignedCount: number): ShiftTemplateResponse {
  const shiftMinutes = Math.max(0, templateMinutes(row.startMinute, row.endMinute) - row.breakMinutes);
  return {
    id: row.id, branchId: row.branchId, name: row.name, color: row.color, startMinute: row.startMinute, endMinute: row.endMinute,
    breakMinutes: row.breakMinutes, kind: row.kind, overtimeAllowed: row.overtimeAllowed, weekdays: [...row.weekdays].sort(),
    archived: row.archivedAt !== null, overnight: row.endMinute <= row.startMinute,
    shiftMinutes, weeklyMinutesPerPerson: shiftMinutes * row.weekdays.length, assignedCount,
  };
}

export function inBranchScope(actor: StaffContext, branchId: string): boolean {
  return actor.branchScope.kind === 'all' || actor.branchScope.branchIds.includes(branchId);
}

export function assertRange(from: string, to: string): void {
  if (!isDateString(from) || !isDateString(to)) throw new BadRequestException('from and to must be calendar dates');
  const days = daysBetween(from, to);
  if (days < 0) throw new BadRequestException('to must not be before from');
  if (days >= MAX_PLAN_DAYS) throw new BadRequestException(`A range covers at most ${MAX_PLAN_DAYS} days`);
}

// Employees with a placement at the branch on some day of the range, for the planner and the attendance lists.
export async function employeesAt(db: Db, branchId: string, from: string, to: string): Promise<PlanEmployee[]> {
  const placements = await db.employmentPlacement.findMany({
    where: { branchId, startsOn: { lte: toDbDate(to) }, OR: [{ endsOn: null }, { endsOn: { gte: toDbDate(from) } }] },
    select: {
      title: true, isPrimary: true, startsOn: true, employeeProfileId: true,
      employmentPeriod: { select: { employeeProfile: { select: { employeeNo: true, fullName: true, userId: true, user: { select: { staffPhoto: { select: { userId: true } } } } } } } },
    },
    orderBy: [{ isPrimary: 'desc' }, { startsOn: 'desc' }],
  });
  const byId = new Map<string, PlanEmployee>();
  for (const p of placements) {
    if (byId.has(p.employeeProfileId)) continue;
    const profile = p.employmentPeriod.employeeProfile;
    byId.set(p.employeeProfileId, {
      employeeProfileId: p.employeeProfileId, employeeNo: profile.employeeNo, fullName: profile.fullName, userId: profile.userId,
      hasPhoto: Boolean(profile.user?.staffPhoto), title: p.title,
    });
  }
  return [...byId.values()].sort((a, b) => a.fullName.localeCompare(b.fullName, 'ar'));
}

// Placements of the given employees at the branch, to check each planned day.
async function placementDays(db: Db, branchId: string, employeeIds: string[], from: string, to: string): Promise<Map<string, { startsOn: string; endsOn: string | null }[]>> {
  const rows = await db.employmentPlacement.findMany({
    where: { branchId, employeeProfileId: { in: employeeIds }, startsOn: { lte: toDbDate(to) }, OR: [{ endsOn: null }, { endsOn: { gte: toDbDate(from) } }] },
    select: { employeeProfileId: true, startsOn: true, endsOn: true },
  });
  const map = new Map<string, { startsOn: string; endsOn: string | null }[]>();
  for (const r of rows) {
    map.set(r.employeeProfileId, [...(map.get(r.employeeProfileId) ?? []), { startsOn: fromDbDate(r.startsOn), endsOn: r.endsOn ? fromDbDate(r.endsOn) : null }]);
  }
  return map;
}

function worksOn(ranges: { startsOn: string; endsOn: string | null }[] | undefined, date: string): boolean {
  return (ranges ?? []).some((r) => r.startsOn <= date && (r.endsOn === null || r.endsOn >= date));
}

interface Cell {
  employeeProfileId: string;
  date: string;
  template: TemplateRow | null;
}

// HR-SHIFTS-03: shift templates, the weekly plan, rotations and each branch's attendance rules. The guard narrows the
// caller's scope to the branches where they hold the route's permission; every read and write stays inside it.
@Injectable()
export class ShiftsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async listTemplates(actor: StaffContext, branchId: string | undefined, includeArchived: boolean, now = new Date()): Promise<ShiftTemplateResponse[]> {
    if (branchId && !inBranchScope(actor, branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    const rows = await this.prisma.shiftTemplate.findMany({
      where: {
        ...(branchId ? { branchId } : actor.branchScope.kind === 'all' ? {} : { branchId: { in: actor.branchScope.branchIds } }),
        ...(includeArchived ? {} : { archivedAt: null }),
      },
      select: { ...TEMPLATE_SELECT, branch: { select: { timezone: true } } },
      orderBy: [{ archivedAt: { sort: 'asc', nulls: 'first' } }, { startMinute: 'asc' }, { name: 'asc' }],
    });
    const counts = await this.assignedCounts(rows.map((r) => ({ id: r.id, timezone: r.branch.timezone })), now);
    return rows.map((r) => toTemplateResponse(r, counts.get(r.id) ?? 0));
  }

  async createTemplate(actor: StaffContext, dto: CreateShiftTemplateDto): Promise<ShiftTemplateResponse> {
    if (!inBranchScope(actor, dto.branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    if (dto.startMinute === dto.endMinute) throw new BadRequestException('A shift must not start and end at the same minute');
    return this.prisma.$transaction(async (tx) => {
      await this.activeBranch(tx, dto.branchId);
      await this.ensureNameFree(tx, dto.branchId, dto.name, null);
      const row = await tx.shiftTemplate.create({
        data: {
          branchId: dto.branchId, name: dto.name, color: dto.color, startMinute: dto.startMinute, endMinute: dto.endMinute,
          breakMinutes: dto.breakMinutes ?? 0, kind: dto.kind ?? 'STRICT', overtimeAllowed: dto.overtimeAllowed ?? false,
          weekdays: dto.weekdays ?? [],
        },
        select: TEMPLATE_SELECT,
      });
      await this.audit.record({ action: 'HR_SHIFT_TEMPLATE_CREATED', entity: 'shift_template', entityId: row.id, branchId: row.branchId, data: { name: row.name } }, tx);
      return toTemplateResponse(row, 0);
    });
  }

  async updateTemplate(actor: StaffContext, id: string, dto: UpdateShiftTemplateDto): Promise<ShiftTemplateResponse> {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.loadTemplate(tx, actor, id);
      const start = dto.startMinute ?? current.startMinute;
      const end = dto.endMinute ?? current.endMinute;
      if (start === end) throw new BadRequestException('A shift must not start and end at the same minute');
      if (dto.name !== undefined) await this.ensureNameFree(tx, current.branchId, dto.name, id);
      const row = await tx.shiftTemplate.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.color !== undefined ? { color: dto.color } : {}),
          ...(dto.startMinute !== undefined ? { startMinute: dto.startMinute } : {}),
          ...(dto.endMinute !== undefined ? { endMinute: dto.endMinute } : {}),
          ...(dto.breakMinutes !== undefined ? { breakMinutes: dto.breakMinutes } : {}),
          ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
          ...(dto.overtimeAllowed !== undefined ? { overtimeAllowed: dto.overtimeAllowed } : {}),
          ...(dto.weekdays !== undefined ? { weekdays: dto.weekdays } : {}),
          ...(dto.archived !== undefined ? { archivedAt: dto.archived ? (current.archivedAt ?? new Date()) : null } : {}),
        },
        select: TEMPLATE_SELECT,
      });
      await this.audit.record({
        action: 'HR_SHIFT_TEMPLATE_UPDATED', entity: 'shift_template', entityId: id, branchId: row.branchId,
        data: { fields: Object.keys(dto).sort() },
      }, tx);
      return toTemplateResponse(row, 0);
    });
  }

  // Planned shifts keep their own copy of the times, so a template can go without touching them.
  async deleteTemplate(actor: StaffContext, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.loadTemplate(tx, actor, id);
      await tx.shiftTemplate.delete({ where: { id } });
      await this.audit.record({ action: 'HR_SHIFT_TEMPLATE_DELETED', entity: 'shift_template', entityId: id, branchId: current.branchId, data: { name: current.name } }, tx);
    });
  }

  async plan(actor: StaffContext, branchId: string, from: string, to: string): Promise<ShiftPlanResponse> {
    if (!inBranchScope(actor, branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    assertRange(from, to);
    const branch = await this.activeBranch(this.prisma, branchId);
    const [employees, shifts, templates, settings] = await Promise.all([
      employeesAt(this.prisma, branchId, from, to),
      this.prisma.employeeShift.findMany({
        where: { branchId, workDate: { gte: toDbDate(from), lte: toDbDate(to) } },
        select: SHIFT_SELECT,
        orderBy: [{ workDate: 'asc' }, { startsAt: 'asc' }],
      }),
      this.listTemplates(actor, branchId, false),
      this.settings(actor, branchId),
    ]);
    const leaves = await approvedLeaveDays(this.prisma, employees.map((e) => e.employeeProfileId), from, to);
    return {
      branchId, timeZone: branch.timezone, weekStartsOn: settings.weekStartsOn, from, to,
      employees, shifts: shifts.map(toShiftResponse), templates, leaves,
    };
  }

  async assign(actor: StaffContext, dto: AssignShiftsDto): Promise<ShiftWriteResult> {
    if (!inBranchScope(actor, dto.branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    if (dto.employeeProfileIds.length * dto.dates.length > MAX_CELLS) throw new BadRequestException(`At most ${MAX_CELLS} shifts in one request`);
    for (const d of dto.dates) if (!isDateString(d)) throw new BadRequestException('dates must be calendar dates');
    return this.prisma.$transaction(async (tx) => {
      const template = await this.loadTemplate(tx, actor, dto.templateId);
      if (template.branchId !== dto.branchId) throw new BadRequestException('The template belongs to another branch');
      if (template.archivedAt) throw new BadRequestException('The template is archived');
      const cells = dto.employeeProfileIds.flatMap((employeeProfileId) => dto.dates.map((date) => ({ employeeProfileId, date, template })));
      const result = await this.writeCells(tx, actor, dto.branchId, cells, dto.replace ?? true);
      await this.audit.record({
        action: 'HR_SHIFTS_ASSIGNED', entity: 'shift_template', entityId: template.id, branchId: dto.branchId,
        data: { employees: dto.employeeProfileIds.length, days: dto.dates.length, created: result.created, removed: result.removed },
      }, tx);
      return result;
    });
  }

  async clear(actor: StaffContext, dto: ClearShiftsDto): Promise<ShiftWriteResult> {
    if (!inBranchScope(actor, dto.branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    for (const d of dto.dates) if (!isDateString(d)) throw new BadRequestException('dates must be calendar dates');
    return this.prisma.$transaction(async (tx) => {
      const removed = await tx.employeeShift.deleteMany({
        where: { branchId: dto.branchId, employeeProfileId: { in: dto.employeeProfileIds }, workDate: { in: dto.dates.map(toDbDate) } },
      });
      await this.audit.record({
        action: 'HR_SHIFTS_CLEARED', entity: 'branch', entityId: dto.branchId, branchId: dto.branchId,
        data: { employees: dto.employeeProfileIds.length, days: dto.dates.length, removed: removed.count },
      }, tx);
      return { created: 0, removed: removed.count };
    });
  }

  async rotation(actor: StaffContext, dto: GenerateRotationDto): Promise<ShiftWriteResult> {
    if (!inBranchScope(actor, dto.branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    if (!isDateString(dto.startDate)) throw new BadRequestException('startDate must be a calendar date');
    const totalDays = dto.weeks * 7;
    if (dto.employeeProfileIds.length * totalDays > MAX_CELLS) throw new BadRequestException(`At most ${MAX_CELLS} shifts in one request`);
    const ids = [...new Set(dto.pattern.flatMap((w) => w.days).filter((d): d is string => typeof d === 'string'))];
    for (const week of dto.pattern) {
      for (const d of week.days) if (d !== null && (typeof d !== 'string' || !/^[0-9a-f-]{36}$/i.test(d))) throw new BadRequestException('Each day is a template id or null');
    }
    if (ids.length === 0) throw new BadRequestException('The rotation needs at least one shift');
    return this.prisma.$transaction(async (tx) => {
      const templates = await tx.shiftTemplate.findMany({ where: { id: { in: ids } }, select: TEMPLATE_SELECT });
      if (templates.length !== ids.length || templates.some((t) => t.branchId !== dto.branchId || t.archivedAt)) {
        throw new BadRequestException('Every shift of the rotation must be an active template of this branch');
      }
      const byId = new Map(templates.map((t) => [t.id, t]));
      const cells: Cell[] = [];
      for (let i = 0; i < totalDays; i += 1) {
        const date = addDays(dto.startDate, i);
        const week = dto.pattern[Math.floor(i / 7) % dto.pattern.length];
        const templateId = week?.days[weekdayOf(date)] ?? null;
        for (const employeeProfileId of dto.employeeProfileIds) cells.push({ employeeProfileId, date, template: templateId ? byId.get(templateId) ?? null : null });
      }
      const result = await this.writeCells(tx, actor, dto.branchId, cells, true);
      await this.audit.record({
        action: 'HR_SHIFT_ROTATION_GENERATED', entity: 'branch', entityId: dto.branchId, branchId: dto.branchId,
        data: { employees: dto.employeeProfileIds.length, weeks: dto.weeks, patternWeeks: dto.pattern.length, created: result.created, removed: result.removed },
      }, tx);
      return result;
    });
  }

  async settings(actor: StaffContext, branchId: string): Promise<AttendanceSettingsResponse> {
    if (!inBranchScope(actor, branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    return this.settingsOf(this.prisma, branchId);
  }

  async settingsOf(db: Db, branchId: string): Promise<AttendanceSettingsResponse> {
    const row = await db.attendanceSettings.findUnique({ where: { branchId } });
    return {
      branchId,
      lateGraceMinutes: row?.lateGraceMinutes ?? 10,
      earlyLeaveGraceMinutes: row?.earlyLeaveGraceMinutes ?? 10,
      weekStartsOn: row?.weekStartsOn ?? 6,
      permitMaxMinutes: row?.permitMaxMinutes ?? null,
      permitsPerMonth: row?.permitsPerMonth ?? null,
      swapNoticeHours: row?.swapNoticeHours ?? 0,
    };
  }

  async updateSettings(actor: StaffContext, dto: UpdateAttendanceSettingsDto): Promise<AttendanceSettingsResponse> {
    if (!inBranchScope(actor, dto.branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    return this.prisma.$transaction(async (tx) => {
      await this.activeBranch(tx, dto.branchId);
      const data = {
        ...(dto.lateGraceMinutes !== undefined ? { lateGraceMinutes: dto.lateGraceMinutes } : {}),
        ...(dto.earlyLeaveGraceMinutes !== undefined ? { earlyLeaveGraceMinutes: dto.earlyLeaveGraceMinutes } : {}),
        ...(dto.weekStartsOn !== undefined ? { weekStartsOn: dto.weekStartsOn } : {}),
        ...(dto.permitMaxMinutes !== undefined ? { permitMaxMinutes: dto.permitMaxMinutes } : {}),
        ...(dto.permitsPerMonth !== undefined ? { permitsPerMonth: dto.permitsPerMonth } : {}),
        ...(dto.swapNoticeHours !== undefined ? { swapNoticeHours: dto.swapNoticeHours } : {}),
        updatedById: actor.userId,
      };
      await tx.attendanceSettings.upsert({ where: { branchId: dto.branchId }, create: { branchId: dto.branchId, ...data }, update: data });
      const result = await this.settingsOf(tx, dto.branchId);
      await this.audit.record({
        action: 'HR_ATTENDANCE_SETTINGS_UPDATED', entity: 'branch', entityId: dto.branchId, branchId: dto.branchId,
        data: {
          lateGraceMinutes: result.lateGraceMinutes, earlyLeaveGraceMinutes: result.earlyLeaveGraceMinutes, weekStartsOn: result.weekStartsOn,
          permitMaxMinutes: result.permitMaxMinutes, permitsPerMonth: result.permitsPerMonth, swapNoticeHours: result.swapNoticeHours,
        },
      }, tx);
      return result;
    });
  }

  // Writes one plan: each cell's day is emptied at this branch (when replacing) and gets the cell's template, if any.
  // A day is refused when the employee does not work at the branch that day, when it already has a shift and
  // replace is off, or when the new shift overlaps the employee's shift at another branch.
  private async writeCells(tx: Prisma.TransactionClient, actor: StaffContext, branchId: string, cells: Cell[], replace: boolean): Promise<ShiftWriteResult> {
    const branch = await this.activeBranch(tx, branchId);
    const employeeIds = [...new Set(cells.map((c) => c.employeeProfileId))].sort();
    const dates = [...new Set(cells.map((c) => c.date))].sort();
    const from = dates[0] as string;
    const to = dates[dates.length - 1] as string;
    // One writer at a time per employee, so two plans cannot both pass the overlap check.
    await tx.$queryRaw`SELECT id FROM "employee_profiles" WHERE id = ANY(${employeeIds}::uuid[]) ORDER BY id FOR UPDATE`;
    const placements = await placementDays(tx, branchId, employeeIds, from, to);
    const notPlaced = cells.filter((c) => c.template && !worksOn(placements.get(c.employeeProfileId), c.date));
    if (notPlaced.length > 0) {
      throw new BadRequestException({
        message: 'Some employees do not work at this branch on some of the days',
        cells: notPlaced.slice(0, 20).map((c) => ({ employeeProfileId: c.employeeProfileId, date: c.date })),
      });
    }

    const existing = await tx.employeeShift.findMany({
      where: { branchId, employeeProfileId: { in: employeeIds }, workDate: { in: dates.map(toDbDate) } },
      select: { id: true, employeeProfileId: true, workDate: true },
    });
    const cellKeys = new Set(cells.map((c) => `${c.employeeProfileId}|${c.date}`));
    const toRemove = existing.filter((e) => cellKeys.has(`${e.employeeProfileId}|${fromDbDate(e.workDate)}`));
    if (!replace) {
      const taken = toRemove.filter((e) => cells.some((c) => c.template && c.employeeProfileId === e.employeeProfileId && c.date === fromDbDate(e.workDate)));
      if (taken.length > 0) {
        throw new ConflictException({
          message: 'Some days already have a shift',
          cells: taken.slice(0, 20).map((e) => ({ employeeProfileId: e.employeeProfileId, date: fromDbDate(e.workDate) })),
        });
      }
    }
    const removedIds = toRemove.map((e) => e.id);
    if (removedIds.length > 0) await tx.employeeShift.deleteMany({ where: { id: { in: removedIds } } });

    const planned = cells
      .filter((c): c is Cell & { template: TemplateRow } => c.template !== null)
      .map((c) => ({ ...c, ...shiftInstants(c.date, c.template.startMinute, c.template.endMinute, branch.timezone) }));
    if (planned.length === 0) return { created: 0, removed: removedIds.length };

    // Overlaps with the employee's other shifts (any branch) and with each other.
    const minStart = new Date(Math.min(...planned.map((p) => p.startsAt.getTime())));
    const maxEnd = new Date(Math.max(...planned.map((p) => p.endsAt.getTime())));
    const others = await tx.employeeShift.findMany({
      where: { employeeProfileId: { in: employeeIds }, startsAt: { lt: maxEnd }, endsAt: { gt: minStart } },
      select: { employeeProfileId: true, startsAt: true, endsAt: true, workDate: true },
    });
    const clashes: { employeeProfileId: string; date: string }[] = [];
    planned.forEach((p, i) => {
      const overlaps = (s: { startsAt: Date; endsAt: Date }) => s.startsAt < p.endsAt && s.endsAt > p.startsAt;
      if (others.some((o) => o.employeeProfileId === p.employeeProfileId && overlaps(o))
        || planned.some((q, j) => j !== i && q.employeeProfileId === p.employeeProfileId && overlaps(q))) {
        clashes.push({ employeeProfileId: p.employeeProfileId, date: p.date });
      }
    });
    if (clashes.length > 0) throw new ConflictException({ message: 'Some shifts overlap other shifts of the same employee', cells: clashes.slice(0, 20) });

    await tx.employeeShift.createMany({
      data: planned.map((p) => ({
        employeeProfileId: p.employeeProfileId, branchId, templateId: p.template.id, workDate: toDbDate(p.date), name: p.template.name,
        color: p.template.color, startsAt: p.startsAt, endsAt: p.endsAt, breakMinutes: p.template.breakMinutes, kind: p.template.kind,
        overtimeAllowed: p.template.overtimeAllowed, createdById: actor.userId,
      })),
    });
    return { created: planned.length, removed: removedIds.length };
  }

  private async assignedCounts(templates: { id: string; timezone: string }[], now: Date): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (templates.length === 0) return counts;
    const earliest = templates.map((t) => todayIn(t.timezone, now)).sort()[0] as string;
    const rows = await this.prisma.employeeShift.findMany({
      where: { templateId: { in: templates.map((t) => t.id) }, workDate: { gte: toDbDate(earliest) } },
      select: { templateId: true, employeeProfileId: true },
      distinct: ['templateId', 'employeeProfileId'],
    });
    for (const r of rows) if (r.templateId) counts.set(r.templateId, (counts.get(r.templateId) ?? 0) + 1);
    return counts;
  }

  private async loadTemplate(db: Db, actor: StaffContext, id: string): Promise<TemplateRow> {
    const row = await db.shiftTemplate.findUnique({ where: { id }, select: TEMPLATE_SELECT });
    if (!row || !inBranchScope(actor, row.branchId)) throw new NotFoundException('Shift template not found');
    return row;
  }

  private async activeBranch(db: Db, branchId: string): Promise<{ id: string; timezone: string }> {
    const branch = await db.branch.findFirst({ where: { id: branchId, isActive: true }, select: { id: true, timezone: true } });
    if (!branch) throw new BadRequestException('Unknown or inactive branch');
    return branch;
  }

  private async ensureNameFree(db: Db, branchId: string, name: string, exceptId: string | null): Promise<void> {
    const clash = await db.shiftTemplate.findFirst({
      where: { branchId, name: { equals: name, mode: 'insensitive' }, archivedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (clash) throw new ConflictException('A shift with this name already exists in this branch');
  }
}
