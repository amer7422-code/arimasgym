import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { todayIn, toDbDate } from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

// HR-SCREENS-06: the full employee file, the staff reports, the trainer workspace and their switches. Each part
// shows only when its switch is on and the reader holds its permission in the employee's (or report's) branch.
describe('staff screens (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const ids: Record<string, string> = {};
  const tok: Record<string, string> = {};
  const today = todayIn('UTC');
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    put: (url: string, body: object = {}) => http().put(url).set('Authorization', `Bearer ${token}`).send(body),
  });

  async function employ(userId: string | null, fullName: string, branchId: string): Promise<{ profile: string; period: string }> {
    const profile = await prisma.employeeProfile.create({ data: { fullName, userId }, select: { id: true } });
    const period = await prisma.employmentPeriod.create({ data: { employeeProfileId: profile.id, startsOn: toDbDate('2020-01-01') }, select: { id: true } });
    await prisma.employmentPlacement.create({
      data: { employmentPeriodId: period.id, employeeProfileId: profile.id, branchId, title: 'Coach', isPrimary: true, startsOn: toDbDate('2020-01-01') },
    });
    return { profile: profile.id, period: period.id };
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249900008201', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.ownerUser = owner.userId;
    ids.b1 = (await http().post('/branches').set('Authorization', `Bearer ${tok.owner}`).send({ code: 'SC1', name: 'Screens 1' }).expect(201)).body.id;
    ids.b2 = (await http().post('/branches').set('Authorization', `Bearer ${tok.owner}`).send({ code: 'SC2', name: 'Screens 2' }).expect(201)).body.id;
    tok.manager = (await staffWithToken(app, prisma, '+249900008202', [{ role: 'BRANCH_MANAGER', branchId: ids.b1 }])).token;
    await prisma.rolePermissionSetting.create({ data: { role: 'BRANCH_MANAGER', branchId: null, permission: 'hr.employee.read', granted: true, updatedById: ids.ownerUser } });
    const coach = await staffWithToken(app, prisma, '+249900008203', [{ role: 'TRAINER', branchId: ids.b1 }]);
    tok.coach = coach.token;
    const coachEmployee = await employ(coach.userId, 'Coach One', ids.b1);
    ids.coach = coachEmployee.profile;
    ids.coachPeriod = coachEmployee.period;
    ids.other = (await employ(null, 'Coach Two', ids.b2)).profile;
    tok.receptionist = (await staffWithToken(app, prisma, '+249900008204', [{ role: 'RECEPTIONIST', branchId: ids.b1 }])).token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('adds hr.screens.manage and notify.contracts, and starts with every part shown', async () => {
    const codes = await prisma.$queryRaw<{ code: string; level: string }[]>`
      SELECT code, level::text AS level FROM permission_catalog WHERE code IN ('hr.screens.manage', 'notify.contracts') ORDER BY code`;
    expect(codes).toEqual([{ code: 'hr.screens.manage', level: 'ORG' }, { code: 'notify.contracts', level: 'ORG' }]);
    const settings = (await as(tok.coach).get('/hr/screen-settings').expect(200)).body;
    expect(Object.values(settings).every((v) => v === true)).toBe(true);
    expect(Object.keys(settings)).toHaveLength(12);
    await as(tok.manager).put('/hr/screen-settings', { tabPayslips: false }).expect(403);
  });

  it('shows the owner every tab of the file, and hides a tab the owner turns off', async () => {
    const file = (await as(tok.owner).get(`/hr/employees/${ids.coach}/file`).expect(200)).body;
    expect(file.employee).toMatchObject({ id: ids.coach, fullName: 'Coach One', startedOn: '2020-01-01' });
    expect(file.employee.current).toEqual([expect.objectContaining({ branchId: ids.b1, title: 'Coach', isPrimary: true })]);
    expect(file.employment.data.periods).toHaveLength(1);
    expect(file.contracts.data.contracts).toEqual([]);
    expect(file.attendance.data.rows).toBeInstanceOf(Array);
    expect(file.attendance.data.summary).toMatchObject({ absent: 0, workedMinutes: 0 });
    expect(file.leaves.data).toMatchObject({ year });
    expect(file.payslips.data.slips).toEqual([]);
    expect(file.changeLog.data.entries).toBeInstanceOf(Array);
    expect(file.can).toMatchObject({ manageEmployment: true, approveContracts: true, readCompensation: true });

    const off = (await as(tok.owner).put('/hr/screen-settings', { tabPayslips: false }).expect(200)).body;
    expect(off.tabPayslips).toBe(false);
    const hidden = (await as(tok.owner).get(`/hr/employees/${ids.coach}/file`).expect(200)).body;
    expect(hidden.payslips).toEqual({ hidden: true, data: null });
    await as(tok.owner).put('/hr/screen-settings', { tabPayslips: true }).expect(200);
  });

  it('gives a branch manager only the tabs their permissions cover, and only in their branch', async () => {
    const file = (await as(tok.manager).get(`/hr/employees/${ids.coach}/file`).expect(200)).body;
    expect(file.contracts).toEqual({ hidden: false, data: null });
    expect(file.payslips).toEqual({ hidden: false, data: null });
    expect(file.attendance.data).not.toBeNull();
    expect(file.shifts.data).not.toBeNull();
    expect(file.leaves.data).not.toBeNull();
    expect(file.can).toMatchObject({ manageEmployment: false, approveContracts: false, readCompensation: false });
    await as(tok.manager).get(`/hr/employees/${ids.other}/file`).expect(404);
    await as(tok.receptionist).get(`/hr/employees/${ids.coach}/file`).expect(403);
  });

  it('reports headcount, attendance and leave in the reader\'s branch only, while each report is on', async () => {
    const head = (await as(tok.manager).get(`/hr/reports/headcount?branchId=${ids.b1}&year=${year}&month=${month}`).expect(200)).body;
    expect(head).toMatchObject({ total: 1, withLogin: 1, activeLogin: 1, disabledLogin: 0 });
    await as(tok.manager).get(`/hr/reports/headcount?branchId=${ids.b2}&year=${year}&month=${month}`).expect(403);
    const attendance = (await as(tok.manager).get(`/hr/reports/attendance?branchId=${ids.b1}&year=${year}&month=${month}`).expect(200)).body;
    expect(attendance.rows.map((r: { employee: { employeeProfileId: string } }) => r.employee.employeeProfileId)).toEqual([ids.coach]);
    await as(tok.manager).get(`/hr/reports/leaves?branchId=${ids.b1}&year=${year}`).expect(200);
    await as(tok.manager).get(`/hr/reports/payroll-cost?branchId=${ids.b1}&year=${year}`).expect(403);
    const cost = (await as(tok.owner).get(`/hr/reports/payroll-cost?branchId=${ids.b1}&year=${year}`).expect(200)).body;
    expect(cost).toMatchObject({ currency: 'SDG', months: [], totals: { net: '0.00' } });

    await as(tok.owner).put('/hr/screen-settings', { reportHeadcount: false }).expect(200);
    await as(tok.manager).get(`/hr/reports/headcount?branchId=${ids.b1}&year=${year}&month=${month}`).expect(403);
    await as(tok.owner).put('/hr/screen-settings', { reportHeadcount: true }).expect(200);
  });

  it('opens the trainer workspace to trainers only, while it is on', async () => {
    const workspace = (await as(tok.coach).get('/hr/trainer/me').expect(200)).body;
    expect(workspace).toMatchObject({ today, members: [], onLeaveToday: false });
    await as(tok.receptionist).get('/hr/trainer/me').expect(403);
    await as(tok.owner).put('/hr/screen-settings', { trainerWorkspace: false }).expect(200);
    await as(tok.coach).get('/hr/trainer/me').expect(403);
    await as(tok.owner).put('/hr/screen-settings', { trainerWorkspace: true }).expect(200);
  });

  it('rings the owner\'s bell for a contract version waiting for approval, and opens that employee\'s file', async () => {
    const contract = await prisma.employeeContract.create({
      data: { employeeProfileId: ids.coach, employmentPeriodId: ids.coachPeriod, contractNumber: 'SCR-001', contractType: 'EMPLOYMENT', status: 'DRAFT', createdById: ids.ownerUser },
    });
    await prisma.employeeContractVersion.create({
      data: { contractId: contract.id, version: 1, startsOn: toDbDate('2020-01-01'), employmentType: 'FULL_TIME', status: 'UNDER_REVIEW', createdById: ids.ownerUser, submittedById: ids.ownerUser, submittedAt: new Date() },
    });
    const bell = (await as(tok.owner).get('/notifications').expect(200)).body;
    const card = bell.items.find((i: { kind: string }) => i.kind === 'contracts.approval_pending');
    expect(card).toMatchObject({ staffName: 'Coach One', employeeProfileId: ids.coach, category: 'team' });
    const managerBell = (await as(tok.manager).get('/notifications').expect(200)).body;
    expect(managerBell.items.some((i: { kind: string }) => i.kind === 'contracts.approval_pending')).toBe(false);
    const file = (await as(tok.owner).get(`/hr/employees/${ids.coach}/file`).expect(200)).body;
    expect(file.contracts.data.contracts).toHaveLength(1);
  });

  it('moves the main workplace to another branch in one step and keeps the old one in the history', async () => {
    const body = { employeeProfileId: ids.coach, branchId: ids.b2, startsOn: today };
    await http().post('/hr/placements/transfer').set('Authorization', `Bearer ${tok.manager}`).send(body).expect(403);
    await http().post('/hr/placements/transfer').set('Authorization', `Bearer ${tok.owner}`).send({ ...body, branchId: ids.b1 }).expect(400);
    const moved = (await http().post('/hr/placements/transfer').set('Authorization', `Bearer ${tok.owner}`).send({ ...body, title: 'Head coach' }).expect(200)).body;
    expect(moved.created).toMatchObject({ branchId: ids.b2, isPrimary: true, title: 'Head coach' });
    const placements = await prisma.employmentPlacement.findMany({ where: { employeeProfileId: ids.coach }, orderBy: { startsOn: 'asc' } });
    expect(placements.map((p) => [p.branchId, p.isPrimary, p.endsOn === null])).toEqual([[ids.b1, true, false], [ids.b2, true, true]]);
    const file = (await as(tok.owner).get(`/hr/employees/${ids.coach}/file`).expect(200)).body;
    expect(file.employee.current).toEqual([expect.objectContaining({ branchId: ids.b2, title: 'Head coach' })]);
    expect(file.changeLog.data.entries.some((e: { action: string }) => e.action === 'HR_EMPLOYMENT_TRANSFERRED')).toBe(true);
    // The branch manager of the old branch still sees the history there.
    const old = (await as(tok.manager).get(`/hr/employees/${ids.coach}/file`).expect(200)).body;
    expect(old.employment.data.periods[0].placements.map((p: { branchId: string }) => p.branchId)).toEqual([ids.b1]);
  });
});
