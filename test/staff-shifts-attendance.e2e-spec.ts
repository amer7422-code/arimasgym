import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDays, localMidnightUtc, todayIn, toDbDate } from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// HR-SHIFTS-03: shift templates, the weekly plan, rotations, staff attendance by code and by hand, and corrections
// decided by someone other than the person they are about.
describe('staff shifts and attendance (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const ids: Record<string, string> = {};
  const tok: Record<string, string> = {};
  const today = () => todayIn('Africa/Khartoum');
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}) => http().post(url).set('Authorization', `Bearer ${token}`).send(body),
    postIdem: (url: string, body: object = {}) => http().post(url).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', idem()).send(body),
    put: (url: string, body: object = {}) => http().put(url).set('Authorization', `Bearer ${token}`).send(body),
    patch: (url: string, body: object = {}) => http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
    delete: (url: string) => http().delete(url).set('Authorization', `Bearer ${token}`),
  });

  // An employee file with a primary placement at the branch since 2020.
  async function employ(userId: string | null, fullName: string, branchId: string): Promise<string> {
    const profile = await prisma.employeeProfile.create({ data: { fullName, userId }, select: { id: true } });
    const period = await prisma.employmentPeriod.create({ data: { employeeProfileId: profile.id, startsOn: toDbDate('2020-01-01') }, select: { id: true } });
    await prisma.employmentPlacement.create({
      data: { employmentPeriodId: period.id, employeeProfileId: profile.id, branchId, title: 'Coach', isPrimary: true, startsOn: toDbDate('2020-01-01') },
    });
    return profile.id;
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249900006101', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.b1 = (await as(tok.owner).post('/branches', { code: 'SH1', name: 'Shifts 1' }).expect(201)).body.id;
    ids.b2 = (await as(tok.owner).post('/branches', { code: 'SH2', name: 'Shifts 2' }).expect(201)).body.id;
    const manager = await staffWithToken(app, prisma, '+249900006102', [{ role: 'BRANCH_MANAGER', branchId: ids.b1 }]);
    tok.manager = manager.token;
    ids.managerProfile = await employ(manager.userId, 'Manager One', ids.b1);
    const coach = await staffWithToken(app, prisma, '+249900006103', [{ role: 'TRAINER', branchId: ids.b1 }]);
    tok.coach = coach.token;
    ids.coach = await employ(coach.userId, 'Coach One', ids.b1);
    const coach2 = await staffWithToken(app, prisma, '+249900006104', [{ role: 'TRAINER', branchId: ids.b1 }]);
    tok.coach2 = coach2.token;
    ids.coach2 = await employ(coach2.userId, 'Coach Two', ids.b1);
    ids.outsider = await employ(null, 'Other Branch', ids.b2);
    tok.kiosk = (await staffWithToken(app, prisma, '+249900006105', [{ role: 'KIOSK', branchId: ids.b1 }])).token;
    tok.reception = (await staffWithToken(app, prisma, '+249900006106', [{ role: 'RECEPTIONIST', branchId: ids.b1 }])).token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('adds the six permissions, the scan one for reception and the kiosk only', async () => {
    const codes = await prisma.$queryRaw<{ code: string; kiosk_allowed: boolean }[]>`
      SELECT code, kiosk_allowed FROM permission_catalog WHERE code LIKE 'hr.shifts.%' OR code LIKE 'hr.attendance.%' ORDER BY code`;
    expect(codes).toEqual([
      { code: 'hr.attendance.correct', kiosk_allowed: false },
      { code: 'hr.attendance.read', kiosk_allowed: false },
      { code: 'hr.attendance.record', kiosk_allowed: false },
      { code: 'hr.attendance.scan', kiosk_allowed: true },
      { code: 'hr.shifts.manage', kiosk_allowed: false },
      { code: 'hr.shifts.read', kiosk_allowed: false },
    ]);
    const kiosk = (await as(tok.kiosk).get('/auth/me').expect(200)).body;
    expect([...kiosk.permissions].sort()).toEqual(['checkin.record', 'hr.attendance.scan']);
    await as(tok.kiosk).get(`/hr/attendance?branchId=${ids.b1}&from=${today()}&to=${today()}`).expect(403);
    await as(tok.reception).get(`/hr/shift-templates?branchId=${ids.b1}`).expect(403);
  });

  it('keeps shift templates inside their branch, with unique names, archiving and overnight shifts', async () => {
    const created = await as(tok.manager).post('/hr/shift-templates', {
      branchId: ids.b1, name: 'Evening store', color: '#6d28d9', startMinute: 15 * 60, endMinute: 21 * 60 + 30, breakMinutes: 0,
      kind: 'STRICT', overtimeAllowed: true, weekdays: [6, 0, 1, 2, 3],
    }).expect(201);
    ids.evening = created.body.id;
    expect(created.body).toMatchObject({ overnight: false, shiftMinutes: 390, weeklyMinutesPerPerson: 1950, assignedCount: 0 });
    await as(tok.manager).post('/hr/shift-templates', { branchId: ids.b1, name: 'EVENING store', color: '#000000', startMinute: 60, endMinute: 120 }).expect(409);
    await as(tok.manager).post('/hr/shift-templates', { branchId: ids.b2, name: 'Outside', color: '#000000', startMinute: 60, endMinute: 120 }).expect(403);
    await as(tok.manager).post('/hr/shift-templates', { branchId: ids.b1, name: 'Zero', color: '#000000', startMinute: 60, endMinute: 60 }).expect(400);
    const night = await as(tok.manager).post('/hr/shift-templates', { branchId: ids.b1, name: 'Night', color: '#1e293b', startMinute: 22 * 60, endMinute: 6 * 60 }).expect(201);
    expect(night.body).toMatchObject({ overnight: true, shiftMinutes: 480 });
    ids.night = night.body.id;
    ids.allDay = (await as(tok.manager).post('/hr/shift-templates', { branchId: ids.b1, name: 'All day', color: '#16a34a', startMinute: 0, endMinute: 1439, kind: 'FLEXIBLE' }).expect(201)).body.id;
    const old = (await as(tok.manager).post('/hr/shift-templates', { branchId: ids.b1, name: 'Old', color: '#000000', startMinute: 60, endMinute: 120 }).expect(201)).body.id;
    await as(tok.manager).patch(`/hr/shift-templates/${old}`, { archived: true }).expect(200);
    const list = (await as(tok.manager).get(`/hr/shift-templates?branchId=${ids.b1}`).expect(200)).body as { id: string }[];
    expect(list.map((t) => t.id).sort()).toEqual([ids.evening, ids.night, ids.allDay].sort());
  });

  it('plans shifts for people who work at the branch, refusing overlaps and outsiders', async () => {
    const days = [addDays(today(), 1), addDays(today(), 2)];
    const res = await as(tok.manager).post('/hr/shifts/assign', { branchId: ids.b1, templateId: ids.evening, employeeProfileIds: [ids.coach, ids.coach2], dates: days }).expect(200);
    expect(res.body).toEqual({ created: 4, removed: 0 });
    await as(tok.manager).post('/hr/shifts/assign', { branchId: ids.b1, templateId: ids.evening, employeeProfileIds: [ids.outsider], dates: days }).expect(400);
    await as(tok.manager).post('/hr/shifts/assign', { branchId: ids.b1, templateId: ids.night, employeeProfileIds: [ids.coach], dates: [days[0]], replace: false }).expect(409);
    // The night shift from the first day overlaps the evening shift of the second only if it reached it; it does not.
    const replaced = await as(tok.manager).post('/hr/shifts/assign', { branchId: ids.b1, templateId: ids.night, employeeProfileIds: [ids.coach], dates: [days[0]] }).expect(200);
    expect(replaced.body).toEqual({ created: 1, removed: 1 });
    const plan = (await as(tok.manager).get(`/hr/shifts?branchId=${ids.b1}&from=${days[0]}&to=${days[1]}`).expect(200)).body;
    expect(plan.employees.map((e: { fullName: string }) => e.fullName)).toEqual(['Coach One', 'Coach Two', 'Manager One']);
    expect(plan.shifts).toHaveLength(4);
    expect(plan.weekStartsOn).toBe(6);
    const templates = (await as(tok.manager).get(`/hr/shift-templates?branchId=${ids.b1}`).expect(200)).body as { id: string; assignedCount: number }[];
    expect(templates.find((t) => t.id === ids.evening)?.assignedCount).toBe(2);
    await as(tok.manager).post('/hr/shifts/clear', { branchId: ids.b1, employeeProfileIds: [ids.coach2], dates: [days[1]] }).expect(200);
  });

  it('lays a two-week rotation and leaves days off empty', async () => {
    const start = addDays(today(), 7);
    const week = (templateId: string | null) => ({ days: [templateId, templateId, templateId, templateId, templateId, null, null] });
    const res = await as(tok.manager).post('/hr/shifts/rotation', {
      branchId: ids.b1, employeeProfileIds: [ids.coach2], startDate: start, weeks: 2, pattern: [week(ids.evening), week(ids.allDay)],
    }).expect(200);
    expect(res.body.created).toBe(10);
    await as(tok.manager).post('/hr/shifts/rotation', {
      branchId: ids.b1, employeeProfileIds: [ids.coach2], startDate: start, weeks: 1, pattern: [{ days: ['not-a-template', null, null, null, null, null, null] }],
    }).expect(400);
  });

  it('records attendance from a staff code scanned by the kiosk, once per scan window', async () => {
    await as(tok.manager).post('/hr/shifts/assign', { branchId: ids.b1, templateId: ids.allDay, employeeProfileIds: [ids.coach], dates: [today()] }).expect(200);
    await as(tok.kiosk).get('/hr/attendance/me/code').expect(403);
    const code = (await as(tok.coach).get('/hr/attendance/me/code').expect(200)).body;
    expect(code.code).toMatch(/^STF-/);
    expect(code.qrSvg).toMatch(/^<svg/);
    const first = await as(tok.kiosk).postIdem('/hr/attendance/scan', { branchId: ids.b1, code: code.code }).expect(200);
    expect(first.body).toMatchObject({ employeeProfileId: ids.coach, type: 'IN', duplicate: false });
    const again = await as(tok.kiosk).postIdem('/hr/attendance/scan', { branchId: ids.b1, code: code.code }).expect(200);
    expect(again.body).toMatchObject({ type: 'IN', duplicate: true });
    await as(tok.kiosk).postIdem('/hr/attendance/scan', { branchId: ids.b1, code: 'STF-forged.code' }).expect(400);
    await as(tok.kiosk).postIdem('/hr/attendance/scan', { branchId: ids.b2, code: code.code }).expect(403);
    // A member's own check-in list is untouched.
    expect(await prisma.accessDecision.count()).toBe(0);
  });

  it('lets a manager record someone else at that moment, never themselves', async () => {
    await as(tok.manager).postIdem('/hr/attendance/events', { branchId: ids.b1, employeeProfileId: ids.managerProfile, type: 'IN' }).expect(403);
    const out = await as(tok.manager).postIdem('/hr/attendance/events', { branchId: ids.b1, employeeProfileId: ids.coach2, type: 'IN' }).expect(201);
    expect(out.body).toMatchObject({ type: 'IN', duplicate: false });
    await as(tok.manager).postIdem('/hr/attendance/events', { branchId: ids.b1, employeeProfileId: ids.outsider, type: 'IN' }).expect(400);
    const daily = (await as(tok.manager).get(`/hr/attendance?branchId=${ids.b1}&from=${today()}&to=${today()}`).expect(200)).body;
    const coachRow = daily.rows.find((r: { employee: { employeeProfileId: string } }) => r.employee.employeeProfileId === ids.coach);
    expect(coachRow).toMatchObject({ status: 'OPEN', shift: { name: 'All day' } });
    expect(coachRow.events).toHaveLength(1);
    expect(daily.stats).toMatchObject({ present: 2, open: 2 });
    const mine = (await as(tok.coach).get(`/hr/attendance/me?from=${today()}&to=${today()}`).expect(200)).body;
    expect(mine.rows).toHaveLength(1);
    expect(mine.rows[0]).toMatchObject({ branchId: ids.b1, status: 'OPEN' });
  });

  it('sends a person\'s own correction to someone else, and applies a manager\'s correction of another at once', async () => {
    const day = today();
    const dayStart = localMidnightUtc(day, 'Africa/Khartoum');
    const eventAt = dayStart.toISOString();
    const correctionAt = new Date(dayStart.getTime() + 1_000).toISOString();
    const at = new Date(Date.now() - 60 * 60_000).toISOString();
    const own = await as(tok.coach).post('/hr/attendance/corrections', { branchId: ids.b1, employeeProfileId: ids.coach, action: 'ADD', type: 'OUT', occurredAt: at, reason: 'Forgot to scan out' }).expect(201);
    expect(own.body).toMatchObject({ status: 'PENDING', employeeName: 'Coach One' });
    await as(tok.coach2).post('/hr/attendance/corrections', { branchId: ids.b1, employeeProfileId: ids.coach, action: 'VOID', eventId: own.body.id, reason: 'Not mine to ask' }).expect(403);
    await as(tok.coach).post(`/hr/attendance/corrections/${own.body.id}/approve`, {}).expect(403);
    const approved = await as(tok.manager).post(`/hr/attendance/corrections/${own.body.id}/approve`, { note: 'Checked the camera' }).expect(200);
    expect(approved.body).toMatchObject({ status: 'APPROVED', decisionNote: 'Checked the camera' });
    await as(tok.manager).post(`/hr/attendance/corrections/${own.body.id}/reject`, {}).expect(400);

    // The manager's own attendance goes to someone else too.
    await as(tok.owner).postIdem('/hr/attendance/events', { branchId: ids.b1, employeeProfileId: ids.managerProfile, type: 'IN', occurredAt: eventAt }).expect(201);
    const daily = (await as(tok.manager).get(`/hr/attendance?branchId=${ids.b1}&from=${day}&to=${day}&employeeProfileId=${ids.managerProfile}`).expect(200)).body;
    const event = daily.rows[0].events[0];
    const selfFix = await as(tok.manager).post('/hr/attendance/corrections', { branchId: ids.b1, employeeProfileId: ids.managerProfile, action: 'VOID', eventId: event.id, reason: 'Scanned by mistake' }).expect(201);
    expect(selfFix.body.status).toBe('PENDING');
    await as(tok.manager).post(`/hr/attendance/corrections/${selfFix.body.id}/approve`, {}).expect(403);

    let coach2Daily = (await as(tok.manager).get(`/hr/attendance?branchId=${ids.b1}&from=${day}&to=${day}&employeeProfileId=${ids.coach2}`).expect(200)).body;
    if (!coach2Daily.rows[0]?.events.length) {
      await as(tok.owner).postIdem('/hr/attendance/events', { branchId: ids.b1, employeeProfileId: ids.coach2, type: 'IN', occurredAt: eventAt }).expect(201);
      coach2Daily = (await as(tok.manager).get(`/hr/attendance?branchId=${ids.b1}&from=${today()}&to=${today()}&employeeProfileId=${ids.coach2}`).expect(200)).body;
    }
    const coach2Event = coach2Daily.rows[0].events[0];
    const moved = await as(tok.manager).post('/hr/attendance/corrections', {
      branchId: ids.b1, employeeProfileId: ids.coach2, action: 'MOVE', eventId: coach2Event.id, occurredAt: correctionAt, reason: 'Arrived earlier',
    }).expect(201);
    expect(moved.body.status).toBe('APPROVED');
    const after = (await as(tok.manager).get(`/hr/attendance?branchId=${ids.b1}&from=${today()}&to=${today()}&employeeProfileId=${ids.coach2}`).expect(200)).body;
    expect(after.rows[0].events).toEqual(expect.arrayContaining([expect.objectContaining({ source: 'CORRECTION' })]));
    expect(await prisma.employeeAttendanceEvent.count({ where: { id: coach2Event.id, voidedAt: { not: null } } })).toBe(1);
    await as(tok.manager).post('/hr/attendance/corrections', { branchId: ids.b1, employeeProfileId: ids.coach2, action: 'ADD', type: 'IN', occurredAt: new Date(Date.now() + 3_600_000).toISOString(), reason: 'Future' }).expect(400);
    const pending = (await as(tok.manager).get(`/hr/attendance/corrections?branchId=${ids.b1}&status=PENDING`).expect(200)).body;
    expect(pending).toHaveLength(1);
  });

  it('keeps the grace minutes per branch and writes everything to the audit log', async () => {
    const settings = await as(tok.manager).put('/hr/shifts/settings', { branchId: ids.b1, lateGraceMinutes: 15 }).expect(200);
    expect(settings.body).toEqual({ branchId: ids.b1, lateGraceMinutes: 15, earlyLeaveGraceMinutes: 10, weekStartsOn: 6 });
    await as(tok.manager).put('/hr/shifts/settings', { branchId: ids.b2, lateGraceMinutes: 15 }).expect(403);
    const actions = (await prisma.auditLog.findMany({ where: { action: { startsWith: 'HR_' } }, select: { action: true } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining([
      'HR_SHIFT_TEMPLATE_CREATED', 'HR_SHIFTS_ASSIGNED', 'HR_SHIFT_ROTATION_GENERATED', 'HR_ATTENDANCE_RECORDED',
      'HR_ATTENDANCE_CORRECTION_REQUESTED', 'HR_ATTENDANCE_CORRECTION_APPROVED', 'HR_ATTENDANCE_SETTINGS_UPDATED',
    ]));
  });
});
