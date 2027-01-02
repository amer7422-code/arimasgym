import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { todayIn } from '../src/common/dates';
import { loadStaffContext } from '../src/auth/staff-loader';
import { OrgService } from '../src/org/org.service';
import { lockRbac } from '../src/org/rbac-lock';
import { RolesService } from '../src/roles/roles.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, PASSWORD, resetDatabase, staffWithToken } from './helpers';

// SEC-RBAC-01 PR 1: role settings change access through the real guard; the owner stays protected;
// the kiosk stays on its allow-list; custom roles grant only what they hold.
describe('roles and permissions (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const ids: Record<string, string> = {};
  const tok: Record<string, string> = {};
  let today = '';
  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}) => http().post(url).set('Authorization', `Bearer ${token}`).send(body),
    put: (url: string, body: object = {}) => http().put(url).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', idem()).send(body),
    patch: (url: string, body: object = {}) => http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
    del: (url: string) => http().delete(url).set('Authorization', `Bearer ${token}`),
  });
  const login = async (phone: string): Promise<string> => {
    const res = await http().post('/auth/staff/login').set('X-Forwarded-For', '10.9.0.4').send({ login: phone, password: PASSWORD }).expect(200);
    return res.body.accessToken as string;
  };
  const report = (token: string, branchId: string) => auth(token).get(`/reports/summary?from=${today}&to=${today}&branchId=${branchId}`);

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    today = todayIn('Africa/Khartoum');
    const owner = await staffWithToken(app, prisma, '+249900000201', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    ids.b1 = (await auth(tok.owner).post('/branches', { code: 'KRT1', name: 'Khartoum 1' }).expect(201)).body.id;
    ids.b2 = (await auth(tok.owner).post('/branches', { code: 'OMD1', name: 'Omdurman 1' }).expect(201)).body.id;
    const manager = await staffWithToken(app, prisma, '+249900000202', [{ role: 'BRANCH_MANAGER', branchId: ids.b1 }]);
    tok.manager = manager.token;
    ids.manager = manager.userId;
    const receptionist = await staffWithToken(app, prisma, '+249900000203', [
      { role: 'RECEPTIONIST', branchId: ids.b1 },
      { role: 'RECEPTIONIST', branchId: ids.b2 },
    ]);
    tok.receptionist = receptionist.token;
    const trainer = await staffWithToken(app, prisma, '+249900000204', [{ role: 'TRAINER', branchId: ids.b1 }]);
    tok.trainer = trainer.token;
    ids.trainer = trainer.userId;
  });

  afterAll(async () => {
    await app.close();
  });

  it('keeps today’s access with no settings, and keeps the roles API for owners', async () => {
    await report(tok.receptionist, ids.b1).expect(403);
    await report(tok.manager, ids.b1).expect(200);
    const roles = await auth(tok.owner).get('/roles').expect(200);
    expect(roles.body.map((r: { key: string }) => r.key)).toEqual(expect.arrayContaining(['OWNER', 'BRANCH_MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'TRAINER', 'KIOSK']));
    await auth(tok.manager).get('/roles').expect(403);
    const matrix = await auth(tok.owner).get('/roles/permissions').expect(200);
    expect(matrix.body.groups.length).toBeGreaterThan(5);
    expect(matrix.body.catalog.find((e: { code: string }) => e.code === 'pos.sell')).toMatchObject({ group: 'STORE', label: expect.any(String), description: expect.any(String) });
  });

  it('applies an organization setting, then a branch setting over it', async () => {
    await auth(tok.owner).put('/roles/RECEPTIONIST/permissions', {
      changes: [{ permission: 'report.view', granted: true }],
      reason: 'Front desk closes the day',
    }).expect(200);
    await report(tok.receptionist, ids.b1).expect(200);
    await report(tok.receptionist, ids.b2).expect(200);

    await auth(tok.owner).put('/roles/RECEPTIONIST/permissions', {
      branchId: ids.b2,
      changes: [{ permission: 'report.view', granted: false }],
      reason: 'Not in Omdurman',
    }).expect(200);
    await report(tok.receptionist, ids.b1).expect(200);
    await report(tok.receptionist, ids.b2).expect(403);

    const history = await auth(tok.owner).get('/roles/permissions/history?role=RECEPTIONIST').expect(200);
    expect(history.body.length).toBeGreaterThanOrEqual(2);

    await auth(tok.owner).post('/roles/RECEPTIONIST/permissions/reset', { branchId: ids.b2, reason: 'Back to the role setting' }).expect(200);
    await auth(tok.owner).post('/roles/RECEPTIONIST/permissions/reset', { reason: 'Back to the defaults' }).expect(200);
    await report(tok.receptionist, ids.b1).expect(403);
  });

  it('refuses to edit the owner role, and keeps the kiosk to its allow-list in the API and the database', async () => {
    await auth(tok.owner).put('/roles/OWNER/permissions', {
      changes: [{ permission: 'pos.sell', granted: false }],
      reason: 'Should not work',
    }).expect(422);
    await auth(tok.owner).put('/roles/KIOSK/permissions', {
      changes: [{ permission: 'member.read', granted: true }],
      reason: 'Should not work',
    }).expect(422);
    await expect(prisma.$executeRawUnsafe(
      `INSERT INTO role_permission_settings (id, role, permission, granted, updated_by_id, updated_at)
       VALUES (gen_random_uuid(), 'KIOSK', 'member.read', true, '${ids.owner}', now())`,
    )).rejects.toThrow();
  });

  it('refuses a branch setting for an organization-level permission', async () => {
    await auth(tok.owner).put('/roles/BRANCH_MANAGER/permissions', {
      branchId: ids.b1,
      changes: [{ permission: 'branch.manage', granted: true }],
      reason: 'Should not work',
    }).expect(422);
  });

  it('gives a custom role only what it holds, follows later edits, and refuses to delete it while assigned', async () => {
    const created = await auth(tok.owner).post('/roles', { name: 'Senior trainer', baseRole: 'TRAINER' }).expect(201);
    ids.custom = created.body.key;
    expect(created.body).toMatchObject({ kind: 'CUSTOM', baseRole: 'TRAINER', grantedCount: 0 });
    await auth(tok.owner).put(`/staff/${ids.trainer}/assignments`, {
      assignments: [{ role: 'TRAINER', branchId: ids.b1, customRoleId: ids.custom }],
    }).expect(200);
    // Changing a user's assignments ends their sessions, so the trainer signs in again.
    tok.trainer = await login('+249900000204');
    // Nothing granted yet: not even the TRAINER default.
    await auth(tok.trainer).get('/members').expect(403);

    await auth(tok.owner).put(`/roles/${ids.custom}/permissions`, {
      changes: [{ permission: 'member.read', granted: true }],
      reason: 'Trainers read member files',
    }).expect(200);
    await auth(tok.trainer).get('/members').expect(200);

    await auth(tok.owner).del(`/roles/${ids.custom}`).expect(409);
    await auth(tok.owner).post('/roles', { name: 'senior TRAINER', baseRole: 'TRAINER' }).expect(409);
    await auth(tok.owner).post('/roles', { name: 'Desk', baseRole: 'KIOSK' }).expect(400);

    await auth(tok.owner).put(`/staff/${ids.trainer}/assignments`, {
      assignments: [{ role: 'TRAINER', branchId: ids.b1 }],
    }).expect(200);
    await auth(tok.owner).del(`/roles/${ids.custom}`).expect(200);
    await auth(tok.owner).put(`/staff/${ids.trainer}/assignments`, {
      assignments: [{ role: 'TRAINER', branchId: ids.b1, customRoleId: ids.custom }],
    }).expect(404);
  });

  it('refuses a custom role that starts from the owner or the kiosk, and a blank name', async () => {
    await auth(tok.owner).post('/roles', { name: 'Almost owner', baseRole: 'BRANCH_MANAGER', startFrom: 'OWNER' }).expect(422);
    await auth(tok.owner).post('/roles', { name: 'Almost kiosk', baseRole: 'TRAINER', startFrom: 'KIOSK' }).expect(422);
    await auth(tok.owner).post('/roles', { name: '    ', baseRole: 'TRAINER' }).expect(400);
    await auth(tok.owner).post('/roles', { name: 'المالك', baseRole: 'TRAINER' }).expect(422);
    await auth(tok.owner).post('/roles', { name: 'Owner', baseRole: 'TRAINER' }).expect(422);
  });

  it('routes a manager self-profile change through /staff/me only', async () => {
    // Call the service directly to prove the database-reloaded permission check is authoritative
    // even when the HTTP guard is bypassed by an internal caller.
    const org = app.get(OrgService);
    const managerContext = await loadStaffContext(prisma, ids.manager);
    await expect(org.updateOwnStaffProfile(managerContext, { fullName: 'Service must reject this' }))
      .rejects.toThrow('Editing your own profile needs staff.self.update');

    await auth(tok.manager).patch('/staff/me', { fullName: 'Manager Renamed' }).expect(403);
    await auth(tok.owner).put('/roles/BRANCH_MANAGER/permissions', {
      changes: [{ permission: 'staff.self.update', granted: true }],
      reason: 'Managers keep their own contact details',
    }).expect(200);
    const own = await auth(tok.manager).patch('/staff/me', { fullName: 'Manager Renamed' }).expect(200);
    expect(own.body.fullName).toBe('Manager Renamed');
    await auth(tok.manager).patch(`/staff/${ids.manager}`, { fullName: 'Admin route must reject self' }).expect(403);
    await auth(tok.manager).post(`/staff/${ids.manager}/disable`).expect(403);
    await auth(tok.manager).post(`/staff/${ids.manager}/password`, { password: 'temporary-pass-123' }).expect(403);
    await auth(tok.manager).put(`/staff/${ids.manager}/assignments`, {
      assignments: [{ role: 'TRAINER', branchId: ids.b1 }],
    }).expect(403);
    await auth(tok.owner).post('/roles/BRANCH_MANAGER/permissions/reset', { reason: 'Back to the defaults' }).expect(200);
  });

  it('allows a self-only custom role to update /staff/me and denies every staff-management route', async () => {
    const custom = await auth(tok.owner).post('/roles', { name: 'Self profile only', baseRole: 'TRAINER' }).expect(201);
    await auth(tok.owner).put(`/staff/${ids.trainer}/assignments`, {
      assignments: [{ role: 'TRAINER', branchId: ids.b1, customRoleId: custom.body.key }],
    }).expect(200);
    tok.trainer = await login('+249900000204');
    await auth(tok.owner).put(`/roles/${custom.body.key}/permissions`, {
      changes: [{ permission: 'staff.self.update', granted: true }],
      reason: 'Allow personal contact details only',
    }).expect(200);

    const self = await auth(tok.trainer).patch('/staff/me', {
      fullName: 'Trainer Self', phone: '+249900000214', email: 'trainer.self@example.com',
    }).expect(200);
    expect(self.body).toMatchObject({ fullName: 'Trainer Self', phone: '+249900000214', email: 'trainer.self@example.com' });

    await auth(tok.trainer).get('/staff').expect(403);
    await auth(tok.trainer).post('/staff', {}).expect(403);
    await auth(tok.trainer).patch(`/staff/${ids.manager}`, { fullName: 'No access' }).expect(403);
    await auth(tok.trainer).post(`/staff/${ids.trainer}/password`, { password: 'temporary-pass-123' }).expect(403);
    await auth(tok.trainer).put(`/staff/${ids.trainer}/assignments`, {
      assignments: [{ role: 'TRAINER', branchId: ids.b1 }],
    }).expect(403);
    await auth(tok.trainer).post(`/staff/${ids.trainer}/disable`).expect(403);
    await auth(tok.trainer).post(`/staff/${ids.trainer}/enable`).expect(403);
    await auth(tok.trainer).patch('/staff/me', { status: 'DISABLED' }).expect(400);
    const unchanged = await prisma.user.findUniqueOrThrow({ where: { id: ids.trainer }, select: { status: true } });
    expect(unchanged.status).toBe('ACTIVE');

    await auth(tok.owner).put(`/staff/${ids.trainer}/assignments`, {
      assignments: [{ role: 'TRAINER', branchId: ids.b1 }],
    }).expect(200);
    await auth(tok.owner).del(`/roles/${custom.body.key}`).expect(200);
  });

  it('protects the owner from staff managers (P1) and keeps the last owner', async () => {
    await auth(tok.manager).post(`/staff/${ids.owner}/password`, { password: 'temporary-pass-123' }).expect(404);
    await auth(tok.owner).put(`/staff/${ids.owner}/assignments`, {
      assignments: [{ role: 'TRAINER', branchId: ids.b1 }],
    }).expect(403);
  });

  it('refuses a kiosk user with a second assignment', async () => {
    const kiosk = await auth(tok.owner).post('/staff', {
      fullName: 'Front door',
      phone: '+249900000209',
      password: 'kiosk-pass-12345',
      assignments: [{ role: 'KIOSK', branchId: ids.b1 }, { role: 'TRAINER', branchId: ids.b1 }],
    });
    expect([400, 422]).toContain(kiosk.status);
  });

  it('lets a manager given plan.manage manage plans of their own branch only', async () => {
    await auth(tok.manager).get('/plan-types').expect(403);
    await auth(tok.owner).put('/roles/BRANCH_MANAGER/permissions', {
      changes: [{ permission: 'plan.manage', granted: true }],
      reason: 'Managers price their own branch',
    }).expect(200);
    await auth(tok.manager).post('/plans', { name: 'KRT monthly', durationDays: 30, price: '12000.00', access: 'HOME_BRANCH', branchId: ids.b1 }).expect(201);
    await auth(tok.manager).post('/plans', { name: 'OMD monthly', durationDays: 30, price: '12000.00', access: 'HOME_BRANCH', branchId: ids.b2 }).expect(403);
    await auth(tok.manager).post('/plans', { name: 'Everywhere', durationDays: 30, price: '12000.00', access: 'ALL_BRANCHES' }).expect(403);
  });

  it('rechecks role.manage after waiting for the shared RBAC lock', async () => {
    const elevated = await staffWithToken(app, prisma, '+249900000215', [{ role: 'BRANCH_MANAGER', branchId: null }]);
    await auth(tok.owner).put('/roles/BRANCH_MANAGER/permissions', {
      changes: [{ permission: 'role.manage', granted: true }],
      reason: 'Temporary role administration for race regression',
    }).expect(200);
    const actor = await loadStaffContext(prisma, elevated.userId);
    const roles = app.get(RolesService);
    let queued: Promise<unknown> | undefined;

    await prisma.$transaction(async (tx) => {
      await lockRbac(tx);
      queued = roles.setPermissions(actor, 'TRAINER', {
        changes: [{ permission: 'member.read', granted: true }],
        reason: 'Must be rejected after role.manage is withdrawn',
      });
      let waiting = false;
      for (let attempt = 0; attempt < 300; attempt += 1) {
        const rows = await tx.$queryRaw<Array<{ count: bigint }>>`SELECT COUNT(*)::bigint AS count FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query ILIKE '%pg_advisory_xact_lock%'`;
        if (Number(rows[0]?.count ?? 0) > 0) { waiting = true; break; }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(waiting).toBe(true);
      await tx.rolePermissionSetting.updateMany({
        where: { role: 'BRANCH_MANAGER', branchId: null, permission: 'role.manage' },
        data: { granted: false, updatedById: ids.owner },
      });
    });

    expect(queued).toBeDefined();
    await expect(queued as Promise<unknown>).rejects.toThrow();
    const setting = await prisma.rolePermissionSetting.findFirst({
      where: { role: 'TRAINER', branchId: null, permission: 'member.read' },
    });
    expect(setting).toBeNull();
  });

  it('recomputes staff.manage before applying a staff assignment queued behind an RBAC change', async () => {
    const actor = await loadStaffContext(prisma, ids.manager);
    const org = app.get(OrgService);
    let queued: Promise<unknown> | undefined;

    await prisma.$transaction(async (tx) => {
      await lockRbac(tx);
      queued = org.setAssignments(actor, ids.trainer, [{ role: 'RECEPTIONIST', branchId: ids.b1 }]);
      let waiting = false;
      for (let attempt = 0; attempt < 300; attempt += 1) {
        const rows = await tx.$queryRaw<Array<{ count: bigint }>>`SELECT COUNT(*)::bigint AS count FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query ILIKE '%pg_advisory_xact_lock%'`;
        if (Number(rows[0]?.count ?? 0) > 0) { waiting = true; break; }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(waiting).toBe(true);
      await tx.rolePermissionSetting.create({
        data: {
          role: 'BRANCH_MANAGER',
          branchId: ids.b1,
          permission: 'staff.manage',
          granted: false,
          updatedById: ids.owner,
        },
      });
    });

    expect(queued).toBeDefined();
    await expect(queued as Promise<unknown>).rejects.toThrow();
    const assignments = await prisma.staffAssignment.findMany({
      where: { userId: ids.trainer },
      select: { role: true, branchId: true, customRoleId: true },
    });
    expect(assignments).toEqual([{ role: 'TRAINER', branchId: ids.b1, customRoleId: null }]);
  });

  it('[P0-A01] keeps every role-administration route organization-only', async () => {
    await auth(tok.owner).put('/roles/BRANCH_MANAGER/permissions', {
      branchId: ids.b1,
      changes: [{ permission: 'role.manage', granted: true }],
      reason: 'A branch grant must not satisfy organization scope',
    }).expect(422);

    await auth(tok.manager).get('/roles').expect(403);
    await auth(tok.manager).get('/roles/permissions').expect(403);
    await auth(tok.manager).get('/roles/permissions/history?role=TRAINER').expect(403);
    await auth(tok.manager).put('/roles/TRAINER/permissions', {
      changes: [{ permission: 'member.read', granted: true }],
      reason: 'Must remain owner-only',
    }).expect(403);
    await auth(tok.manager).post('/roles/TRAINER/permissions/reset', { reason: 'Must remain owner-only' }).expect(403);
    await auth(tok.manager).post('/roles', { name: 'Branch role', baseRole: 'TRAINER' }).expect(403);
    await auth(tok.manager).post(`/roles/${ids.trainer}/clone`, { name: 'Branch clone' }).expect(403);
    await auth(tok.manager).patch(`/roles/${ids.trainer}`, { name: 'Branch rename' }).expect(403);
    await auth(tok.manager).del(`/roles/${ids.trainer}`).expect(403);

    await auth(tok.owner).get('/roles').expect(200);
  });
});
