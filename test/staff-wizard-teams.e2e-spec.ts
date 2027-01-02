import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// HR-STAFF-02: the add-staff screen's single save (account, classifications, photo, home page, HR profile, team),
// teams inside a branch, and the classifications feeding the trainer and seller lists.
describe('staff wizard and teams (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const ids: Record<string, string> = {};
  const tok: Record<string, string> = {};
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}) => http().post(url).set('Authorization', `Bearer ${token}`).send(body),
    put: (url: string, body: object = {}) => http().put(url).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', idem()).send(body),
    patch: (url: string, body: object = {}) => http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
    delete: (url: string) => http().delete(url).set('Authorization', `Bearer ${token}`),
  });
  const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const newStaff = (phone: string, extra: object = {}) => ({
    fullName: 'Wizard ' + phone.slice(-4), phone, password: 'temporary-pass-123',
    assignments: [{ role: 'RECEPTIONIST', branchId: ids.b1 }], ...extra,
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249900005101', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    ids.b1 = (await as(tok.owner).post('/branches', { code: 'WZ1', name: 'Wizard 1' }).expect(201)).body.id;
    ids.b2 = (await as(tok.owner).post('/branches', { code: 'WZ2', name: 'Wizard 2' }).expect(201)).body.id;
    const manager = await staffWithToken(app, prisma, '+249900005102', [{ role: 'BRANCH_MANAGER', branchId: ids.b1 }]);
    tok.manager = manager.token;
    ids.manager = manager.userId;
    ids.rec2 = (await staffWithToken(app, prisma, '+249900005103', [{ role: 'RECEPTIONIST', branchId: ids.b2 }])).userId;
  });

  afterAll(async () => {
    await app.close();
  });

  it('adds the team permissions to the catalogue and to the branch manager by default', async () => {
    const codes = await prisma.$queryRaw<{ code: string }[]>`SELECT code FROM permission_catalog WHERE code LIKE 'hr.teams.%' ORDER BY code`;
    expect(codes.map((row) => row.code)).toEqual(['hr.teams.manage', 'hr.teams.read']);
    const me = await as(tok.manager).get('/auth/me').expect(200);
    const b1 = me.body.branchPermissions.find((entry: { branchId: string }) => entry.branchId === ids.b1);
    expect(b1.permissions).toEqual(expect.arrayContaining(['hr.teams.read', 'hr.teams.manage']));
    expect(b1.permissions).not.toContain('hr.employee.manage');
  });

  it('runs teams inside one branch, with unique names and archiving', async () => {
    ids.team = (await as(tok.manager).post('/hr/teams', { branchId: ids.b1, name: 'Morning trainers' }).expect(201)).body.id;
    await as(tok.manager).post('/hr/teams', { branchId: ids.b1, name: 'morning TRAINERS' }).expect(409);
    await as(tok.manager).post('/hr/teams', { branchId: ids.b2, name: 'Outside' }).expect(403);
    const archived = (await as(tok.manager).post('/hr/teams', { branchId: ids.b1, name: 'Old team' }).expect(201)).body.id;
    await as(tok.manager).patch(`/hr/teams/${archived}`, { archived: true }).expect(200);
    const list = (await as(tok.manager).get('/hr/teams').expect(200)).body as { id: string }[];
    expect(list.map((t) => t.id)).toEqual([ids.team]);
    // Members must work at the team's branch.
    await as(tok.manager).put(`/hr/teams/${ids.team}/members`, { members: [{ userId: ids.rec2 }] }).expect(400);
  });

  it('saves the account, classifications, photo, home page, HR profile and team in one save', async () => {
    const created = await as(tok.owner).post('/staff', newStaff('+249900005104', {
      assignments: [{ role: 'TRAINER', branchId: ids.b1 }],
      gender: 'MALE',
      classifications: ['TRAINER', 'TEAM_LEAD', 'TRAINER'],
      defaultHomePage: 'members',
      photo: PHOTO,
      employee: { title: 'Fitness coach', startsOn: '2026-12-01' },
      teamId: ids.team,
    })).expect(201);
    ids.coach = created.body.id;
    expect(created.body).toMatchObject({
      gender: 'MALE',
      classifications: ['TRAINER', 'TEAM_LEAD'],
      defaultHomePage: 'members',
      hasPhoto: true,
      employee: { title: 'Fitness coach' },
      teams: [{ id: ids.team, isLead: true }],
    });
    const employees = (await as(tok.owner).get('/hr/employees').expect(200)).body as { userId: string | null }[];
    expect(employees.map((e) => e.userId)).toContain(ids.coach);
    expect((await as(tok.owner).get(`/staff/${ids.coach}/photo`).expect(200)).body.image).toBe(PHOTO);
    const listed = (await as(tok.manager).get('/staff').expect(200)).body as { id: string; teams: { id: string }[] }[];
    expect(listed.find((s) => s.id === ids.coach)?.teams.map((t) => t.id)).toEqual([ids.team]);
  });

  it('saves nothing when the HR part is refused', async () => {
    // The branch manager has no hr.employee.manage by default.
    await as(tok.manager).post('/staff', newStaff('+249900005105', { employee: { title: 'Reception', startsOn: '2026-12-01' } })).expect(403);
    await as(tok.owner).post('/staff', newStaff('+249900005106', {
      assignments: [{ role: 'KIOSK', branchId: ids.b1 }], employee: { title: 'Kiosk', startsOn: '2026-12-01' },
    })).expect(400);
    // A team in another branch, or a lead who is not classified as team lead, is refused too.
    const other = (await as(tok.owner).post('/hr/teams', { branchId: ids.b2, name: 'Second branch' }).expect(201)).body.id;
    await as(tok.owner).post('/staff', newStaff('+249900005107', { employee: { title: 'Reception', startsOn: '2026-12-01' }, teamId: other })).expect(400);
    const count = await prisma.user.count({ where: { phone: { in: ['+249900005105', '+249900005106', '+249900005107'] } } });
    expect(count).toBe(0);
    expect(await prisma.employeeProfile.count({ where: { fullName: { in: ['Wizard 5105', 'Wizard 5106', 'Wizard 5107'] } } })).toBe(0);
  });

  it('feeds the trainer and seller lists from the classifications', async () => {
    const sales = await as(tok.owner).post('/staff', newStaff('+249900005108', { classifications: ['SALES'] })).expect(201);
    const options = (await as(tok.owner).get(`/enrollments/options?branchId=${ids.b1}`).expect(200)).body as {
      trainers: { id: string }[];
      sellers: { id: string; sales: boolean }[];
    };
    expect(options.trainers.map((t) => t.id)).toContain(ids.coach);
    expect(options.sellers[0]).toMatchObject({ id: sales.body.id, sales: true });
    // A receptionist classified as trainer becomes a trainer at the branch.
    const coachingReceptionist = await as(tok.owner).post('/staff', newStaff('+249900005109', { classifications: ['TRAINER'] })).expect(201);
    const again = (await as(tok.owner).get(`/enrollments/options?branchId=${ids.b1}`).expect(200)).body as { trainers: { id: string }[] };
    expect(again.trainers.map((t) => t.id)).toContain(coachingReceptionist.body.id);
  });

  it('keeps classifications with whoever manages the account, and drops the lead when team lead is removed', async () => {
    await as(tok.owner).patch('/staff/me', { classifications: ['SALES'] }).expect(403);
    await as(tok.owner).patch(`/staff/${ids.coach}`, { classifications: ['TRAINER'] }).expect(200);
    const team = (await as(tok.owner).get('/hr/teams').expect(200)).body.find((t: { id: string }) => t.id === ids.team);
    expect(team.members).toEqual([expect.objectContaining({ userId: ids.coach, isLead: false })]);
    await as(tok.owner).put(`/hr/teams/${ids.team}/members`, { members: [{ userId: ids.coach, isLead: true }] }).expect(400);
  });

  it('returns the home page with the signed-in account and previews a role\'s access', async () => {
    await as(tok.owner).patch(`/staff/${ids.manager}`, { defaultHomePage: 'reports' }).expect(200);
    expect((await as(tok.manager).get('/auth/me').expect(200)).body.defaultHomePage).toBe('reports');
    await as(tok.owner).patch(`/staff/${ids.manager}`, { defaultHomePage: 'not-a-page' }).expect(400);
    const preview = await as(tok.manager).get(`/staff/role-access?role=TRAINER&branchId=${ids.b1}`).expect(200);
    expect(preview.body.permissions).toEqual(['advance.own', 'commission.own', 'feedback.create', 'fitness.plan.own', 'hr.points.own', 'hr.requests.create', 'hr.reviews.own', 'member.read', 'notify.advances', 'notify.feedback', 'notify.overtime', 'notify.reviews', 'notify.shifts', 'notify.targets', 'notify.tasks', 'overtime.own', 'service.booking.own', 'task.create', 'trainer.schedule.own', 'trainer.target.own']);
    await as(tok.manager).get(`/staff/role-access?role=TRAINER&branchId=${ids.b2}`).expect(403);
  });

  it('lets the manager replace and remove a photo, and nobody outside the branch read it', async () => {
    const receptionist = await as(tok.owner).post('/staff', newStaff('+249900005110')).expect(201);
    await as(tok.manager).put(`/staff/${receptionist.body.id}/photo`, { image: PHOTO }).expect(200);
    await as(tok.manager).put(`/staff/${receptionist.body.id}/photo`, { image: 'not-an-image' }).expect(400);
    expect((await as(tok.manager).delete(`/staff/${receptionist.body.id}/photo`).expect(200)).body).toEqual({ removed: true });
    await as(tok.manager).get(`/staff/${receptionist.body.id}/photo`).expect(404);
    await as(tok.manager).put(`/staff/${ids.rec2}/photo`, { image: PHOTO }).expect(404);
  });
});
