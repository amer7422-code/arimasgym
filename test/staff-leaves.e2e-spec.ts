import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDays, todayIn, toDbDate } from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

// HR-LEAVES-04: leave types, requests decided by someone other than the employee, yearly balances, and approved leave
// shown in the attendance lists, the shift planner and the bell.
describe('staff leave (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const ids: Record<string, string> = {};
  const tok: Record<string, string> = {};
  const today = todayIn('Africa/Khartoum');
  // Every test date falls in one calendar year: early next year when December is close, otherwise a few days ahead.
  const base = today.slice(5) >= '12-01' ? `${Number(today.slice(0, 4)) + 1}-01-05` : addDays(today, 5);
  const year = Number(base.slice(0, 4));
  const day = (n: number) => addDays(base, n);
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}) => http().post(url).set('Authorization', `Bearer ${token}`).send(body),
    put: (url: string, body: object = {}) => http().put(url).set('Authorization', `Bearer ${token}`).send(body),
    patch: (url: string, body: object = {}) => http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
  });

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
    const owner = await staffWithToken(app, prisma, '+249900007101', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.b1 = (await as(tok.owner).post('/branches', { code: 'LV1', name: 'Leave 1' }).expect(201)).body.id;
    ids.b2 = (await as(tok.owner).post('/branches', { code: 'LV2', name: 'Leave 2' }).expect(201)).body.id;
    const manager = await staffWithToken(app, prisma, '+249900007102', [{ role: 'BRANCH_MANAGER', branchId: ids.b1 }]);
    tok.manager = manager.token;
    ids.managerProfile = await employ(manager.userId, 'Manager One', ids.b1);
    const coach = await staffWithToken(app, prisma, '+249900007103', [{ role: 'TRAINER', branchId: ids.b1 }]);
    tok.coach = coach.token;
    ids.coach = await employ(coach.userId, 'Coach One', ids.b1);
    const coach2 = await staffWithToken(app, prisma, '+249900007104', [{ role: 'TRAINER', branchId: ids.b1 }]);
    tok.coach2 = coach2.token;
    ids.coach2 = await employ(coach2.userId, 'Coach Two', ids.b1);
    ids.outsider = await employ(null, 'Other Branch', ids.b2);
    tok.managerB = (await staffWithToken(app, prisma, '+249900007105', [{ role: 'BRANCH_MANAGER', branchId: ids.b2 }])).token;
    tok.reception = (await staffWithToken(app, prisma, '+249900007106', [{ role: 'RECEPTIONIST', branchId: ids.b1 }])).token;
    tok.kiosk = (await staffWithToken(app, prisma, '+249900007107', [{ role: 'KIOSK', branchId: ids.b1 }])).token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('adds the four permissions, reading and deciding for branch managers', async () => {
    const codes = await prisma.$queryRaw<{ code: string; level: string; kiosk_allowed: boolean }[]>`
      SELECT code, level::text AS level, kiosk_allowed FROM permission_catalog WHERE code LIKE 'hr.leaves.%' OR code = 'notify.leaves' ORDER BY code`;
    expect(codes).toEqual([
      { code: 'hr.leaves.approve', level: 'BRANCH', kiosk_allowed: false },
      { code: 'hr.leaves.manage', level: 'ORG', kiosk_allowed: false },
      { code: 'hr.leaves.read', level: 'BRANCH', kiosk_allowed: false },
      { code: 'notify.leaves', level: 'BRANCH', kiosk_allowed: false },
    ]);
    const me = (await as(tok.manager).get('/auth/me').expect(200)).body;
    expect(me.permissions).toEqual(expect.arrayContaining(['hr.leaves.read', 'hr.leaves.approve', 'notify.leaves']));
    expect(me.permissions).not.toContain('hr.leaves.manage');
    await as(tok.reception).get(`/hr/leaves?branchId=${ids.b1}`).expect(403);
    await as(tok.kiosk).get(`/hr/leaves/me?year=${year}`).expect(403);
  });

  it('lets the owner keep the leave types, which every staff account can read', async () => {
    const annual = await as(tok.owner).post('/hr/leave-types', { name: 'Annual', color: '#10b981', paid: true, yearlyDays: 21 }).expect(201);
    expect(annual.body).toMatchObject({ name: 'Annual', paid: true, yearlyDays: 21, archived: false });
    ids.annual = annual.body.id;
    ids.sick = (await as(tok.owner).post('/hr/leave-types', { name: 'Sick', color: '#f59e0b', paid: true, yearlyDays: null }).expect(201)).body.id;
    ids.unpaid = (await as(tok.owner).post('/hr/leave-types', { name: 'Unpaid', color: '#64748b', paid: false }).expect(201)).body.id;
    await as(tok.owner).post('/hr/leave-types', { name: 'ANNUAL', color: '#000000', paid: true }).expect(409);
    await as(tok.manager).post('/hr/leave-types', { name: 'Study', color: '#000000', paid: true }).expect(403);
    const old = (await as(tok.owner).post('/hr/leave-types', { name: 'Old', color: '#000000', paid: true }).expect(201)).body.id;
    await as(tok.owner).patch(`/hr/leave-types/${old}`, { archived: true }).expect(200);
    const list = (await as(tok.coach).get('/hr/leave-types').expect(200)).body as { name: string }[];
    expect(list.map((t) => t.name)).toEqual(['Annual', 'Sick', 'Unpaid']);
    expect((await as(tok.owner).get('/hr/leave-types?includeArchived=true').expect(200)).body).toHaveLength(4);
  });

  it('keeps an own request waiting, refuses overlaps and requests across the new year', async () => {
    const req = await as(tok.coach).post('/hr/leaves', { branchId: ids.b1, leaveTypeId: ids.annual, startsOn: day(0), endsOn: day(2), reason: 'Family visit' }).expect(201);
    expect(req.body).toMatchObject({ status: 'PENDING', days: 3, paid: true, employeeProfileId: ids.coach, typeName: 'Annual', decidedById: null });
    ids.coachAnnual = req.body.id;
    await as(tok.coach).post('/hr/leaves', { branchId: ids.b1, leaveTypeId: ids.sick, startsOn: day(2), endsOn: day(3), reason: 'Overlap' }).expect(409);
    await as(tok.coach).post('/hr/leaves', { branchId: ids.b1, leaveTypeId: ids.annual, startsOn: `${year}-12-31`, endsOn: `${year + 1}-01-01`, reason: 'New year' }).expect(400);
    await as(tok.coach).post('/hr/leaves', { branchId: ids.b1, leaveTypeId: ids.annual, startsOn: addDays(today, -70), endsOn: addDays(today, -69), reason: 'Too old' }).expect(400);
    await as(tok.coach).post('/hr/leaves', { branchId: ids.b2, leaveTypeId: ids.annual, startsOn: day(5), endsOn: day(5), reason: 'Wrong branch' }).expect(400);
    // A trainer cannot add leave for someone else, or decide a request.
    await as(tok.coach).post('/hr/leaves', { branchId: ids.b1, employeeProfileId: ids.coach2, leaveTypeId: ids.annual, startsOn: day(5), endsOn: day(5), reason: 'For a friend' }).expect(403);
    await as(tok.coach).post(`/hr/leaves/${ids.coachAnnual}/approve`).expect(403);
  });

  it('is decided by someone else, never by the employee, and a refusal says why', async () => {
    const own = await as(tok.manager).post('/hr/leaves', { branchId: ids.b1, leaveTypeId: ids.annual, startsOn: day(10), endsOn: day(10), reason: 'Errand' }).expect(201);
    expect(own.body.status).toBe('PENDING');
    await as(tok.manager).post(`/hr/leaves/${own.body.id}/approve`).expect(403);
    await as(tok.managerB).post(`/hr/leaves/${ids.coachAnnual}/approve`).expect(404);
    const approved = await as(tok.manager).post(`/hr/leaves/${ids.coachAnnual}/approve`, { note: 'Enjoy' }).expect(200);
    expect(approved.body).toMatchObject({ status: 'APPROVED', decidedByName: 'Staff 7102', decisionNote: 'Enjoy' });
    await as(tok.manager).post(`/hr/leaves/${ids.coachAnnual}/approve`).expect(400);
    await as(tok.owner).post(`/hr/leaves/${own.body.id}/reject`, {}).expect(400);
    const rejected = await as(tok.owner).post(`/hr/leaves/${own.body.id}/reject`, { note: 'Busy week' }).expect(200);
    expect(rejected.body).toMatchObject({ status: 'REJECTED', decisionNote: 'Busy week' });
    const audit = await prisma.auditLog.findFirst({ where: { action: 'HR_LEAVE_APPROVED', entityId: ids.coachAnnual } });
    expect(audit).not.toBeNull();
  });

  it('counts the yearly balance, with an own allowance set by the owner', async () => {
    let mine = (await as(tok.coach).get(`/hr/leaves/me?year=${year}`).expect(200)).body;
    const annual = () => (mine.balances as { leaveTypeId: string }[]).find((b) => b.leaveTypeId === ids.annual);
    expect(annual()).toEqual({ leaveTypeId: ids.annual, allowance: 21, custom: false, used: 3, pending: 0, remaining: 18 });
    expect(mine.branches).toEqual([{ id: ids.b1, name: 'Leave 1' }]);
    await as(tok.manager).put('/hr/leaves/allowances', { employeeProfileId: ids.coach, leaveTypeId: ids.annual, year, days: 4 }).expect(403);
    await as(tok.owner).put('/hr/leaves/allowances', { employeeProfileId: ids.coach, leaveTypeId: ids.annual, year, days: 4 }).expect(200);
    const refused = await as(tok.coach).post('/hr/leaves', { branchId: ids.b1, leaveTypeId: ids.annual, startsOn: day(12), endsOn: day(13), reason: 'Two more' }).expect(400);
    expect(refused.body.message).toBe('Not enough Annual leave left: 1 of 4 days');
    ids.oneMore = (await as(tok.coach).post('/hr/leaves', { branchId: ids.b1, leaveTypeId: ids.annual, startsOn: day(12), endsOn: day(12), reason: 'One more' }).expect(201)).body.id;
    mine = (await as(tok.coach).get(`/hr/leaves/me?year=${year}`).expect(200)).body;
    expect(annual()).toMatchObject({ allowance: 4, custom: true, used: 3, pending: 1, remaining: 0 });
    // Unlimited types have no remaining count.
    await as(tok.coach).post('/hr/leaves', { branchId: ids.b1, leaveTypeId: ids.sick, startsOn: day(14), endsOn: day(15), reason: 'Flu' }).expect(201);
    await as(tok.owner).put('/hr/leaves/allowances', { employeeProfileId: ids.coach, leaveTypeId: ids.annual, year, days: null }).expect(200);
    const balances = (await as(tok.manager).get(`/hr/leaves/balances?branchId=${ids.b1}&year=${year}`).expect(200)).body;
    const coachRow = balances.rows.find((r: { employee: { employeeProfileId: string } }) => r.employee.employeeProfileId === ids.coach);
    expect(coachRow.balances).toEqual([
      { leaveTypeId: ids.annual, allowance: 21, custom: false, used: 3, pending: 1, remaining: 17 },
      { leaveTypeId: ids.sick, allowance: null, custom: false, used: 0, pending: 2, remaining: null },
      { leaveTypeId: ids.unpaid, allowance: null, custom: false, used: 0, pending: 0, remaining: null },
    ]);
    await as(tok.managerB).get(`/hr/leaves/balances?branchId=${ids.b1}&year=${year}`).expect(403);
  });

  it('lets the employee withdraw a waiting request, and only a manager cancel an approved one', async () => {
    const withdrawn = await as(tok.coach).post(`/hr/leaves/${ids.oneMore}/cancel`).expect(200);
    expect(withdrawn.body).toMatchObject({ status: 'CANCELLED', cancelledByName: 'Staff 7103' });
    await as(tok.coach).post(`/hr/leaves/${ids.coachAnnual}/cancel`).expect(403);
    await as(tok.coach2).post(`/hr/leaves/${ids.coachAnnual}/cancel`).expect(403);
    await as(tok.manager).post(`/hr/leaves/${ids.coachAnnual}/cancel`).expect(200);
    await as(tok.manager).post(`/hr/leaves/${ids.coachAnnual}/cancel`).expect(400);
    const list = (await as(tok.manager).get(`/hr/leaves?branchId=${ids.b1}&status=CANCELLED`).expect(200)).body as { id: string }[];
    expect(list.map((r) => r.id).sort()).toEqual([ids.coachAnnual, ids.oneMore].sort());
  });

  it('approves at once what a manager adds for an employee, and shows it in attendance, the planner and the bell', async () => {
    await as(tok.manager).post('/hr/leaves', { branchId: ids.b1, employeeProfileId: ids.outsider, leaveTypeId: ids.sick, startsOn: day(1), endsOn: day(1), reason: 'Not here' }).expect(400);
    const tpl = (await as(tok.manager).post('/hr/shift-templates', { branchId: ids.b1, name: 'Morning', color: '#16a34a', startMinute: 8 * 60, endMinute: 16 * 60 }).expect(201)).body.id;
    await as(tok.manager).post('/hr/shifts/assign', { branchId: ids.b1, templateId: tpl, employeeProfileIds: [ids.coach2], dates: [day(1)] }).expect(200);
    const added = await as(tok.manager).post('/hr/leaves', { branchId: ids.b1, employeeProfileId: ids.coach2, leaveTypeId: ids.sick, startsOn: day(1), endsOn: day(2), reason: 'Doctor note' }).expect(201);
    expect(added.body).toMatchObject({ status: 'APPROVED', decidedByName: 'Staff 7102', days: 2 });

    const daily = (await as(tok.manager).get(`/hr/attendance?branchId=${ids.b1}&from=${day(1)}&to=${day(2)}&employeeProfileId=${ids.coach2}`).expect(200)).body;
    const rows = daily.rows as { workDate: string; status: string; shift: unknown; leave: { typeName: string } | null }[];
    expect(rows.map((r) => [r.workDate, r.status, r.shift !== null, r.leave?.typeName]).sort()).toEqual([
      [day(1), 'ON_LEAVE', true, 'Sick'],
      [day(2), 'ON_LEAVE', false, 'Sick'],
    ]);
    expect(daily.stats.onLeave).toBe(2);
    const plan = (await as(tok.manager).get(`/hr/shifts?branchId=${ids.b1}&from=${day(0)}&to=${day(3)}`).expect(200)).body;
    expect(plan.leaves.map((l: { employeeProfileId: string; date: string }) => [l.employeeProfileId, l.date])).toEqual(expect.arrayContaining([[ids.coach2, day(1)], [ids.coach2, day(2)]]));
    expect(plan.shifts).toHaveLength(1);
    const mine = (await as(tok.coach2).get(`/hr/attendance/me?from=${day(1)}&to=${day(2)}`).expect(200)).body;
    expect(mine.rows.map((r: { status: string }) => r.status)).toEqual(['ON_LEAVE', 'ON_LEAVE']);

    const bell = (await as(tok.manager).get('/notifications').expect(200)).body;
    const pending = bell.items.find((i: { kind: string }) => i.kind === 'leaves.request_pending');
    expect(pending).toMatchObject({ branchId: ids.b1, count: 1 });
    expect(bell.receiving).toContain('leaves');
  });
});
