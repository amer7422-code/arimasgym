import type { INestApplication } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { hashPassword } from '../src/auth/password';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, PASSWORD, resetDatabase, staffWithToken } from './helpers';

// HR-RBAC-01: staff.manage split by action. Defaults keep today's access; each action can be switched off on its
// own, per branch; a read-only role lists staff without managing them; the migration copies staff.manage switches.
describe('staff permission split (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const ids: Record<string, string> = {};
  const tok: Record<string, string> = {};
  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}) => http().post(url).set('Authorization', `Bearer ${token}`).send(body),
    put: (url: string, body: object = {}) => http().put(url).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', idem()).send(body),
    patch: (url: string, body: object = {}) => http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
  });
  const login = async (phone: string): Promise<string> => {
    const res = await http().post('/auth/staff/login').set('X-Forwarded-For', '10.9.3.7').send({ login: phone, password: PASSWORD }).expect(200);
    return res.body.accessToken as string;
  };
  const listed = async (token: string): Promise<string[]> =>
    ((await auth(token).get('/staff').expect(200)).body as { id: string }[]).map((u) => u.id);

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249900003101', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    ids.b1 = (await auth(tok.owner).post('/branches', { code: 'KRT1', name: 'Khartoum 1' }).expect(201)).body.id;
    ids.b2 = (await auth(tok.owner).post('/branches', { code: 'OMD1', name: 'Omdurman 1' }).expect(201)).body.id;
    const manager = await staffWithToken(app, prisma, '+249900003102', [
      { role: 'BRANCH_MANAGER', branchId: ids.b1 },
      { role: 'BRANCH_MANAGER', branchId: ids.b2 },
    ]);
    tok.manager = manager.token;
    ids.manager = manager.userId;
    ids.rec1 = (await staffWithToken(app, prisma, '+249900003103', [{ role: 'RECEPTIONIST', branchId: ids.b1 }])).userId;
    ids.rec2 = (await staffWithToken(app, prisma, '+249900003104', [{ role: 'RECEPTIONIST', branchId: ids.b2 }])).userId;
  });

  afterAll(async () => {
    await app.close();
  });

  it('gives the branch manager every staff action by default, as staff.manage did', async () => {
    const me = await auth(tok.manager).get('/auth/me').expect(200);
    const b1 = me.body.branchPermissions.find((e: { branchId: string }) => e.branchId === ids.b1);
    expect(b1.permissions).toEqual(expect.arrayContaining(['staff.manage', 'staff.read', 'staff.create', 'staff.update', 'staff.password.reset', 'staff.status']));

    expect(await listed(tok.manager)).toEqual(expect.arrayContaining([ids.rec1, ids.rec2]));
    const created = await auth(tok.manager).post('/staff', {
      fullName: 'New Receptionist', phone: '+249900003105', password: 'temporary-pass-123',
      assignments: [{ role: 'RECEPTIONIST', branchId: ids.b1 }],
    }).expect(201);
    ids.rec3 = created.body.id;
    await auth(tok.manager).patch(`/staff/${ids.rec1}`, { fullName: 'Reception One' }).expect(200);
    await auth(tok.manager).post(`/staff/${ids.rec1}/password`, { password: 'temporary-pass-123' }).expect(200);
    await auth(tok.manager).post(`/staff/${ids.rec1}/disable`).expect(200);
    await auth(tok.manager).post(`/staff/${ids.rec1}/enable`).expect(200);
  });

  it('switches off one action without touching the others', async () => {
    await auth(tok.owner).put('/roles/BRANCH_MANAGER/permissions', {
      changes: [{ permission: 'staff.password.reset', granted: false }],
      reason: 'Only the owner resets passwords',
    }).expect(200);
    await auth(tok.manager).post(`/staff/${ids.rec1}/password`, { password: 'temporary-pass-123' }).expect(403);
    await auth(tok.manager).patch(`/staff/${ids.rec1}`, { fullName: 'Reception One Again' }).expect(200);
    await auth(tok.manager).post(`/staff/${ids.rec1}/disable`).expect(200);
    await auth(tok.manager).post(`/staff/${ids.rec1}/enable`).expect(200);
    await auth(tok.owner).post('/roles/BRANCH_MANAGER/permissions/reset', { reason: 'Back to the defaults' }).expect(200);
  });

  it('checks the action in the target branch, not only in a branch the actor holds it', async () => {
    await auth(tok.owner).put('/roles/BRANCH_MANAGER/permissions', {
      branchId: ids.b2,
      changes: [{ permission: 'staff.update', granted: false }, { permission: 'staff.status', granted: false }],
      reason: 'Omdurman edits go through the owner',
    }).expect(200);
    await auth(tok.manager).patch(`/staff/${ids.rec2}`, { fullName: 'Blocked In Omdurman' }).expect(404);
    await auth(tok.manager).post(`/staff/${ids.rec2}/disable`).expect(404);
    await auth(tok.manager).patch(`/staff/${ids.rec1}`, { fullName: 'Allowed In Khartoum' }).expect(200);
    await auth(tok.manager).post(`/staff/${ids.rec2}/password`, { password: 'temporary-pass-123' }).expect(200);
    const rec2 = await prisma.user.findUniqueOrThrow({ where: { id: ids.rec2 }, select: { fullName: true, status: true } });
    expect(rec2.fullName).not.toBe('Blocked In Omdurman');
    expect(rec2.status).toBe('ACTIVE');
    await auth(tok.owner).post('/roles/BRANCH_MANAGER/permissions/reset', { branchId: ids.b2, reason: 'Back to the defaults' }).expect(200);
  });

  it('creates staff only in branches where staff.create is held', async () => {
    await auth(tok.owner).put('/roles/BRANCH_MANAGER/permissions', {
      branchId: ids.b2,
      changes: [{ permission: 'staff.create', granted: false }],
      reason: 'No new accounts in Omdurman',
    }).expect(200);
    await auth(tok.manager).post('/staff', {
      fullName: 'Omdurman Hire', phone: '+249900003106', password: 'temporary-pass-123',
      assignments: [{ role: 'RECEPTIONIST', branchId: ids.b2 }],
    }).expect(403);
    expect(await prisma.user.count({ where: { phone: '+249900003106' } })).toBe(0);
    await auth(tok.owner).post('/roles/BRANCH_MANAGER/permissions/reset', { branchId: ids.b2, reason: 'Back to the defaults' }).expect(200);
  });

  it('lets a read-only custom role list its branch staff and nothing more', async () => {
    const role = await auth(tok.owner).post('/roles', { name: 'Staff viewer', baseRole: 'RECEPTIONIST' }).expect(201);
    await auth(tok.owner).put(`/roles/${role.body.key}/permissions`, {
      changes: [{ permission: 'staff.read', granted: true }],
      reason: 'Front desk lead sees the team',
    }).expect(200);
    const viewer = await prisma.user.create({
      data: {
        phone: '+249900003107', fullName: 'Staff Viewer', passwordHash: await hashPassword(PASSWORD),
        staffAssignments: { create: [{ role: 'RECEPTIONIST', branchId: ids.b1, customRoleId: role.body.key }] },
      },
    });
    tok.viewer = await login('+249900003107');
    const seen = await listed(tok.viewer);
    expect(seen).toEqual(expect.arrayContaining([ids.rec1, viewer.id]));
    expect(seen).not.toContain(ids.rec2);
    await auth(tok.viewer).post('/staff', {
      fullName: 'Not Allowed', phone: '+249900003108', password: 'temporary-pass-123',
      assignments: [{ role: 'RECEPTIONIST', branchId: ids.b1 }],
    }).expect(403);
    await auth(tok.viewer).patch(`/staff/${ids.rec1}`, { fullName: 'Not Allowed' }).expect(403);
    await auth(tok.viewer).post(`/staff/${ids.rec1}/password`, { password: 'temporary-pass-123' }).expect(403);
    await auth(tok.viewer).post(`/staff/${ids.rec1}/disable`).expect(403);
  });

  it('does not let an action permission work without staff.manage', async () => {
    const role = await auth(tok.owner).post('/roles', { name: 'Password desk', baseRole: 'RECEPTIONIST' }).expect(201);
    await auth(tok.owner).put(`/roles/${role.body.key}/permissions`, {
      changes: [{ permission: 'staff.password.reset', granted: true }, { permission: 'staff.create', granted: true }],
      reason: 'Action switches alone grant nothing',
    }).expect(200);
    await prisma.user.create({
      data: {
        phone: '+249900003109', fullName: 'Password Desk', passwordHash: await hashPassword(PASSWORD),
        staffAssignments: { create: [{ role: 'RECEPTIONIST', branchId: ids.b1, customRoleId: role.body.key }] },
      },
    });
    tok.desk = await login('+249900003109');
    await auth(tok.desk).post(`/staff/${ids.rec1}/password`, { password: 'temporary-pass-123' }).expect(403);
    await auth(tok.desk).post('/staff', {
      fullName: 'Not Allowed', phone: '+249900003110', password: 'temporary-pass-123',
      assignments: [{ role: 'RECEPTIONIST', branchId: ids.b1 }],
    }).expect(403);
  });

  it('keeps the owner protected from managers on every split action', async () => {
    await auth(tok.manager).patch(`/staff/${ids.owner}`, { fullName: 'Not The Owner' }).expect(404);
    await auth(tok.manager).post(`/staff/${ids.owner}/password`, { password: 'temporary-pass-123' }).expect(404);
    await auth(tok.manager).post(`/staff/${ids.owner}/disable`).expect(404);
  });

  it('migration copies every staff.manage switch to the five new permissions', async () => {
    await prisma.rolePermissionSetting.deleteMany({});
    const custom = await auth(tok.owner).post('/roles', { name: 'Migrated role', baseRole: 'TRAINER' }).expect(201);
    await prisma.rolePermissionSetting.deleteMany({});
    await prisma.rolePermissionSetting.create({ data: { role: 'BRANCH_MANAGER', branchId: ids.b2, permission: 'staff.manage', granted: false, updatedById: ids.owner } });
    await prisma.rolePermissionSetting.create({ data: { customRoleId: custom.body.key, branchId: null, permission: 'staff.manage', granted: true, updatedById: ids.owner } });

    const sql = readFileSync(join(__dirname, '../prisma/migrations/20261217150000_hr_rbac_01_staff_permission_split/migration.sql'), 'utf8');
    const copy = sql.slice(sql.indexOf('INSERT INTO "role_permission_settings"')).trim().replace(/;$/, '');
    await prisma.$executeRawUnsafe(copy);

    const codes = ['staff.read', 'staff.create', 'staff.update', 'staff.password.reset', 'staff.status'];
    const manager = await prisma.rolePermissionSetting.findMany({ where: { role: 'BRANCH_MANAGER', branchId: ids.b2, permission: { in: codes } } });
    expect(manager.map((r) => r.permission).sort()).toEqual([...codes].sort());
    expect(manager.every((r) => r.granted === false)).toBe(true);
    const customRows = await prisma.rolePermissionSetting.findMany({ where: { customRoleId: custom.body.key, branchId: null, permission: { in: codes } } });
    expect(customRows.map((r) => r.permission).sort()).toEqual([...codes].sort());
    expect(customRows.every((r) => r.granted === true)).toBe(true);
    expect(await prisma.rolePermissionSetting.count()).toBe(12);
  });
});
